/*
# Create social media links table

1. New Tables
- `social_links`: one row per supported platform (TikTok, Instagram, Facebook, YouTube, LinkedIn, X, WhatsApp).
  - `platform` (text, primary key): stable platform key used by the website to pick the right icon.
  - `label` (text): display name shown to visitors and in the admin panel.
  - `url` (text): destination link. May be empty while a platform is not set up. Must start with http:// or https:// when filled in.
  - `is_enabled` (boolean): when true the platform button is shown on the public website.
  - `sort_order` (int): display order.
  - `updated_at` (timestamptz): last change time.

2. Seed data
- One row per default platform, all turned off. WhatsApp is pre-filled with the company WhatsApp number.

3. Security
- Row level security is enabled.
- The public website (anon role) can read the rows.
- The admin panel uses the anon-key client (custom portal login), so anon and authenticated can update existing rows. Rows cannot be created or deleted from the client.
- A CHECK constraint keeps stored URLs to empty or http/https links.

4. Notes
- Matches the existing site settings pattern so the admin panel and website share the same access model.
*/

CREATE TABLE IF NOT EXISTS social_links (
  platform text PRIMARY KEY,
  label text NOT NULL,
  url text NOT NULL DEFAULT '',
  is_enabled boolean NOT NULL DEFAULT false,
  sort_order int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT social_links_url_format CHECK (url = '' OR url ~* '^https?://')
);

INSERT INTO social_links (platform, label, url, is_enabled, sort_order) VALUES
  ('tiktok', 'TikTok', '', false, 1),
  ('instagram', 'Instagram', '', false, 2),
  ('facebook', 'Facebook', '', false, 3),
  ('youtube', 'YouTube', '', false, 4),
  ('linkedin', 'LinkedIn', '', false, 5),
  ('x', 'X (Twitter)', '', false, 6),
  ('whatsapp', 'WhatsApp', 'https://wa.me/971501234567', false, 7)
ON CONFLICT (platform) DO NOTHING;

ALTER TABLE social_links ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON social_links TO anon, authenticated;
GRANT UPDATE (url, is_enabled, label, updated_at) ON social_links TO anon, authenticated;

DROP POLICY IF EXISTS "anon_select_social_links" ON social_links;
CREATE POLICY "anon_select_social_links" ON social_links FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_update_social_links" ON social_links;
CREATE POLICY "anon_update_social_links" ON social_links FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);
