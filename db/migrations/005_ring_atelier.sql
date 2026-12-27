-- Silver Cloud Jewelry — Bespoke Ring Sizing, Engraving & Made-to-Order Production Schema
-- Migration: 005_ring_atelier.sql

BEGIN;

-- Master ring-size conversion chart (US/Canada, UK/Australia, EU ISO 8653, Japan).
CREATE TABLE IF NOT EXISTS ring_size_chart (
    us_size NUMERIC(4, 2) PRIMARY KEY CHECK (us_size >= 3.00 AND us_size <= 13.00 AND MOD(us_size * 4, 1) = 0),
    uk_size VARCHAR(8) NOT NULL UNIQUE,
    eu_size NUMERIC(4, 1) NOT NULL CHECK (eu_size >= 40.0 AND eu_size <= 75.0),
    jp_size SMALLINT NOT NULL CHECK (jp_size >= 1 AND jp_size <= 30),
    inner_diameter_mm NUMERIC(5, 2) NOT NULL CHECK (inner_diameter_mm > 0),
    inner_circumference_mm NUMERIC(5, 2) NOT NULL CHECK (inner_circumference_mm > inner_diameter_mm)
);

-- Engraving fonts offered by the atelier bench.
CREATE TABLE IF NOT EXISTS engraving_fonts (
    id VARCHAR(32) PRIMARY KEY,
    display_name VARCHAR(80) NOT NULL,
    technique VARCHAR(16) NOT NULL CHECK (technique IN ('hand_engraved', 'laser_engraved')),
    glyph_width_factor NUMERIC(4, 2) NOT NULL CHECK (glyph_width_factor > 0),
    min_band_width_mm NUMERIC(4, 2) NOT NULL CHECK (min_band_width_mm >= 1.0),
    allows_celestial_symbols BOOLEAN NOT NULL DEFAULT FALSE,
    max_characters SMALLINT NOT NULL DEFAULT 24 CHECK (max_characters BETWEEN 1 AND 24)
);

-- Per-metal engraving constraints.
CREATE TABLE IF NOT EXISTS metal_engraving_profiles (
    metal_id VARCHAR(32) PRIMARY KEY REFERENCES metals(id),
    stroke_factor NUMERIC(4, 2) NOT NULL CHECK (stroke_factor > 0),
    engraving_depth_mm NUMERIC(4, 2) NOT NULL CHECK (engraving_depth_mm > 0),
    allows_hand_engraving BOOLEAN NOT NULL
);

-- Workshop stage capacity.
CREATE TABLE IF NOT EXISTS workshop_stages (
    id VARCHAR(32) PRIMARY KEY CHECK (id IN ('design_approval', 'casting', 'stone_setting', 'engraving', 'hallmarking', 'finishing_qc')),
    display_name VARCHAR(80) NOT NULL,
    sequence_no SMALLINT NOT NULL UNIQUE CHECK (sequence_no BETWEEN 1 AND 6),
    bench_count SMALLINT NOT NULL CHECK (bench_count >= 1),
    hours_per_bench NUMERIC(4, 2) NOT NULL DEFAULT 7.50 CHECK (hours_per_bench > 0 AND hours_per_bench <= 12),
    reserved_priority_share NUMERIC(3, 2) NOT NULL DEFAULT 0.20 CHECK (reserved_priority_share >= 0 AND reserved_priority_share < 1)
);

-- Made-to-order production commissions scheduled by the Kotlin Ring Atelier service.
CREATE TABLE IF NOT EXISTS production_commissions (
    reference VARCHAR(24) PRIMARY KEY CHECK (reference ~ '^SC-MTO-[0-9]{4}-[0-9]{4}$'),
    client_ref VARCHAR(32),
    piece_id VARCHAR(64) REFERENCES catalog_pieces(id),
    piece_type VARCHAR(16) NOT NULL CHECK (piece_type IN ('ring', 'necklace', 'earrings', 'bracelet')),
    metal_id VARCHAR(32) NOT NULL REFERENCES metals(id),
    ring_size_us NUMERIC(4, 2) REFERENCES ring_size_chart(us_size),
    band_width_mm NUMERIC(4, 2) CHECK (band_width_mm IS NULL OR (band_width_mm >= 1.20 AND band_width_mm <= 14.00)),
    comfort_fit BOOLEAN NOT NULL DEFAULT FALSE,
    has_gemstone BOOLEAN NOT NULL DEFAULT TRUE,
    pave BOOLEAN NOT NULL DEFAULT FALSE CHECK (NOT pave OR has_gemstone),
    engraving_text VARCHAR(24) CHECK (engraving_text IS NULL OR CHAR_LENGTH(engraving_text) <= 24),
    engraving_font_id VARCHAR(32) REFERENCES engraving_fonts(id),
    engraving_location VARCHAR(16) CHECK (engraving_location IS NULL OR engraving_location IN ('inside_band', 'outside_band')),
    priority VARCHAR(16) NOT NULL DEFAULT 'standard' CHECK (priority IN ('standard', 'priority_vault', 'bridal_rush')),
    needed_by DATE,
    start_date DATE NOT NULL,
    completion_date DATE NOT NULL CHECK (completion_date >= start_date),
    dispatch_date DATE NOT NULL CHECK (dispatch_date >= completion_date),
    lead_time_weeks SMALLINT NOT NULL CHECK (lead_time_weeks >= 1),
    total_bench_hours NUMERIC(6, 2) NOT NULL CHECK (total_bench_hours > 0),
    status VARCHAR(24) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'in_production', 'quality_check', 'dispatched', 'cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (piece_type = 'ring' OR ring_size_us IS NULL),
    CHECK (engraving_text IS NOT NULL OR engraving_font_id IS NULL)
);

-- Planned bench-hours per stage for each commission.
CREATE TABLE IF NOT EXISTS production_stage_allocations (
    id BIGSERIAL PRIMARY KEY,
    reference VARCHAR(24) NOT NULL REFERENCES production_commissions(reference) ON DELETE CASCADE,
    stage_id VARCHAR(32) NOT NULL REFERENCES workshop_stages(id),
    planned_hours NUMERIC(5, 2) NOT NULL CHECK (planned_hours > 0),
    stage_start DATE NOT NULL,
    stage_end DATE NOT NULL CHECK (stage_end >= stage_start),
    UNIQUE (reference, stage_id)
);

CREATE INDEX IF NOT EXISTS idx_production_commissions_status ON production_commissions(status, dispatch_date);
CREATE INDEX IF NOT EXISTS idx_production_commissions_client ON production_commissions(client_ref);
CREATE INDEX IF NOT EXISTS idx_production_commissions_priority ON production_commissions(priority, needed_by);
CREATE INDEX IF NOT EXISTS idx_stage_allocations_stage_dates ON production_stage_allocations(stage_id, stage_start, stage_end);
CREATE INDEX IF NOT EXISTS idx_ring_size_chart_eu ON ring_size_chart(eu_size);

DROP TRIGGER IF EXISTS trg_production_commissions_updated_at ON production_commissions;
CREATE TRIGGER trg_production_commissions_updated_at
BEFORE UPDATE ON production_commissions
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE VIEW v_workshop_stage_load AS
SELECT
    s.id AS stage_id,
    s.display_name,
    s.bench_count,
    ROUND(s.bench_count * s.hours_per_bench, 2) AS daily_capacity_hours,
    COUNT(a.id) FILTER (WHERE c.status IN ('scheduled', 'in_production')) AS open_allocations,
    COALESCE(SUM(a.planned_hours) FILTER (WHERE c.status IN ('scheduled', 'in_production')), 0) AS open_planned_hours
FROM workshop_stages s
LEFT JOIN production_stage_allocations a ON a.stage_id = s.id
LEFT JOIN production_commissions c ON c.reference = a.reference
GROUP BY s.id, s.display_name, s.bench_count, s.hours_per_bench, s.sequence_no
ORDER BY s.sequence_no;

COMMIT;
