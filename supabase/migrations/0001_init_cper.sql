-- CPER v0.3.1 — Production PostgreSQL Schema & Row-Level Security (docs/DATABASE.md)
-- Follows Supabase Postgres Best Practices:
--   1) Cached `(select auth.uid()) = user_id` InitPlan + explicit `to authenticated` target roles
--   2) Explicit `using` + `with check` on all write policies to prevent user_id reassignment
--   3) `private` unexposed schema + `set search_path = ''` for SECURITY DEFINER auth trigger
--   4) Foreign-key indexes on every FK column for fast JOINs and ON DELETE CASCADE
--   5) Client-side `uva_submissions` INSERT/UPDATE strictly blocked to prevent AC forgery

create extension if not exists pgcrypto;
create schema if not exists private;

-- 1. Canonical Problem Index (public read for anon & authenticated, service-role write only)
create table if not exists public.problem_index (
  id text primary key,
  uva_pid integer,
  uva_number integer,
  catalog_version text not null,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_problem_index_exact_uva_pid
  on public.problem_index (uva_pid)
  where uva_pid is not null;

create unique index if not exists idx_problem_index_exact_uva_number
  on public.problem_index (uva_number)
  where uva_number is not null;

alter table public.problem_index enable row level security;

create policy "problem_index_public_read"
  on public.problem_index for select
  to anon, authenticated
  using (true);

-- 2. Member Profiles
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) <= 80),
  settings jsonb not null default '{"dailyGoal": 3}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_owner_all"
  on public.profiles for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Auto-create profile row on OAuth signup (kept in unexposed `private` schema)
create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id, display_name)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data->>'user_name', new.raw_user_meta_data->>'name', new.email), 80)
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

-- 3. Public UVa Username Association (association != ownership verification)
create table if not exists public.uva_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  uva_uid bigint not null check (uva_uid > 0),
  username text not null check (char_length(username) between 1 and 64),
  linked_at timestamptz not null default now(),
  last_sync_at timestamptz,
  cursor bigint,
  last_sync_status text not null default 'pending'
);

alter table public.uva_links enable row level security;

create policy "uva_links_owner_select"
  on public.uva_links for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "uva_links_owner_insert"
  on public.uva_links for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "uva_links_owner_update"
  on public.uva_links for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "uva_links_owner_delete"
  on public.uva_links for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 4. Per-Problem Member Workspaces (source code, Markdown notes, bookmarks, self-status, revision CAS)
create table if not exists public.workspaces (
  user_id uuid not null references auth.users(id) on delete cascade,
  problem_id text not null references public.problem_index(id),
  source text not null default '' check (octet_length(source) <= 65536),
  language text not null default 'cpp17' check (language in ('cpp17')),
  note text not null default '' check (octet_length(note) <= 32768),
  is_bookmarked boolean not null default false,
  self_status text not null default 'new' check (self_status in ('new', 'doing', 'done')),
  revision integer not null default 1 check (revision >= 1),
  updated_at timestamptz not null default now(),
  primary key (user_id, problem_id)
);

create index if not exists idx_workspaces_problem_id
  on public.workspaces (problem_id);

alter table public.workspaces enable row level security;

create policy "workspaces_owner_all"
  on public.workspaces for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 5. Preserved Conflicting Workspace Drafts (FR-SYNC-01)
create table if not exists public.workspace_conflicts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  problem_id text not null references public.problem_index(id),
  base_revision integer not null,
  source text not null check (octet_length(source) <= 65536),
  note text not null default '' check (octet_length(note) <= 32768),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists idx_workspace_conflicts_user
  on public.workspace_conflicts (user_id, created_at desc);

create index if not exists idx_workspace_conflicts_problem_id
  on public.workspace_conflicts (problem_id);

alter table public.workspace_conflicts enable row level security;

create policy "workspace_conflicts_owner_all"
  on public.workspace_conflicts for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 6. Public Imported UVa Submissions
-- Strict security: Ordinary authenticated browser clients may ONLY SELECT/DELETE their own rows;
-- INSERT/UPDATE is restricted to server-validated routes (service_role) so users cannot forge AC verdicts!
create table if not exists public.uva_submissions (
  user_id uuid not null references auth.users(id) on delete cascade,
  uva_uid bigint not null check (uva_uid > 0),
  submission_id bigint not null check (submission_id > 0),
  uva_pid integer not null check (uva_pid > 0),
  problem_id text references public.problem_index(id) on delete set null,
  verdict_id integer not null,
  runtime_ms integer not null default 0 check (runtime_ms >= 0),
  submitted_at timestamptz not null,
  language_id integer,
  last_seen_at timestamptz not null default now(),
  primary key (user_id, uva_uid, submission_id)
);

create index if not exists idx_uva_submissions_user_time
  on public.uva_submissions (user_id, uva_uid, submitted_at desc);

create index if not exists idx_uva_submissions_user_prob_verdict
  on public.uva_submissions (user_id, problem_id, verdict_id);

create index if not exists idx_uva_submissions_problem_id
  on public.uva_submissions (problem_id);

alter table public.uva_submissions enable row level security;

create policy "uva_submissions_owner_select"
  on public.uva_submissions for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "uva_submissions_owner_delete"
  on public.uva_submissions for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 7. Practice Activity Events
create table if not exists public.practice_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  problem_id text not null references public.problem_index(id),
  type text not null check (type in ('edit', 'run', 'sample_pass', 'self_complete')),
  occurred_at timestamptz not null default now()
);

create index if not exists idx_practice_events_user_time
  on public.practice_events (user_id, occurred_at desc);

create index if not exists idx_practice_events_problem_id
  on public.practice_events (problem_id);

alter table public.practice_events enable row level security;

create policy "practice_events_owner_all"
  on public.practice_events for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 8. Mock Contest Sessions
create table if not exists public.contest_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  exam_id text,
  problem_ids_snapshot jsonb not null default '[]'::jsonb,
  catalog_version text not null,
  duration_seconds integer not null check (duration_seconds between 60 and 36000),
  start_at timestamptz not null,
  end_at timestamptz not null,
  finished_at timestamptz,
  uva_uid_snapshot bigint,
  status text not null default 'active' check (status in ('active', 'finished', 'expired')),
  unique (id, user_id)
);

create index if not exists idx_contest_sessions_user_start
  on public.contest_sessions (user_id, start_at desc);

alter table public.contest_sessions enable row level security;

create policy "contest_sessions_owner_all"
  on public.contest_sessions for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 9. Mock Contest Drafts (composite FK guarantees draft owner == session owner)
create table if not exists public.contest_drafts (
  session_id uuid not null,
  problem_id text not null references public.problem_index(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  source text not null default '' check (octet_length(source) <= 65536),
  revision integer not null default 1 check (revision >= 1),
  updated_at timestamptz not null default now(),
  primary key (session_id, problem_id),
  constraint fk_contest_drafts_session_owner
    foreign key (session_id, user_id)
    references public.contest_sessions(id, user_id)
    on delete cascade
);

create index if not exists idx_contest_drafts_user_id
  on public.contest_drafts (user_id);

create index if not exists idx_contest_drafts_problem_id
  on public.contest_drafts (problem_id);

create index if not exists idx_contest_drafts_session_owner
  on public.contest_drafts (session_id, user_id);

alter table public.contest_drafts enable row level security;

create policy "contest_drafts_owner_all"
  on public.contest_drafts for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Explicit Data API grants (defense-in-depth alongside RLS)
grant usage on schema public to anon, authenticated;
grant select on public.problem_index to anon, authenticated;
grant select, insert, update, delete on
  public.profiles,
  public.uva_links,
  public.workspaces,
  public.workspace_conflicts,
  public.practice_events,
  public.contest_sessions,
  public.contest_drafts
to authenticated;
grant select, delete on public.uva_submissions to authenticated;
