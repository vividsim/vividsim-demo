-- VividSim schema. Run in the Supabase SQL editor (or `supabase db push`).
-- Everything is empty on purpose: no courses, curriculums or demo users are seeded.

create extension if not exists "pgcrypto";

-- ---------- enums ----------
do $$ begin
  create type visibility as enum ('private', 'school', 'public');
exception when duplicate_object then null; end $$;
do $$ begin
  create type trust_status as enum ('unverified', 'community', 'verified', 'rejected');
exception when duplicate_object then null; end $$;
do $$ begin
  create type publish_status as enum ('draft', 'pending_review', 'published', 'rejected', 'removed');
exception when duplicate_object then null; end $$;
do $$ begin
  create type lab_type as enum ('electronics', 'structural', 'mechanical');
exception when duplicate_object then null; end $$;
do $$ begin
  create type lab_mode as enum ('guided', 'goal', 'sandbox');
exception when duplicate_object then null; end $$;

-- ---------- profiles ----------
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  school text,
  faculty text,
  department text,
  level int,
  interests text[] not null default '{}',
  -- learner is implicit. Others: creator, school_admin, reviewer, moderator, staff
  roles text[] not null default '{}',
  onboarded boolean not null default false,
  institution_id uuid,
  suspended boolean not null default false,
  settings jsonb not null default '{"insights": true, "dataSaver": false, "reduceMotion": false}',
  created_at timestamptz not null default now()
);

create table if not exists institutions (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references institutions(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('school', 'faculty', 'department')),
  verified boolean not null default false,
  created_at timestamptz not null default now()
);
alter table profiles add constraint profiles_institution_fk
  foreign key (institution_id) references institutions(id) on delete set null;

-- ---------- helper functions ----------
create or replace function has_role(r text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select r = any(roles) from profiles where id = auth.uid()), false)
$$;

create or replace function is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select 'staff' = any(roles) or 'moderator' = any(roles) from profiles where id = auth.uid()), false)
$$;

create or replace function is_reviewer() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select 'staff' = any(roles) or 'reviewer' = any(roles) from profiles where id = auth.uid()), false)
$$;

-- Create a profile whenever someone signs up.
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- Users must not be able to grant themselves roles or lift a suspension.
create or replace function protect_profile_columns() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_staff() then
    new.roles := old.roles;
    new.suspended := old.suspended;
  end if;
  return new;
end $$;
drop trigger if exists protect_profile on profiles;
create trigger protect_profile before update on profiles
  for each row execute function protect_profile_columns();

-- ---------- curriculum tree ----------
create table if not exists curriculums (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references profiles(id) on delete cascade,
  institution_id uuid references institutions(id) on delete set null,
  department text,
  level int,
  title text not null,
  description text,
  kind text not null default 'personal' check (kind in ('official', 'community', 'personal')),
  visibility visibility not null default 'private',
  status publish_status not null default 'draft',
  source_asset uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists courses (
  id uuid primary key default gen_random_uuid(),
  curriculum_id uuid not null references curriculums(id) on delete cascade,
  title text not null,
  code text,
  summary text,
  outline_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists lab_templates (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references profiles(id) on delete cascade,
  lab_type lab_type not null,
  start_scene jsonb not null default '{"parts":[],"connections":[]}',
  goals jsonb not null default '[]',
  steps jsonb not null default '[]',
  allowed_parts text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists topics (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  title text not null,
  summary text,
  learning_goals text[] not null default '{}',
  lab_template_id uuid references lab_templates(id) on delete set null,
  suggested_lab_type lab_type,
  default_mode lab_mode not null default 'goal',
  mode_locked boolean not null default false,
  est_minutes int,
  outline_order int not null default 0,
  created_at timestamptz not null default now()
);

-- ---------- components & instruments (specs only) ----------
create table if not exists components (
  id uuid primary key default gen_random_uuid(),
  slug text,
  kind text not null default 'component' check (kind in ('component', 'instrument')),
  lab_type lab_type not null,
  name text not null,
  spec jsonb not null,
  owner uuid references profiles(id) on delete set null,
  visibility visibility not null default 'private',
  status trust_status not null default 'unverified',
  submitted boolean not null default false,
  verified_by uuid references profiles(id) on delete set null,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists components_lab_idx on components (lab_type, status);
create index if not exists components_name_idx on components using gin (to_tsvector('simple', name));
create unique index if not exists components_slug_idx on components (slug) where slug is not null;

-- ---------- scenes (learner's labs) ----------
create table if not exists scenes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  topic_id uuid references topics(id) on delete set null,
  lab_type lab_type not null,
  title text not null default 'Untitled lab',
  mode lab_mode not null default 'sandbox',
  scene jsonb not null default '{"parts":[],"connections":[]}',
  history jsonb not null default '{"past":[],"future":[]}',
  branch_of uuid references scenes(id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists scenes_user_idx on scenes (user_id, updated_at desc);

create table if not exists readings (
  id uuid primary key default gen_random_uuid(),
  scene_id uuid not null references scenes(id) on delete cascade,
  point text not null,
  value double precision not null,
  unit text not null,
  t double precision not null default 0,
  created_at timestamptz not null default now()
);

-- ---------- progress & gamification ----------
create table if not exists progress (
  user_id uuid not null references profiles(id) on delete cascade,
  topic_id uuid not null references topics(id) on delete cascade,
  percent int not null default 0,
  goals_met int not null default 0,
  completed_at timestamptz,
  xp int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);

create table if not exists activity_days (
  user_id uuid not null references profiles(id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);

create table if not exists badges (
  id text primary key,
  name text not null,
  description text,
  icon text,
  rule jsonb not null default '{}'
);
create table if not exists user_badges (
  user_id uuid not null references profiles(id) on delete cascade,
  badge_id text not null references badges(id) on delete cascade,
  earned_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);

create table if not exists library_items (
  user_id uuid not null references profiles(id) on delete cascade,
  item_type text not null check (item_type in ('curriculum', 'course', 'component', 'scene')),
  item_id uuid not null,
  state text not null default 'saved' check (state in ('saved', 'offline')),
  created_at timestamptz not null default now(),
  primary key (user_id, item_type, item_id)
);

-- ---------- community ----------
create table if not exists communities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  topic text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists follows (
  user_id uuid not null references profiles(id) on delete cascade,
  target_type text not null check (target_type in ('institution', 'user', 'community')),
  target_id uuid not null,
  primary key (user_id, target_type, target_id)
);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  link text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------- moderation & verification ----------
create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid references profiles(id) on delete set null,
  target_type text not null check (target_type in ('component', 'curriculum', 'user', 'scene')),
  target_id uuid not null,
  reason text not null,
  details text,
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  handled_by uuid references profiles(id) on delete set null,
  resolution text,
  created_at timestamptz not null default now(),
  handled_at timestamptz
);

create table if not exists reviews (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('component', 'curriculum')),
  target_id uuid not null,
  reviewer uuid references profiles(id) on delete set null,
  decision text not null check (decision in ('verified', 'changes_requested', 'rejected')),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists assets (
  id uuid primary key default gen_random_uuid(),
  r2_key text not null,
  kind text not null,
  owner uuid references profiles(id) on delete set null,
  size bigint,
  created_at timestamptz not null default now()
);

create table if not exists ai_usage (
  user_id uuid not null references profiles(id) on delete cascade,
  day date not null default current_date,
  kind text not null,
  count int not null default 0,
  primary key (user_id, day, kind)
);

create table if not exists audit_log (
  id bigint generated always as identity primary key,
  actor uuid references profiles(id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  meta jsonb,
  created_at timestamptz not null default now()
);

-- ---------- row level security ----------
alter table profiles enable row level security;
alter table institutions enable row level security;
alter table curriculums enable row level security;
alter table courses enable row level security;
alter table topics enable row level security;
alter table lab_templates enable row level security;
alter table components enable row level security;
alter table scenes enable row level security;
alter table readings enable row level security;
alter table progress enable row level security;
alter table activity_days enable row level security;
alter table badges enable row level security;
alter table user_badges enable row level security;
alter table library_items enable row level security;
alter table communities enable row level security;
alter table follows enable row level security;
alter table notifications enable row level security;
alter table reports enable row level security;
alter table reviews enable row level security;
alter table assets enable row level security;
alter table ai_usage enable row level security;
alter table audit_log enable row level security;

-- profiles: you see yourself; public fields of others are exposed through a view; staff see all
create policy profiles_self_read on profiles for select using (id = auth.uid() or is_staff());
create policy profiles_self_update on profiles for update using (id = auth.uid() or is_staff());
create policy profiles_self_insert on profiles for insert with check (id = auth.uid());

create or replace view public_profiles as
  select id, name, school, department, level from profiles where not suspended;
grant select on public_profiles to anon, authenticated;

-- institutions: readable by all, managed by staff
create policy inst_read on institutions for select using (true);
create policy inst_write on institutions for all using (is_staff()) with check (is_staff());

-- curriculums
create policy cur_read on curriculums for select using (
  owner = auth.uid() or is_staff()
  or (status = 'published' and visibility = 'public')
  or (status = 'published' and visibility = 'school' and institution_id is not null
      and institution_id = (select institution_id from profiles where id = auth.uid()))
);
create policy cur_insert on curriculums for insert with check (owner = auth.uid());
create policy cur_update on curriculums for update using (owner = auth.uid() or is_staff());
create policy cur_delete on curriculums for delete using (owner = auth.uid() or is_staff());

-- courses and topics inherit access from their curriculum
create policy course_read on courses for select using (
  exists (select 1 from curriculums c where c.id = curriculum_id)
);
create policy course_write on courses for all using (
  exists (select 1 from curriculums c where c.id = curriculum_id and (c.owner = auth.uid() or is_staff()))
) with check (
  exists (select 1 from curriculums c where c.id = curriculum_id and (c.owner = auth.uid() or is_staff()))
);
create policy topic_read on topics for select using (
  exists (select 1 from courses co where co.id = course_id)
);
create policy topic_write on topics for all using (
  exists (select 1 from courses co join curriculums c on c.id = co.curriculum_id
          where co.id = course_id and (c.owner = auth.uid() or is_staff()))
) with check (
  exists (select 1 from courses co join curriculums c on c.id = co.curriculum_id
          where co.id = course_id and (c.owner = auth.uid() or is_staff()))
);

create policy lt_read on lab_templates for select using (true);
create policy lt_write on lab_templates for all using (owner = auth.uid() or is_staff())
  with check (owner = auth.uid() or is_staff());

-- components
create policy comp_read on components for select using (
  owner = auth.uid() or is_staff() or is_reviewer()
  or (visibility = 'public' and status in ('community', 'verified'))
  or (visibility = 'public' and status = 'unverified' and submitted = true)
  or (owner is null and status = 'verified')
);
create policy comp_insert on components for insert with check (
  (owner = auth.uid() and status = 'unverified') or is_staff()
);
create policy comp_update on components for update using (
  (owner = auth.uid() and status <> 'verified') or is_staff() or is_reviewer()
);
create policy comp_delete on components for delete using (owner = auth.uid() or is_staff());

-- Only reviewers/staff may change trust status; owners editing a spec reset it.
create or replace function guard_component_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not (is_staff() or is_reviewer()) then
    new.status := old.status;
    new.verified_by := old.verified_by;
    if new.spec is distinct from old.spec then
      new.version := old.version + 1;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists guard_component on components;
create trigger guard_component before update on components
  for each row execute function guard_component_update();

-- scenes and readings are private to the learner
create policy scene_owner on scenes for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy scene_staff_read on scenes for select using (is_staff());
create policy read_owner on readings for all using (
  exists (select 1 from scenes s where s.id = scene_id and s.user_id = auth.uid())
) with check (
  exists (select 1 from scenes s where s.id = scene_id and s.user_id = auth.uid())
);

create policy prog_owner on progress for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy act_owner on activity_days for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy badges_read on badges for select using (true);
create policy badges_write on badges for all using (is_staff()) with check (is_staff());
create policy ub_owner on user_badges for select using (user_id = auth.uid());
create policy ub_insert on user_badges for insert with check (user_id = auth.uid());
create policy lib_owner on library_items for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy comm_read on communities for select using (true);
create policy comm_write on communities for all using (is_staff()) with check (is_staff());
create policy follow_owner on follows for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notif_owner on notifications for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notif_staff_insert on notifications for insert with check (is_staff() or is_reviewer());

-- reports: anyone signed in can file; staff handle
create policy report_insert on reports for insert with check (reporter = auth.uid());
create policy report_read on reports for select using (reporter = auth.uid() or is_staff());
create policy report_update on reports for update using (is_staff());

create policy review_read on reviews for select using (is_reviewer() or is_staff());
create policy review_insert on reviews for insert with check (is_reviewer() or is_staff());

create policy asset_owner on assets for all using (owner = auth.uid() or is_staff())
  with check (owner = auth.uid() or is_staff());
create policy usage_read on ai_usage for select using (user_id = auth.uid() or is_staff());
create policy audit_read on audit_log for select using (is_staff());

-- AI usage counter (server calls this with the user's session)
create or replace function bump_ai_usage(k text, lim int) returns boolean
language plpgsql security definer set search_path = public as $$
declare c int;
begin
  if auth.uid() is null then return false; end if;
  insert into ai_usage (user_id, day, kind, count) values (auth.uid(), current_date, k, 1)
  on conflict (user_id, day, kind) do update set count = ai_usage.count + 1
  returning count into c;
  return c <= lim;
end $$;

-- Aggregate usage visible to curriculum owners without exposing learners.
create or replace function curriculum_usage(cid uuid) returns table (topic_id uuid, learners bigint, completed bigint)
language sql stable security definer set search_path = public as $$
  select t.id, count(p.user_id), count(p.completed_at)
  from topics t
  join courses co on co.id = t.course_id
  join curriculums cu on cu.id = co.curriculum_id
  left join progress p on p.topic_id = t.id
  where cu.id = cid and (cu.owner = auth.uid() or is_staff())
  group by t.id
$$;

-- Staff only: change roles and suspension safely, with an audit trail.
create or replace function staff_set_roles(uid uuid, new_roles text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not has_role('staff') then raise exception 'staff only'; end if;
  update profiles set roles = new_roles where id = uid;
  insert into audit_log (actor, action, target_type, target_id, meta)
  values (auth.uid(), 'set_roles', 'user', uid::text, jsonb_build_object('roles', new_roles));
end $$;

create or replace function staff_set_suspended(uid uuid, flag boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'staff only'; end if;
  update profiles set suspended = flag where id = uid;
  insert into audit_log (actor, action, target_type, target_id, meta)
  values (auth.uid(), 'suspend', 'user', uid::text, jsonb_build_object('suspended', flag));
end $$;

-- Reviewer decision: updates trust status, records the review and notifies the owner.
create or replace function review_component(cid uuid, decision text, note text) returns void
language plpgsql security definer set search_path = public as $$
declare o uuid; nm text;
begin
  if not is_reviewer() then raise exception 'reviewers only'; end if;
  select owner, name into o, nm from components where id = cid;
  if decision = 'verified' then
    update components set status = 'verified', verified_by = auth.uid(), visibility = 'public', submitted = false where id = cid;
  elsif decision = 'rejected' then
    update components set status = 'rejected', submitted = false where id = cid;
  elsif decision = 'changes_requested' then
    update components set status = 'unverified', submitted = false where id = cid;
  else
    raise exception 'bad decision';
  end if;
  insert into reviews (target_type, target_id, reviewer, decision, notes)
  values ('component', cid, auth.uid(), decision, note);
  if o is not null then
    insert into notifications (user_id, kind, title, body, link)
    values (o, 'review', 'Review result: ' || nm, coalesce(note, decision), '/library');
  end if;
end $$;

create or replace function review_curriculum(cid uuid, decision text, note text) returns void
language plpgsql security definer set search_path = public as $$
declare o uuid; nm text;
begin
  if not is_reviewer() then raise exception 'reviewers only'; end if;
  select owner, title into o, nm from curriculums where id = cid;
  if decision = 'verified' then
    update curriculums set status = 'published', updated_at = now() where id = cid;
  elsif decision = 'rejected' then
    update curriculums set status = 'rejected', updated_at = now() where id = cid;
  elsif decision = 'changes_requested' then
    update curriculums set status = 'draft', updated_at = now() where id = cid;
  else
    raise exception 'bad decision';
  end if;
  insert into reviews (target_type, target_id, reviewer, decision, notes)
  values ('curriculum', cid, auth.uid(), decision, note);
  if o is not null then
    insert into notifications (user_id, kind, title, body, link)
    values (o, 'review', 'Review result: ' || nm, coalesce(note, decision), '/library');
  end if;
end $$;

-- Staff removal of reported content.
create or replace function staff_remove_content(ttype text, tid uuid, why text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_staff() then raise exception 'staff only'; end if;
  if ttype = 'component' then
    update components set visibility = 'private', status = 'rejected', submitted = false where id = tid;
  elsif ttype = 'curriculum' then
    update curriculums set status = 'removed', visibility = 'private' where id = tid;
  else
    raise exception 'unsupported target';
  end if;
  insert into audit_log (actor, action, target_type, target_id, meta)
  values (auth.uid(), 'remove_content', ttype, tid::text, jsonb_build_object('reason', why));
end $$;

-- Mark an owner's component as shared "community" once used successfully by others (staff can run on a schedule).
create or replace function promote_community_components(min_uses int default 5) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_staff() then raise exception 'staff only'; end if;
  with promoted as (
    update components c set status = 'community'
    where c.status = 'unverified' and c.visibility = 'public'
      and (select count(*) from library_items l where l.item_type = 'component' and l.item_id = c.id) >= min_uses
    returning 1
  ) select count(*) into n from promoted;
  return n;
end $$;
