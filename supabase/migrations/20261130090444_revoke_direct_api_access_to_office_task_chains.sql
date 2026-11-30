-- Task-chain coordination is internal to the service worker and SECURITY DEFINER RPCs.
-- RLS is intentionally default-deny; remove unnecessary direct API-role table grants too.
REVOKE ALL PRIVILEGES ON TABLE public.office_task_chains FROM anon, authenticated;

DO $$
BEGIN
  IF has_table_privilege('anon', 'public.office_task_chains', 'SELECT')
     OR has_table_privilege('anon', 'public.office_task_chains', 'INSERT')
     OR has_table_privilege('anon', 'public.office_task_chains', 'UPDATE')
     OR has_table_privilege('anon', 'public.office_task_chains', 'DELETE')
     OR has_table_privilege('authenticated', 'public.office_task_chains', 'SELECT')
     OR has_table_privilege('authenticated', 'public.office_task_chains', 'INSERT')
     OR has_table_privilege('authenticated', 'public.office_task_chains', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.office_task_chains', 'DELETE') THEN
    RAISE EXCEPTION 'Direct API-role privileges remain on office_task_chains';
  END IF;
END $$;
