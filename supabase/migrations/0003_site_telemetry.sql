-- 0003_site_telemetry.sql
-- Privacy-preserving, anonymous site-wide usage & problem-solving impact metrics.
-- Tables reside in a non-exposed private schema (`cper_telemetry`) with RLS enabled
-- as defense in depth. Only two input-validated, rate-limited RPCs are exposed.

create schema if not exists cper_telemetry;
revoke all on schema cper_telemetry from public, anon, authenticated;

create table if not exists cper_telemetry.site_totals (
  id smallint primary key default 1 check (id = 1),
  unique_visitors bigint not null default 0 check (unique_visitors >= 0),
  active_sessions bigint not null default 0 check (active_sessions >= 0),
  wasm_runs bigint not null default 0 check (wasm_runs >= 0),
  sample_pass_runs bigint not null default 0 check (sample_pass_runs >= 0),
  unique_sample_solves bigint not null default 0 check (unique_sample_solves >= 0),
  uva_direct_submissions bigint not null default 0 check (uva_direct_submissions >= 0),
  unique_uva_ac_solves bigint not null default 0 check (unique_uva_ac_solves >= 0),
  unique_assisted_solves bigint not null default 0 check (unique_assisted_solves >= 0),
  contests_started bigint not null default 0 check (contests_started >= 0),
  updated_at timestamptz not null default now()
);

alter table cper_telemetry.site_totals enable row level security;

insert into cper_telemetry.site_totals (id)
values (1)
on conflict (id) do nothing;

create table if not exists cper_telemetry.visitors (
  visitor_hash text primary key check (visitor_hash ~ '^[0-9a-f]{64}$'),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  last_session_at timestamptz not null default now()
);

alter table cper_telemetry.visitors enable row level security;

create table if not exists cper_telemetry.visitor_problem_solves (
  visitor_hash text not null check (visitor_hash ~ '^[0-9a-f]{64}$'),
  problem_id text not null check (
    char_length(problem_id) between 3 and 48
    and problem_id ~ '^[a-z0-9:_-]+$'
  ),
  solve_kind text not null check (solve_kind in ('sample_pass', 'uva_ac', 'any')),
  first_solved_at timestamptz not null default now(),
  primary key (visitor_hash, problem_id, solve_kind)
);

alter table cper_telemetry.visitor_problem_solves enable row level security;

create table if not exists cper_telemetry.rate_buckets (
  visitor_hash text primary key check (visitor_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null default now(),
  event_count integer not null default 1 check (event_count >= 0)
);

alter table cper_telemetry.rate_buckets enable row level security;

revoke all on all tables in schema cper_telemetry from public, anon, authenticated;

create or replace function public.cper_get_site_stats()
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, cper_telemetry
as $$
  select jsonb_build_object(
    'uniqueVisitors', t.unique_visitors,
    'activeSessions', t.active_sessions,
    'wasmRuns', t.wasm_runs,
    'samplePassRuns', t.sample_pass_runs,
    'uniqueSampleSolves', t.unique_sample_solves,
    'uvaDirectSubmissions', t.uva_direct_submissions,
    'uniqueUvaAcSolves', t.unique_uva_ac_solves,
    'uniqueAssistedSolves', t.unique_assisted_solves,
    'contestsStarted', t.contests_started,
    'updatedAt', t.updated_at
  )
  from cper_telemetry.site_totals as t
  where t.id = 1;
$$;

revoke all on function public.cper_get_site_stats() from public;
grant execute on function public.cper_get_site_stats() to anon, authenticated;

create or replace function public.cper_record_telemetry_event(
  p_visitor_hash text,
  p_event_type text,
  p_problem_id text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog, cper_telemetry
as $$
declare
  v_now timestamptz := now();
  v_bucket_count integer;
  v_new_visitor bigint := 0;
  v_new_session bigint := 0;
  v_inc_wasm bigint := 0;
  v_inc_sample_runs bigint := 0;
  v_inc_unique_sample bigint := 0;
  v_inc_uva_sub bigint := 0;
  v_inc_unique_uva_ac bigint := 0;
  v_inc_unique_any bigint := 0;
  v_inc_contest bigint := 0;
  v_clean_pid text := nullif(btrim(coalesce(p_problem_id, '')), '');
  v_res jsonb;
begin
  if p_visitor_hash is null or p_visitor_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid visitor hash' using errcode = '22023';
  end if;

  if p_event_type is null or p_event_type not in (
    'visit',
    'wasm_run',
    'sample_pass',
    'uva_submit',
    'uva_ac',
    'contest_start'
  ) then
    raise exception 'Invalid telemetry event type' using errcode = '22023';
  end if;

  if v_clean_pid is not null and (
    char_length(v_clean_pid) < 3
    or char_length(v_clean_pid) > 48
    or v_clean_pid !~ '^[a-z0-9:_-]+$'
  ) then
    v_clean_pid := null;
  end if;

  -- Per-visitor 60s window rate limit (max 60 events/min)
  insert into cper_telemetry.rate_buckets (visitor_hash, window_started_at, event_count)
  values (p_visitor_hash, v_now, 1)
  on conflict (visitor_hash) do update
    set event_count = case
          when cper_telemetry.rate_buckets.window_started_at < v_now - interval '60 seconds'
            then 1
          else cper_telemetry.rate_buckets.event_count + 1
        end,
        window_started_at = case
          when cper_telemetry.rate_buckets.window_started_at < v_now - interval '60 seconds'
            then v_now
          else cper_telemetry.rate_buckets.window_started_at
        end
  returning event_count into v_bucket_count;

  if v_bucket_count > 60 then
    return public.cper_get_site_stats();
  end if;

  -- Register unique visitor & 30-minute session
  insert into cper_telemetry.visitors (visitor_hash, first_seen_at, last_seen_at, last_session_at)
  values (p_visitor_hash, v_now, v_now, v_now)
  on conflict (visitor_hash) do nothing;

  if found then
    v_new_visitor := 1;
    v_new_session := 1;
  else
    update cper_telemetry.visitors
    set last_seen_at = v_now,
        last_session_at = v_now
    where visitor_hash = p_visitor_hash
      and last_session_at < v_now - interval '30 minutes';

    if found then
      v_new_session := 1;
    else
      update cper_telemetry.visitors
      set last_seen_at = v_now
      where visitor_hash = p_visitor_hash;
    end if;
  end if;

  -- Event-specific increments
  if p_event_type = 'wasm_run' then
    v_inc_wasm := 1;
  elsif p_event_type = 'sample_pass' then
    v_inc_sample_runs := 1;
    if v_clean_pid is not null then
      insert into cper_telemetry.visitor_problem_solves (visitor_hash, problem_id, solve_kind, first_solved_at)
      values (p_visitor_hash, v_clean_pid, 'sample_pass', v_now)
      on conflict do nothing;
      if found then
        v_inc_unique_sample := 1;
      end if;

      insert into cper_telemetry.visitor_problem_solves (visitor_hash, problem_id, solve_kind, first_solved_at)
      values (p_visitor_hash, v_clean_pid, 'any', v_now)
      on conflict do nothing;
      if found then
        v_inc_unique_any := 1;
      end if;
    end if;
  elsif p_event_type = 'uva_submit' then
    v_inc_uva_sub := 1;
  elsif p_event_type = 'uva_ac' then
    if v_clean_pid is not null then
      insert into cper_telemetry.visitor_problem_solves (visitor_hash, problem_id, solve_kind, first_solved_at)
      values (p_visitor_hash, v_clean_pid, 'uva_ac', v_now)
      on conflict do nothing;
      if found then
        v_inc_unique_uva_ac := 1;
      end if;

      insert into cper_telemetry.visitor_problem_solves (visitor_hash, problem_id, solve_kind, first_solved_at)
      values (p_visitor_hash, v_clean_pid, 'any', v_now)
      on conflict do nothing;
      if found then
        v_inc_unique_any := 1;
      end if;
    end if;
  elsif p_event_type = 'contest_start' then
    v_inc_contest := 1;
  end if;

  update cper_telemetry.site_totals as t
  set unique_visitors = t.unique_visitors + v_new_visitor,
      active_sessions = t.active_sessions + v_new_session,
      wasm_runs = t.wasm_runs + v_inc_wasm,
      sample_pass_runs = t.sample_pass_runs + v_inc_sample_runs,
      unique_sample_solves = t.unique_sample_solves + v_inc_unique_sample,
      uva_direct_submissions = t.uva_direct_submissions + v_inc_uva_sub,
      unique_uva_ac_solves = t.unique_uva_ac_solves + v_inc_unique_uva_ac,
      unique_assisted_solves = t.unique_assisted_solves + v_inc_unique_any,
      contests_started = t.contests_started + v_inc_contest,
      updated_at = v_now
  where t.id = 1
  returning jsonb_build_object(
    'uniqueVisitors', t.unique_visitors,
    'activeSessions', t.active_sessions,
    'wasmRuns', t.wasm_runs,
    'samplePassRuns', t.sample_pass_runs,
    'uniqueSampleSolves', t.unique_sample_solves,
    'uvaDirectSubmissions', t.uva_direct_submissions,
    'uniqueUvaAcSolves', t.unique_uva_ac_solves,
    'uniqueAssistedSolves', t.unique_assisted_solves,
    'contestsStarted', t.contests_started,
    'updatedAt', t.updated_at
  ) into v_res;

  return v_res;
end;
$$;

revoke all on function public.cper_record_telemetry_event(text, text, text) from public;
grant execute on function public.cper_record_telemetry_event(text, text, text) to anon, authenticated;
