-- Silver Cloud Jewelry — Durable Bespoke Commission Storage
-- Migration: 008_commission_persistence.sql
-- Requires: 001_atelier_schema.sql

BEGIN;

SET LOCAL client_min_messages = warning;

-- Shared with the Atelier API writer so reference allocation and migration cannot overlap.
DO $$ BEGIN PERFORM pg_advisory_xact_lock(736108); END $$;

ALTER TABLE bespoke_commissions
    ADD COLUMN IF NOT EXISTS hallmark_preview TEXT,
    ADD COLUMN IF NOT EXISTS carat_weight_exact DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS original_engraving TEXT,
    ADD COLUMN IF NOT EXISTS api_registered BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128),
    ADD COLUMN IF NOT EXISTS request_fingerprint TEXT;

ALTER TABLE bespoke_commissions
    DROP CONSTRAINT IF EXISTS chk_atelier_commission_exact_carat,
    DROP CONSTRAINT IF EXISTS chk_atelier_commission_idempotency;

ALTER TABLE bespoke_commissions
    ADD CONSTRAINT chk_atelier_commission_exact_carat CHECK (
        carat_weight_exact IS NULL OR
        (carat_weight_exact >= 0.25 AND carat_weight_exact <= 12.00)
    ),
    ADD CONSTRAINT chk_atelier_commission_idempotency CHECK (
        (idempotency_key IS NULL AND request_fingerprint IS NULL)
        OR
        (idempotency_key IS NOT NULL AND request_fingerprint IS NOT NULL
         AND idempotency_key ~ '^[A-Za-z0-9._:-]{1,128}$')
    );

CREATE UNIQUE INDEX IF NOT EXISTS uq_atelier_commissions_idempotency
    ON bespoke_commissions (idempotency_key)
    WHERE idempotency_key IS NOT NULL;

-- Reference metals and gemstones are required by foreign keys even when demo seeds are omitted.
INSERT INTO metals (id, display_name, hallmark_code, rate_per_gram_usd, storefront_delta_usd)
VALUES
    ('platinum',  '950 Platinum',       'PT950',  92.00,    0.00),
    ('champagne', '18k Champagne Gold', 'AU750C', 78.00, -150.00),
    ('white',     '18k White Gold',     'AU750W', 74.00, -300.00),
    ('sterling',  'Brushed Sterling',   'AG925',  14.00, -900.00)
ON CONFLICT (id) DO NOTHING;

INSERT INTO gemstones (id, display_name, base_per_carat_usd, color_hex)
VALUES
    ('diamond',   'White Diamond',   2250.00, '#DCEBFA'),
    ('moonstone', 'Moonstone',        380.00, '#CFE0FF'),
    ('sapphire',  'Ceylon Sapphire', 1450.00, '#2347A0'),
    ('pearl',     'Akoya Pearl',      460.00, '#FBF6EE'),
    ('emerald',   'Emerald',         1680.00, '#15855A')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS atelier_commission_reference_counter (
    singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
    last_value BIGINT NOT NULL CHECK (last_value >= 0)
);

INSERT INTO atelier_commission_reference_counter (singleton, last_value)
VALUES (TRUE, 0)
ON CONFLICT (singleton) DO NOTHING;

-- Allocate a reference unused by commission records and by existing certificate registries.
-- The counter is transactional: a rolled-back commission also rolls back its reference.
CREATE OR REPLACE FUNCTION atelier_allocate_commission_reference() RETURNS VARCHAR AS $$
DECLARE
    candidate BIGINT;
    highest BIGINT;
    other_highest BIGINT;
    suffix TEXT;
    allocated VARCHAR(24);
BEGIN
    SELECT last_value INTO candidate
    FROM atelier_commission_reference_counter
    WHERE singleton = TRUE
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'atelier commission reference counter is missing';
    END IF;

    SELECT MAX(substring(reference FROM '^SC-[0-9]{4}-([0-9]{1,15})$')::BIGINT)
      INTO highest
      FROM bespoke_commissions;
    candidate := GREATEST(candidate, COALESCE(highest, 0));

    -- Older installations may not yet have the optional certificate and aftercare schemas.
    IF to_regclass('provenance_certificates') IS NOT NULL THEN
        EXECUTE $q$SELECT MAX(substring(serial FROM '^SC-[0-9]{4}-([0-9]{1,15})$')::BIGINT) FROM provenance_certificates$q$
          INTO other_highest;
        candidate := GREATEST(candidate, COALESCE(other_highest, 0));
    END IF;

    IF to_regclass('aftercare_registered_pieces') IS NOT NULL THEN
        EXECUTE $q$SELECT MAX(substring(certificate_serial FROM '^SC-[0-9]{4}-([0-9]{1,15})$')::BIGINT) FROM aftercare_registered_pieces$q$
          INTO other_highest;
        candidate := GREATEST(candidate, COALESCE(other_highest, 0));
    END IF;

    candidate := candidate + 1;
    suffix := candidate::TEXT;
    IF length(suffix) < 4 THEN
        suffix := lpad(suffix, 4, '0');
    END IF;
    allocated := 'SC-2026-' || suffix;

    UPDATE atelier_commission_reference_counter
       SET last_value = candidate
     WHERE singleton = TRUE;

    RETURN allocated;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE IF NOT EXISTS atelier_persistence_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO atelier_persistence_migrations (version)
VALUES (8)
ON CONFLICT (version) DO NOTHING;

COMMIT;
