-- Silver Cloud Jewelry — Bespoke Gemology, Carat Valuation & Insurance Appraisal Schema
-- Migration: 004_bespoke_gemology.sql

BEGIN;

CREATE TABLE IF NOT EXISTS gemstone_optical_profiles (
    gemstone_id VARCHAR(32) PRIMARY KEY REFERENCES gemstones(id) ON DELETE CASCADE,
    mineral_species VARCHAR(120) NOT NULL,
    mohs_hardness NUMERIC(3, 1) NOT NULL CHECK (mohs_hardness >= 1.0 AND mohs_hardness <= 10.0),
    refractive_index VARCHAR(32) NOT NULL,
    ultrasonic_safe BOOLEAN NOT NULL,
    steam_clean_safe BOOLEAN NOT NULL,
    inspection_interval_months SMALLINT NOT NULL CHECK (inspection_interval_months >= 3 AND inspection_interval_months <= 24),
    care_notes TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS insurance_appraisals (
    appraisal_id VARCHAR(24) PRIMARY KEY CHECK (appraisal_id ~ '^SC-APP-[0-9]{4}-[0-9]{4}$'),
    piece_id VARCHAR(64) REFERENCES catalog_pieces(id),
    piece_name VARCHAR(120) NOT NULL,
    client_ref VARCHAR(32),
    gemstone_id VARCHAR(32) NOT NULL REFERENCES gemstones(id),
    metal_id VARCHAR(32) NOT NULL REFERENCES metals(id),
    carat_weight NUMERIC(5, 2) NOT NULL CHECK (carat_weight >= 0.10 AND carat_weight <= 50.00),
    accent_carat_weight NUMERIC(5, 2) NOT NULL DEFAULT 0.00 CHECK (accent_carat_weight >= 0.00 AND accent_carat_weight <= 25.00),
    metal_weight_grams NUMERIC(6, 2) NOT NULL CHECK (metal_weight_grams >= 0.50 AND metal_weight_grams <= 500.00),
    clarity_grade VARCHAR(24) NOT NULL CHECK (clarity_grade IN ('FL', 'IF', 'VVS1', 'VVS2', 'VS1', 'VS2', 'SI1', 'ATELIER_SELECT')),
    color_grade VARCHAR(16) NOT NULL CHECK (color_grade IN ('D', 'E', 'F', 'G', 'H', 'I', 'J', 'VIVID', 'ROYAL', 'PASTEL')),
    cut_grade VARCHAR(16) NOT NULL CHECK (cut_grade IN ('IDEAL', 'EXCELLENT', 'VERY_GOOD', 'GOOD', 'CABOCHON')),
    origin_region VARCHAR(48) NOT NULL,
    treatment_status VARCHAR(32) NOT NULL,
    setting_style VARCHAR(24) NOT NULL CHECK (setting_style IN ('solitaire', 'halo', 'trilogy', 'bezel', 'high_jewelry')),
    certification_lab VARCHAR(16) NOT NULL CHECK (certification_lab IN ('GIA', 'SSEF', 'GUBELIN', 'AGS', 'IGI', 'ATELIER')),
    territory VARCHAR(32) NOT NULL,
    fair_market_value_usd NUMERIC(12, 2) NOT NULL CHECK (fair_market_value_usd > 0),
    retail_replacement_value_usd NUMERIC(12, 2) NOT NULL CHECK (retail_replacement_value_usd >= fair_market_value_usd),
    annual_insurance_estimate_usd NUMERIC(10, 2) NOT NULL CHECK (annual_insurance_estimate_usd > 0),
    ultrasonic_safe BOOLEAN NOT NULL,
    sovereign_vault_recommended BOOLEAN NOT NULL DEFAULT FALSE,
    fingerprint_sha256 CHAR(64) NOT NULL UNIQUE CHECK (fingerprint_sha256 ~ '^[0-9a-f]{64}$'),
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS appraisal_care_schedules (
    id BIGSERIAL PRIMARY KEY,
    appraisal_id VARCHAR(24) NOT NULL REFERENCES insurance_appraisals(appraisal_id) ON DELETE CASCADE,
    prong_inspection_interval_months SMALLINT NOT NULL CHECK (prong_inspection_interval_months >= 3),
    requires_rhodium_replating BOOLEAN NOT NULL DEFAULT FALSE,
    rhodium_replating_interval_months SMALLINT,
    next_inspection_due DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (appraisal_id)
);

CREATE INDEX IF NOT EXISTS idx_insurance_appraisals_gemstone ON insurance_appraisals(gemstone_id);
CREATE INDEX IF NOT EXISTS idx_insurance_appraisals_client ON insurance_appraisals(client_ref);
CREATE INDEX IF NOT EXISTS idx_insurance_appraisals_vault ON insurance_appraisals(sovereign_vault_recommended, retail_replacement_value_usd DESC);

CREATE OR REPLACE VIEW v_vault_appraisal_summary AS
SELECT
    gemstone_id,
    COUNT(*) AS piece_count,
    ROUND(SUM(fair_market_value_usd), 2) AS total_fair_market_usd,
    ROUND(SUM(retail_replacement_value_usd), 2) AS total_replacement_usd,
    ROUND(SUM(annual_insurance_estimate_usd), 2) AS total_annual_premium_usd,
    SUM(CASE WHEN NOT ultrasonic_safe THEN 1 ELSE 0 END) AS ultrasonic_restricted_count
FROM insurance_appraisals
GROUP BY gemstone_id;

COMMIT;
