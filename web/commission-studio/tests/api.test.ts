import { describe, expect, it, vi } from "vitest";
import { ApiClient, isRecord, normalizeGateway, ServiceError } from "../src/http";
import { defaultDesign, localEngraving, localSizing, localValuation, validateDesign, addBusinessDays } from "../src/model";
import {
  bookProduction, canSubmit, createCommission, estimateRepair, openTicket, prepareProposal,
  proposalComplete, repairPayload, validateRepair, type RepairForm,
} from "../src/studio";
import { loadRecords, storeRecords, commissionRecord } from "../src/storage";
import { track } from "../src/Care";
import fixtures from "./fixtures.json";
import { liveFetch, json } from "./helpers";

describe("gateway transport", () => {
  it("sends JSON through the configured gateway", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => json({ ok: true }));
    const api = new ApiClient({ baseUrl: "https://atelier.example.com/studio-api/", fetchImpl: fetcher });
    await expect(api.request("/api/v1/valuations", isRecord, { body: { carat_weight: 1 } })).resolves.toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledWith("https://atelier.example.com/studio-api/api/v1/valuations",
      expect.objectContaining({ method: "POST", body: '{"carat_weight":1}', credentials: "omit" }));
  });

  it("times out and aborts a request that never responds", async () => {
    let signal: AbortSignal | null | undefined;
    const api = new ApiClient({ timeoutMs: 15, fetchImpl: async (_url, init) => {
      signal = init?.signal;
      return new Promise<Response>(() => {});
    } });
    const result = await api.estimate("/api/v1/valuations", {}, isRecord, () => ({ fallback: true }));
    expect(result).toMatchObject({ state: "offline", data: { fallback: true } });
    expect(signal?.aborted).toBe(true);
  });

  it("applies the timeout while reading the response body", async () => {
    const response = { ok: true, status: 200, text: () => new Promise<string>(() => {}) } as unknown as Response;
    const api = new ApiClient({ timeoutMs: 15, fetchImpl: async () => response });
    await expect(api.request("/api/v1/valuations", isRecord)).rejects.toMatchObject({ kind: "timeout" });
  });

  it("propagates caller cancellation without returning a fallback", async () => {
    const c = new AbortController();
    const fallback = vi.fn(() => ({}));
    const api = new ApiClient({ fetchImpl: async () => new Promise<Response>(() => {}) });
    const pending = api.estimate("/api/v1/valuations", {}, isRecord, fallback, c.signal);
    c.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(fallback).not.toHaveBeenCalled();
  });

  it("does not send requests before cancelling an already aborted call", async () => {
    const c = new AbortController(); c.abort();
    const fetcher = liveFetch();
    await expect(new ApiClient({ fetchImpl: fetcher }).request("/api/v1/valuations", isRecord, { signal: c.signal }))
      .rejects.toMatchObject({ name: "AbortError" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([
    [503, '{"error":"down"}'],
    [200, "<html>static hosting</html>"],
    [200, '{"unexpected":true}'],
  ])("falls back for unavailable or incompatible responses (%s)", async (status, body) => {
    const api = new ApiClient({ fetchImpl: async () => new Response(body, { status }) });
    const p = await prepareProposal(api, defaultDesign);
    expect(p.valuation.state).toBe("offline");
    expect(p.valuation).toHaveProperty("data.total_usd", localValuation(defaultDesign).total_usd);
  });

  it("preserves backend validation errors instead of masking them", async () => {
    const fetcher = liveFetch({ "/api/v1/sizing/convert": () => json({ error: "sizing_error", message: "Size unavailable" }, 422) });
    const p = await prepareProposal(new ApiClient({ fetchImpl: fetcher }), defaultDesign);
    expect(p.sizing).toEqual({ state: "error", reason: "Size unavailable" });
    expect(p.valuation.state).toBe("live");
    expect(p.production.state).toBe("error");
    expect(canSubmit(p)).toBe(false);
  });

  it("isolates a failed service and retries it for the next proposal", async () => {
    let down = true;
    const fetcher = liveFetch({ "/api/v1/gemology/valuate": () => down ? json({}, 502) : json(fixtures.gemology) });
    const api = new ApiClient({ fetchImpl: fetcher });
    const first = await prepareProposal(api, defaultDesign);
    expect(first.gemology.state).toBe("offline");
    expect(first.valuation.state).toBe("live");
    down = false;
    expect(proposalComplete(await prepareProposal(api, defaultDesign))).toBe(true);
  });

  it("skips repeated calls to a service that lost connectivity", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => { throw new TypeError("Failed to fetch"); });
    const api = new ApiClient({ fetchImpl: fetcher });
    const p = await prepareProposal(api, defaultDesign);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(p.production.state).toBe("offline");
    api.reset();
    await prepareProposal(api, defaultDesign);
    expect(fetcher).toHaveBeenCalledTimes(6);
  });

  it("renders offline proposals without contacting any service", async () => {
    const fetcher = liveFetch();
    const p = await prepareProposal(new ApiClient({ offline: true, fetchImpl: fetcher }), defaultDesign);
    expect(fetcher).not.toHaveBeenCalled();
    expect(p.gemology).toMatchObject({ state: "offline", data: { valuation: null } });
    expect(p.engraving).toMatchObject({ state: "offline", data: { valid: true } });
  });

  it.each([
    ["", "/studio-api"],
    ["/studio-api/", "/studio-api"],
    ["https://atelier.example.com/studio-api/", "https://atelier.example.com/studio-api"],
    ["http://localhost:8081/studio-api", "http://localhost:8081/studio-api"],
  ])("normalizes gateway %s", (input, expected) => {
    expect(normalizeGateway(input)).toBe(expected);
  });

  it.each(["http://example.com", "javascript:alert(1)", "//example.com", "https://user:pass@example.com", "https://example.com?q=1", "not a url"])(
    "rejects unsafe gateway %s", input => {
      expect(() => normalizeGateway(input)).toThrow();
    });
});

describe("commission orchestration", () => {
  const bodies = (fetcher: ReturnType<typeof liveFetch>, path: string) => {
    const call = fetcher.mock.calls.find(([url]) => String(url).endsWith(path));
    return JSON.parse(String(call?.[1]?.body));
  };

  it("combines live services and carries the recommended size into later requests", async () => {
    const fetcher = liveFetch({
      "/api/v1/sizing/convert": () => json({
        ...fixtures.sizing,
        comfortFit: { recommended: { ...fixtures.sizing.conversion.equivalents, us: "7" }, note: "Increase size" },
      }),
    });
    const p = await prepareProposal(new ApiClient({ fetchImpl: fetcher }), {
      ...defaultDesign, sizeSystem: "UK", comfortFit: true, bandWidth: 4, halo: true, territory: "uk_london",
    });
    expect(proposalComplete(p)).toBe(true);
    expect(bodies(fetcher, "/sizing/convert")).toMatchObject({ system: "UK", size: "M 1/2", comfortFit: true });
    expect(bodies(fetcher, "/engraving/validate")).toMatchObject({ ringSizeUs: 7 });
    expect(bodies(fetcher, "/production/estimate")).toMatchObject({ ringSizeUs: 7, pave: true, engraving: "Moonlight" });
    expect(bodies(fetcher, "/gemology/valuate")).toMatchObject({ gemstone_id: "diamond", setting_style: "halo", territory: "uk_london" });
  });

  it("skips sizing and engraving for a plain necklace", async () => {
    const fetcher = liveFetch();
    const p = await prepareProposal(new ApiClient({ fetchImpl: fetcher }), { ...defaultDesign, piece: "necklace", engraving: "" });
    expect(p.sizing).toBeNull();
    expect(p.engraving).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(bodies(fetcher, "/valuations").engraving).toBeNull();
  });

  it("does not schedule production when the engraving is invalid", async () => {
    const fetcher = liveFetch({ "/api/v1/engraving/validate": () => json({ ...fixtures.engraving, valid: false, errors: ["Too long"] }) });
    const p = await prepareProposal(new ApiClient({ fetchImpl: fetcher }), defaultDesign);
    expect(p.production.state).toBe("error");
    expect(canSubmit(p)).toBe(false);
    expect(fetcher.mock.calls.some(([url]) => String(url).endsWith("/production/estimate"))).toBe(false);
  });

  it("registers a commission and links the workshop reservation to it", async () => {
    const fetcher = liveFetch();
    const api = new ApiClient({ fetchImpl: fetcher });
    const p = await prepareProposal(api, defaultDesign);
    const c = await createCommission(api, p, " Elena Hart ", " elena@example.com ");
    const booked = await bookProduction(api, p, c.reference);
    expect(bodies(fetcher, "/api/v1/commissions")).toMatchObject({ client_name: "Elena Hart", client_email: "elena@example.com", metal: "platinum" });
    expect(bodies(fetcher, "/api/v1/production/commissions")).toMatchObject({ clientRef: c.reference });
    expect(booked.reference).toBe("SC-MTO-2026-0001");
  });

  it("never reports a write as successful when offline", async () => {
    const api = new ApiClient({ offline: true });
    const p = await prepareProposal(api, defaultDesign);
    await expect(createCommission(api, p, "Elena Hart", "elena@example.com")).rejects.toBeInstanceOf(ServiceError);
  });

  it("matches the reference valuation for the documented platinum design", () => {
    const v = localValuation({ ...defaultDesign, carat: 2.1, halo: true, delivery: "priority_vault" });
    expect(v.total_usd).toBe(11411);
    expect(v.estimated_weight_grams).toBe(8.4);
    expect(v.hallmark_preview).toBe("SC-PT950-VVS1-210");
    expect(v.lead_time_weeks).toBe(4);
  });

  it("validates carat, band width, and engraving limits", () => {
    expect(validateDesign({ ...defaultDesign, carat: NaN, bandWidth: 20, engraving: "x".repeat(25) })).toHaveLength(3);
    expect(validateDesign({ ...defaultDesign, neededBy: "2000-01-01" })).toContain("The required-by date cannot be in the past.");
  });

  it("checks offline engraving and comfort-fit rules", () => {
    expect(localEngraving({ ...defaultDesign, metal: "sterling", font: "maison_script" }, 6.5).valid).toBe(false);
    expect(localEngraving({ ...defaultDesign, engraving: "Luna ✦" }, 6.5).valid).toBe(false);
    expect(localEngraving({ ...defaultDesign, engraving: "Luna ✦", font: "celestial_italic" }, 6.5).valid).toBe(true);
    expect(localSizing({ ...defaultDesign, comfortFit: true, bandWidth: 6 }).comfortFit?.recommended.us).toBe("7");
    expect(addBusinessDays("2027-01-01", 1)).toBe("2027-01-04");
  });
});

const repair: RepairForm = {
  certificateSerial: "SC-2026-0002",
  verificationSeal: "6E7CBEF1836D1550B6F77BCBF0D5071F5790F888B04DF2C2627446A0877AA7DE",
  issueType: "accidental_damage", priority: "standard", thirdPartyRepair: false,
  lines: [{ operation: "polish_refinish", quantity: 1, sizeChange: 1 }],
};

describe("aftercare and tracking", () => {
  it("validates certificate details and resizing steps", () => {
    expect(validateRepair(repair)).toBeNull();
    expect(validateRepair({ ...repair, certificateSerial: "invalid" })).toMatch(/certificate serial/);
    expect(validateRepair({ ...repair, verificationSeal: "abc" })).toMatch(/64-character/);
    expect(validateRepair({ ...repair, lines: [{ operation: "resize", quantity: 1, sizeChange: 0.1 }] })).toMatch(/quarter-size/);
    expect(validateRepair({ ...repair, lines: [] })).toMatch(/at least one/);
  });

  it("normalizes seals and omits irrelevant size changes", async () => {
    const fetcher = liveFetch();
    const api = new ApiClient({ fetchImpl: fetcher });
    expect(repairPayload(repair).lines).toEqual([{ operation: "polish_refinish", quantity: 1 }]);
    expect((await estimateRepair(api, repair)).clientTotalUsd).toBe(138);
    expect((await openTicket(api, repair, "  Scratches  ")).reference).toBe(fixtures.ticket.reference);
    const body = JSON.parse(String(fetcher.mock.calls[1][1]?.body));
    expect(body.description).toBe("Scratches");
    expect(body.verificationSeal).toBe(body.verificationSeal.toLowerCase());
  });

  it("tracks normalized workshop and repair references", async () => {
    const api = new ApiClient({ fetchImpl: liveFetch() });
    await expect(track(api, " sc-mto-2026-0001 ")).resolves.toMatchObject({ kind: "production" });
    await expect(track(api, "SC-AC-2026-0001")).resolves.toMatchObject({ kind: "repair" });
    await expect(track(api, "../commissions")).rejects.toMatchObject({ kind: "rejected" });
  });

  it("reports unknown references as not found", async () => {
    const api = new ApiClient({ fetchImpl: async () => json({ error: "Ticket not found" }, 404) });
    await expect(track(api, "SC-AC-2026-0099")).rejects.toMatchObject({ kind: "rejected", status: 404, message: "Ticket not found" });
  });

  it("stores commissions without customer contact details and tolerates corrupt storage", () => {
    const record = commissionRecord({ ...fixtures.commission }, "/studio-api", defaultDesign);
    expect(storeRecords([record])).toBe(true);
    expect(loadRecords()).toEqual([record]);
    expect(JSON.stringify(localStorage)).not.toContain("elena@example.com");
    localStorage.setItem("silver-cloud-studio-records-v1", "{broken");
    expect(loadRecords()).toEqual([]);
  });

  it("handles unavailable browser storage", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    expect(storeRecords([])).toBe(false);
  });
});
