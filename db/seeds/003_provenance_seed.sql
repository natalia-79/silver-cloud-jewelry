-- Silver Cloud Jewelry — Provenance & Assay Ledger Initial Seed
-- Seed: 003_provenance_seed.sql

BEGIN;

INSERT INTO gemstone_lots (lot_code, gemstone_id, origin_region, lab_report_ref, clarity_grade, carat_weight, ethically_certified)
VALUES
    ('KP-2026-BOT441',  'diamond',  'Botswana (Jwaneng Kimberley-Certified)', 'GIA-6492810442', 'VVS1',           2.15, TRUE),
    ('SL-2026-RAT209',  'sapphire', 'Ratnapura, Sri Lanka',                   'SSEF-134902',    'ATELIER_SELECT', 3.05, TRUE),
    ('SL-2026-RAT815',  'sapphire', 'Ratnapura, Sri Lanka',                   'GUBELIN-260188', 'VVS2',           4.40, TRUE),
    ('CAN-2026-DIA902', 'diamond',  'Northwest Territories, Canada',          'GIA-6499102831', 'FL',             8.50, TRUE)
ON CONFLICT (lot_code) DO UPDATE SET
    origin_region = EXCLUDED.origin_region,
    clarity_grade = EXCLUDED.clarity_grade,
    carat_weight = EXCLUDED.carat_weight;

INSERT INTO provenance_certificates (
    serial, piece_id, piece_name, metal_id, hallmark_code, fineness_per_mille,
    weight_grams, lot_code, assay_office, current_stage, verification_seal, issued_at
)
VALUES
    (
        'SC-2026-0001', 'lunaria-solitaire', 'Lunaria Solitaire', 'platinum', 'PT950', 950,
        6.40, 'KP-2026-BOT441', 'London Assay Office — Goldsmiths Hall', 'vault_sealed',
        '1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f809',
        '2026-12-15T10:00:00Z'
    ),
    (
        'SC-2026-0002', 'eclipse-halo-ring', 'Eclipse Halo Ring', 'white', 'AU750W', 750,
        5.80, 'SL-2026-RAT209', 'Geneva Bureau of Precious Metals', 'vault_sealed',
        '2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a',
        '2026-12-15T18:00:00Z'
    ),
    (
        'SC-2026-0003', 'constellation-chandelier', 'Constellation Chandeliers', 'champagne', 'AU750C', 750,
        9.80, 'SL-2026-RAT815', 'London & Geneva Atelier Assay', 'assay_office',
        '3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a2b',
        '2026-12-16T02:00:00Z'
    ),
    (
        'SC-2026-0004', 'eternity-tennis', 'Eternity Riviere Bracelet', 'platinum', 'PT950', 950,
        18.50, 'CAN-2026-DIA902', 'London Assay Office — Goldsmiths Hall', 'armored_transit',
        '4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c',
        '2026-12-16T06:00:00Z'
    )
ON CONFLICT (serial) DO UPDATE SET
    current_stage = EXCLUDED.current_stage,
    assay_office = EXCLUDED.assay_office;

COMMIT;
