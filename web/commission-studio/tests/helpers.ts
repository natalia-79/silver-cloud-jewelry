import { vi } from "vitest";
import fixtures from "./fixtures.json";

export const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

export function liveFetch(overrides: Record<string, () => Response> = {}) {
  return vi.fn<typeof fetch>(async (input, init) => {
    const path = String(input).replace(/^.*?\/studio-api/, "");
    if (overrides[path]) return overrides[path]();
    switch (path) {
      case "/api/v1/valuations": return json(fixtures.valuation);
      case "/api/v1/gemology/valuate": return json(fixtures.gemology);
      case "/api/v1/sizing/convert": return json(fixtures.sizing);
      case "/api/v1/engraving/validate": return json(fixtures.engraving);
      case "/api/v1/production/estimate": return json(fixtures.production);
      case "/api/v1/production/commissions": return json(fixtures.booked, 201);
      case "/api/v1/commissions": return json(fixtures.commission, 201);
      case "/api/v1/aftercare/estimates": return json(fixtures.repair);
      case "/api/v1/aftercare/tickets":
        if (init?.method === "POST") return json(fixtures.ticket, 201);
        break;
    }
    if (path.startsWith("/api/v1/production/commissions/")) return json(fixtures.booked);
    if (path.startsWith("/api/v1/aftercare/tickets/")) return json(fixtures.ticket);
    if (path.startsWith("/health/")) return json({ status: "ok" });
    return json({ error: "Not found" }, 404);
  });
}
