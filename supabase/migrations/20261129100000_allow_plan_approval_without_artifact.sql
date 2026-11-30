-- Allow approval of a team's stage-0 plan without requiring a production artifact.
-- Production-stage approvals remain gated by a verified non-empty Storage object and successful build.
create or replace function public.office_review_task(p_task uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path to 'public','pg_temp'
as $function$
declare uid uuid := auth.uid(); t public.office_tasks;
begin
 if uid is null then raise exception 'not authenticated' using errcode='28000'; end if;
 select * into t from public.office_tasks where id=p_task and owner_id=uid and status='submitted' for update;
 if not found then raise exception 'Tugas tidak ditemukan atau belum menunggu tinjauan'; end if;
 if p_approve then
  if not (t.chain_id is not null and coalesce(t.stage_order,0)=0) and not exists (
   select 1 from public.office_task_results r
   join storage.objects o on o.bucket_id='zore-work-results' and o.name=r.storage_path
   join public.office_task_artifacts a on a.result_id=r.id and a.storage_path=r.storage_path and a.version=r.version
   where r.task_id=t.id and r.owner_id=uid and r.version=t.version
    and nullif(r.storage_path,'') is not null and nullif(r.file_name,'') is not null
    and coalesce((o.metadata->>'size')::bigint,0)>0
    and r.build_status in ('not_required','passed')
  ) then raise exception 'Persetujuan ditahan: file nyata belum tersimpan/terverifikasi atau proses build belum berhasil.'; end if;
  update public.office_tasks set status='approved',approved_at=now(),updated_at=now() where id=t.id;
  insert into public.office_activity(owner_id,employee_idx,task_id,kind,message) values(uid,t.employee_idx,t.id,'approved','Pemilik menyetujui "'||t.title||'" (v'||t.version||')');
 else
  update public.office_tasks set status='revision',version=t.version+1,revision_note=left(coalesce(p_note,''),1000),attempts=0,progress=0,progress_kind='simulated',completed_at=null,last_error=null,updated_at=now() where id=t.id;
  insert into public.office_reports(owner_id,task_id,employee_idx,kind,body) values(uid,t.id,t.employee_idx,'revision','Revisi diminta untuk "'||t.title||'": '||coalesce(nullif(btrim(p_note),''),'(tanpa catatan)'));
  insert into public.office_activity(owner_id,employee_idx,task_id,kind,message) values(uid,t.employee_idx,t.id,'revision','Pemilik meminta revisi "'||t.title||'"');
 end if;
end $function$;
