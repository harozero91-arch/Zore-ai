create table if not exists public.office_provider_runtime (
  provider text primary key check (provider = 'gemini'),
  blocked_until timestamptz,
  in_flight integer not null default 0 check (in_flight >= 0),
  max_concurrency integer not null default 1 check (max_concurrency between 1 and 4),
  last_http_status integer,
  last_error text,
  last_request_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.office_provider_runtime(provider) values ('gemini') on conflict (provider) do nothing;

create table if not exists public.office_worker_heartbeats (
  worker_id text primary key,
  owner_id uuid,
  task_id uuid,
  status text not null default 'running' check (status in ('running','paused','failed','completed')),
  heartbeat_at timestamptz not null default now(),
  lease_until timestamptz,
  last_error text,
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists office_worker_heartbeats_task_idx on public.office_worker_heartbeats(task_id, heartbeat_at desc);

create or replace function public.office_gemini_acquire(p_worker text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare s public.office_provider_runtime;
begin
  insert into public.office_provider_runtime(provider) values ('gemini') on conflict (provider) do nothing;
  select * into s from public.office_provider_runtime where provider='gemini' for update;
  if s.blocked_until is not null and s.blocked_until > now() then
    return jsonb_build_object('granted',false,'reason','rate_limited','retry_at',s.blocked_until,'in_flight',s.in_flight);
  end if;
  if s.in_flight >= s.max_concurrency then
    return jsonb_build_object('granted',false,'reason','concurrency_limit','retry_at',now()+interval '10 seconds','in_flight',s.in_flight);
  end if;
  update public.office_provider_runtime set in_flight=in_flight+1,last_request_at=now(),updated_at=now() where provider='gemini';
  return jsonb_build_object('granted',true,'in_flight',s.in_flight+1);
end $$;

create or replace function public.office_gemini_release(p_status integer default null,p_error text default null,p_retry_after_seconds integer default null)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare delay_seconds integer;
begin
  delay_seconds := greatest(1,least(coalesce(p_retry_after_seconds,30),86400));
  update public.office_provider_runtime
  set in_flight=greatest(0,in_flight-1),last_http_status=p_status,last_error=left(p_error,1000),
      blocked_until=case when p_status=429 then greatest(coalesce(blocked_until,now()),now()+make_interval(secs=>delay_seconds)) else blocked_until end,
      updated_at=now() where provider='gemini';
end $$;

create or replace function public.office_gemini_clear_expired()
returns void language sql security definer set search_path=public,pg_temp as $$
  update public.office_provider_runtime set blocked_until=null,updated_at=now()
  where provider='gemini' and blocked_until is not null and blocked_until<=now()
$$;

create or replace function public.office_worker_heartbeat(p_worker text,p_owner uuid,p_task uuid,p_status text default 'running',p_error text default null)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
  insert into public.office_worker_heartbeats(worker_id,owner_id,task_id,status,heartbeat_at,lease_until,last_error)
  values(p_worker,p_owner,p_task,p_status,now(),case when p_status='running' then now()+interval '3 minutes' else null end,left(p_error,1000))
  on conflict(worker_id) do update set owner_id=excluded.owner_id,task_id=excluded.task_id,status=excluded.status,
    heartbeat_at=now(),lease_until=excluded.lease_until,last_error=excluded.last_error;
  if p_task is not null and p_status='running' then
    update public.office_tasks set locked_at=now(),updated_at=now()
    where id=p_task and owner_id=p_owner and locked_by=p_worker and status='in_progress';
  end if;
end $$;

revoke all on public.office_provider_runtime from public, anon, authenticated;
revoke all on public.office_worker_heartbeats from public, anon, authenticated;
grant select on public.office_provider_runtime to service_role;
grant select on public.office_worker_heartbeats to service_role;
grant execute on function public.office_gemini_acquire(text) to service_role;
grant execute on function public.office_gemini_release(integer,text,integer) to service_role;
grant execute on function public.office_gemini_clear_expired() to service_role;
grant execute on function public.office_worker_heartbeat(text,uuid,uuid,text,text) to service_role;
