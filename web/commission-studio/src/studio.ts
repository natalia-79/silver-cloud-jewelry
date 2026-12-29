import { ApiClient, field, isRecord, num, str, type Sourced } from "./http";
import {
  canonicalSize, localEngraving, localGemology, localProduction, localSizing, localValuation,
  pieces, gems, sizeLabel,
  type Commission, type Design, type Engraving, type Gemology, type Production,
  type RepairEstimate, type Sizing, type Ticket, type Valuation,
} from "./model";

const has = (v: unknown, ...checks: boolean[]) => isRecord(v) && checks.every(Boolean);

export const validValuation = (v: unknown) => {
  const b = field(v, "breakdown");
  return has(v, num(field(v, "total_usd")), num(field(v, "estimated_weight_grams")),
    num(field(v, "lead_time_weeks")), str(field(v, "hallmark_preview")),
    ["base_craft_usd", "metal_value_usd", "gemstone_value_usd", "pave_halo_usd", "engraving_usd", "certification_usd", "insured_delivery_usd"]
      .every(k => num(field(b, k))));
};
const validSize = (v: unknown) => has(v, str(field(v, "us")), str(field(v, "uk")), num(field(v, "eu")),
  num(field(v, "jp")), num(field(v, "diameterMm")), num(field(v, "circumferenceMm")));
export const validSizing = (v: unknown) => {
  const fit = field(v, "comfortFit");
  return has(v, validSize(field(field(v, "conversion"), "equivalents")),
    fit == null || validSize(field(fit, "recommended")));
};
const strings = (v: unknown) => Array.isArray(v) && v.every(str);
export const validEngraving = (v: unknown) => has(v, typeof field(v, "valid") === "boolean",
  str(field(v, "normalizedText")), num(field(v, "characterCount")), num(field(v, "maxCharacters")),
  str(field(v, "technique")), strings(field(v, "errors")), strings(field(v, "warnings")));
export const validProduction = (v: unknown) => {
  const stages = field(v, "stages");
  return has(v, str(field(v, "dispatchDate")), num(field(v, "businessDays")), num(field(v, "leadTimeWeeks")),
    Array.isArray(stages) && stages.every(s => has(s, str(field(s, "stage")), str(field(s, "label")),
      str(field(s, "startDate")), str(field(s, "endDate")))));
};
export const validBookedProduction = (v: unknown) => validProduction(v) && str(field(v, "reference"));
export const validGemology = (v: unknown) => {
  const a = field(v, "valuation"), c = field(v, "care_advisory");
  return has(v, num(field(a, "fair_market_value_usd")), num(field(a, "retail_replacement_value_usd")),
    num(field(a, "annual_insurance_estimate_usd")), num(field(c, "mohs_hardness")),
    num(field(c, "prong_inspection_interval_months")), str(field(c, "care_notes")));
};
export const validCommission = (v: unknown) => has(v, str(field(v, "reference")), str(field(v, "piece_type")),
  str(field(v, "metal")), str(field(v, "gemstone")), num(field(v, "total_usd")),
  num(field(v, "carat_weight")), num(field(v, "lead_time_weeks")));
export const validRepair = (v: unknown) => {
  const lines = field(v, "lines");
  return has(v, str(field(v, "certificateSerial")), str(field(v, "coverage")),
    num(field(v, "listTotalUsd")), num(field(v, "coveredTotalUsd")), num(field(v, "clientTotalUsd")),
    num(field(v, "estimatedBenchDays")), str(field(v, "estimatedReadyDate")),
    strings(field(field(v, "eligibility"), "reasons")),
    Array.isArray(lines) && lines.every(l => has(l, str(field(l, "operation")), str(field(l, "displayName")),
      num(field(l, "quantity")), num(field(l, "listPriceUsd")), num(field(l, "coveredUsd")), num(field(l, "clientPaysUsd")))));
};
export const validTicket = (v: unknown) => {
  const history = field(v, "history");
  return has(v, str(field(v, "reference")), str(field(v, "certificateSerial")), str(field(v, "status")),
    str(field(v, "description")), str(field(v, "coverage")), validRepair(field(v, "estimate")),
    str(field(field(v, "sla"), "dueOn")), str(field(field(v, "sla"), "state")),
    Array.isArray(history) && history.every(h => has(h, num(field(h, "sequence")),
      str(field(h, "toStatus")), str(field(h, "occurredAt")))));
};

export interface Proposal {
  design: Design;
  valuation: Sourced<Valuation>;
  gemology: Sourced<Gemology>;
  sizing: Sourced<Sizing> | null;
  engraving: Sourced<Engraving> | null;
  production: Sourced<Production>;
}

export function valuationPayload(d: Design) {
  return {
    piece_type: d.piece, metal: d.metal, gemstone: d.gem, carat_weight: d.carat,
    clarity: d.clarity, pave_halo: d.halo, engraving: d.engraving.trim() || null,
    delivery_tier: d.delivery,
  };
}

export function productionPayload(d: Design, us: number): Record<string, unknown> {
  return {
    pieceType: d.piece, metalId: d.metal, hasGemstone: true, pave: d.halo,
    ...(d.piece === "ring" ? { ringSizeUs: us } : {}),
    bandWidthMm: d.bandWidth,
    ...(d.engraving.trim() ? { engraving: d.engraving.trim(), engravingFont: d.font } : {}),
    priority: d.priority,
    ...(d.neededBy ? { neededBy: d.neededBy } : {}),
  };
}

export function recommendedSize(sizing: Sourced<Sizing> | null): number {
  if (!sizing || sizing.state === "error") return 6;
  return Number((sizing.data.comfortFit?.recommended ?? sizing.data.conversion.equivalents).us);
}

export async function prepareProposal(api: ApiClient, d: Design, signal?: AbortSignal): Promise<Proposal> {
  api.reset();
  const valuation = api.estimate<Valuation>("/api/v1/valuations", valuationPayload(d), validValuation,
    () => localValuation(d), signal);
  const gemology = api.estimate<Gemology>("/api/v1/gemology/valuate", {
    piece_name: "Bespoke " + gems[d.gem].name + " " + pieces[d.piece].name,
    gemstone_id: d.gem, metal_id: d.metal, carat_weight: d.carat,
    metal_weight_grams: localValuation(d).estimated_weight_grams,
    clarity_grade: d.clarity, setting_style: d.halo ? "halo" : "solitaire",
    territory: d.territory,
  }, validGemology, () => localGemology(d), signal);

  const workshop = async () => {
    let sizing: Sourced<Sizing> | null = null;
    if (d.piece === "ring") {
      const row = canonicalSize(d.sizeUs, d.sizeSystem);
      sizing = await api.estimate<Sizing>("/api/v1/sizing/convert", {
        system: d.sizeSystem, size: sizeLabel(row, d.sizeSystem),
        comfortFit: d.comfortFit, bandWidthMm: d.bandWidth,
      }, validSizing, () => localSizing(d), signal);
    }
    const us = recommendedSize(sizing);
    let engraving: Sourced<Engraving> | null = null;
    if (d.engraving.trim()) {
      engraving = await api.estimate<Engraving>("/api/v1/engraving/validate", {
        text: d.engraving.trim(), font: d.font, metalId: d.metal,
        bandWidthMm: d.bandWidth, ringSizeUs: us,
      }, validEngraving, () => localEngraving(d, us), signal);
    }
    let production: Sourced<Production>;
    if (sizing?.state === "error") {
      production = { state: "error", reason: "Resolve the ring size before scheduling production." };
    } else if (engraving && (engraving.state === "error" || !engraving.data.valid)) {
      production = { state: "error", reason: "Correct or remove the engraving to receive a production schedule." };
    } else {
      production = await api.estimate<Production>("/api/v1/production/estimate", productionPayload(d, us),
        validProduction, () => localProduction(d), signal);
    }
    return { sizing, engraving, production };
  };

  const [v, g, w] = await Promise.all([valuation, gemology, workshop()]);
  return { design: d, valuation: v, gemology: g, ...w };
}

export function proposalComplete(p: Proposal): boolean {
  return [p.valuation, p.gemology, p.sizing, p.engraving, p.production]
    .every(r => r === null || r.state === "live");
}

export function canSubmit(p: Proposal): boolean {
  return p.valuation.state !== "error" &&
    (!p.sizing || p.sizing.state !== "error") &&
    (!p.engraving || (p.engraving.state !== "error" && p.engraving.data.valid));
}

export function createCommission(api: ApiClient, p: Proposal, clientName: string, clientEmail: string) {
  return api.request<Commission>("/api/v1/commissions", validCommission, {
    body: { ...valuationPayload(p.design), client_name: clientName.trim(), client_email: clientEmail.trim() },
  });
}

export function bookProduction(api: ApiClient, p: Proposal, reference: string) {
  return api.request<Production>("/api/v1/production/commissions", validBookedProduction, {
    body: { ...productionPayload(p.design, recommendedSize(p.sizing)), clientRef: reference },
  });
}

export interface RepairLine { operation: string; quantity: number; sizeChange?: number }
export interface RepairForm {
  certificateSerial: string; verificationSeal: string; issueType: string;
  priority: string; thirdPartyRepair: boolean; lines: RepairLine[];
}
export function validateRepair(f: RepairForm): string | null {
  if (!/^SC-\d{4}-\d{4,}$/.test(f.certificateSerial.trim())) return "Enter a certificate serial such as SC-2026-0001.";
  if (!/^[a-fA-F0-9]{64}$/.test(f.verificationSeal.trim())) return "Enter the 64-character verification seal from your certificate.";
  if (!f.lines.length) return "Add at least one repair operation.";
  for (const l of f.lines) {
    if (!Number.isInteger(l.quantity) || l.quantity < 1 || l.quantity > 20) return "Repair quantities must be whole numbers from 1 to 20.";
    if (l.operation === "resize") {
      const n = l.sizeChange ?? 0;
      if (!Number.isFinite(n) || n === 0 || Math.abs(n) > 4 || !Number.isInteger(n * 4)) {
        return "Resizing requires one operation and a non-zero change of up to 4 sizes, in quarter-size steps.";
      }
    }
  }
  return null;
}
export function repairPayload(f: RepairForm) {
  return {
    certificateSerial: f.certificateSerial.trim(),
    verificationSeal: f.verificationSeal.trim().toLowerCase(),
    issueType: f.issueType, priority: f.priority, thirdPartyRepair: f.thirdPartyRepair,
    lines: f.lines.map(l => l.operation === "resize"
      ? { operation: l.operation, quantity: l.quantity, sizeChange: l.sizeChange }
      : { operation: l.operation, quantity: l.quantity }),
  };
}

export const estimateRepair = (api: ApiClient, f: RepairForm) =>
  api.request<RepairEstimate>("/api/v1/aftercare/estimates", validRepair, { body: repairPayload(f) });

export const openTicket = (api: ApiClient, f: RepairForm, description: string) =>
  api.request<Ticket>("/api/v1/aftercare/tickets", validTicket, {
    body: { ...repairPayload(f), description: description.trim() },
  });
