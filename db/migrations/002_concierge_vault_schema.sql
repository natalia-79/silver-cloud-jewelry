-- Silver Cloud Jewelry — Concierge Salon & Armored Vault Delivery PostgreSQL Schema
-- Migration: 002_concierge_vault_schema.sql

BEGIN;

CREATE TABLE IF NOT EXISTS salons (
    id VARCHAR(64) PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    city VARCHAR(80) NOT NULL,
    timezone VARCHAR(64) NOT NULL,
    master_jeweler VARCHAR(120) NOT NULL,
    open_hour SMALLINT NOT NULL CHECK (open_hour >= 0 AND open_hour <= 23),
    close_hour SMALLINT NOT NULL CHECK (close_hour >= 1 AND close_hour <= 24),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT salons_hours_ordered CHECK (close_hour > open_hour)
);

CREATE TABLE IF NOT EXISTS salon_appointments (
    id VARCHAR(32) PRIMARY KEY,
    salon_id VARCHAR(64) NOT NULL REFERENCES salons(id),
    client_name VARCHAR(120) NOT NULL,
    client_email VARCHAR(160) NOT NULL,
    purpose VARCHAR(160) NOT NULL DEFAULT 'Private salon consultation',
    starts_at TIMESTAMPTZ NOT NULL,
    duration_minutes SMALLINT NOT NULL CHECK (duration_minutes >= 30 AND duration_minutes <= 120),
    status VARCHAR(24) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'confirmed', 'completed', 'cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vault_deliveries (
    tracking_code VARCHAR(32) PRIMARY KEY CHECK (tracking_code ~ '^SC-VLT-[0-9]{8}-[0-9]{4}$'),
    recipient_name VARCHAR(120) NOT NULL,
    destination_city VARCHAR(80) NOT NULL,
    destination_country VARCHAR(80) NOT NULL,
    valuation_usd NUMERIC(12, 2) NOT NULL CHECK (valuation_usd > 0),
    delivery_date DATE NOT NULL,
    transit_tier VARCHAR(32) NOT NULL CHECK (transit_tier IN ('standard_armored', 'sovereign_white_glove')),
    status VARCHAR(24) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'vault_packed', 'in_transit', 'delivered', 'cancelled')),
    handoff_protocol VARCHAR(80) NOT NULL,
    insurance_certificate_number VARCHAR(32) NOT NULL UNIQUE CHECK (insurance_certificate_number ~ '^SC-INS-[0-9]{4}-[0-9]{6}$'),
    insurance_coverage VARCHAR(160) NOT NULL,
    insured_value_usd NUMERIC(12, 2) NOT NULL CHECK (insured_value_usd > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT vault_deliveries_tier_matches_valuation CHECK (
        (valuation_usd >= 15000 AND transit_tier = 'sovereign_white_glove')
        OR (valuation_usd < 15000 AND transit_tier = 'standard_armored')
    )
);

CREATE INDEX IF NOT EXISTS idx_salon_appointments_salon_start ON salon_appointments(salon_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_salon_appointments_status ON salon_appointments(status);
CREATE INDEX IF NOT EXISTS idx_salon_appointments_client_email ON salon_appointments(client_email);
CREATE INDEX IF NOT EXISTS idx_vault_deliveries_status_date ON vault_deliveries(status, delivery_date);
CREATE INDEX IF NOT EXISTS idx_vault_deliveries_destination ON vault_deliveries(destination_country, destination_city);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_salons_updated_at ON salons;
CREATE TRIGGER trg_salons_updated_at
BEFORE UPDATE ON salons
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_salon_appointments_updated_at ON salon_appointments;
CREATE TRIGGER trg_salon_appointments_updated_at
BEFORE UPDATE ON salon_appointments
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_vault_deliveries_updated_at ON vault_deliveries;
CREATE TRIGGER trg_vault_deliveries_updated_at
BEFORE UPDATE ON vault_deliveries
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

COMMIT;
