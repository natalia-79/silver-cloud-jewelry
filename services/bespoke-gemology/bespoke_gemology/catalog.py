"""Reference gemological, metallurgical, and setting profiles for Silver Cloud Jewelry."""

from __future__ import annotations

from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class GemstoneProfile:
    id: str
    display_name: str
    mineral_species: str
    mohs_hardness: float
    refractive_index: str
    base_per_carat_usd: float
    ultrasonic_safe: bool
    steam_clean_safe: bool
    inspection_interval_months: int
    care_notes: str
    origin_multipliers: dict[str, float]
    treatment_multipliers: dict[str, float]

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass(frozen=True)
class MetalProfile:
    id: str
    display_name: str
    hallmark_code: str
    fineness_per_mille: int
    rate_per_gram_usd: float
    fabrication_multiplier: float
    requires_rhodium_replating: bool
    replating_interval_months: int | None

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass(frozen=True)
class SettingProfile:
    id: str
    display_name: str
    labor_fee_usd: float
    prong_inspection_bonus_months: int
    insurance_risk_factor: float

    def to_dict(self) -> dict:
        return asdict(self)


GEMSTONE_PROFILES: dict[str, GemstoneProfile] = {
    "diamond": GemstoneProfile(
        id="diamond",
        display_name="White Diamond",
        mineral_species="Carbon (Isometric)",
        mohs_hardness=10.0,
        refractive_index="2.417",
        base_per_carat_usd=2250.0,
        ultrasonic_safe=True,
        steam_clean_safe=True,
        inspection_interval_months=12,
        care_notes="Safe for ultrasonic and steam cleaning unless fracture-filled; inspect prongs annually.",
        origin_multipliers={
            "botswana": 1.04,
            "canada": 1.06,
            "namibia": 1.03,
            "lab_grown": 0.42,
            "atelier_select": 1.00,
        },
        treatment_multipliers={
            "untreated": 1.00,
            "hpht": 0.86,
            "laser_drilled": 0.72,
        },
    ),
    "sapphire": GemstoneProfile(
        id="sapphire",
        display_name="Ceylon Sapphire",
        mineral_species="Corundum (Al2O3)",
        mohs_hardness=9.0,
        refractive_index="1.762-1.770",
        base_per_carat_usd=1450.0,
        ultrasonic_safe=True,
        steam_clean_safe=True,
        inspection_interval_months=12,
        care_notes="Durable for daily wear; avoid ultrasonic cleaning if heavily included or lattice-diffused.",
        origin_multipliers={
            "kashmir": 1.85,
            "ceylon": 1.18,
            "madagascar": 1.05,
            "montana": 1.02,
            "atelier_select": 1.00,
        },
        treatment_multipliers={
            "unheated": 1.32,
            "heat_treated": 1.00,
            "diffused": 0.65,
        },
    ),
    "emerald": GemstoneProfile(
        id="emerald",
        display_name="Emerald",
        mineral_species="Beryl (Be3Al2Si6O18)",
        mohs_hardness=7.5,
        refractive_index="1.577-1.583",
        base_per_carat_usd=1680.0,
        ultrasonic_safe=False,
        steam_clean_safe=False,
        inspection_interval_months=6,
        care_notes="Never use ultrasonic or steam cleaners; clean gently with lukewarm water and mild soap to preserve cedarwood oil clarity.",
        origin_multipliers={
            "muzo_colombia": 1.55,
            "chivor_colombia": 1.40,
            "zambia": 1.12,
            "brazil": 0.96,
            "atelier_select": 1.00,
        },
        treatment_multipliers={
            "no_oil": 1.48,
            "minor_oil": 1.15,
            "moderate_oil": 0.92,
            "resin_filled": 0.68,
        },
    ),
    "moonstone": GemstoneProfile(
        id="moonstone",
        display_name="Moonstone",
        mineral_species="Orthoclase Feldspar",
        mohs_hardness=6.0,
        refractive_index="1.518-1.526",
        base_per_carat_usd=380.0,
        ultrasonic_safe=False,
        steam_clean_safe=False,
        inspection_interval_months=6,
        care_notes="Sensitive to thermal shock and sharp impacts due to two-directional cleavage; clean with soft damp cloth only.",
        origin_multipliers={
            "sri_lanka": 1.24,
            "india": 1.00,
            "madagascar": 1.08,
            "atelier_select": 1.00,
        },
        treatment_multipliers={
            "untreated": 1.00,
            "stabilized": 0.85,
        },
    ),
    "pearl": GemstoneProfile(
        id="pearl",
        display_name="Akoya Pearl",
        mineral_species="Organic Nacre (CaCO3)",
        mohs_hardness=3.5,
        refractive_index="1.530-1.685",
        base_per_carat_usd=460.0,
        ultrasonic_safe=False,
        steam_clean_safe=False,
        inspection_interval_months=6,
        care_notes="Apply perfume and cosmetics before wearing; wipe with a dry chamois after each wear and restring silk strands annually.",
        origin_multipliers={
            "ehime_japan": 1.30,
            "south_sea": 1.45,
            "tahiti": 1.28,
            "atelier_select": 1.00,
        },
        treatment_multipliers={
            "untreated": 1.18,
            "bleached_polished": 1.00,
            "dyed": 0.78,
        },
    ),
}

METAL_PROFILES: dict[str, MetalProfile] = {
    "platinum": MetalProfile(
        id="platinum",
        display_name="950 Platinum",
        hallmark_code="PT950",
        fineness_per_mille=950,
        rate_per_gram_usd=92.0,
        fabrication_multiplier=1.35,
        requires_rhodium_replating=False,
        replating_interval_months=None,
    ),
    "champagne": MetalProfile(
        id="champagne",
        display_name="18k Champagne Gold",
        hallmark_code="AU750C",
        fineness_per_mille=750,
        rate_per_gram_usd=78.0,
        fabrication_multiplier=1.20,
        requires_rhodium_replating=False,
        replating_interval_months=None,
    ),
    "white": MetalProfile(
        id="white",
        display_name="18k White Gold",
        hallmark_code="AU750W",
        fineness_per_mille=750,
        rate_per_gram_usd=74.0,
        fabrication_multiplier=1.22,
        requires_rhodium_replating=True,
        replating_interval_months=18,
    ),
    "sterling": MetalProfile(
        id="sterling",
        display_name="Brushed Sterling",
        hallmark_code="AG925",
        fineness_per_mille=925,
        rate_per_gram_usd=14.0,
        fabrication_multiplier=1.10,
        requires_rhodium_replating=False,
        replating_interval_months=None,
    ),
}

SETTING_PROFILES: dict[str, SettingProfile] = {
    "solitaire": SettingProfile(
        id="solitaire",
        display_name="Cathedral Solitaire",
        labor_fee_usd=420.0,
        prong_inspection_bonus_months=0,
        insurance_risk_factor=1.00,
    ),
    "halo": SettingProfile(
        id="halo",
        display_name="Micro-Pavé Halo",
        labor_fee_usd=780.0,
        prong_inspection_bonus_months=-3,
        insurance_risk_factor=1.08,
    ),
    "trilogy": SettingProfile(
        id="trilogy",
        display_name="Three-Stone Trilogy",
        labor_fee_usd=690.0,
        prong_inspection_bonus_months=-2,
        insurance_risk_factor=1.05,
    ),
    "bezel": SettingProfile(
        id="bezel",
        display_name="Flush Architectural Bezel",
        labor_fee_usd=540.0,
        prong_inspection_bonus_months=6,
        insurance_risk_factor=0.92,
    ),
    "high_jewelry": SettingProfile(
        id="high_jewelry",
        display_name="Articulated High-Jewelry Mount",
        labor_fee_usd=1650.0,
        prong_inspection_bonus_months=-3,
        insurance_risk_factor=1.14,
    ),
}

CLARITY_MULTIPLIERS: dict[str, float] = {
    "FL": 1.45,
    "IF": 1.34,
    "VVS1": 1.24,
    "VVS2": 1.16,
    "VS1": 1.08,
    "VS2": 1.00,
    "SI1": 0.88,
    "ATELIER_SELECT": 1.05,
}

COLOR_MULTIPLIERS: dict[str, float] = {
    "D": 1.30,
    "E": 1.22,
    "F": 1.15,
    "G": 1.07,
    "H": 1.00,
    "I": 0.92,
    "J": 0.84,
    "VIVID": 1.28,
    "ROYAL": 1.22,
    "PASTEL": 1.04,
}

CUT_MULTIPLIERS: dict[str, float] = {
    "IDEAL": 1.18,
    "EXCELLENT": 1.10,
    "VERY_GOOD": 1.00,
    "GOOD": 0.90,
    "CABOCHON": 1.02,
}

CERTIFICATION_MULTIPLIERS: dict[str, float] = {
    "GIA": 1.08,
    "SSEF": 1.12,
    "GUBELIN": 1.14,
    "AGS": 1.05,
    "IGI": 0.96,
    "ATELIER": 1.00,
}

TERRITORY_INSURANCE_RATES: dict[str, float] = {
    "us_northeast": 0.0175,
    "us_general": 0.0145,
    "uk_london": 0.0160,
    "eu_zurich": 0.0130,
    "caribbean_insured": 0.0155,
    "global_vault": 0.0110,
}
