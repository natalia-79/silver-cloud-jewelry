import { isRecord, normalizeGateway, str } from "./http";
import type { Commission, Design, Production, Ticket } from "./model";

export interface SavedRecord {
  id: string;
  kind: "commission" | "draft";
  savedAt: string;
  title: string;
  gateway: string;
  commission?: Commission;
  productionReference?: string;
  repairReference?: string;
  design?: Design;
  repairNote?: string;
  price?: number;
}

const KEY = "silver-cloud-studio-records-v1";
const CONNECTION = "silver-cloud-studio-connection-v1";

export function loadRecords(): SavedRecord[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(data)) return [];
    return data.filter((r): r is SavedRecord =>
      isRecord(r) && str(r.id) && (r.kind === "commission" || r.kind === "draft") &&
      str(r.savedAt) && str(r.title) && str(r.gateway) &&
      (r.commission === undefined || (isRecord(r.commission) && str(r.commission.reference))) &&
      (r.design === undefined || isRecord(r.design)) &&
      (r.productionReference === undefined || str(r.productionReference)) &&
      (r.repairReference === undefined || str(r.repairReference)));
  } catch {
    return [];
  }
}

export function storeRecords(records: SavedRecord[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(records.slice(0, 50)));
    return true;
  } catch {
    return false;
  }
}

export interface Connection {
  gateway: string;
  offline: boolean;
}

export function defaultConnection(): Connection {
  const env = import.meta.env.VITE_STUDIO_GATEWAY as string | undefined;
  const staticHost = typeof window !== "undefined" && window.location.hostname.endsWith(".github.io");
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(CONNECTION) ?? "null");
    if (isRecord(saved) && str(saved.gateway) && typeof saved.offline === "boolean") {
      return { gateway: normalizeGateway(saved.gateway), offline: saved.offline };
    }
  } catch { /* Use the deployment default when storage is unavailable. */ }
  try {
    if (env) return { gateway: normalizeGateway(env), offline: false };
  } catch { /* Fall through to the deployment default. */ }
  return { gateway: "/studio-api", offline: staticHost };
}

export function saveConnection(c: Connection): void {
  try { localStorage.setItem(CONNECTION, JSON.stringify(c)); } catch { /* Session-only connection. */ }
}

export function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
}

export function commissionRecord(c: Commission, gateway: string, design: Design): SavedRecord {
  const { reference, piece_type, metal, gemstone, carat_weight, total_usd, lead_time_weeks, hallmark_preview } = c;
  return {
    id: "commission:" + gateway + ":" + reference,
    kind: "commission", savedAt: new Date().toISOString(), gateway,
    title: "Bespoke " + piece_type, design,
    commission: { reference, piece_type, metal, gemstone, carat_weight, total_usd, lead_time_weeks, hallmark_preview },
  };
}

export function isProductionReference(s: string): boolean {
  return /^SC-MTO-\d{4}-\d{4,}$/.test(s);
}
export function isRepairReference(s: string): boolean {
  return /^SC-AC-\d{4}-\d{4,}$/.test(s);
}

export type Tracked =
  | { kind: "production"; data: Production }
  | { kind: "repair"; data: Ticket };
