"""Gemological valuation, insurance replacement appraisal, and care schedule calculations."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass

from .catalog import (
    CERTIFICATION_MULTIPLIERS,
    CLARITY_MULTIPLIERS,
    COLOR_MULTIPLIERS,
    CUT_MULTIPLIERS,
    GEMSTONE_PROFILES,
    METAL_PROFILES,
    SETTING_PROFILES,
    TERRITORY_INSURANCE_RATES,
)


@dataclass(frozen=True)
class AppraisalRequest:
    piece_name: str
    gemstone_id: str
    metal_id: str
    carat_weight: float
    metal_weight_grams: float
    clarity_grade: str = "VVS1"
    color_grade: str = "F"
    cut_grade: str = "EXCELLENT"
    origin: str = "atelier_select"
    treatment: str | None = None
    setting_style: str = "solitaire"
    certification_lab: str = "GIA"
    territory: str = "us_general"
    accent_carat_weight: float = 0.0
    piece_id: str | None = None
    client_ref: str | None = None


def _carat_step_multiplier(carat_weight: float) -> float:
    """Apply Rapaport-style non-linear per-carat rarity tiers."""
    if carat_weight < 0.50:
        return 0.85
    if carat_weight < 1.00:
        return 1.00
    if carat_weight < 1.50:
        return 1.28
    if carat_weight < 2.00:
        return 1.52
    if carat_weight < 3.00:
        return 1.85
    if carat_weight < 5.00:
        return 2.30
    return 2.85


def _round_usd(value: float) -> float:
    return round(float(value), 2)


def validate_request(req: AppraisalRequest) -> tuple[str, str]:
    """Validate appraisal inputs and return resolved (origin, treatment)."""
    if not req.piece_name or len(req.piece_name.strip()) < 2:
        raise ValueError("piece_name must be at least 2 characters")
    if req.gemstone_id not in GEMSTONE_PROFILES:
        raise ValueError(f"unsupported gemstone_id '{req.gemstone_id}'; valid: {sorted(GEMSTONE_PROFILES)}")
    if req.metal_id not in METAL_PROFILES:
        raise ValueError(f"unsupported metal_id '{req.metal_id}'; valid: {sorted(METAL_PROFILES)}")
    if req.setting_style not in SETTING_PROFILES:
        raise ValueError(f"unsupported setting_style '{req.setting_style}'; valid: {sorted(SETTING_PROFILES)}")
    if not (0.10 <= req.carat_weight <= 50.00):
        raise ValueError("carat_weight must be between 0.10 and 50.00")
    if not (0.50 <= req.metal_weight_grams <= 500.00):
        raise ValueError("metal_weight_grams must be between 0.50 and 500.00")
    if not (0.0 <= req.accent_carat_weight <= 25.00):
        raise ValueError("accent_carat_weight must be between 0.0 and 25.0")

    clarity = req.clarity_grade.upper()
    color = req.color_grade.upper()
    cut = req.cut_grade.upper()
    lab = req.certification_lab.upper()

    if clarity not in CLARITY_MULTIPLIERS:
        raise ValueError(f"unsupported clarity_grade '{req.clarity_grade}'; valid: {sorted(CLARITY_MULTIPLIERS)}")
    if color not in COLOR_MULTIPLIERS:
        raise ValueError(f"unsupported color_grade '{req.color_grade}'; valid: {sorted(COLOR_MULTIPLIERS)}")
    if cut not in CUT_MULTIPLIERS:
        raise ValueError(f"unsupported cut_grade '{req.cut_grade}'; valid: {sorted(CUT_MULTIPLIERS)}")
    if lab not in CERTIFICATION_MULTIPLIERS:
        raise ValueError(f"unsupported certification_lab '{req.certification_lab}'; valid: {sorted(CERTIFICATION_MULTIPLIERS)}")
    if req.territory not in TERRITORY_INSURANCE_RATES:
        raise ValueError(f"unsupported territory '{req.territory}'; valid: {sorted(TERRITORY_INSURANCE_RATES)}")

    stone = GEMSTONE_PROFILES[req.gemstone_id]
    origin = req.origin.lower()
    if origin not in stone.origin_multipliers:
        raise ValueError(
            f"unsupported origin '{req.origin}' for {req.gemstone_id}; valid: {sorted(stone.origin_multipliers)}"
        )

    default_treatment = next(iter(stone.treatment_multipliers.keys()))
    treatment = (req.treatment or default_treatment).lower()
    if treatment not in stone.treatment_multipliers:
        raise ValueError(
            f"unsupported treatment '{treatment}' for {req.gemstone_id}; valid: {sorted(stone.treatment_multipliers)}"
        )
    return origin, treatment


def compute_fingerprint(payload: dict) -> str:
    """Compute a deterministic SHA-256 certificate fingerprint over canonical valuation fields."""
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()


def evaluate_piece(req: AppraisalRequest) -> dict:
    """Calculate itemized gemological valuation, insurance appraisal, and care schedule."""
    origin, treatment = validate_request(req)
    stone = GEMSTONE_PROFILES[req.gemstone_id]
    metal = METAL_PROFILES[req.metal_id]
    setting = SETTING_PROFILES[req.setting_style]

    clarity = req.clarity_grade.upper()
    color = req.color_grade.upper()
    cut = req.cut_grade.upper()
    lab = req.certification_lab.upper()

    step_mult = _carat_step_multiplier(req.carat_weight)
    origin_mult = stone.origin_multipliers[origin]
    treatment_mult = stone.treatment_multipliers[treatment]
    clarity_mult = CLARITY_MULTIPLIERS[clarity]
    color_mult = COLOR_MULTIPLIERS[color]
    cut_mult = CUT_MULTIPLIERS[cut]
    lab_mult = CERTIFICATION_MULTIPLIERS[lab]

    effective_per_carat = (
        stone.base_per_carat_usd
        * step_mult
        * origin_mult
        * treatment_mult
        * clarity_mult
        * color_mult
        * cut_mult
        * lab_mult
    )
    center_stone_value = _round_usd(effective_per_carat * req.carat_weight)
    accent_stones_value = _round_usd(req.accent_carat_weight * 980.0)
    metal_melt_value = _round_usd(req.metal_weight_grams * metal.rate_per_gram_usd)
    metal_fabricated_value = _round_usd(metal_melt_value * metal.fabrication_multiplier)
    craftsmanship_fee = _round_usd(setting.labor_fee_usd)

    fair_market_value = _round_usd(
        center_stone_value + accent_stones_value + metal_fabricated_value + craftsmanship_fee
    )
    # Retail replacement appraisal includes 18% bespoke atelier replacement margin & hallmarking buffer
    retail_replacement_value = _round_usd(fair_market_value * 1.18)

    base_rate = TERRITORY_INSURANCE_RATES[req.territory]
    annual_insurance_estimate = _round_usd(
        retail_replacement_value * base_rate * setting.insurance_risk_factor
    )
    sovereign_vault_recommended = retail_replacement_value >= 15000.0

    inspection_months = max(3, stone.inspection_interval_months + setting.prong_inspection_bonus_months)
    care_advisory = {
        "mohs_hardness": stone.mohs_hardness,
        "refractive_index": stone.refractive_index,
        "ultrasonic_safe": stone.ultrasonic_safe,
        "steam_clean_safe": stone.steam_clean_safe,
        "prong_inspection_interval_months": inspection_months,
        "requires_rhodium_replating": metal.requires_rhodium_replating,
        "rhodium_replating_interval_months": metal.replating_interval_months,
        "care_notes": stone.care_notes,
    }

    valuation_breakdown = {
        "effective_per_carat_usd": _round_usd(effective_per_carat),
        "carat_step_multiplier": step_mult,
        "center_stone_usd": center_stone_value,
        "accent_stones_usd": accent_stones_value,
        "metal_melt_usd": metal_melt_value,
        "metal_fabricated_usd": metal_fabricated_value,
        "setting_craftsmanship_usd": craftsmanship_fee,
        "fair_market_value_usd": fair_market_value,
        "retail_replacement_value_usd": retail_replacement_value,
        "annual_insurance_estimate_usd": annual_insurance_estimate,
        "sovereign_vault_recommended": sovereign_vault_recommended,
    }

    spec = {
        "piece_name": req.piece_name.strip(),
        "piece_id": req.piece_id,
        "client_ref": req.client_ref,
        "gemstone_id": stone.id,
        "gemstone_name": stone.display_name,
        "metal_id": metal.id,
        "metal_name": metal.display_name,
        "hallmark_code": metal.hallmark_code,
        "carat_weight": round(req.carat_weight, 2),
        "accent_carat_weight": round(req.accent_carat_weight, 2),
        "metal_weight_grams": round(req.metal_weight_grams, 2),
        "clarity_grade": clarity,
        "color_grade": color,
        "cut_grade": cut,
        "origin": origin,
        "treatment": treatment,
        "setting_style": setting.id,
        "certification_lab": lab,
        "territory": req.territory,
    }

    fingerprint = compute_fingerprint(
        {
            "spec": spec,
            "retail_replacement_value_usd": retail_replacement_value,
            "fair_market_value_usd": fair_market_value,
        }
    )

    return {
        "specification": spec,
        "valuation": valuation_breakdown,
        "care_advisory": care_advisory,
        "fingerprint_sha256": fingerprint,
    }
