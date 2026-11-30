-- RLS does not protect TRUNCATE. API roles must never be able to truncate public tables.
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

-- Prevent newly-created public tables from inheriting TRUNCATE for API roles.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE TRUNCATE ON TABLES FROM anon, authenticated;

-- Fail the migration if any public table still grants TRUNCATE to an API role.
DO $$
DECLARE
  api_role text;
  remaining integer;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    SELECT count(*) INTO remaining
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND has_table_privilege(api_role, c.oid, 'TRUNCATE');
    IF remaining > 0 THEN
      RAISE EXCEPTION 'TRUNCATE privilege remains for role % on % public tables', api_role, remaining;
    END IF;
  END LOOP;
END $$;
