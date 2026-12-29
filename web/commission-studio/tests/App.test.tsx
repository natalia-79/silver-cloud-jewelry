import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "../src/App";
import { json, liveFetch } from "./helpers";

let fetcher: ReturnType<typeof liveFetch>;
beforeEach(() => {
  fetcher = liveFetch();
  vi.stubGlobal("fetch", fetcher);
  return () => { vi.unstubAllGlobals(); };
});

async function prepare() {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Prepare my proposal" }));
  await screen.findByRole("heading", { name: /Commission valuation/ });
  await waitFor(() => expect(screen.queryByRole("button", { name: "Preparing your proposal…" })).toBeNull());
  return user;
}

async function register(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Full name"), "Elena Hart");
  await user.type(screen.getByLabelText("Email address"), "elena@example.com");
  await user.click(screen.getByRole("button", { name: "Register commission" }));
}

describe("commission studio interface", () => {
  it("prepares a proposal, registers a commission, reserves the workshop, and tracks it", async () => {
    render(<App />);
    const user = await prepare();
    expect(await screen.findByText("Commission valuation")).toBeTruthy();
    await register(user);
    expect(await screen.findByText("Your commission has been received")).toBeTruthy();
    await user.click(screen.getByRole("link", { name: /View tracking/ }));
    await user.click(await screen.findByRole("button", { name: "View details" }));
    expect(await screen.findByRole("heading", { name: "Workshop reservation" })).toBeTruthy();
    expect(localStorage.getItem("silver-cloud-studio-records-v1")).not.toContain("elena@example.com");
  });

  it("clears stale results when the design changes", async () => {
    render(<App />);
    const user = await prepare();
    await screen.findByText("Commission valuation");
    fireEvent.change(screen.getByLabelText("Center stone"), { target: { value: "sapphire" } });
    expect(screen.queryByText("Commission valuation")).toBeNull();
    await user.selectOptions(screen.getByLabelText("Piece"), "necklace");
    expect(screen.queryByLabelText("Ring size")).toBeNull();
  });

  it("shows local validation errors without sending requests", async () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText("Carat weight"), { target: { value: "20" } });
    await userEvent.click(screen.getByRole("button", { name: "Prepare my proposal" }));
    expect(screen.getByRole("alert").textContent).toContain("Carat weight must be between");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("saves an offline draft and restores it for further editing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    render(<App />);
    const user = await prepare();
    await user.click(await screen.findByRole("button", { name: "Save draft on this device" }));
    expect(await screen.findByText("Design draft saved on this device")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Register commission" })).toBeNull();
    await user.click(screen.getByRole("link", { name: /Tracking & Drafts/ }));
    await user.click(screen.getByRole("button", { name: "Continue design" }));
    expect((screen.getByLabelText("Engraving (optional)") as HTMLInputElement).value).toBe("Moonlight");
  });

  it("retains a registered commission if the workshop booking fails", async () => {
    fetcher = liveFetch({ "/api/v1/production/commissions": () => json({ message: "Workshop unavailable" }, 503) });
    vi.stubGlobal("fetch", fetcher);
    render(<App />);
    const user = await prepare();
    await register(user);
    expect(await screen.findByText(/Your commission is registered, but the workshop reservation/)).toBeTruthy();
    const records = JSON.parse(localStorage.getItem("silver-cloud-studio-records-v1")!);
    expect(records).toHaveLength(1);
    expect(records[0].commission.reference).toBe("SC-2026-0001");
    expect(records[0].productionReference).toBeUndefined();
  });

  it("rejects invalid customer details before registering", async () => {
    render(<App />);
    const user = await prepare();
    await user.click(await screen.findByRole("button", { name: "Register commission" }));
    expect(screen.getByRole("alert").textContent).toContain("Enter your full name");
    expect(fetcher.mock.calls.some(([u]) => String(u).endsWith("/api/v1/commissions"))).toBe(false);
  });

  it("estimates and opens a repair, tracks it, and never stores the seal", async () => {
    render(<App />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("link", { name: "Lifetime Aftercare" }));
    await user.click(screen.getByRole("button", { name: "Use demonstration certificate" }));
    await user.click(screen.getByRole("button", { name: "Get repair estimate" }));
    await screen.findByRole("heading", { name: "Repair estimate" });
    await user.type(screen.getByLabelText("Describe the issue"), "Please resize the band.");
    await user.click(screen.getByRole("button", { name: "Open repair ticket" }));
    expect(await screen.findByRole("heading", { name: "Repair ticket" })).toBeTruthy();
    expect(JSON.stringify(localStorage)).not.toContain("5c7d9d8d2d70ebb389f555699ca5776dd00934b289090213d7becfd5ab0c27d4");
    await user.click(screen.getByRole("link", { name: /Tracking & Drafts/ }));
    await user.type(screen.getByLabelText("Tracking reference"), "SC-AC-2026-0001");
    await user.click(screen.getByRole("button", { name: "Track status" }));
    const heading = await screen.findByRole("heading", { name: "Repair progress" });
    expect(within(heading.parentElement!).getByText("SC-AC-2026-0001")).toBeTruthy();
  });

  it("invalidates a repair estimate when the request changes", async () => {
    render(<App />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("link", { name: "Lifetime Aftercare" }));
    await user.click(screen.getByRole("button", { name: "Use demonstration certificate" }));
    await user.click(screen.getByRole("button", { name: "Get repair estimate" }));
    await screen.findByRole("heading", { name: "Repair estimate" });
    await user.selectOptions(screen.getByLabelText("Reason for care"), "wear_and_tear");
    expect(screen.queryByRole("button", { name: "Open repair ticket" })).toBeNull();
  });

  it("shows a rejected certificate without offering an offline repair estimate", async () => {
    vi.stubGlobal("fetch", liveFetch({ "/api/v1/aftercare/estimates": () => json({ error: "Certificate could not be authenticated." }, 422) }));
    render(<App />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("link", { name: "Lifetime Aftercare" }));
    await user.click(screen.getByRole("button", { name: "Use demonstration certificate" }));
    await user.click(screen.getByRole("button", { name: "Get repair estimate" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Certificate could not be authenticated");
    expect(screen.queryByRole("button", { name: "Save repair draft" })).toBeNull();
  });

  it("saves a repair draft during an outage", async () => {
    vi.stubGlobal("fetch", liveFetch({ "/api/v1/aftercare/estimates": () => json({}, 503) }));
    render(<App />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("link", { name: "Lifetime Aftercare" }));
    await user.click(screen.getByRole("button", { name: "Use demonstration certificate" }));
    await user.click(screen.getByRole("button", { name: "Get repair estimate" }));
    await user.click(await screen.findByRole("button", { name: "Save repair draft" }));
    const saved = localStorage.getItem("silver-cloud-studio-records-v1")!;
    expect(saved).toContain("Repair draft");
    expect(saved).not.toContain("5c7d9d8d");
  });

  it("checks service health and switches to persistent offline mode", async () => {
    render(<App />);
    const user = userEvent.setup();
    await user.click(screen.getByText("Atelier connection"));
    await user.click(screen.getByRole("button", { name: "Check services" }));
    expect(await screen.findByText(/Valuation: connected · Gemology: connected/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Work offline" }));
    expect(screen.getByText("Offline studio")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("silver-cloud-studio-connection-v1")!).offline).toBe(true);
  });
});
