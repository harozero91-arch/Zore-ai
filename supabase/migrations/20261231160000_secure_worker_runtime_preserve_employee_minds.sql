-- Keep provider runtime and worker leases server-only.
ALTER TABLE public.office_provider_runtime ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.office_worker_heartbeats ENABLE ROW LEVEL SECURITY;

-- Preserve employee mind state indefinitely; retain all other cleanup rules.
DO $$
DECLARE
  current_command text;
  revised_command text;
BEGIN
  SELECT command INTO current_command FROM cron.job WHERE jobid = 5;
  IF current_command IS NULL THEN
    RAISE EXCEPTION 'Expected cleanup cron job 5 was not found; aborting';
  END IF;

  revised_command := regexp_replace(
    current_command,
    E'\\s*DELETE FROM public\\.office_employee_minds\\s+WHERE updated_at < now\\(\\) - interval ''3 days'';\\s*',
    E'\\n',
    'i'
  );

  IF revised_command = current_command THEN
    RAISE EXCEPTION 'Expected office_employee_minds cleanup statement was not found; aborting';
  END IF;

  PERFORM cron.alter_job(5, command := revised_command);
END $$;
