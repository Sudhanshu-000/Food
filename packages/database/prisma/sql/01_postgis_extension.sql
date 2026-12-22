-- ─────────────────────────────────────────────────────────────────────────────
-- Ghar Ka Khana · 01 · PostGIS extension bootstrap
-- Idempotent. Safe to run on Supabase (free tier) and on local PostGIS images.
-- Run AFTER `prisma migrate deploy` (or `prisma db push`) and BEFORE 02_*.sql.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE SCHEMA IF NOT EXISTS extensions;

CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;

-- Make sure unqualified `geography` / ST_* resolve regardless of the role's
-- default search_path. (Supabase already includes `extensions` in the search
-- path for most roles; this is a no-op there and fixes plain local Postgres.)
DO $$
BEGIN
  EXECUTE format(
    'ALTER DATABASE %I SET search_path TO "$user", public, extensions',
    current_database()
  );
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'Skipping ALTER DATABASE search_path (insufficient privilege). Ensure search_path includes the extensions schema.';
END
$$;

-- Confirm PostGIS is reachable (fails loudly if the extension is missing).
SET search_path TO public, extensions;
SELECT postgis_version();
