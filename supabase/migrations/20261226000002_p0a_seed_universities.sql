-- =============================================================================
-- Tinkerly P0-A — Seed Ghanaian Universities & Campuses
-- =============================================================================
-- Idempotent seed matching the initial prototype universities in src/data/seedData.ts.
-- Does NOT create any student accounts, admin accounts, passwords, or secrets.
-- =============================================================================

INSERT INTO public.universities (name, slug, is_active)
VALUES
  ('University of Professional Studies, Accra', 'upsa', true),
  ('University of Ghana', 'ug', true),
  ('Kwame Nkrumah University of Science and Technology', 'knust', true),
  ('University of Cape Coast', 'ucc', true),
  ('Ashesi University', 'ashesi', true)
ON CONFLICT (slug) DO NOTHING;

WITH campus_rows (uni_slug, campus_name, location) AS (
  VALUES
    ('upsa', 'Main Campus, East Legon', 'Accra'),
    ('ug', 'Legon Main Campus', 'Accra'),
    ('ug', 'Accra City Campus', 'Accra'),
    ('knust', 'Kumasi Main Campus', 'Kumasi'),
    ('ucc', 'New Site & Old Site', 'Cape Coast'),
    ('ashesi', 'Berekuso Campus', 'Eastern Region')
)
INSERT INTO public.campuses (university_id, name, location, is_active)
SELECT u.id, cr.campus_name, cr.location, true
FROM campus_rows cr
JOIN public.universities u ON u.slug = cr.uni_slug
ON CONFLICT (university_id, name) DO NOTHING;
