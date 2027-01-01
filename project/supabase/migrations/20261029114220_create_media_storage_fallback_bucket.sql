/*
# Create private "media" storage bucket for upload fallback

1. New Storage
- `media` bucket in Supabase Storage, private (files are only reachable through signed links).

2. Security
- Policies on `storage.objects` scoped to the `media` bucket only.
- SELECT, INSERT and DELETE granted to `anon` and `authenticated`, matching the app's no-sign-in access model, so the app can read, save, and remove its own files.
- No UPDATE policy: files are written once and replaced by new keys.

3. Notes
- Other buckets are not affected.
*/

INSERT INTO storage.buckets (id, name, public)
VALUES ('media', 'media', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "media_bucket_select" ON storage.objects;
CREATE POLICY "media_bucket_select" ON storage.objects FOR SELECT
TO anon, authenticated USING (bucket_id = 'media');

DROP POLICY IF EXISTS "media_bucket_insert" ON storage.objects;
CREATE POLICY "media_bucket_insert" ON storage.objects FOR INSERT
TO anon, authenticated WITH CHECK (bucket_id = 'media');

DROP POLICY IF EXISTS "media_bucket_delete" ON storage.objects;
CREATE POLICY "media_bucket_delete" ON storage.objects FOR DELETE
TO anon, authenticated USING (bucket_id = 'media');
