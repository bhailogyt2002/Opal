-- Fix: the app uses the anon-key Supabase client (custom RPC auth, not Supabase Auth sessions).
-- The existing UPDATE policy only targets "authenticated", so updates from the admin
-- panel silently fail (0 rows affected). Add an anon UPDATE policy so the admin can save.

DROP POLICY IF EXISTS "anon_update_site_settings" ON site_settings;
CREATE POLICY "anon_update_site_settings" ON site_settings FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);
