-- Work Monitor: secure internal worker completion and support owner-requested retries.
revoke execute on function public.office_complete_task(uuid, text, text, text, text, text[], boolean)
  from public, anon, authenticated;
grant execute on function public.office_complete_task(uuid, text, text, text, text, text[], boolean)
  to service_role;

create or replace function public.office_retry_failed_task(p_task uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  t public.office_tasks;
begin
  if auth.uid() is null then
    raise exception 'Akses ditolak: sesi pemilik tidak ditemukan.';
  end if;

  select * into t
  from public.office_tasks
  where id = p_task
    and owner_id = auth.uid()
    and status = 'failed'
  for update;

  if not found then
    raise exception 'Tugas gagal tidak ditemukan atau bukan milik akun ini.';
  end if;

  update public.office_tasks
  set status = 'queued',
      version = coalesce(version, 1) + 1,
      attempts = 0,
      revision_note = null,
      last_error = null,
      locked_by = null,
      locked_at = null,
      started_at = null,
      completed_at = null,
      progress = 0,
      progress_kind = 'ai_generated',
      updated_at = now()
  where id = t.id and owner_id = t.owner_id;

  if t.chain_id is not null then
    update public.office_task_chains
    set status = 'active', updated_at = now()
    where id = t.chain_id and owner_id = t.owner_id;
  end if;

  insert into public.office_reports(owner_id, task_id, employee_idx, kind, body)
  values (t.owner_id, t.id, t.employee_idx, 'revision',
          'Pemilik meminta percobaan ulang setelah tugas gagal. Versi baru dibuat agar hasil sebelumnya tetap tersimpan.');

  insert into public.office_activity(owner_id, employee_idx, task_id, kind, message)
  values (t.owner_id, t.id, t.employee_idx, 'retry_requested',
          'Pemilik memasukkan ulang tahap "' || t.title || '" ke antrean worker.');

  return true;
end;
$$;

revoke execute on function public.office_retry_failed_task(uuid) from public, anon;
grant execute on function public.office_retry_failed_task(uuid) to authenticated;

create index if not exists office_task_results_owner_idx on public.office_task_results(owner_id);
create index if not exists office_reports_task_idx on public.office_reports(task_id);
create index if not exists office_task_artifacts_owner_idx on public.office_task_artifacts(owner_id);
create index if not exists office_build_runs_owner_idx on public.office_build_runs(owner_id);
create index if not exists office_build_runs_result_idx on public.office_build_runs(result_id);
create index if not exists office_task_chains_owner_idx on public.office_task_chains(owner_id);
create index if not exists office_tasks_owner_employee_idx on public.office_tasks(owner_id, employee_idx);
