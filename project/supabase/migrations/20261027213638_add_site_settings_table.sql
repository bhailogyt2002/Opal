CREATE TABLE IF NOT EXISTS site_settings (
  id int PRIMARY KEY DEFAULT 1,
  company_name text NOT NULL DEFAULT 'Aura Stone Contracting',
  tagline text NOT NULL DEFAULT 'Pioneering Excellence in Stone Cladding & Architectural Finishes',
  phone text NOT NULL DEFAULT '+971 50 123 4567',
  whatsapp text NOT NULL DEFAULT '971501234567',
  email text NOT NULL DEFAULT 'info@aurastonecontracting.com',
  address text NOT NULL DEFAULT 'Business Bay, Dubai, United Arab Emirates',
  map_query text NOT NULL DEFAULT 'Business Bay Dubai UAE',
  hero_headline text NOT NULL DEFAULT 'Pioneering Excellence in Stone Cladding & Architectural Finishes',
  hero_subheadline text NOT NULL DEFAULT 'From exterior facades to interior feature walls, we deliver precision-crafted stone solutions that define luxury architecture across the Emirates.',
  hero_images jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO site_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE site_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON site_settings TO anon, authenticated;
GRANT UPDATE ON site_settings TO authenticated;

DROP POLICY IF EXISTS "anon_select_site_settings" ON site_settings;
CREATE POLICY "anon_select_site_settings" ON site_settings FOR SELECT
  TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "auth_update_site_settings" ON site_settings;
CREATE POLICY "auth_update_site_settings" ON site_settings FOR UPDATE
  TO authenticated USING (true) WITH CHECK (true);
