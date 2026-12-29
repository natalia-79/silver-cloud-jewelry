import sizeChart from "./size-chart.json";
import gemCare from "./gem-care.json";

export const metals = {
  platinum: { name: "950 Platinum", rate: 92, delta: 0, hallmark: "PT950", color: "#dce0e6", stroke: 1, hand: true },
  champagne: { name: "18k Champagne Gold", rate: 78, delta: -150, hallmark: "AU750C", color: "#d8bb88", stroke: 1.05, hand: true },
  white: { name: "18k White Gold", rate: 74, delta: -300, hallmark: "AU750W", color: "#e8e8ed", stroke: 1.05, hand: true },
  sterling: { name: "Brushed Sterling", rate: 14, delta: -900, hallmark: "AG925", color: "#afb5bd", stroke: 1.15, hand: false },
} as const;

export const pieces = {
  ring: { name: "Ring", craft: 2400, grams: 6.4, weeks: 4 },
  necklace: { name: "Necklace", craft: 3100, grams: 11.2, weeks: 5 },
  earrings: { name: "Earrings", craft: 2150, grams: 4.8, weeks: 3 },
  bracelet: { name: "Bracelet", craft: 2750, grams: 16.5, weeks: 5 },
} as const;

export const gems = {
  diamond: { name: "White Diamond", rate: 2250, color: "#e5f0fa" },
  sapphire: { name: "Ceylon Sapphire", rate: 1450, color: "#4766bc" },
  emerald: { name: "Emerald", rate: 1680, color: "#398d70" },
  moonstone: { name: "Moonstone", rate: 380, color: "#bcb9e5" },
  pearl: { name: "Akoya Pearl", rate: 460, color: "#f4e9dc" },
} as const;

export const clarities = { FL: 1.38, VVS1: 1.18, VS1: 1, ATELIER_SELECT: 1.08 } as const;
export const deliveries = {
  standard_armored: { name: "Armored delivery", fee: 0, reduction: 0 },
  priority_vault: { name: "Priority vault — $185", fee: 185, reduction: 1 },
  white_glove_courier: { name: "White-glove courier — $420", fee: 420, reduction: 2 },
} as const;
export const fonts = {
  roman_serif: { name: "Roman Serif", width: 0.72, min: 2, symbols: false, hand: false },
  maison_script: { name: "Maison Script", width: 0.62, min: 2.5, symbols: false, hand: true },
  celestial_italic: { name: "Celestial Italic", width: 0.66, min: 2, symbols: true, hand: false },
  modern_sans: { name: "Modern Sans", width: 0.7, min: 1.8, symbols: false, hand: false },
  block_monogram: { name: "Block Monogram", width: 0.85, min: 3, symbols: false, hand: true },
} as const;
export const territories = {
  us_general: "United States",
  us_northeast: "United States — Northeast",
  uk_london: "United Kingdom — London",
  eu_zurich: "Europe — Zurich",
  caribbean_insured: "Caribbean",
  global_vault: "Global vault",
} as const;

export type Metal = keyof typeof metals;
export type Piece = keyof typeof pieces;
export type Gem = keyof typeof gems;
export type Clarity = keyof typeof clarities;
export type Delivery = keyof typeof deliveries;
export type Font = keyof typeof fonts;
export type SizeSystem = "US" | "UK" | "EU" | "JP";

export interface Design {
  piece: Piece;
  metal: Metal;
  gem: Gem;
  carat: number;
  clarity: Clarity;
  halo: boolean;
  engraving: string;
  font: Font;
  sizeUs: string;
  sizeSystem: SizeSystem;
  bandWidth: number;
  comfortFit: boolean;
  delivery: Delivery;
  priority: "standard" | "priority_vault" | "bridal_rush";
  neededBy: string;
  territory: keyof typeof territories;
}

export const defaultDesign: Design = {
  piece: "ring", metal: "platinum", gem: "diamond", carat: 1.5, clarity: "VVS1",
  halo: false, engraving: "Moonlight", font: "roman_serif", sizeUs: "6.5",
  sizeSystem: "US", bandWidth: 3, comfortFit: false, delivery: "standard_armored",
  priority: "standard", neededBy: "", territory: "us_general",
};

export interface SizeRow {
  us: string; uk: string; eu: number; jp: number; diameterMm: number; circumferenceMm: number;
}
export const sizes: SizeRow[] = sizeChart;

export interface Valuation {
  total_usd: number;
  estimated_weight_grams: number;
  lead_time_weeks: number;
  hallmark_preview: string;
  breakdown: {
    base_craft_usd: number; metal_value_usd: number; gemstone_value_usd: number;
    pave_halo_usd: number; engraving_usd: number; certification_usd: number; insured_delivery_usd: number;
  };
}
export interface Sizing {
  conversion: { equivalents: SizeRow; exactMatch: boolean; note: string | null };
  comfortFit?: { recommended: SizeRow; note: string | null };
}
export interface Engraving {
  valid: boolean; normalizedText: string; characterCount: number; maxCharacters: number;
  technique: string; errors: string[]; warnings: string[];
}
export interface Stage {
  stage: string; label: string; hours: number; startDate: string; endDate: string;
}
export interface Production {
  reference: string | null; status?: string; pieceType: string; metalId: string;
  dispatchDate: string; businessDays: number; leadTimeWeeks: number;
  neededBy: string | null; meetsNeededBy: boolean | null; stages: Stage[];
}
export interface Gemology {
  valuation: {
    fair_market_value_usd: number; retail_replacement_value_usd: number;
    annual_insurance_estimate_usd: number; sovereign_vault_recommended: boolean;
  } | null;
  care_advisory: {
    mohs_hardness: number; ultrasonic_safe: boolean; steam_clean_safe: boolean;
    prong_inspection_interval_months: number; care_notes: string;
    requires_rhodium_replating?: boolean; rhodium_replating_interval_months?: number | null;
  };
}
export interface Commission {
  reference: string; piece_type: string; metal: string; gemstone: string;
  carat_weight: number; total_usd: number; lead_time_weeks: number; hallmark_preview: string;
}
export interface RepairEstimate {
  certificateSerial: string; coverage: string; priority: string;
  lines: { operation: string; displayName: string; quantity: number; listPriceUsd: number; coveredUsd: number; clientPaysUsd: number }[];
  listTotalUsd: number; coveredTotalUsd: number; clientTotalUsd: number;
  estimatedBenchDays: number; estimatedReadyDate: string;
  eligibility: { reasons: string[] };
}
export interface Ticket {
  reference: string; certificateSerial: string; pieceId: string; description: string;
  issueType: string; status: string; coverage: string; receivedOn: string;
  estimate: RepairEstimate;
  sla: { dueOn: string; state: string; paused: boolean };
  history: { sequence: number; toStatus: string; action: string; note: string | null; occurredAt: string }[];
}


export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function validateDesign(d: Design): string[] {
  const errors: string[] = [];
  if (!Number.isFinite(d.carat) || d.carat < 0.25 || d.carat > 12) errors.push("Carat weight must be between 0.25 and 12.00 ct.");
  if (!Number.isFinite(d.bandWidth) || d.bandWidth < 1.2 || d.bandWidth > 14) errors.push("Band width must be between 1.2 and 14 mm.");
  if ([...d.engraving.trim()].length > 24) errors.push("Engraving must be 24 characters or fewer.");
  if (!sizes.some(s => s.us === d.sizeUs)) errors.push("Choose a ring size from the chart.");
  if (d.neededBy) {
    const date = new Date(d.neededBy + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.neededBy) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== d.neededBy) {
      errors.push("Enter a valid required-by date.");
    } else if (d.neededBy < today()) errors.push("The required-by date cannot be in the past.");
  }
  return errors;
}

export function sizeLabel(row: SizeRow, system: SizeSystem): string {
  switch (system) {
    case "US": return row.us;
    case "UK": return row.uk;
    case "EU": return String(row.eu);
    case "JP": return String(row.jp);
  }
}

export function sizeChoices(system: SizeSystem): SizeRow[] {
  if (system !== "JP") return sizes;
  const groups = new Map<number, SizeRow[]>();
  for (const row of sizes) groups.set(row.jp, [...(groups.get(row.jp) ?? []), row]);
  return [...groups.values()].map(group => group[Math.floor(group.length / 2)]);
}

export function canonicalSize(us: string, system: SizeSystem): SizeRow {
  const row = sizes.find(s => s.us === us) ?? sizes[14];
  if (system === "JP") return sizeChoices("JP").find(s => s.jp === row.jp)!;
  return row;
}

export function localValuation(d: Design): Valuation {
  const p = pieces[d.piece], m = metals[d.metal], delivery = deliveries[d.delivery];
  const weight = Math.round((p.grams + d.carat * 0.45 + (d.halo ? 1.1 : 0)) * 10) / 10;
  const breakdown = {
    base_craft_usd: p.craft,
    metal_value_usd: Math.round(Math.max(120, weight * m.rate + m.delta)),
    gemstone_value_usd: Math.round(Math.pow(d.carat, 1.28) * gems[d.gem].rate * clarities[d.clarity]),
    pave_halo_usd: d.halo ? 890 : 0,
    engraving_usd: d.engraving.trim() ? 140 : 0,
    certification_usd: d.carat >= 1 ? 160 : 95,
    insured_delivery_usd: delivery.fee,
  };
  return {
    total_usd: Object.values(breakdown).reduce((a, b) => a + b, 0),
    estimated_weight_grams: weight,
    lead_time_weeks: Math.max(2, p.weeks + Number(d.halo) + Number(d.carat >= 3) - delivery.reduction),
    hallmark_preview: "SC-" + m.hallmark + "-" + d.clarity + "-" + String(Math.round(d.carat * 100)).padStart(3, "0"),
    breakdown,
  };
}

export function localSizing(d: Design): Sizing {
  const row = canonicalSize(d.sizeUs, d.sizeSystem);
  const result: Sizing = { conversion: { equivalents: row, exactMatch: true, note: null } };
  if (d.comfortFit) {
    const steps = d.bandWidth >= 6 ? 2 : d.bandWidth >= 4 ? 1 : 0;
    const recommended = sizes[Math.min(sizes.indexOf(row) + steps, sizes.length - 1)];
    result.comfortFit = {
      recommended,
      note: steps ? "Comfort-fit band: order size US " + recommended.us : null,
    };
  }
  return result;
}

export function localEngraving(d: Design, us: number): Engraving {
  const f = fonts[d.font], m = metals[d.metal];
  const text = d.engraving.trim().replace(/\s+/g, " ");
  const chars = [...text];
  const allowed = d.font === "celestial_italic" ? /^[A-Za-z0-9 .,'&+★☆☾✦♡-]$/ : /^[A-Za-z0-9 .,'&+-]$/;
  const errors: string[] = [], warnings: string[] = [];
  const rejected = [...new Set(chars.filter(c => !allowed.test(c)))];
  if (!chars.length) errors.push("Engraving text must not be empty.");
  if (rejected.length) errors.push("Unsupported characters for " + f.name + ": " + rejected.join(" "));
  if (d.font === "block_monogram" && chars.length > 3) errors.push("A block monogram supports at most 3 initials.");
  if (f.hand && !m.hand) errors.push(m.name + " is too soft for hand engraving; choose a laser font.");
  if (d.bandWidth < f.min) errors.push(f.name + " requires a band at least " + f.min + " mm wide.");
  const height = Math.max(0.6, Math.min((d.bandWidth - 1.2) * 0.8, 2.2));
  const available = (11.63 + 0.8128 * us) * Math.PI * 0.4;
  const max = Math.max(0, Math.min(24, Math.floor(available / (height * f.width * m.stroke))));
  if (chars.length > max) errors.push(chars.length + " characters exceed the " + max + " that fit this design.");
  else if (chars.length && max - chars.length <= 2) warnings.push("The engraving uses nearly all available space.");
  if (d.metal === "sterling" && d.bandWidth < 2.5) warnings.push("A band of 2.5 mm or wider is recommended for sterling engraving.");
  return {
    valid: errors.length === 0, normalizedText: text, characterCount: chars.length,
    maxCharacters: max, technique: f.hand ? "hand_engraved" : "laser_engraved", errors, warnings,
  };
}

export function localGemology(d: Design): Gemology {
  const c = gemCare[d.gem];
  return {
    valuation: null,
    care_advisory: {
      mohs_hardness: c.mohs_hardness,
      ultrasonic_safe: c.ultrasonic_safe,
      steam_clean_safe: c.steam_clean_safe,
      prong_inspection_interval_months: c.inspection_interval_months,
      care_notes: c.care_notes,
      requires_rhodium_replating: d.metal === "white",
      rhodium_replating_interval_months: d.metal === "white" ? 18 : null,
    },
  };
}

export function addBusinessDays(start: string, days: number): string {
  const date = new Date(start + "T00:00:00Z");
  let added = 0;
  while (added < days) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) added++;
  }
  return date.toISOString().slice(0, 10);
}

export function localProduction(d: Design): Production {
  const v = localValuation(d);
  const businessDays = v.lead_time_weeks * 5;
  const dispatchDate = addBusinessDays(today(), businessDays);
  return {
    reference: null, pieceType: d.piece, metalId: d.metal, dispatchDate,
    businessDays, leadTimeWeeks: v.lead_time_weeks, neededBy: d.neededBy || null,
    meetsNeededBy: d.neededBy ? dispatchDate <= d.neededBy : null, stages: [],
  };
}

export const money = (n: number) => new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2,
}).format(n);
export const label = (s: string) => s.replaceAll("_", " ").replace(/^./, c => c.toUpperCase());
export function dateLabel(s: string): string {
  const date = new Date(s.length === 10 ? s + "T00:00:00Z" : s);
  return Number.isNaN(date.getTime()) ? s : date.toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric",
    timeZone: s.length === 10 ? "UTC" : "America/Port_of_Spain",
  });
}
