-- Silver Cloud Jewelry — Reference Gemological Optical Profiles & Sample Insurance Appraisals
-- Seed: 004_gemology_seed.sql

BEGIN;

INSERT INTO gemstone_optical_profiles (
    gemstone_id, mineral_species, mohs_hardness, refractive_index,
    ultrasonic_safe, steam_clean_safe, inspection_interval_months, care_notes
)
VALUES
    ('diamond',   'Carbon (Isometric)',       10.0, '2.417',       TRUE,  TRUE,  12, 'Safe for ultrasonic and steam cleaning unless fracture-filled; inspect prongs annually.'),
    ('sapphire',  'Corundum (Al2O3)',          9.0, '1.762-1.770', TRUE,  TRUE,  12, 'Durable for daily wear; avoid ultrasonic cleaning if heavily included or lattice-diffused.'),
    ('emerald',   'Beryl (Be3Al2Si6O18)',      7.5, '1.577-1.583', FALSE, FALSE,  6, 'Never use ultrasonic or steam cleaners; clean gently with lukewarm water and mild soap to preserve cedarwood oil clarity.'),
    ('moonstone', 'Orthoclase Feldspar',       6.0, '1.518-1.526', FALSE, FALSE,  6, 'Sensitive to thermal shock and sharp impacts due to two-directional cleavage; clean with soft damp cloth only.'),
    ('pearl',     'Organic Nacre (CaCO3)',     3.5, '1.530-1.685', FALSE, FALSE,  6, 'Apply perfume and cosmetics before wearing; wipe with a dry chamois after each wear and restring silk strands annually.')
ON CONFLICT (gemstone_id) DO UPDATE SET
    mineral_species = EXCLUDED.mineral_species,
    mohs_hardness = EXCLUDED.mohs_hardness,
    refractive_index = EXCLUDED.refractive_index,
    ultrasonic_safe = EXCLUDED.ultrasonic_safe,
    steam_clean_safe = EXCLUDED.steam_clean_safe,
    inspection_interval_months = EXCLUDED.inspection_interval_months,
    care_notes = EXCLUDED.care_notes,
    updated_at = NOW();

INSERT INTO insurance_appraisals (
    appraisal_id, piece_id, piece_name, client_ref, gemstone_id, metal_id,
    carat_weight, accent_carat_weight, metal_weight_grams,
    clarity_grade, color_grade, cut_grade, origin_region, treatment_status,
    setting_style, certification_lab, territory,
    fair_market_value_usd, retail_replacement_value_usd, annual_insurance_estimate_usd,
    ultrasonic_safe, sovereign_vault_recommended, fingerprint_sha256
)
VALUES
    (
        'SC-APP-2026-0001', 'lunaria-solitaire', 'Lunaria Solitaire Ring', 'CL-1042',
        'diamond', 'platinum', 2.15, 0.00, 6.40,
        'VVS1', 'D', 'IDEAL', 'canada', 'untreated',
        'solitaire', 'GIA', 'us_northeast',
        20702.97, 24429.50, 427.52,
        TRUE, TRUE, 'a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0'
    ),
    (
        'SC-APP-2026-0002', 'eclipse-halo-ring', 'Eclipse Halo Ring', 'CL-1088',
        'sapphire', 'white', 2.80, 0.45, 5.80,
        'VVS2', 'ROYAL', 'EXCELLENT', 'ceylon', 'unheated',
        'halo', 'SSEF', 'uk_london',
        22142.37, 26128.00, 451.49,
        TRUE, TRUE, 'b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef012'
    ),
    (
        'SC-APP-2026-0003', 'constellation-chandelier', 'Muzo Jardin Emerald Pendant', 'CL-1105',
        'emerald', 'champagne', 3.25, 0.60, 9.80,
        'VS1', 'VIVID', 'EXCELLENT', 'muzo_colombia', 'minor_oil',
        'high_jewelry', 'GUBELIN', 'eu_zurich',
        41959.71, 49512.46, 733.77,
        FALSE, TRUE, 'c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef01234'
    )
ON CONFLICT (appraisal_id) DO NOTHING;

INSERT INTO appraisal_care_schedules (
    appraisal_id, prong_inspection_interval_months, requires_rhodium_replating,
    rhodium_replating_interval_months, next_inspection_due
)
VALUES
    ('SC-APP-2026-0001', 12, FALSE, NULL, DATE '2027-12-26'),
    ('SC-APP-2026-0002',  9, TRUE,    18, DATE '2027-09-26'),
    ('SC-APP-2026-0003',  3, FALSE, NULL, DATE '2027-03-26')
ON CONFLICT (appraisal_id) DO NOTHING;

COMMIT;
