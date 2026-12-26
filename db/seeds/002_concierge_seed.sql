-- Silver Cloud Jewelry — Maison Salons, Private Appointments, and Armored Vault Deliveries
-- Seed: 002_concierge_seed.sql

BEGIN;

INSERT INTO salons (id, name, city, timezone, master_jeweler, open_hour, close_hour)
VALUES
    ('mayfair-london',         'Silver Cloud Mayfair',        'London',   'Europe/London',    'Eleanor Hart',   10, 19),
    ('place-vendome-paris',    'Silver Cloud Place Vendôme',  'Paris',    'Europe/Paris',     'Julien Moreau',  10, 19),
    ('fifth-avenue-new-york',  'Silver Cloud Fifth Avenue',   'New York', 'America/New_York', 'Amara Cole',     10, 19),
    ('ginza-tokyo',            'Silver Cloud Ginza',          'Tokyo',    'Asia/Tokyo',       'Hana Kobayashi', 10, 19)
ON CONFLICT (id) DO NOTHING;

INSERT INTO salon_appointments (id, salon_id, client_name, client_email, purpose, starts_at, duration_minutes, status)
VALUES
    ('SC-APT-0001', 'mayfair-london',        'Clara Whitmore', 'clara.whitmore@example.com', 'Engagement solitaire viewing',     '2027-01-14 11:00:00+00', 60, 'confirmed'),
    ('SC-APT-0002', 'place-vendome-paris',   'Lucien Bernard', 'lucien.bernard@example.com', 'High jewelry private preview',     '2027-01-15 14:00:00+01', 90, 'scheduled'),
    ('SC-APT-0003', 'fifth-avenue-new-york', 'Helena Brooks',  'helena.brooks@example.com',  'Anniversary redesign consultation','2027-01-16 15:00:00-05', 45, 'cancelled')
ON CONFLICT (id) DO NOTHING;

INSERT INTO vault_deliveries (
    tracking_code, recipient_name, destination_city, destination_country, valuation_usd,
    delivery_date, transit_tier, status, handoff_protocol, insurance_certificate_number,
    insurance_coverage, insured_value_usd
)
VALUES
    (
        'SC-VLT-20270118-0001', 'Clara Whitmore', 'London', 'United Kingdom', 6850.00,
        '2027-01-18', 'standard_armored', 'vault_packed', 'Signature and government ID verification',
        'SC-INS-2027-000001', 'Armored courier declared-value cover', 6850.00
    ),
    (
        'SC-VLT-20270120-0002', 'Maison Client Desk', 'Tokyo', 'Japan', 18500.00,
        '2027-01-20', 'sovereign_white_glove', 'scheduled', 'Two-factor biometric handoff',
        'SC-INS-2027-000002', 'Dedicated sovereign transit cover, agreed value, door to recipient', 18500.00
    )
ON CONFLICT (tracking_code) DO NOTHING;

COMMIT;
