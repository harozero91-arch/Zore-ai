-- Keep failures scoped to the individual task.
-- A failed stage must not mark the entire chain failed: independent sibling
-- stages can continue, while office_claim_tasks already gates dependents on
-- their direct prerequisite being submitted/approved with a successful build.

create or replace function public.office_fail_task(
  p_task uuid,
  p_worker text,
  p_error text
)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  t public.office_tasks;
begin
  select * into t
  from public.office_tasks
  where id = p_task
    and status = 'in_progress'
    and locked_by = p_worker
  for update;

  if not found then
    return;
  end if;

  if t.attempts >= 3 then
    update public.office_tasks
    set status = 'failed',
        last_error = left(p_error, 500),
        locked_by = null,
        locked_at = null,
        updated_at = now()
    where id = t.id;

    insert into public.office_reports(owner_id, task_id, employee_idx, kind, body)
    values (
      t.owner_id,
      t.id,
      t.employee_idx,
      'issue',
      'Tugas "' || t.title || '" gagal setelah 3 percobaan: ' || left(p_error, 300)
    );
    -- Deliberately do not update office_task_chains here.
    -- Failure is local to this stage; dependent stages remain unclaimable
    -- until their prerequisite is repaired and submitted/approved.
  else
    update public.office_tasks
    set status = 'queued',
        last_error = left(p_error, 500),
        locked_by = null,
        locked_at = null,
        progress = 0,
        progress_kind = 'simulated',
        updated_at = now()
    where id = t.id;
  end if;

  insert into public.office_activity(owner_id, employee_idx, task_id, kind, message)
  values (
    t.owner_id,
    t.employee_idx,
    t.id,
    'error',
    'Percobaan ' || t.attempts || ' gagal: ' || left(p_error, 200)
  );
end
$function$;
