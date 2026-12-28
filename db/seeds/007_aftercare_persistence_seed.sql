-- Silver Cloud Jewelry — Aftercare Claims Persistence Seed
-- Seed: 007_aftercare_persistence_seed.sql
--
-- Records when seeded tickets that are waiting for client approval paused their SLA clock.
-- Safe to run before or after the 006 seed and repeatable.

BEGIN;

UPDATE aftercare_repair_tickets t
SET approval_paused_on = (
    SELECT MAX(e.occurred_at AT TIME ZONE 'UTC')::date
    FROM aftercare_ticket_events e
    WHERE e.reference = t.reference AND e.action = 'request_approval'
)
WHERE t.status = 'awaiting_approval'
  AND t.approval_paused_on IS NULL
  AND EXISTS (
    SELECT 1 FROM aftercare_ticket_events e
    WHERE e.reference = t.reference AND e.action = 'request_approval'
  );

COMMIT;
