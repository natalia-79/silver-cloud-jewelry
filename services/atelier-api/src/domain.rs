use std::fmt;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PieceType {
    Ring,
    Necklace,
    Earrings,
    Bracelet,
}

impl PieceType {
    pub fn parse(s: &str) -> Result<Self, String> {
        match s.trim().to_ascii_lowercase().as_str() {
            "ring" => Ok(Self::Ring),
            "necklace" => Ok(Self::Necklace),
            "earrings" => Ok(Self::Earrings),
            "bracelet" => Ok(Self::Bracelet),
            other => Err(format!("unsupported piece_type '{}'", other)),
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Ring => "ring",
            Self::Necklace => "necklace",
            Self::Earrings => "earrings",
            Self::Bracelet => "bracelet",
        }
    }

    pub fn base_craft_usd(&self) -> f64 {
        match self {
            Self::Ring => 2400.0,
            Self::Necklace => 3100.0,
            Self::Earrings => 2150.0,
            Self::Bracelet => 2750.0,
        }
    }

    pub fn base_metal_grams(&self) -> f64 {
        match self {
            Self::Ring => 6.4,
            Self::Necklace => 11.2,
            Self::Earrings => 4.8,
            Self::Bracelet => 16.5,
        }
    }

    pub fn base_lead_weeks(&self) -> u8 {
        match self {
            Self::Ring => 4,
            Self::Necklace => 5,
            Self::Earrings => 3,
            Self::Bracelet => 5,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Metal {
    Platinum,
    Champagne,
    White,
    Sterling,
}

impl Metal {
    pub fn parse(s: &str) -> Result<Self, String> {
        match s.trim().to_ascii_lowercase().as_str() {
            "platinum" => Ok(Self::Platinum),
            "champagne" => Ok(Self::Champagne),
            "white" => Ok(Self::White),
            "sterling" => Ok(Self::Sterling),
            other => Err(format!("unsupported metal '{}'", other)),
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Platinum => "platinum",
            Self::Champagne => "champagne",
            Self::White => "white",
            Self::Sterling => "sterling",
        }
    }

    pub fn display_name(&self) -> &'static str {
        match self {
            Self::Platinum => "950 Platinum",
            Self::Champagne => "18k Champagne Gold",
            Self::White => "18k White Gold",
            Self::Sterling => "Brushed Sterling",
        }
    }

    pub fn hallmark_code(&self) -> &'static str {
        match self {
            Self::Platinum => "PT950",
            Self::Champagne => "AU750C",
            Self::White => "AU750W",
            Self::Sterling => "AG925",
        }
    }

    /// Price adjustment relative to 950 Platinum baseline, aligned with storefront data.
    pub fn storefront_delta_usd(&self) -> f64 {
        match self {
            Self::Platinum => 0.0,
            Self::Champagne => -150.0,
            Self::White => -300.0,
            Self::Sterling => -900.0,
        }
    }

    /// Spot-adjusted metal surcharge per gram.
    pub fn rate_per_gram_usd(&self) -> f64 {
        match self {
            Self::Platinum => 92.0,
            Self::Champagne => 78.0,
            Self::White => 74.0,
            Self::Sterling => 14.0,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Gemstone {
    Diamond,
    Moonstone,
    Sapphire,
    Pearl,
    Emerald,
}

impl Gemstone {
    pub fn parse(s: &str) -> Result<Self, String> {
        match s.trim().to_ascii_lowercase().as_str() {
            "diamond" => Ok(Self::Diamond),
            "moonstone" => Ok(Self::Moonstone),
            "sapphire" => Ok(Self::Sapphire),
            "pearl" => Ok(Self::Pearl),
            "emerald" => Ok(Self::Emerald),
            other => Err(format!("unsupported gemstone '{}'", other)),
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Diamond => "diamond",
            Self::Moonstone => "moonstone",
            Self::Sapphire => "sapphire",
            Self::Pearl => "pearl",
            Self::Emerald => "emerald",
        }
    }

    pub fn display_name(&self) -> &'static str {
        match self {
            Self::Diamond => "White Diamond",
            Self::Moonstone => "Moonstone",
            Self::Sapphire => "Ceylon Sapphire",
            Self::Pearl => "Akoya Pearl",
            Self::Emerald => "Emerald",
        }
    }

    pub fn base_per_carat_usd(&self) -> f64 {
        match self {
            Self::Diamond => 2250.0,
            Self::Sapphire => 1450.0,
            Self::Emerald => 1680.0,
            Self::Moonstone => 380.0,
            Self::Pearl => 460.0,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClarityGrade {
    Flawless,
    Vvs1,
    Vs1,
    AtelierSelect,
}

impl ClarityGrade {
    pub fn parse(s: &str) -> Result<Self, String> {
        match s.trim().to_ascii_uppercase().as_str() {
            "FL" | "FLAWLESS" => Ok(Self::Flawless),
            "VVS1" => Ok(Self::Vvs1),
            "VS1" => Ok(Self::Vs1),
            "ATELIER" | "ATELIER_SELECT" => Ok(Self::AtelierSelect),
            other => Err(format!("unsupported clarity '{}'", other)),
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Flawless => "FL",
            Self::Vvs1 => "VVS1",
            Self::Vs1 => "VS1",
            Self::AtelierSelect => "ATELIER_SELECT",
        }
    }

    pub fn multiplier(&self) -> f64 {
        match self {
            Self::Flawless => 1.38,
            Self::Vvs1 => 1.18,
            Self::Vs1 => 1.0,
            Self::AtelierSelect => 1.08,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DeliveryTier {
    StandardArmored,
    PriorityVault,
    WhiteGloveCourier,
}

impl DeliveryTier {
    pub fn parse(s: &str) -> Result<Self, String> {
        match s.trim().to_ascii_lowercase().as_str() {
            "standard" | "standard_armored" => Ok(Self::StandardArmored),
            "priority" | "priority_vault" => Ok(Self::PriorityVault),
            "white_glove" | "white_glove_courier" => Ok(Self::WhiteGloveCourier),
            other => Err(format!("unsupported delivery_tier '{}'", other)),
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Self::StandardArmored => "standard_armored",
            Self::PriorityVault => "priority_vault",
            Self::WhiteGloveCourier => "white_glove_courier",
        }
    }

    pub fn fee_usd(&self) -> f64 {
        match self {
            Self::StandardArmored => 0.0,
            Self::PriorityVault => 185.0,
            Self::WhiteGloveCourier => 420.0,
        }
    }

    pub fn lead_week_reduction(&self) -> u8 {
        match self {
            Self::StandardArmored => 0,
            Self::PriorityVault => 1,
            Self::WhiteGloveCourier => 2,
        }
    }
}

#[derive(Debug, Clone)]
pub struct ValuationRequest {
    pub piece_type: PieceType,
    pub metal: Metal,
    pub gemstone: Gemstone,
    pub carat_weight: f64,
    pub clarity: ClarityGrade,
    pub pave_halo: bool,
    pub engraving: Option<String>,
    pub delivery_tier: DeliveryTier,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ValuationBreakdown {
    pub base_craft_usd: u64,
    pub metal_value_usd: u64,
    pub gemstone_value_usd: u64,
    pub pave_halo_usd: u64,
    pub engraving_usd: u64,
    pub certification_usd: u64,
    pub insured_delivery_usd: u64,
    pub total_usd: u64,
    pub estimated_weight_grams: f64,
    pub lead_time_weeks: u8,
    pub hallmark_preview: String,
    pub currency: &'static str,
}

impl fmt::Display for ValuationBreakdown {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "{} {} (lead {}w, hallmark {})",
            self.currency, self.total_usd, self.lead_time_weeks, self.hallmark_preview
        )
    }
}

pub fn calculate_valuation(req: &ValuationRequest) -> Result<ValuationBreakdown, String> {
    if !req.carat_weight.is_finite() || req.carat_weight < 0.25 || req.carat_weight > 12.0 {
        return Err("carat_weight must be between 0.25 and 12.00 ct".to_string());
    }

    let cleaned_engraving = req
        .engraving
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    if let Some(text) = cleaned_engraving {
        if text.chars().count() > 24 {
            return Err("engraving must be 24 characters or fewer".to_string());
        }
    }

    let base_craft = req.piece_type.base_craft_usd();
    let metal_grams = (req.piece_type.base_metal_grams() + (req.carat_weight * 0.45)
        + if req.pave_halo { 1.1 } else { 0.0 })
        * 10.0;
    let estimated_weight_grams = metal_grams.round() / 10.0;

    let raw_metal_value = (estimated_weight_grams * req.metal.rate_per_gram_usd()
        + req.metal.storefront_delta_usd())
    .max(120.0);

    // Non-linear carat premium reflects rarity of larger single stones.
    let rarity_curve = req.carat_weight.powf(1.28);
    let raw_gem_value =
        rarity_curve * req.gemstone.base_per_carat_usd() * req.clarity.multiplier();

    let pave_halo_usd: u64 = if req.pave_halo { 890 } else { 0 };
    let engraving_usd: u64 = if cleaned_engraving.is_some() { 140 } else { 0 };
    let certification_usd: u64 = if req.carat_weight >= 1.0 { 160 } else { 95 };
    let insured_delivery_usd = req.delivery_tier.fee_usd().round() as u64;

    let base_craft_usd = base_craft.round() as u64;
    let metal_value_usd = raw_metal_value.round() as u64;
    let gemstone_value_usd = raw_gem_value.round() as u64;

    let total_usd = base_craft_usd
        + metal_value_usd
        + gemstone_value_usd
        + pave_halo_usd
        + engraving_usd
        + certification_usd
        + insured_delivery_usd;

    let extra_weeks: u8 = u8::from(req.pave_halo) + u8::from(req.carat_weight >= 3.0);
    let raw_weeks = req.piece_type.base_lead_weeks() + extra_weeks;
    let lead_time_weeks = raw_weeks
        .saturating_sub(req.delivery_tier.lead_week_reduction())
        .max(2);

    let hallmark_preview = format!(
        "SC-{}-{}-{:03}",
        req.metal.hallmark_code(),
        req.clarity.as_str(),
        (req.carat_weight * 100.0).round() as u32
    );

    Ok(ValuationBreakdown {
        base_craft_usd,
        metal_value_usd,
        gemstone_value_usd,
        pave_halo_usd,
        engraving_usd,
        certification_usd,
        insured_delivery_usd,
        total_usd,
        estimated_weight_grams,
        lead_time_weeks,
        hallmark_preview,
        currency: "USD",
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_bespoke_platinum_diamond_ring_valuation() {
        let req = ValuationRequest {
            piece_type: PieceType::Ring,
            metal: Metal::Platinum,
            gemstone: Gemstone::Diamond,
            carat_weight: 2.1,
            clarity: ClarityGrade::Vvs1,
            pave_halo: true,
            engraving: Some("Luna 2026".to_string()),
            delivery_tier: DeliveryTier::StandardArmored,
        };

        let result = calculate_valuation(&req).expect("valid valuation request");
        assert!(result.total_usd > 9000);
        assert_eq!(result.pave_halo_usd, 890);
        assert_eq!(result.engraving_usd, 140);
        assert_eq!(result.certification_usd, 160);
        assert_eq!(result.hallmark_preview, "SC-PT950-VVS1-210");
        assert_eq!(result.lead_time_weeks, 5);
    }

    #[test]
    fn rejects_out_of_range_carat_and_long_engraving() {
        let bad_carat = ValuationRequest {
            piece_type: PieceType::Ring,
            metal: Metal::Sterling,
            gemstone: Gemstone::Moonstone,
            carat_weight: 0.10,
            clarity: ClarityGrade::Vs1,
            pave_halo: false,
            engraving: None,
            delivery_tier: DeliveryTier::StandardArmored,
        };
        assert!(calculate_valuation(&bad_carat).is_err());

        let bad_engraving = ValuationRequest {
            carat_weight: 1.5,
            engraving: Some("This inscription is far too long for a band".to_string()),
            ..bad_carat
        };
        assert!(calculate_valuation(&bad_engraving).is_err());
    }

    #[test]
    fn priority_delivery_reduces_lead_time_with_floor() {
        let req = ValuationRequest {
            piece_type: PieceType::Earrings,
            metal: Metal::White,
            gemstone: Gemstone::Pearl,
            carat_weight: 0.9,
            clarity: ClarityGrade::AtelierSelect,
            pave_halo: false,
            engraving: None,
            delivery_tier: DeliveryTier::WhiteGloveCourier,
        };
        let result = calculate_valuation(&req).expect("valid request");
        assert_eq!(result.lead_time_weeks, 2);
        assert_eq!(result.insured_delivery_usd, 420);
        assert_eq!(result.certification_usd, 95);
    }
}
