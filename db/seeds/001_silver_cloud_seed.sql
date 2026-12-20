-- Silver Cloud Jewelry — Reference Metals, Gemstones, and Signature Catalog Seed
-- Seed: 001_silver_cloud_seed.sql

BEGIN;

INSERT INTO metals (id, display_name, hallmark_code, rate_per_gram_usd, storefront_delta_usd)
VALUES
    ('platinum',  '950 Platinum',       'PT950',  92.00,    0.00),
    ('champagne', '18k Champagne Gold', 'AU750C', 78.00, -150.00),
    ('white',     '18k White Gold',     'AU750W', 74.00, -300.00),
    ('sterling',  'Brushed Sterling',   'AG925',  14.00, -900.00)
ON CONFLICT (id) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    hallmark_code = EXCLUDED.hallmark_code,
    rate_per_gram_usd = EXCLUDED.rate_per_gram_usd,
    storefront_delta_usd = EXCLUDED.storefront_delta_usd,
    updated_at = NOW();

INSERT INTO gemstones (id, display_name, base_per_carat_usd, color_hex)
VALUES
    ('diamond',   'White Diamond',   2250.00, '#DCEBFA'),
    ('moonstone', 'Moonstone',        380.00, '#CFE0FF'),
    ('sapphire',  'Ceylon Sapphire', 1450.00, '#2347A0'),
    ('pearl',     'Akoya Pearl',      460.00, '#FBF6EE'),
    ('emerald',   'Emerald',         1680.00, '#15855A')
ON CONFLICT (id) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    base_per_carat_usd = EXCLUDED.base_per_carat_usd,
    color_hex = EXCLUDED.color_hex,
    updated_at = NOW();

INSERT INTO catalog_pieces (id, name, category, piece_type, metal_id, gemstone_id, price_usd, badge, weight_grams)
VALUES
    ('lunaria-solitaire',        'Lunaria Solitaire',         'rings',        'ring',     'platinum',  'diamond',   6850,  'Bespoke',           6.40),
    ('eclipse-halo-ring',        'Eclipse Halo Ring',         'rings',        'ring',     'white',     'sapphire',  5400,  'Atelier Exclusive', 5.80),
    ('three-wishes-ring',        'Three Wishes Trilogy',      'rings',        'ring',     'champagne', 'diamond',   7950,  'Limited Edition',   6.90),
    ('crescent-whisper-ring',    'Crescent Whisper Ring',     'rings',        'ring',     'sterling',  'moonstone', 1450,  'Next-Day Vault',    7.10),
    ('constellation-chandelier', 'Constellation Chandeliers', 'high-jewelry', 'earrings', 'champagne', 'sapphire',  9800,  'High Jewelry',      9.80),
    ('diamond-stud-earrings',    'First Light Studs',         'earrings',     'earrings', 'platinum',  'diamond',   3750,  'Next-Day Vault',    2.60),
    ('celestial-cuff',           'Celestial Crescent Cuff',   'bracelets',    'bracelet', 'sterling',  'moonstone', 1950,  'Atelier Exclusive', 38.00),
    ('eternity-tennis',          'Eternity Riviere Bracelet', 'bracelets',    'bracelet', 'platinum',  'diamond',   14200, 'High Jewelry',      18.50),
    ('starlight-charm-bracelet', 'Starlight Charm Bracelet',  'bracelets',    'bracelet', 'champagne', 'diamond',   1680,  'Bespoke',           12.40)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    price_usd = EXCLUDED.price_usd,
    badge = EXCLUDED.badge,
    weight_grams = EXCLUDED.weight_grams;

COMMIT;
