-- Silver Cloud Jewelry — Provenance, Gemstone Assay & Custody Ledger Schema
-- Migration: 003_provenance_ledger.sql

BEGIN;

CREATE TABLE IF NOT EXISTS gemstone_lots (
    lot_code VARCHAR(32) PRIMARY KEY CHECK (lot_code ~ '^[A-Z]{2,4}-[0-9]{4}-[A-Z0-9]{3,8}$'),
    gemstone_id VARCHAR(32) NOT NULL REFERENCES gemstones(id),
    origin_region VARCHAR(160) NOT NULL,
    lab_report_ref VARCHAR(64) NOT NULL UNIQUE,
    clarity_grade VARCHAR(24) NOT NULL CHECK (clarity_grade IN ('FL', 'IF', 'VVS1', 'VVS2', 'VS1', 'ATELIER_SELECT')),
    carat_weight NUMERIC(5, 2) NOT NULL CHECK (carat_weight >= 0.10 AND carat_weight <= 50.00),
    ethically_certified BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS provenance_certificates (
    serial VARCHAR(24) PRIMARY KEY CHECK (serial ~ '^SC-[0-9]{4}-[0-9]{4}$'),
    piece_id VARCHAR(64) NOT NULL REFERENCES catalog_pieces(id),
    piece_name VARCHAR(120) NOT NULL,
    metal_id VARCHAR(32) NOT NULL REFERENCES metals(id),
    hallmark_code VARCHAR(16) NOT NULL,
    fineness_per_mille SMALLINT NOT NULL CHECK (fineness_per_mille IN (750, 925, 950)),
    weight_grams NUMERIC(6, 2) NOT NULL CHECK (weight_grams > 0 AND weight_grams <= 500),
    lot_code VARCHAR(32) NOT NULL REFERENCES gemstone_lots(lot_code),
    assay_office VARCHAR(120) NOT NULL,
    current_stage VARCHAR(32) NOT NULL CHECK (current_stage IN (
        'atelier_bench', 'assay_office', 'vault_sealed',
        'armored_transit', 'client_delivered', 'heirloom_transfer'
    )),
    verification_seal CHAR(64) NOT NULL CHECK (verification_seal ~ '^[0-9a-f]{64}$'),
    issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS custody_ledger_events (
    sequence_id BIGSERIAL PRIMARY KEY,
    certificate_serial VARCHAR(24) NOT NULL REFERENCES provenance_certificates(serial) ON DELETE RESTRICT,
    stage VARCHAR(32) NOT NULL CHECK (stage IN (
        'atelier_bench', 'assay_office', 'vault_sealed',
        'armored_transit', 'client_delivered', 'heirloom_transfer'
    )),
    actor VARCHAR(120) NOT NULL,
    location VARCHAR(160) NOT NULL,
    notes TEXT,
    previous_hash CHAR(64) NOT NULL CHECK (previous_hash ~ '^[0-9a-f]{64}$'),
    event_hash CHAR(64) NOT NULL UNIQUE CHECK (event_hash ~ '^[0-9a-f]{64}$'),
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_provenance_certs_metal_stage ON provenance_certificates(metal_id, current_stage);
CREATE INDEX IF NOT EXISTS idx_provenance_certs_lot ON provenance_certificates(lot_code);
CREATE INDEX IF NOT EXISTS idx_custody_events_serial_time ON custody_ledger_events(certificate_serial, recorded_at);

COMMIT;
