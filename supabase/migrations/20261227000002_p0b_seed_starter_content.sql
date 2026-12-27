-- =============================================================================
-- Tinkerly P0-B — Idempotent Starter Content Seed (No User Accounts / Secrets)
-- =============================================================================
-- Prerequisite: Run P0-A migrations + 20261227000001_p0b_campus_ecosystem_schema.sql.
-- Seeds only non-personal starter catalog data:
--   - 4 Ghanaian campus clubs
--   - 5 non-cash TinkerTasks (community recognition points only)
--   - 3 rights-confirmed Tinkerly stories
-- Does NOT create fake students, admins, passwords, payments, or secrets.
-- =============================================================================

-- 1. Starter Clubs
WITH club_rows (uni_slug, campus_name, slug, name, tagline, description, category, meeting_schedule, accent) AS (
  VALUES
    ('upsa', 'Main Campus, East Legon', 'upsa-entrepreneurs-circle', 'UPSA Entrepreneurs Circle', 'Practical student founders and small business builders', 'Peer workshops, campus stall reviews, and honest discussions on building sustainable student ventures in Accra.', 'Business & Startups', 'Thursdays, 5:30 PM · Lecture Block B', 'terracotta'),
    ('upsa', 'Main Campus, East Legon', 'east-legon-lens-club', 'East Legon Lens Club', 'Student photography, storytelling, and visual craft', 'Weekend photowalks, editing clinics, and collaborative portrait shoots across campus.', 'Media & Creativity', 'Saturdays, 4:00 PM · Quadrangle', 'forest'),
    ('ug', 'Legon Main Campus', 'legon-builders-guild', 'Legon Builders Guild', 'Design, code, and ship useful campus projects', 'Bi-weekly build nights where students collaborate on practical web, mobile, and community tools.', 'Technology', 'Wednesdays, 6:00 PM · CS Department Lab', 'sand'),
    ('knust', 'Kumasi Main Campus', 'kumasi-creative-commons', 'Kumasi Creative Commons', 'Writers, designers, and makers on campus', 'Open critique circles for posters, essays, craft products, and campus zines.', 'Arts & Writing', 'Fridays, 4:30 PM · Commercial Area Hub', 'clay')
)
INSERT INTO public.clubs (
  university_id, campus_id, slug, name, tagline, description, category, meeting_schedule, accent
)
SELECT
  u.id, c.id, cr.slug, cr.name, cr.tagline, cr.description, cr.category, cr.meeting_schedule, cr.accent::public.art_variant
FROM club_rows cr
JOIN public.universities u ON u.slug = cr.uni_slug
JOIN public.campuses c ON c.university_id = u.id AND c.name = cr.campus_name
ON CONFLICT (campus_id, slug) DO NOTHING;

-- 2. Non-Cash TinkerTasks (community recognition points only — never cash or payouts)
INSERT INTO public.tinker_tasks (slug, title, description, category, points, is_active)
VALUES
  ('complete-campus-profile', 'Complete your campus profile', 'Add your full name and confirm your browsing campus preferences.', 'Onboarding', 20, true),
  ('join-first-club', 'Join your first student club', 'Explore clubs at your campus and join a community that matches your interests.', 'Community', 25, true),
  ('read-campus-story', 'Read a student story', 'Explore a Real Story or Student Writer feature in the Stories space.', 'Learning', 15, true),
  ('share-helpful-tip', 'Share a helpful campus tip', 'Post a practical note, resource link, or event update in Community.', 'Community', 30, true),
  ('review-safety-checklist', 'Review campus meetup safety tips', 'Always meet in well-lit public campus spaces and confirm details before exchanges.', 'Trust & Safety', 20, true)
ON CONFLICT (slug) DO NOTHING;

-- 3. Starter Rights-Confirmed Stories
INSERT INTO public.stories (
  university_id, slug, title, excerpt, body, story_group,
  author_name, author_role, university_name, read_time, access_level, art_variant, rights_confirmed, is_published
)
SELECT
  u.id,
  s.slug,
  s.title,
  s.excerpt,
  s.body,
  s.story_group::public.story_group,
  s.author_name,
  s.author_role,
  u.name,
  s.read_time,
  'free',
  s.art_variant::public.art_variant,
  true,
  true
FROM (
  VALUES
    (
      'upsa',
      'running-weekend-tote-business',
      'How a two-student tote business survived its first exam week',
      'Notes on batch cutting, honest delivery windows, and protecting study time while fulfilling campus orders.',
      '["We started with twelve yards of canvas from Makola and one shared notebook for pre-orders.", "The biggest lesson was saying no to same-day delivery during mid-sems. Once we moved pickups to Friday afternoons near the main gate, both orders and grades stabilised.", "Campus trust travels fast — a clear stock note and replying politely beat flashy promotions every time."]'::jsonb,
      'real_stories',
      'Tinkerly Editorial',
      'Campus Feature',
      '3 min read',
      'terracotta'
    ),
    (
      'ug',
      'late-library-sessions-legon',
      'Finding calm focus between lectures at Legon',
      'Small study habits that keep final-year coursework steady without burning out.',
      '["Switching from six-hour marathon nights to two focused 90-minute blocks changed how our study group worked.", "Pick a consistent table, keep notifications silent, and end every session by writing the single next step for tomorrow.", "Showing up with friends who respect quiet reading time makes a big difference before exam week."]'::jsonb,
      'student_writers',
      'Tinkerly Editorial',
      'Student Essay',
      '4 min read',
      'forest'
    ),
    (
      'knust',
      'practical-campus-pricing',
      'Pricing student services fairly without undercutting your craft',
      'A straightforward guide to listing materials, time, and revisions before accepting a job.',
      '["Many talented students price a design or tutoring hour purely by guessing what a friend might pay.", "Start by listing real costs: transport, printing, software, and the exact hours needed including one round of edits.", "Sharing a clear turnaround time up front prevents misunderstandings and builds repeat campus referrals."]'::jsonb,
      'originals',
      'Tinkerly Originals',
      'Practical Guide',
      '5 min read',
      'sand'
    )
) AS s(uni_slug, slug, title, excerpt, body, story_group, author_name, author_role, read_time, art_variant)
LEFT JOIN public.universities u ON u.slug = s.uni_slug
ON CONFLICT (slug) DO NOTHING;
