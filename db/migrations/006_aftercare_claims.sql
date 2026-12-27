-- Silver Cloud Jewelry — Aftercare, Repair & Warranty Claims Schema
-- Migration: 006_aftercare_claims.sql

BEGIN;

-- Pieces registered for lifetime atelier care, authenticated by their provenance certificate seal.
CREATE TABLE IF NOT EXISTS aftercare_registered_pieces (
    certificate_serial VARCHAR(24) PRIMARY KEY
        CHECK (certificate_serial ~ '^SC-[0-9]{4}-[0-9]{4}$')
        REFERENCES provenance_certificates(serial),
    piece_id VARCHAR(64) NOT NULL REFERENCES catalog_pieces(id),
    piece_type VARCHAR(16) NOT NULL CHECK (piece_type IN ('ring', 'necklace', 'earrings', 'bracelet')),
    metal_id VARCHAR(32) NOT NULL REFERENCES metals(id),
    client_ref VARCHAR(32) NOT NULL,
    purchase_date DATE NOT NULL,
    verification_seal CHAR(64) NOT NULL CHECK (verification_seal ~ '^[0-9a-f]{64}$'),
    lifetime_care BOOLEAN NOT NULL DEFAULT TRUE,
    complimentary_resize_used BOOLEAN NOT NULL DEFAULT FALSE,
    last_complimentary_wear_care DATE,
    registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Bench price list for aftercare operations.
CREATE TABLE IF NOT EXISTS aftercare_repair_operations (
    code VARCHAR(32) PRIMARY KEY,
    display_name VARCHAR(80) NOT NULL,
    base_price_usd NUMERIC(10, 2) NOT NULL CHECK (base_price_usd >= 0),
    bench_days SMALLINT NOT NULL CHECK (bench_days BETWEEN 1 AND 30),
    complimentary_under_care_plan BOOLEAN NOT NULL DEFAULT FALSE,
    applicable_piece_types VARCHAR(16)[] NOT NULL CHECK (CARDINALITY(applicable_piece_types) >= 1)
);

-- Per-metal bench surcharge.
CREATE TABLE IF NOT EXISTS aftercare_metal_multipliers (
    metal_id VARCHAR(32) PRIMARY KEY REFERENCES metals(id),
    multiplier NUMERIC(4, 2) NOT NULL CHECK (multiplier > 0 AND multiplier <= 3)
);

-- Repair tickets and warranty claims.
CREATE TABLE IF NOT EXISTS aftercare_repair_tickets (
    reference VARCHAR(24) PRIMARY KEY CHECK (reference ~ '^SC-AC-[0-9]{4}-[0-9]{4}$'),
    certificate_serial VARCHAR(24) NOT NULL REFERENCES aftercare_registered_pieces(certificate_serial),
    client_ref VARCHAR(32) NOT NULL,
    issue_type VARCHAR(32) NOT NULL CHECK (issue_type IN (
        'manufacturing_defect', 'wear_and_tear', 'accidental_damage', 'resizing', 'lost_stone', 'clasp_failure'
    )),
    description VARCHAR(500) NOT NULL CHECK (CHAR_LENGTH(description) BETWEEN 1 AND 500),
    priority VARCHAR(16) NOT NULL DEFAULT 'standard' CHECK (priority IN ('standard', 'priority_vault', 'bridal_rush')),
    coverage VARCHAR(16) NOT NULL CHECK (coverage IN ('covered', 'partial', 'chargeable', 'ineligible')),
    seal_verified BOOLEAN NOT NULL,
    verification_source VARCHAR(24) NOT NULL DEFAULT 'registry'
        CHECK (verification_source IN ('registry', 'provenance_ledger', 'registry_fallback')),
    status VARCHAR(24) NOT NULL DEFAULT 'received' CHECK (status IN (
        'received', 'eligibility_review', 'estimate_issued', 'awaiting_approval', 'approved',
        'in_workshop', 'quality_check', 'ready_for_collection', 'completed', 'declined', 'cancelled'
    )),
    list_total_usd NUMERIC(10, 2) NOT NULL CHECK (list_total_usd >= 0),
    covered_total_usd NUMERIC(10, 2) NOT NULL CHECK (covered_total_usd >= 0),
    client_total_usd NUMERIC(10, 2) NOT NULL CHECK (client_total_usd >= 0),
    received_on DATE NOT NULL,
    sla_due_on DATE NOT NULL CHECK (sla_due_on >= received_on),
    paused_business_days SMALLINT NOT NULL DEFAULT 0 CHECK (paused_business_days >= 0),
    ready_on DATE CHECK (ready_on IS NULL OR ready_on >= received_on),
    closed_on DATE CHECK (closed_on IS NULL OR closed_on >= received_on),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (covered_total_usd + client_total_usd = list_total_usd),
    CHECK (coverage <> 'covered' OR client_total_usd = 0),
    CHECK (status NOT IN ('completed', 'declined', 'cancelled') OR closed_on IS NOT NULL)
);

-- Quoted operations per ticket.
CREATE TABLE IF NOT EXISTS aftercare_estimate_lines (
    id BIGSERIAL PRIMARY KEY,
    reference VARCHAR(24) NOT NULL REFERENCES aftercare_repair_tickets(reference) ON DELETE CASCADE,
    operation_code VARCHAR(32) NOT NULL REFERENCES aftercare_repair_operations(code),
    quantity SMALLINT NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 20),
    size_change NUMERIC(3, 2) NOT NULL DEFAULT 0 CHECK (ABS(size_change) <= 4 AND MOD(size_change * 4, 1) = 0),
    list_price_usd NUMERIC(10, 2) NOT NULL CHECK (list_price_usd >= 0),
    covered_usd NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (covered_usd >= 0 AND covered_usd <= list_price_usd),
    CHECK (operation_code = 'resize' OR size_change = 0),
    UNIQUE (reference, operation_code)
);

-- Append-only lifecycle history.
CREATE TABLE IF NOT EXISTS aftercare_ticket_events (
    id BIGSERIAL PRIMARY KEY,
    reference VARCHAR(24) NOT NULL REFERENCES aftercare_repair_tickets(reference) ON DELETE CASCADE,
    sequence_no SMALLINT NOT NULL CHECK (sequence_no >= 1),
    from_status VARCHAR(24),
    to_status VARCHAR(24) NOT NULL,
    action VARCHAR(24) NOT NULL CHECK (action IN (
        'open', 'start_review', 'issue_estimate', 'request_approval', 'approve', 'decline',
        'start_work', 'submit_qc', 'rework', 'pass_qc', 'complete', 'cancel'
    )),
    actor VARCHAR(120) NOT NULL,
    note VARCHAR(500),
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (reference, sequence_no)
);

-- At most one open ticket per piece and issue type.
CREATE UNIQUE INDEX IF NOT EXISTS uq_aftercare_open_ticket_per_issue
    ON aftercare_repair_tickets(certificate_serial, issue_type)
    WHERE status NOT IN ('completed', 'declined', 'cancelled');

CREATE INDEX IF NOT EXISTS idx_aftercare_tickets_status_due ON aftercare_repair_tickets(status, sla_due_on);
CREATE INDEX IF NOT EXISTS idx_aftercare_tickets_client ON aftercare_repair_tickets(client_ref);
CREATE INDEX IF NOT EXISTS idx_aftercare_tickets_priority ON aftercare_repair_tickets(priority, sla_due_on);
CREATE INDEX IF NOT EXISTS idx_aftercare_events_reference ON aftercare_ticket_events(reference, occurred_at);

DROP TRIGGER IF EXISTS trg_aftercare_tickets_updated_at ON aftercare_repair_tickets;
CREATE TRIGGER trg_aftercare_tickets_updated_at
BEFORE UPDATE ON aftercare_repair_tickets
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

-- SLA position for every ticket: the clock stops at ready_for_collection and pauses during client approval.
CREATE OR REPLACE VIEW v_aftercare_sla_status AS
SELECT
    t.reference,
    t.certificate_serial,
    t.priority,
    t.status,
    t.coverage,
    t.received_on,
    t.sla_due_on,
    t.ready_on,
    t.client_total_usd,
    CASE
        WHEN t.ready_on IS NOT NULL AND t.ready_on <= t.sla_due_on THEN 'met'
        WHEN t.ready_on IS NOT NULL THEN 'missed'
        WHEN t.status IN ('completed', 'declined', 'cancelled') THEN 'closed'
        WHEN t.status = 'awaiting_approval' THEN 'paused'
        WHEN CURRENT_DATE > t.sla_due_on THEN 'breached'
        WHEN t.sla_due_on - CURRENT_DATE <= 1 THEN 'at_risk'
        ELSE 'on_track'
    END AS sla_state
FROM aftercare_repair_tickets t;

COMMIT;
