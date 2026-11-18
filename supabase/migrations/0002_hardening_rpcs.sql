-- Incremental Hardening Migration: Advisory Locks, Rate Limiting, Account Cleanup, & Workout/Baseline RPCs
-- Safe to run idempotently on already-provisioned CalGym Supabase projects after 0001_initial_schema.sql.

-- 1. Serialize optional global AI quota check and prune ai_scan_usage rows older than 30 days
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
  if random() < 0.1 then
    delete from public.ai_scan_usage
    where user_id = p_user_id
      and scan_date < to_char((current_date - interval '30 days')::date, 'YYYY-MM-DD');
  end if;

  if p_global_limit is not null and p_global_limit > 0 then
    perform pg_advisory_xact_lock(hashtext('ai_scan_global:' || p_scan_date));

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

revoke all on function public.increment_ai_scan_if_under_limit(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.increment_ai_scan_if_under_limit(uuid, text, integer, integer) to service_role;

-- 2. Shared multi-instance API rate limiter (with opportunistic pruning of rows > 1 day)
create table if not exists public.api_rate_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  bucket text not null,
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, bucket)
);

create index if not exists idx_api_rate_limits_window_started_at
  on public.api_rate_limits(window_started_at);

alter table public.api_rate_limits enable row level security;

create or replace function public.consume_api_rate_limit(
  p_user_id uuid,
  p_bucket text,
  p_window_seconds integer,
  p_max_requests integer
)
returns table (
  allowed boolean,
  remaining integer
)
language plpgsql
security definer set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_cutoff timestamptz := v_now - make_interval(secs => greatest(1, p_window_seconds));
  v_max integer := greatest(1, p_max_requests);
  v_count integer;
begin
  if random() < 0.05 then
    delete from public.api_rate_limits
    where window_started_at < v_now - interval '1 day';
  end if;

  insert into public.api_rate_limits (user_id, bucket, window_started_at, request_count)
  values (p_user_id, p_bucket, v_now, 1)
  on conflict (user_id, bucket)
  do update set
    window_started_at = case
      when public.api_rate_limits.window_started_at <= v_cutoff then v_now
      else public.api_rate_limits.window_started_at
    end,
    request_count = case
      when public.api_rate_limits.window_started_at <= v_cutoff then 1
      else public.api_rate_limits.request_count + 1
    end
  where public.api_rate_limits.window_started_at <= v_cutoff
     or public.api_rate_limits.request_count < v_max
  returning request_count into v_count;

  if v_count is null then
    return query select false, 0;
    return;
  end if;

  return query select true, greatest(0, v_max - v_count);
end;
$$;

revoke all on function public.consume_api_rate_limit(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_api_rate_limit(uuid, text, integer, integer) to service_role;

-- 3. Recompute and persist PR flags across all workout sets owned by the caller
create or replace function public.sync_workout_pr_flags(
  p_user_id uuid default auth.uid()
)
returns void
language plpgsql
security invoker set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_target uuid := coalesce(p_user_id, auth.uid());
begin
  if v_caller is null or v_target is null or v_caller is distinct from v_target then
    raise exception 'Unauthorized';
  end if;

  with evaluated as (
    select
      ws.id,
      case
        when ws.completed = true
          and e.tracking_type = 'strength'
          and ws.weight_kg is not null and ws.weight_kg > 0
          and ws.reps is not null and ws.reps > 0
        then
          case
            when ws.reps = 1 then ws.weight_kg
            else ws.weight_kg * (1.0 + ws.reps::double precision / 30.0)
          end
        else 0::double precision
      end as est_1rm,
      ws.exercise_id,
      ws.created_at
    from public.workout_sets ws
    join public.exercises e on e.id = ws.exercise_id
    where ws.user_id = v_target
  ),
  ranked as (
    select
      id,
      case
        when est_1rm > 0
          and est_1rm > coalesce(
            max(case when est_1rm > 0 then est_1rm else null end) over (
              partition by exercise_id
              order by created_at asc, id asc
              rows between unbounded preceding and 1 preceding
            ),
            0::double precision
          ) + 1e-6
        then true
        else false
      end as should_be_pr
    from evaluated
  )
  update public.workout_sets target
  set is_pr = ranked.should_be_pr
  from ranked
  where target.id = ranked.id
    and target.user_id = v_target
    and target.is_pr is distinct from ranked.should_be_pr;
end;
$$;

revoke all on function public.sync_workout_pr_flags(uuid) from public, anon;
grant execute on function public.sync_workout_pr_flags(uuid) to authenticated, service_role;

-- 4. Atomically save workout session, upsert/prune sets, and sync PR flags in one transaction
create or replace function public.save_workout_session_atomic(
  p_session_id uuid,
  p_template_id uuid,
  p_name text,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_notes text,
  p_sets jsonb default '[]'::jsonb
)
returns void
language plpgsql
security invoker set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_existing_owner uuid;
  v_safe_template_id uuid;
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;

  select user_id into v_existing_owner
  from public.workout_sessions
  where id = p_session_id;

  if v_existing_owner is not null and v_existing_owner is distinct from v_user_id then
    raise exception 'Unauthorized';
  end if;

  if p_template_id is not null then
    select wt.id into v_safe_template_id
    from public.workout_templates wt
    where wt.id = p_template_id and wt.user_id = v_user_id;
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(coalesce(p_sets, '[]'::jsonb)) as x(exercise_id uuid)
    where x.exercise_id is not null
      and not exists (
        select 1 from public.exercises e
        where e.id = x.exercise_id and (e.user_id is null or e.user_id = v_user_id)
      )
  ) then
    raise exception 'Unauthorized exercise reference';
  end if;

  insert into public.workout_sessions (
    id, user_id, template_id, name, started_at, ended_at, notes
  )
  values (
    p_session_id,
    v_user_id,
    v_safe_template_id,
    coalesce(nullif(btrim(p_name), ''), 'Workout Session'),
    p_started_at,
    p_ended_at,
    p_notes
  )
  on conflict (id) do update set
    template_id = excluded.template_id,
    name = excluded.name,
    started_at = excluded.started_at,
    ended_at = excluded.ended_at,
    notes = excluded.notes
  where public.workout_sessions.user_id = v_user_id;

  delete from public.workout_sets ws
  where ws.session_id = p_session_id
    and ws.user_id = v_user_id
    and ws.id not in (
      select x.id
      from jsonb_to_recordset(coalesce(p_sets, '[]'::jsonb)) as x(id uuid)
      where x.id is not null
    );

  insert into public.workout_sets (
    id,
    session_id,
    user_id,
    exercise_id,
    set_number,
    weight_kg,
    reps,
    duration_min,
    distance_km,
    completed,
    is_pr,
    created_at
  )
  select
    x.id,
    p_session_id,
    v_user_id,
    x.exercise_id,
    greatest(1, coalesce(x.set_number, 1)),
    x.weight_kg,
    x.reps,
    x.duration_min,
    x.distance_km,
    coalesce(x.completed, true),
    coalesce(x.is_pr, false),
    coalesce(x.created_at, now())
  from jsonb_to_recordset(coalesce(p_sets, '[]'::jsonb)) as x(
    id uuid,
    exercise_id uuid,
    set_number integer,
    weight_kg double precision,
    reps integer,
    duration_min double precision,
    distance_km double precision,
    completed boolean,
    is_pr boolean,
    created_at timestamptz
  )
  on conflict (id) do update set
    session_id = excluded.session_id,
    exercise_id = excluded.exercise_id,
    set_number = excluded.set_number,
    weight_kg = excluded.weight_kg,
    reps = excluded.reps,
    duration_min = excluded.duration_min,
    distance_km = excluded.distance_km,
    completed = excluded.completed,
    is_pr = excluded.is_pr,
    created_at = excluded.created_at
  where public.workout_sets.user_id = v_user_id;

  perform public.sync_workout_pr_flags(v_user_id);
end;
$$;

revoke all on function public.save_workout_session_atomic(uuid, uuid, text, timestamptz, timestamptz, text, jsonb) from public, anon;
grant execute on function public.save_workout_session_atomic(uuid, uuid, text, timestamptz, timestamptz, text, jsonb) to authenticated, service_role;

-- 5. Return compact per-exercise PR & Last Session baselines so 90-day startup stays accurate
create or replace function public.get_exercise_baselines(
  p_before_started_at timestamptz default null
)
returns table (
  exercise_id uuid,
  best_1rm_before_window double precision,
  last_session_id uuid,
  last_session_name text,
  last_started_at timestamptz,
  last_sets jsonb
)
language plpgsql
security invoker set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Unauthorized';
  end if;

  return query
  with prior_best as (
    select
      ws.exercise_id,
      max(
        case
          when ws.reps = 1 then ws.weight_kg
          else ws.weight_kg * (1.0 + ws.reps::double precision / 30.0)
        end
      ) as best_1rm
    from public.workout_sets ws
    join public.workout_sessions s on s.id = ws.session_id
    join public.exercises e on e.id = ws.exercise_id
    where ws.user_id = v_user_id
      and s.user_id = v_user_id
      and ws.completed = true
      and e.tracking_type = 'strength'
      and ws.weight_kg is not null and ws.weight_kg > 0
      and ws.reps is not null and ws.reps > 0
      and (p_before_started_at is null or s.started_at < p_before_started_at)
    group by ws.exercise_id
  ),
  latest_sess as (
    select distinct on (ws.exercise_id)
      ws.exercise_id,
      s.id as session_id,
      s.name as session_name,
      s.started_at
    from public.workout_sets ws
    join public.workout_sessions s on s.id = ws.session_id
    where ws.user_id = v_user_id
      and s.user_id = v_user_id
      and ws.completed = true
    order by ws.exercise_id, s.started_at desc, coalesce(s.ended_at, s.started_at) desc
  ),
  latest_sets as (
    select
      ls.exercise_id,
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'exercise_id', ws.exercise_id,
            'set_number', ws.set_number,
            'weight_kg', ws.weight_kg,
            'reps', ws.reps,
            'duration_min', ws.duration_min,
            'distance_km', ws.distance_km,
            'completed', ws.completed
          )
          order by ws.set_number asc
        ),
        '[]'::jsonb
      ) as sets_json
    from latest_sess ls
    join public.workout_sets ws
      on ws.session_id = ls.session_id
     and ws.exercise_id = ls.exercise_id
     and ws.user_id = v_user_id
     and ws.completed = true
    group by ls.exercise_id
  ),
  all_ex as (
    select pb.exercise_id from prior_best pb
    union
    select ls.exercise_id from latest_sess ls
  )
  select
    ae.exercise_id,
    coalesce(pb.best_1rm, 0::double precision) as best_1rm_before_window,
    ls.session_id as last_session_id,
    ls.session_name as last_session_name,
    ls.started_at as last_started_at,
    coalesce(lsets.sets_json, '[]'::jsonb) as last_sets
  from all_ex ae
  left join prior_best pb on pb.exercise_id = ae.exercise_id
  left join latest_sess ls on ls.exercise_id = ae.exercise_id
  left join latest_sets lsets on lsets.exercise_id = ae.exercise_id;
end;
$$;

revoke all on function public.get_exercise_baselines(timestamptz) from public, anon;
grant execute on function public.get_exercise_baselines(timestamptz) to authenticated, service_role;

-- 6. Atomically erase all user-owned public rows before removing auth.users
create or replace function public.delete_user_account_data(
  p_user_id uuid
)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  delete from public.workout_sets where user_id = p_user_id;
  delete from public.workout_sessions where user_id = p_user_id;
  delete from public.workout_template_exercises where user_id = p_user_id;
  delete from public.workout_templates where user_id = p_user_id;
  delete from public.exercises where user_id = p_user_id and is_custom = true;
  delete from public.food_logs where user_id = p_user_id;
  delete from public.saved_foods where user_id = p_user_id;
  delete from public.body_metrics where user_id = p_user_id;
  delete from public.ai_scan_usage where user_id = p_user_id;
  delete from public.api_rate_limits where user_id = p_user_id;
  delete from public.profiles where id = p_user_id;
end;
$$;

revoke all on function public.delete_user_account_data(uuid) from public, anon, authenticated;
grant execute on function public.delete_user_account_data(uuid) to service_role;

-- 7. Lock down trigger helper privileges & optimize all RLS policies (InitPlan + covering FK indexes)
do $$
begin
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'handle_new_user'
  ) then
    execute 'revoke all on function public.handle_new_user() from public, anon, authenticated';
  end if;
  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'rls_auto_enable'
  ) then
    execute 'revoke all on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end;
$$;

create index if not exists idx_saved_foods_user_id on public.saved_foods(user_id);
create index if not exists idx_exercises_user_id on public.exercises(user_id);
create index if not exists idx_workout_templates_user_id on public.workout_templates(user_id);
create index if not exists idx_workout_template_exercises_user_id on public.workout_template_exercises(user_id);
create index if not exists idx_workout_template_exercises_template_id on public.workout_template_exercises(template_id);
create index if not exists idx_workout_template_exercises_exercise_id on public.workout_template_exercises(exercise_id);
create index if not exists idx_workout_sessions_template_id on public.workout_sessions(template_id);
create index if not exists idx_workout_sets_session_id on public.workout_sets(session_id);
create index if not exists idx_workout_sets_exercise_id on public.workout_sets(exercise_id);

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select
  using ((select auth.uid()) = id);

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  with check ((select auth.uid()) = id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "Users can view own scan usage" on public.ai_scan_usage;
create policy "Users can view own scan usage"
  on public.ai_scan_usage for select
  using ((select auth.uid()) = user_id);

drop policy if exists "Users manage own food_logs" on public.food_logs;
create policy "Users manage own food_logs"
  on public.food_logs for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own saved_foods" on public.saved_foods;
create policy "Users manage own saved_foods"
  on public.saved_foods for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can view global and own custom exercises" on public.exercises;
create policy "Users can view global and own custom exercises"
  on public.exercises for select
  using (user_id is null or (select auth.uid()) = user_id);

drop policy if exists "Users can insert own custom exercises" on public.exercises;
create policy "Users can insert own custom exercises"
  on public.exercises for insert
  with check ((select auth.uid()) = user_id and is_custom = true);

drop policy if exists "Users can update own custom exercises" on public.exercises;
create policy "Users can update own custom exercises"
  on public.exercises for update
  using ((select auth.uid()) = user_id and is_custom = true)
  with check ((select auth.uid()) = user_id and is_custom = true);

drop policy if exists "Users can delete own custom exercises" on public.exercises;
create policy "Users can delete own custom exercises"
  on public.exercises for delete
  using ((select auth.uid()) = user_id and is_custom = true);

drop policy if exists "Users manage own workout_templates" on public.workout_templates;
create policy "Users manage own workout_templates"
  on public.workout_templates for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own workout_sessions" on public.workout_sessions;
create policy "Users manage own workout_sessions"
  on public.workout_sessions for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own body_metrics" on public.body_metrics;
create policy "Users manage own body_metrics"
  on public.body_metrics for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage own workout_template_exercises" on public.workout_template_exercises;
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

drop policy if exists "Users manage own workout_sets" on public.workout_sets;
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
