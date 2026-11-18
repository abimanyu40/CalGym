-- CalGym V1 Initial Schema, Triggers, RLS Policies, Atomic Scan RPCs, and Exercise Seed

create extension if not exists "pgcrypto";

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  weight_unit text not null default 'kg' check (weight_unit in ('kg', 'lbs')),
  timezone text not null default 'Asia/Jakarta',
  calorie_target_kcal integer not null default 2200 check (calorie_target_kcal between 500 and 15000),
  protein_target_g integer not null default 160 check (protein_target_g between 10 and 1000),
  carbs_target_g integer not null default 220 check (carbs_target_g between 0 and 2000),
  fat_target_g integer not null default 70 check (fat_target_g between 10 and 500),
  default_rest_sec integer not null default 90 check (default_rest_sec between 15 and 600),
  theme text not null default 'system' check (theme in ('light', 'dark', 'system')),
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  using ((select auth.uid()) = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check ((select auth.uid()) = id);

create policy "Users can update own profile"
  on public.profiles for update
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Trigger to auto-create profile row on auth.users signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Backfill profiles for any users created before this migration was applied
insert into public.profiles (id, email)
select id, coalesce(email, '')
from auth.users
on conflict (id) do nothing;

-- 2. AI Scan Usage (Server-managed quota ledger per user local date)
create table if not exists public.ai_scan_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scan_date text not null check (scan_date ~ '^\d{4}-\d{2}-\d{2}$'),
  scan_count integer not null default 0 check (scan_count >= 0),
  updated_at timestamptz not null default now(),
  unique (user_id, scan_date)
);

alter table public.ai_scan_usage enable row level security;

create policy "Users can view own scan usage"
  on public.ai_scan_usage for select
  using ((select auth.uid()) = user_id);

-- Atomic RPC: Reserve 1 AI scan if under user limit and optional global limit
create or replace function public.increment_ai_scan_if_under_limit(
  p_user_id uuid,
  p_scan_date text,
  p_user_limit integer,
  p_global_limit integer default null
)
returns table (
  allowed boolean,
  new_count integer,
  reason text
)
language plpgsql
security definer set search_path = public
as $$
declare
  v_global_used integer;
  v_user_count integer;
begin
  if p_global_limit is not null and p_global_limit > 0 then
    select coalesce(sum(scan_count), 0)
      into v_global_used
      from public.ai_scan_usage
      where scan_date = p_scan_date;

    if v_global_used >= p_global_limit then
      select coalesce(scan_count, 0)
        into v_user_count
        from public.ai_scan_usage
        where user_id = p_user_id and scan_date = p_scan_date;
      return query select false, coalesce(v_user_count, 0), 'GLOBAL_LIMIT_REACHED'::text;
      return;
    end if;
  end if;

  insert into public.ai_scan_usage (user_id, scan_date, scan_count, updated_at)
  values (p_user_id, p_scan_date, 1, now())
  on conflict (user_id, scan_date)
  do update set
    scan_count = public.ai_scan_usage.scan_count + 1,
    updated_at = now()
  where public.ai_scan_usage.scan_count < p_user_limit
  returning scan_count into v_user_count;

  if v_user_count is null then
    select coalesce(scan_count, p_user_limit)
      into v_user_count
      from public.ai_scan_usage
      where user_id = p_user_id and scan_date = p_scan_date;
    return query select false, coalesce(v_user_count, p_user_limit), 'USER_LIMIT_REACHED'::text;
    return;
  end if;

  return query select true, v_user_count, 'OK'::text;
end;
$$;

-- Atomic RPC: Refund 1 AI scan on upstream AI failure/timeout
create or replace function public.decrement_ai_scan(
  p_user_id uuid,
  p_scan_date text
)
returns integer
language plpgsql
security definer set search_path = public
as $$
declare
  v_new_count integer;
begin
  update public.ai_scan_usage
  set
    scan_count = greatest(0, scan_count - 1),
    updated_at = now()
  where user_id = p_user_id and scan_date = p_scan_date
  returning scan_count into v_new_count;

  return coalesce(v_new_count, 0);
end;
$$;

revoke all on function public.increment_ai_scan_if_under_limit(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.increment_ai_scan_if_under_limit(uuid, text, integer, integer) to service_role;

revoke all on function public.decrement_ai_scan(uuid, text) from public, anon, authenticated;
grant execute on function public.decrement_ai_scan(uuid, text) to service_role;

-- 3. Food Logs
create table if not exists public.food_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date text not null check (log_date ~ '^\d{4}-\d{2}-\d{2}$'),
  meal_type text not null check (meal_type in ('breakfast', 'lunch', 'dinner', 'snack')),
  name text not null,
  servings numeric(8, 2) not null default 1 check (servings > 0),
  calories_kcal integer not null check (calories_kcal >= 0),
  protein_g numeric(8, 1) not null default 0 check (protein_g >= 0),
  carbs_g numeric(8, 1) not null default 0 check (carbs_g >= 0),
  fat_g numeric(8, 1) not null default 0 check (fat_g >= 0),
  source text not null default 'manual' check (source in ('manual', 'ai_photo', 'saved')),
  created_at timestamptz not null default now()
);

create index if not exists idx_food_logs_user_date on public.food_logs(user_id, log_date);
alter table public.food_logs enable row level security;

create policy "Users manage own food_logs"
  on public.food_logs for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 4. Saved Foods
create table if not exists public.saved_foods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  serving_label text not null default '1 serving',
  calories_kcal integer not null check (calories_kcal >= 0),
  protein_g numeric(8, 1) not null default 0 check (protein_g >= 0),
  carbs_g numeric(8, 1) not null default 0 check (carbs_g >= 0),
  fat_g numeric(8, 1) not null default 0 check (fat_g >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_saved_foods_user_id on public.saved_foods(user_id);
alter table public.saved_foods enable row level security;

create policy "Users manage own saved_foods"
  on public.saved_foods for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 5. Exercises (Global seeded exercises have user_id IS NULL and is_custom = false)
create table if not exists public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  muscle_group text not null,
  equipment text not null,
  tracking_type text not null check (tracking_type in ('strength', 'cardio')),
  image_url text,
  is_custom boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_exercises_user_id on public.exercises(user_id);
alter table public.exercises enable row level security;

create policy "Users can view global and own custom exercises"
  on public.exercises for select
  using (user_id is null or (select auth.uid()) = user_id);

create policy "Users can insert own custom exercises"
  on public.exercises for insert
  with check ((select auth.uid()) = user_id and is_custom = true);

create policy "Users can update own custom exercises"
  on public.exercises for update
  using ((select auth.uid()) = user_id and is_custom = true)
  with check ((select auth.uid()) = user_id and is_custom = true);

create policy "Users can delete own custom exercises"
  on public.exercises for delete
  using ((select auth.uid()) = user_id and is_custom = true);

-- 6. Workout Templates
create table if not exists public.workout_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_workout_templates_user_id on public.workout_templates(user_id);
alter table public.workout_templates enable row level security;

create policy "Users manage own workout_templates"
  on public.workout_templates for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 7. Workout Template Exercises
create table if not exists public.workout_template_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  template_id uuid not null references public.workout_templates(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  sort_order integer not null default 0,
  target_sets integer not null default 3 check (target_sets between 1 and 20),
  target_reps integer not null default 10 check (target_reps between 1 and 200),
  rest_sec integer not null default 90 check (rest_sec between 15 and 600)
);

create index if not exists idx_workout_template_exercises_user_id on public.workout_template_exercises(user_id);
create index if not exists idx_workout_template_exercises_template_id on public.workout_template_exercises(template_id);
create index if not exists idx_workout_template_exercises_exercise_id on public.workout_template_exercises(exercise_id);
alter table public.workout_template_exercises enable row level security;

create policy "Users manage own workout_template_exercises"
  on public.workout_template_exercises for all
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workout_templates wt
      where wt.id = template_id and wt.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.exercises e
      where e.id = exercise_id and (e.user_id is null or e.user_id = (select auth.uid()))
    )
  );

-- 8. Workout Sessions
create table if not exists public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  template_id uuid references public.workout_templates(id) on delete set null,
  name text not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  notes text
);

create index if not exists idx_workout_sessions_user_started on public.workout_sessions(user_id, started_at);
create index if not exists idx_workout_sessions_template_id on public.workout_sessions(template_id);
alter table public.workout_sessions enable row level security;

create policy "Users manage own workout_sessions"
  on public.workout_sessions for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 9. Workout Sets (Full precision weight_kg and distance_km)
create table if not exists public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.workout_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  exercise_id uuid not null references public.exercises(id) on delete restrict,
  set_number integer not null check (set_number >= 1),
  weight_kg double precision,
  reps integer,
  duration_min double precision,
  distance_km double precision,
  completed boolean not null default true,
  is_pr boolean not null default false,
  created_at timestamptz not null default now(),
  constraint workout_sets_strength_or_cardio_check check (
    (weight_kg is not null and weight_kg >= 0 and reps is not null and reps > 0)
    or
    (coalesce(duration_min, 0) > 0 or coalesce(distance_km, 0) > 0)
  )
);

create index if not exists idx_workout_sets_user_exercise on public.workout_sets(user_id, exercise_id);
create index if not exists idx_workout_sets_session_id on public.workout_sets(session_id);
create index if not exists idx_workout_sets_exercise_id on public.workout_sets(exercise_id);
alter table public.workout_sets enable row level security;

create policy "Users manage own workout_sets"
  on public.workout_sets for all
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.workout_sessions ws
      where ws.id = session_id and ws.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.exercises e
      where e.id = exercise_id and (e.user_id is null or e.user_id = (select auth.uid()))
    )
  );

-- 10. Body Metrics (Full precision weight_kg)
create table if not exists public.body_metrics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date text not null check (log_date ~ '^\d{4}-\d{2}-\d{2}$'),
  weight_kg double precision not null check (weight_kg > 0),
  body_fat_pct numeric(4, 1) check (body_fat_pct is null or (body_fat_pct > 0 and body_fat_pct < 80)),
  created_at timestamptz not null default now(),
  unique (user_id, log_date)
);

create index if not exists idx_body_metrics_user_date on public.body_metrics(user_id, log_date);
alter table public.body_metrics enable row level security;

create policy "Users manage own body_metrics"
  on public.body_metrics for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Seed Pre-Built Exercise Catalog (image_url is null in V1 initial seed)
insert into public.exercises (id, user_id, name, muscle_group, equipment, tracking_type, image_url, is_custom)
values
  ('10000000-0000-4000-8000-000000000001', null, 'Barbell Bench Press', 'Chest', 'Barbell', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000002', null, 'Incline Dumbbell Press', 'Chest', 'Dumbbell', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000003', null, 'Cable Chest Fly', 'Chest', 'Cable', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000004', null, 'Lat Pulldown', 'Back', 'Cable', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000005', null, 'Seated Cable Row', 'Back', 'Cable', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000006', null, 'Barbell Bent-Over Row', 'Back', 'Barbell', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000007', null, 'Overhead Barbell Press', 'Shoulders', 'Barbell', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000008', null, 'Dumbbell Lateral Raise', 'Shoulders', 'Dumbbell', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000009', null, 'Rope Face Pull', 'Shoulders', 'Cable', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000010', null, 'Dumbbell Hammer Curl', 'Biceps', 'Dumbbell', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000011', null, 'EZ-Bar Bicep Curl', 'Biceps', 'Barbell', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000012', null, 'Tricep Rope Pushdown', 'Triceps', 'Cable', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000013', null, 'Overhead Cable Tricep Extension', 'Triceps', 'Cable', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000014', null, 'Barbell Back Squat', 'Legs', 'Barbell', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000015', null, 'Leg Press', 'Legs', 'Machine', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000016', null, 'Romanian Deadlift', 'Legs', 'Barbell', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000017', null, 'Seated Leg Curl', 'Legs', 'Machine', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000018', null, 'Hanging Leg Raise', 'Core', 'Bodyweight', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000019', null, 'Cable Crunch', 'Core', 'Cable', 'strength', null, false),
  ('10000000-0000-4000-8000-000000000020', null, 'Treadmill Run', 'Cardio', 'Machine', 'cardio', null, false),
  ('10000000-0000-4000-8000-000000000021', null, 'Stationary Bike', 'Cardio', 'Machine', 'cardio', null, false),
  ('10000000-0000-4000-8000-000000000022', null, 'Rowing Machine', 'Cardio', 'Machine', 'cardio', null, false),
  ('10000000-0000-4000-8000-000000000023', null, 'Stair Climber', 'Cardio', 'Machine', 'cardio', null, false)
on conflict (id) do nothing;

-- Table & Schema Privileges for Supabase PostgREST Roles (RLS policies still enforce row ownership)
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to authenticated, service_role;
grant all on all sequences in schema public to authenticated, service_role;
grant select on public.exercises to anon;
alter default privileges in schema public grant all on tables to authenticated, service_role;
alter default privileges in schema public grant all on sequences to authenticated, service_role;
