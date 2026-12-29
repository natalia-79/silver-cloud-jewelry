// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ApiClient } from "../src/http";
import { prepareProposal, proposalComplete, createCommission, bookProduction, estimateRepair, openTicket, type RepairForm } from "../src/studio";
import { defaultDesign, gems, localValuation, localEngraving, type Gem, type Piece } from "../src/model";
import { track } from "../src/Care";

// Runs only when a studio gateway is connected to all four backend services.
const gateway = process.env.STUDIO_INTEGRATION_URL;

describe.skipIf(!gateway)("live atelier contract", { timeout: 30000 }, () => {
  const api = new ApiClient({ baseUrl: gateway, timeoutMs: 15000 });

  it.each(Object.keys(gems) as Gem[])("prepares a live proposal for %s", async gem => {
    const d = { ...defaultDesign, gem };
    const p = await prepareProposal(api, d);
    expect(proposalComplete(p), JSON.stringify(p)).toBe(true);
    if (p.valuation.state !== "error") expect(p.valuation.data).toMatchObject(localValuation(d));
    if (p.engraving && p.engraving.state !== "error") {
      const local = localEngraving(d, 6.5);
      expect(p.engraving.data.valid).toBe(local.valid);
      expect(p.engraving.data.maxCharacters).toBe(local.maxCharacters);
    }
  });

  it.each(["necklace", "earrings", "bracelet"] as Piece[])("prepares a live %s proposal", async piece => {
    const p = await prepareProposal(api, { ...defaultDesign, piece, engraving: "" });
    expect(proposalComplete(p), JSON.stringify(p)).toBe(true);
  });

  it("registers, books, and tracks a commission", async () => {
    const p = await prepareProposal(api, { ...defaultDesign, comfortFit: true, bandWidth: 6, sizeSystem: "JP" });
    expect(proposalComplete(p)).toBe(true);
    const c = await createCommission(api, p, "Integration Client", "integration@example.com");
    const booked = await bookProduction(api, p, c.reference);
    const tracked = await track(api, booked.reference!);
    expect(tracked.kind).toBe("production");
  });

  it("estimates, opens, and tracks a repair", async () => {
    const form: RepairForm = {
      certificateSerial: "SC-2026-0003",
      verificationSeal: "988445946c1814cb9973a336463b1f2656e1a89ce38f98689ab93e49d3e5353c",
      issueType: "accidental_damage", priority: "standard", thirdPartyRepair: false,
      lines: [{ operation: "polish_refinish", quantity: 1 }],
    };
    expect((await estimateRepair(api, form)).certificateSerial).toBe(form.certificateSerial);
    const ticket = await openTicket(api, form, "Integration check for surface polishing.");
    try {
      expect(await track(api, ticket.reference)).toMatchObject({ kind: "repair", data: { reference: ticket.reference } });
    } finally {
      // Close the test ticket through the internal workshop API, which the customer gateway does not expose.
      const workshop = process.env.STUDIO_INTEGRATION_AFTERCARE_URL;
      if (workshop) {
        const response = await fetch(workshop + "/api/v1/aftercare/tickets/" + encodeURIComponent(ticket.reference) + "/transitions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "cancel", actor: "integration-test" }),
        });
        expect(response.ok).toBe(true);
      }
    }
  });

  it("marks an unauthenticated certificate as ineligible and rejects ticket creation", async () => {
    const form: RepairForm = {
      certificateSerial: "SC-2026-0001", verificationSeal: "0".repeat(64),
      issueType: "wear_and_tear", priority: "standard", thirdPartyRepair: false,
      lines: [{ operation: "inspection_clean", quantity: 1 }],
    };
    const estimate = await estimateRepair(api, form);
    expect(estimate.coverage).toBe("ineligible");
    await expect(openTicket(api, form, "Unauthenticated integration request.")).rejects.toMatchObject({ kind: "rejected", status: 422 });
  });
});
