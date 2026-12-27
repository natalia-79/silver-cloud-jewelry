-- Silver Cloud Jewelry — Ring Size Chart, Engraving Profiles, Workshop Stages & Scheduled Commissions
-- Seed: 005_ring_atelier_seed.sql
-- Commission dates mirror the seed schedule loaded by the Kotlin Ring Atelier service.

BEGIN;

INSERT INTO ring_size_chart (us_size, uk_size, eu_size, jp_size, inner_diameter_mm, inner_circumference_mm)
VALUES
    (3.00, 'F', 44.0, 4, 14.07, 44.20),
    (3.25, 'F 1/2', 45.0, 5, 14.27, 44.84),
    (3.50, 'G', 45.5, 5, 14.47, 45.47),
    (3.75, 'G 1/2', 46.0, 6, 14.68, 46.11),
    (4.00, 'H', 47.0, 7, 14.88, 46.75),
    (4.25, 'H 1/2', 47.5, 7, 15.08, 47.39),
    (4.50, 'I', 48.0, 8, 15.29, 48.03),
    (4.75, 'J', 48.8, 9, 15.49, 48.67),
    (5.00, 'J 1/2', 49.3, 9, 15.69, 49.30),
    (5.25, 'K', 50.0, 10, 15.90, 49.94),
    (5.50, 'K 1/2', 50.6, 10, 16.10, 50.58),
    (5.75, 'L', 51.2, 11, 16.30, 51.22),
    (6.00, 'L 1/2', 51.9, 12, 16.51, 51.86),
    (6.25, 'M', 52.5, 12, 16.71, 52.50),
    (6.50, 'M 1/2', 53.1, 13, 16.91, 53.13),
    (6.75, 'N', 53.8, 13, 17.12, 53.77),
    (7.00, 'N 1/2', 54.4, 14, 17.32, 54.41),
    (7.25, 'O', 55.1, 14, 17.52, 55.05),
    (7.50, 'O 1/2', 55.7, 15, 17.73, 55.69),
    (7.75, 'P', 56.3, 16, 17.93, 56.33),
    (8.00, 'P 1/2', 57.0, 16, 18.13, 56.96),
    (8.25, 'Q', 57.6, 17, 18.34, 57.60),
    (8.50, 'Q 1/2', 58.3, 17, 18.54, 58.24),
    (8.75, 'R', 58.9, 18, 18.74, 58.88),
    (9.00, 'R 1/2', 59.5, 18, 18.95, 59.52),
    (9.25, 'S', 60.2, 19, 19.15, 60.16),
    (9.50, 'S 1/2', 60.8, 19, 19.35, 60.79),
    (9.75, 'T', 61.4, 20, 19.55, 61.43),
    (10.00, 'T 1/2', 62.1, 20, 19.76, 62.07),
    (10.25, 'U', 62.7, 21, 19.96, 62.71),
    (10.50, 'U 1/2', 63.4, 22, 20.16, 63.35),
    (10.75, 'V', 64.0, 22, 20.37, 63.99),
    (11.00, 'V 1/2', 64.6, 23, 20.57, 64.63),
    (11.25, 'W', 65.3, 23, 20.77, 65.26),
    (11.50, 'W 1/2', 65.9, 24, 20.98, 65.90),
    (11.75, 'X', 66.6, 25, 21.18, 66.54),
    (12.00, 'X 1/2', 67.2, 25, 21.38, 67.18),
    (12.25, 'Y', 67.8, 26, 21.59, 67.82),
    (12.50, 'Z', 68.5, 26, 21.79, 68.46),
    (12.75, 'Z 1/2', 69.1, 27, 21.99, 69.09),
    (13.00, 'Z+1', 69.7, 27, 22.20, 69.73)
ON CONFLICT (us_size) DO UPDATE SET
    uk_size = EXCLUDED.uk_size,
    eu_size = EXCLUDED.eu_size,
    jp_size = EXCLUDED.jp_size,
    inner_diameter_mm = EXCLUDED.inner_diameter_mm,
    inner_circumference_mm = EXCLUDED.inner_circumference_mm;

INSERT INTO engraving_fonts (id, display_name, technique, glyph_width_factor, min_band_width_mm, allows_celestial_symbols, max_characters)
VALUES
    ('maison_script',     'Maison Script (hand-engraved copperplate)', 'hand_engraved',  0.62, 2.50, FALSE, 24),
    ('roman_serif',       'Roman Serif (laser)',                       'laser_engraved', 0.72, 2.00, FALSE, 24),
    ('celestial_italic',  'Celestial Italic (laser)',                  'laser_engraved', 0.66, 2.00, TRUE,  24),
    ('modern_sans',       'Modern Sans (laser)',                       'laser_engraved', 0.70, 1.80, FALSE, 24),
    ('block_monogram',    'Block Monogram (hand-engraved)',            'hand_engraved',  0.85, 3.00, FALSE,  3)
ON CONFLICT (id) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    technique = EXCLUDED.technique,
    glyph_width_factor = EXCLUDED.glyph_width_factor,
    min_band_width_mm = EXCLUDED.min_band_width_mm,
    allows_celestial_symbols = EXCLUDED.allows_celestial_symbols,
    max_characters = EXCLUDED.max_characters;

INSERT INTO metal_engraving_profiles (metal_id, stroke_factor, engraving_depth_mm, allows_hand_engraving)
VALUES
    ('platinum',  1.00, 0.20, TRUE),
    ('champagne', 1.05, 0.25, TRUE),
    ('white',     1.05, 0.25, TRUE),
    ('sterling',  1.15, 0.30, FALSE)
ON CONFLICT (metal_id) DO UPDATE SET
    stroke_factor = EXCLUDED.stroke_factor,
    engraving_depth_mm = EXCLUDED.engraving_depth_mm,
    allows_hand_engraving = EXCLUDED.allows_hand_engraving;

INSERT INTO workshop_stages (id, display_name, sequence_no, bench_count, hours_per_bench, reserved_priority_share)
VALUES
    ('design_approval', 'Design approval & wax modelling',        1, 2, 7.50, 0.20),
    ('casting',         'Casting & forging',                      2, 2, 7.50, 0.20),
    ('stone_setting',   'Stone setting',                          3, 3, 7.50, 0.20),
    ('engraving',       'Engraving',                              4, 1, 7.50, 0.20),
    ('hallmarking',     'Assay & hallmarking',                    5, 1, 7.50, 0.20),
    ('finishing_qc',    'Finishing, polishing & quality control', 6, 2, 7.50, 0.20)
ON CONFLICT (id) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    sequence_no = EXCLUDED.sequence_no,
    bench_count = EXCLUDED.bench_count,
    hours_per_bench = EXCLUDED.hours_per_bench,
    reserved_priority_share = EXCLUDED.reserved_priority_share;

INSERT INTO production_commissions (
    reference, client_ref, piece_id, piece_type, metal_id, ring_size_us, band_width_mm, comfort_fit,
    has_gemstone, pave, engraving_text, engraving_font_id, engraving_location, priority, needed_by,
    start_date, completion_date, dispatch_date, lead_time_weeks, total_bench_hours, status
)
VALUES
    ('SC-MTO-2026-0001', 'CL-2201', 'lunaria-solitaire',  'ring',     'platinum',  6.50, 2.40, FALSE, TRUE,  FALSE, 'For Elena',    'roman_serif',   'inside_band',  'standard',       NULL,              DATE '2026-11-30', DATE '2026-12-07', DATE '2026-12-08', 2, 11.41, 'dispatched'),
    ('SC-MTO-2026-0002', 'CL-2202', 'eclipse-halo-ring',  'ring',     'white',     5.50, 3.20, TRUE,  TRUE,  TRUE,  NULL,           NULL,            NULL,           'priority_vault', DATE '2026-12-18', DATE '2026-12-01', DATE '2026-12-07', DATE '2026-12-08', 1, 13.80, 'dispatched'),
    ('SC-MTO-2026-0003', 'CL-2203', 'three-wishes-ring',  'ring',     'champagne', 7.00, 3.00, FALSE, TRUE,  FALSE, 'Three wishes', 'maison_script', 'inside_band',  'bridal_rush',    DATE '2027-01-15', DATE '2026-12-02', DATE '2026-12-09', DATE '2026-12-10', 2, 11.00, 'quality_check'),
    ('SC-MTO-2026-0004', 'CL-2204', 'celestial-cuff',     'bracelet', 'sterling',  NULL, NULL, FALSE, FALSE, FALSE, 'Starlit',      'modern_sans',   'outside_band', 'standard',       NULL,              DATE '2026-12-03', DATE '2026-12-10', DATE '2026-12-11', 2, 11.53, 'in_production')
ON CONFLICT (reference) DO NOTHING;

INSERT INTO production_stage_allocations (reference, stage_id, planned_hours, stage_start, stage_end)
VALUES
    ('SC-MTO-2026-0001', 'design_approval', 1.50, DATE '2026-11-30', DATE '2026-11-30'),
    ('SC-MTO-2026-0001', 'casting',         4.00, DATE '2026-12-01', DATE '2026-12-01'),
    ('SC-MTO-2026-0001', 'stone_setting',   2.00, DATE '2026-12-02', DATE '2026-12-02'),
    ('SC-MTO-2026-0001', 'engraving',       0.61, DATE '2026-12-03', DATE '2026-12-03'),
    ('SC-MTO-2026-0001', 'hallmarking',     0.80, DATE '2026-12-04', DATE '2026-12-04'),
    ('SC-MTO-2026-0001', 'finishing_qc',    2.50, DATE '2026-12-07', DATE '2026-12-07'),
    ('SC-MTO-2026-0002', 'design_approval', 2.50, DATE '2026-12-01', DATE '2026-12-01'),
    ('SC-MTO-2026-0002', 'casting',         3.00, DATE '2026-12-02', DATE '2026-12-02'),
    ('SC-MTO-2026-0002', 'stone_setting',   5.00, DATE '2026-12-03', DATE '2026-12-03'),
    ('SC-MTO-2026-0002', 'hallmarking',     0.80, DATE '2026-12-04', DATE '2026-12-04'),
    ('SC-MTO-2026-0002', 'finishing_qc',    2.50, DATE '2026-12-07', DATE '2026-12-07'),
    ('SC-MTO-2026-0003', 'design_approval', 1.50, DATE '2026-12-02', DATE '2026-12-02'),
    ('SC-MTO-2026-0003', 'casting',         3.00, DATE '2026-12-03', DATE '2026-12-03'),
    ('SC-MTO-2026-0003', 'stone_setting',   2.00, DATE '2026-12-04', DATE '2026-12-04'),
    ('SC-MTO-2026-0003', 'engraving',       1.70, DATE '2026-12-07', DATE '2026-12-07'),
    ('SC-MTO-2026-0003', 'hallmarking',     0.80, DATE '2026-12-08', DATE '2026-12-08'),
    ('SC-MTO-2026-0003', 'finishing_qc',    2.00, DATE '2026-12-09', DATE '2026-12-09'),
    ('SC-MTO-2026-0004', 'design_approval', 2.50, DATE '2026-12-03', DATE '2026-12-03'),
    ('SC-MTO-2026-0004', 'casting',         4.50, DATE '2026-12-04', DATE '2026-12-04'),
    ('SC-MTO-2026-0004', 'stone_setting',   1.50, DATE '2026-12-07', DATE '2026-12-07'),
    ('SC-MTO-2026-0004', 'engraving',       0.53, DATE '2026-12-08', DATE '2026-12-08'),
    ('SC-MTO-2026-0004', 'hallmarking',     0.50, DATE '2026-12-09', DATE '2026-12-09'),
    ('SC-MTO-2026-0004', 'finishing_qc',    2.00, DATE '2026-12-10', DATE '2026-12-10')
ON CONFLICT (reference, stage_id) DO NOTHING;

COMMIT;
