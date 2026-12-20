-- Silver Cloud Jewelry — Atelier Valuation & Commission PostgreSQL Schema
-- Migration: 001_atelier_schema.sql

BEGIN;

CREATE TABLE IF NOT EXISTS metals (
    id VARCHAR(32) PRIMARY KEY,
    display_name VARCHAR(80) NOT NULL,
    hallmark_code VARCHAR(16) NOT NULL UNIQUE,
    rate_per_gram_usd NUMERIC(10, 2) NOT NULL CHECK (rate_per_gram_usd > 0),
    storefront_delta_usd NUMERIC(10, 2) NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS gemstones (
    id VARCHAR(32) PRIMARY KEY,
    display_name VARCHAR(80) NOT NULL,
    base_per_carat_usd NUMERIC(10, 2) NOT NULL CHECK (base_per_carat_usd > 0),
    color_hex CHAR(7) NOT NULL CHECK (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS catalog_pieces (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    category VARCHAR(32) NOT NULL CHECK (category IN ('rings', 'necklaces', 'earrings', 'bracelets', 'high-jewelry')),
    piece_type VARCHAR(32) NOT NULL CHECK (piece_type IN ('ring', 'necklace', 'earrings', 'bracelet')),
    metal_id VARCHAR(32) NOT NULL REFERENCES metals(id),
    gemstone_id VARCHAR(32) NOT NULL REFERENCES gemstones(id),
    price_usd INTEGER NOT NULL CHECK (price_usd > 0),
    badge VARCHAR(48) NOT NULL,
    weight_grams NUMERIC(6, 2) NOT NULL CHECK (weight_grams > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bespoke_commissions (
    id BIGSERIAL PRIMARY KEY,
    reference VARCHAR(24) NOT NULL UNIQUE,
    client_name VARCHAR(120) NOT NULL,
    client_email VARCHAR(160) NOT NULL,
    piece_type VARCHAR(32) NOT NULL CHECK (piece_type IN ('ring', 'necklace', 'earrings', 'bracelet')),
    metal_id VARCHAR(32) NOT NULL REFERENCES metals(id),
    gemstone_id VARCHAR(32) NOT NULL REFERENCES gemstones(id),
    carat_weight NUMERIC(4, 2) NOT NULL CHECK (carat_weight >= 0.25 AND carat_weight <= 12.00),
    clarity_grade VARCHAR(24) NOT NULL CHECK (clarity_grade IN ('FL', 'VVS1', 'VS1', 'ATELIER_SELECT')),
    pave_halo BOOLEAN NOT NULL DEFAULT FALSE,
    engraving VARCHAR(24),
    delivery_tier VARCHAR(32) NOT NULL CHECK (delivery_tier IN ('standard_armored', 'priority_vault', 'white_glove_courier')),
    estimated_weight_grams NUMERIC(6, 2) NOT NULL CHECK (estimated_weight_grams > 0),
    lead_time_weeks SMALLINT NOT NULL CHECK (lead_time_weeks >= 2),
    total_usd INTEGER NOT NULL CHECK (total_usd > 0),
    status VARCHAR(32) NOT NULL DEFAULT 'quoted' CHECK (status IN ('quoted', 'deposit_paid', 'in_crafting', 'hallmarked', 'dispatched', 'cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hallmark_certificates (
    certificate_code VARCHAR(40) PRIMARY KEY,
    commission_id BIGINT NOT NULL UNIQUE REFERENCES bespoke_commissions(id) ON DELETE CASCADE,
    assay_office VARCHAR(80) NOT NULL DEFAULT 'London & Geneva Atelier Assay',
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_catalog_pieces_category ON catalog_pieces(category);
CREATE INDEX IF NOT EXISTS idx_catalog_pieces_metal_gem ON catalog_pieces(metal_id, gemstone_id);
CREATE INDEX IF NOT EXISTS idx_commissions_status_created ON bespoke_commissions(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_commissions_client_email ON bespoke_commissions(client_email);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_commissions_updated_at ON bespoke_commissions;
CREATE TRIGGER trg_commissions_updated_at
BEFORE UPDATE ON bespoke_commissions
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

COMMIT;
