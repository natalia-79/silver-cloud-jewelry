-- Silver Cloud Jewelry — Aftercare, Repair & Warranty Claims Seed
-- Seed: 006_aftercare_claims_seed.sql

BEGIN;

INSERT INTO aftercare_repair_operations (code, display_name, base_price_usd, bench_days, complimentary_under_care_plan, applicable_piece_types)
VALUES
    ('inspection_clean', 'Ultrasonic inspection & hand clean', 0.00,   1, TRUE,  ARRAY['ring', 'necklace', 'earrings', 'bracelet']),
    ('polish_refinish',  'Polish & refinish',                  120.00, 2, TRUE,  ARRAY['ring', 'necklace', 'earrings', 'bracelet']),
    ('rhodium_replate',  'Rhodium re-plating',                 180.00, 3, TRUE,  ARRAY['ring', 'necklace', 'earrings', 'bracelet']),
    ('prong_retip',      'Prong retipping (per prong)',        95.00,  4, FALSE, ARRAY['ring', 'earrings', 'necklace']),
    ('resize',           'Ring resizing (per US size)',        220.00, 5, FALSE, ARRAY['ring']),
    ('clasp_repair',     'Clasp repair or replacement',        260.00, 6, FALSE, ARRAY['necklace', 'bracelet']),
    ('chain_repair',     'Chain link repair',                  150.00, 4, FALSE, ARRAY['necklace', 'bracelet']),
    ('stone_reset',      'Stone reset & setting check',        340.00, 7, FALSE, ARRAY['ring', 'necklace', 'earrings', 'bracelet'])
ON CONFLICT (code) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    base_price_usd = EXCLUDED.base_price_usd,
    bench_days = EXCLUDED.bench_days,
    complimentary_under_care_plan = EXCLUDED.complimentary_under_care_plan,
    applicable_piece_types = EXCLUDED.applicable_piece_types;

INSERT INTO aftercare_metal_multipliers (metal_id, multiplier)
VALUES
    ('platinum',  1.25),
    ('white',     1.15),
    ('champagne', 1.10),
    ('sterling',  0.85)
ON CONFLICT (metal_id) DO UPDATE SET multiplier = EXCLUDED.multiplier;

-- Verification seals are the HMAC-SHA256 seals issued by the provenance ledger for these certificates.
INSERT INTO aftercare_registered_pieces (
    certificate_serial, piece_id, piece_type, metal_id, client_ref, purchase_date, verification_seal, lifetime_care
)
VALUES
    ('SC-2026-0001', 'lunaria-solitaire',        'ring',     'platinum',  'CL-2001', DATE '2026-03-14', '5c7d9d8d2d70ebb389f555699ca5776dd00934b289090213d7becfd5ab0c27d4', TRUE),
    ('SC-2026-0002', 'eclipse-halo-ring',        'ring',     'white',     'CL-2002', DATE '2025-11-02', '6e7cbef1836d1550b6f77bcbf0d5071f5790f888b04df2c2627446a0877aa7de', TRUE),
    ('SC-2026-0003', 'constellation-chandelier', 'earrings', 'champagne', 'CL-2003', DATE '2026-06-20', '988445946c1814cb9973a336463b1f2656e1a89ce38f98689ab93e49d3e5353c', TRUE),
    ('SC-2026-0004', 'eternity-tennis',          'bracelet', 'platinum',  'CL-2004', DATE '2026-09-05', 'f42cfebb89ace3acb8371d50b1581cc4ce07e61b05b36a9dc49dc25eb09efde1', TRUE)
ON CONFLICT (certificate_serial) DO UPDATE SET
    client_ref = EXCLUDED.client_ref,
    purchase_date = EXCLUDED.purchase_date,
    verification_seal = EXCLUDED.verification_seal;

INSERT INTO aftercare_repair_tickets (
    reference, certificate_serial, client_ref, issue_type, description, priority, coverage, seal_verified,
    verification_source, status, list_total_usd, covered_total_usd, client_total_usd, received_on, sla_due_on,
    paused_business_days, ready_on, closed_on
)
VALUES
    ('SC-AC-2026-0001', 'SC-2026-0001', 'CL-2001', 'manufacturing_defect', 'Two prongs on the centre setting have lifted.',
        'standard', 'covered', TRUE, 'provenance_ledger', 'in_workshop', 625.00, 625.00, 0.00,
        DATE '2026-12-14', DATE '2026-12-28', 0, NULL, NULL),
    ('SC-AC-2026-0002', 'SC-2026-0002', 'CL-2002', 'resizing', 'Ring is loose; client requests sizing down by one.',
        'priority_vault', 'chargeable', TRUE, 'provenance_ledger', 'awaiting_approval', 253.00, 0.00, 253.00,
        DATE '2026-12-14', DATE '2026-12-24', 0, NULL, NULL),
    ('SC-AC-2026-0003', 'SC-2026-0004', 'CL-2004', 'clasp_failure', 'Box clasp no longer clicks shut.',
        'bridal_rush', 'covered', TRUE, 'registry', 'ready_for_collection', 325.00, 325.00, 0.00,
        DATE '2026-12-07', DATE '2026-12-11', 0, DATE '2026-12-11', NULL),
    ('SC-AC-2026-0004', 'SC-2026-0003', 'CL-2003', 'wear_and_tear', 'Annual clean and polish before the winter season.',
        'standard', 'covered', TRUE, 'registry', 'completed', 132.00, 132.00, 0.00,
        DATE '2026-11-16', DATE '2026-11-30', 0, DATE '2026-11-25', DATE '2026-11-27')
ON CONFLICT (reference) DO NOTHING;

-- Idempotent whether or not migration 007 has replaced the (reference, operation_code) uniqueness rule.
INSERT INTO aftercare_estimate_lines (reference, operation_code, quantity, size_change, list_price_usd, covered_usd)
SELECT v.reference, v.operation_code, v.quantity, v.size_change, v.list_price_usd, v.covered_usd
FROM (VALUES
    ('SC-AC-2026-0001', 'prong_retip',     4::smallint, 0::numeric,  475.00::numeric, 475.00::numeric),
    ('SC-AC-2026-0001', 'polish_refinish', 1::smallint, 0::numeric,  150.00::numeric, 150.00::numeric),
    ('SC-AC-2026-0002', 'resize',          1::smallint, -1::numeric, 253.00::numeric, 0.00::numeric),
    ('SC-AC-2026-0003', 'clasp_repair',    1::smallint, 0::numeric,  325.00::numeric, 325.00::numeric),
    ('SC-AC-2026-0004', 'polish_refinish', 1::smallint, 0::numeric,  132.00::numeric, 132.00::numeric)
) AS v(reference, operation_code, quantity, size_change, list_price_usd, covered_usd)
WHERE NOT EXISTS (
    SELECT 1 FROM aftercare_estimate_lines l
    WHERE l.reference = v.reference AND l.operation_code = v.operation_code
);

INSERT INTO aftercare_ticket_events (reference, sequence_no, from_status, to_status, action, actor, note, occurred_at)
VALUES
    ('SC-AC-2026-0001', 1, NULL,                 'received',           'open',          'client',          NULL, '2026-12-14T10:00:00Z'),
    ('SC-AC-2026-0001', 2, 'received',           'eligibility_review', 'start_review',  'M. Okafor',       NULL, '2026-12-14T15:00:00Z'),
    ('SC-AC-2026-0001', 3, 'eligibility_review', 'estimate_issued',    'issue_estimate', 'M. Okafor',      'Seal verified against provenance ledger.', '2026-12-15T11:00:00Z'),
    ('SC-AC-2026-0001', 4, 'estimate_issued',    'approved',           'approve',       'atelier',         'Fully covered.', '2026-12-15T11:05:00Z'),
    ('SC-AC-2026-0001', 5, 'approved',           'in_workshop',        'start_work',    'Bench 3',         NULL, '2026-12-16T09:00:00Z'),
    ('SC-AC-2026-0002', 1, NULL,                 'received',           'open',          'client',          NULL, '2026-12-14T12:00:00Z'),
    ('SC-AC-2026-0002', 2, 'received',           'eligibility_review', 'start_review',  'H. Lindqvist',    NULL, '2026-12-14T16:00:00Z'),
    ('SC-AC-2026-0002', 3, 'eligibility_review', 'estimate_issued',    'issue_estimate', 'H. Lindqvist',   'Complimentary resize window closed 2026-11-02.', '2026-12-15T10:00:00Z'),
    ('SC-AC-2026-0002', 4, 'estimate_issued',    'awaiting_approval',  'request_approval', 'concierge',    'Estimate sent to client.', '2026-12-15T14:00:00Z'),
    ('SC-AC-2026-0003', 1, NULL,                 'received',           'open',          'client',          NULL, '2026-12-07T10:00:00Z'),
    ('SC-AC-2026-0003', 2, 'received',           'eligibility_review', 'start_review',  'C. Vance',        NULL, '2026-12-07T13:00:00Z'),
    ('SC-AC-2026-0003', 3, 'eligibility_review', 'estimate_issued',    'issue_estimate', 'C. Vance',       NULL, '2026-12-08T10:00:00Z'),
    ('SC-AC-2026-0003', 4, 'estimate_issued',    'approved',           'approve',       'atelier',         NULL, '2026-12-08T10:05:00Z'),
    ('SC-AC-2026-0003', 5, 'approved',           'in_workshop',        'start_work',    'Bench 1',         NULL, '2026-12-08T14:00:00Z'),
    ('SC-AC-2026-0003', 6, 'in_workshop',        'quality_check',      'submit_qc',     'Bench 1',         NULL, '2026-12-10T15:00:00Z'),
    ('SC-AC-2026-0003', 7, 'quality_check',      'ready_for_collection', 'pass_qc',     'QC desk',         'Clasp tension within tolerance.', '2026-12-11T11:00:00Z'),
    ('SC-AC-2026-0004', 1, NULL,                 'received',           'open',          'client',          NULL, '2026-11-16T10:00:00Z'),
    ('SC-AC-2026-0004', 2, 'received',           'eligibility_review', 'start_review',  'M. Okafor',       NULL, '2026-11-16T14:00:00Z'),
    ('SC-AC-2026-0004', 3, 'eligibility_review', 'estimate_issued',    'issue_estimate', 'M. Okafor',      NULL, '2026-11-17T10:00:00Z'),
    ('SC-AC-2026-0004', 4, 'estimate_issued',    'approved',           'approve',       'atelier',         NULL, '2026-11-17T10:05:00Z'),
    ('SC-AC-2026-0004', 5, 'approved',           'in_workshop',        'start_work',    'Bench 2',         NULL, '2026-11-18T09:00:00Z'),
    ('SC-AC-2026-0004', 6, 'in_workshop',        'quality_check',      'submit_qc',     'Bench 2',         NULL, '2026-11-24T15:00:00Z'),
    ('SC-AC-2026-0004', 7, 'quality_check',      'ready_for_collection', 'pass_qc',     'QC desk',         NULL, '2026-11-25T11:00:00Z'),
    ('SC-AC-2026-0004', 8, 'ready_for_collection', 'completed',        'complete',      'Salon concierge', 'Collected at Mayfair salon.', '2026-11-27T16:00:00Z')
ON CONFLICT (reference, sequence_no) DO NOTHING;

COMMIT;
