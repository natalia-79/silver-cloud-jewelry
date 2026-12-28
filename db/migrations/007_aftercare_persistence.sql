-- Silver Cloud Jewelry — Aftercare Claims Persistence
-- Migration: 007_aftercare_persistence.sql
--
-- Extends the aftercare schema (006) with the state the Aftercare Claims service needs to
-- persist repair tickets in PostgreSQL and restore them exactly:
--   * estimate_snapshot keeps the full priced estimate (lines, coverage notes, bench turnaround,
--     and the eligibility decision) as issued when the ticket was opened.
--   * approval_paused_on records the day the SLA clock paused while a ticket awaits client approval.
--   * line_no preserves estimate line order and allows the same operation to be quoted twice.

BEGIN;

ALTER TABLE aftercare_repair_tickets
    ADD COLUMN IF NOT EXISTS estimate_snapshot JSONB,
    ADD COLUMN IF NOT EXISTS approval_paused_on DATE;

ALTER TABLE aftercare_repair_tickets
    DROP CONSTRAINT IF EXISTS chk_aftercare_approval_pause;
ALTER TABLE aftercare_repair_tickets
    ADD CONSTRAINT chk_aftercare_approval_pause CHECK (
        approval_paused_on IS NULL
        OR (status = 'awaiting_approval' AND approval_paused_on >= received_on)
    );

ALTER TABLE aftercare_repair_tickets
    DROP CONSTRAINT IF EXISTS chk_aftercare_estimate_snapshot_object;
ALTER TABLE aftercare_repair_tickets
    ADD CONSTRAINT chk_aftercare_estimate_snapshot_object CHECK (
        estimate_snapshot IS NULL OR JSONB_TYPEOF(estimate_snapshot) = 'object'
    );

-- Tickets seeded in 006 that are waiting for client approval paused on their request_approval event.
UPDATE aftercare_repair_tickets t
SET approval_paused_on = (
    SELECT MAX(e.occurred_at AT TIME ZONE 'UTC')::date
    FROM aftercare_ticket_events e
    WHERE e.reference = t.reference AND e.action = 'request_approval'
)
WHERE t.status = 'awaiting_approval'
  AND t.approval_paused_on IS NULL;

ALTER TABLE aftercare_estimate_lines
    ADD COLUMN IF NOT EXISTS line_no SMALLINT;

UPDATE aftercare_estimate_lines l
SET line_no = ordered.rn
FROM (
    SELECT id, ROW_NUMBER() OVER (PARTITION BY reference ORDER BY id) AS rn
    FROM aftercare_estimate_lines
) ordered
WHERE l.id = ordered.id
  AND l.line_no IS NULL;

-- Assign the next line number when a writer (such as the 006 seed) does not supply one.
CREATE OR REPLACE FUNCTION aftercare_assign_estimate_line_no() RETURNS TRIGGER AS $$
BEGIN
    IF NEW.line_no IS NULL THEN
        SELECT COALESCE(MAX(line_no), 0) + 1 INTO NEW.line_no
        FROM aftercare_estimate_lines
        WHERE reference = NEW.reference;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_aftercare_estimate_line_no ON aftercare_estimate_lines;
CREATE TRIGGER trg_aftercare_estimate_line_no
BEFORE INSERT ON aftercare_estimate_lines
FOR EACH ROW
EXECUTE FUNCTION aftercare_assign_estimate_line_no();

ALTER TABLE aftercare_estimate_lines
    ALTER COLUMN line_no SET NOT NULL;

ALTER TABLE aftercare_estimate_lines
    DROP CONSTRAINT IF EXISTS aftercare_estimate_lines_reference_operation_code_key;

CREATE UNIQUE INDEX IF NOT EXISTS uq_aftercare_estimate_lines_line_no
    ON aftercare_estimate_lines(reference, line_no);

-- Reference allocation reads the highest existing ticket sequence.
CREATE INDEX IF NOT EXISTS idx_aftercare_tickets_reference ON aftercare_repair_tickets(reference);

-- Open tickets awaiting approval, for SLA pause reporting.
CREATE INDEX IF NOT EXISTS idx_aftercare_tickets_approval_pause
    ON aftercare_repair_tickets(approval_paused_on)
    WHERE status = 'awaiting_approval';

COMMIT;
