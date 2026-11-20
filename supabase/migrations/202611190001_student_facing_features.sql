-- Student-owned further study, work-interest, and custom-skill records.
-- Also verifies the employment status labels and at-most-one-current-row invariant
-- before relying on (or adding) the existing intended employment index.

do $$
declare
  status_count integer;
  index_definition text;
begin
  if to_regclass('public.employment_statuses') is null
     or to_regclass('public.employment_history') is null then
    raise exception 'Required employment lookup/history tables are missing';
  end if;

  if to_regclass('public.student_further_studies') is not null
     or to_regclass('public.work_interest_options') is not null
     or to_regclass('public.student_work_interests') is not null
     or to_regclass('public.student_custom_skills') is not null then
    raise exception 'A new student-facing feature table already exists; inspect it before applying this migration';
  end if;

  if to_regprocedure('public.save_student_employment_status(uuid,text,text,text,text,text)') is not null then
    raise exception 'save_student_employment_status already exists; inspect it before applying this migration';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'employment_statuses' and column_name = 'id'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'employment_statuses' and column_name = 'name'
  ) then
    raise exception 'employment_statuses must have id and name columns';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'employment_history' and column_name = 'student_id'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'employment_history' and column_name = 'is_current'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'employment_history' and column_name = 'employment_status_id'
  ) then
    raise exception 'employment_history is missing required student/status/current columns';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'employment_history'
      and column_name in ('job_title', 'employer_name', 'country', 'state', 'city')
      and is_nullable = 'NO'
  ) or (
    select count(*) from information_schema.columns
    where table_schema = 'public'
      and table_name = 'employment_history'
      and column_name in ('job_title', 'employer_name', 'country', 'state', 'city')
  ) <> 5 then
    raise exception 'employment_history job/employer/location columns must exist and permit null status-only values';
  end if;

  if not exists (
    select 1
    from pg_constraint c
    join pg_attribute local_id on local_id.attrelid = c.conrelid and local_id.attname = 'student_id'
    join pg_attribute target_id on target_id.attrelid = c.confrelid and target_id.attname = 'id'
    where c.conrelid = 'public.employment_history'::regclass
      and c.confrelid = 'auth.users'::regclass
      and c.contype = 'f'
      and c.conkey = array[local_id.attnum]::smallint[]
      and c.confkey = array[target_id.attnum]::smallint[]
  ) then
    raise exception 'employment_history.student_id must reference auth.users(id)';
  end if;

  if not exists (
    select 1
    from pg_constraint c
    join pg_attribute local_status on local_status.attrelid = c.conrelid and local_status.attname = 'employment_status_id'
    join pg_attribute target_id on target_id.attrelid = c.confrelid and target_id.attname = 'id'
    where c.conrelid = 'public.employment_history'::regclass
      and c.confrelid = 'public.employment_statuses'::regclass
      and c.contype = 'f'
      and c.conkey = array[local_status.attnum]::smallint[]
      and c.confkey = array[target_id.attnum]::smallint[]
  ) then
    raise exception 'employment_history.employment_status_id must reference employment_statuses(id)';
  end if;

  select count(*) into status_count
  from public.employment_statuses
  where lower(btrim(name)) = 'unemployed';
  if status_count <> 1 then
    raise exception 'Expected exactly one Unemployed status; found %', status_count;
  end if;

  select count(*) into status_count
  from public.employment_statuses
  where lower(btrim(name)) = 'further studies';
  if status_count <> 1 then
    raise exception 'Expected exactly one Further Studies status; found %', status_count;
  end if;

  if exists (
    select 1 from public.employment_history
    where is_current is true
    group by student_id having count(*) > 1
  ) then
    raise exception 'Resolve duplicate current employment/status records before continuing';
  end if;

  select indexdef into index_definition
  from pg_indexes
  where schemaname = 'public' and indexname = 'employment_history_one_current_per_student';

  if index_definition is not null
     and (index_definition !~* 'unique index'
       or index_definition !~* '\(student_id\)'
       or index_definition !~* 'where \(is_current = true\)') then
    raise exception 'employment_history_one_current_per_student exists with an unexpected definition: %', index_definition;
  end if;
end $$;

-- The corresponding index was introduced in 202610250002. Recreate it only if
-- the live database does not currently have that intended definition.
create unique index if not exists employment_history_one_current_per_student
  on public.employment_history (student_id) where is_current = true;

-- SECURITY INVOKER keeps the caller's existing employment_history RLS policies
-- in force. No end_date is inferred: the checked-in application and migrations
-- define no employment date convention, so any existing value is preserved.
create function public.save_student_employment_status(
  p_status_id uuid,
  p_job_title text,
  p_employer_name text,
  p_country text,
  p_state text,
  p_city text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_student_id uuid := auth.uid();
  v_status_name text;
  v_status_only boolean;
  v_current_id uuid;
  v_current_status_id uuid;
  v_current_status_name text;
  v_current_status_only boolean;
  v_rows integer;
begin
  if v_student_id is null then
    raise exception 'Authentication is required';
  end if;

  select name into v_status_name
  from public.employment_statuses
  where id = p_status_id;
  if not found then
    raise exception 'The selected employment status does not exist';
  end if;

  v_status_only := lower(btrim(v_status_name)) in ('unemployed', 'further studies');
  if v_status_only and (
    p_job_title is not null or p_employer_name is not null or
    p_country is not null or p_state is not null or p_city is not null
  ) then
    raise exception 'Unemployed and Further Studies records cannot include job, employer, or employment-location details';
  end if;

  -- Serialize calls for this authenticated student, including the no-current-row case.
  perform pg_catalog.pg_advisory_xact_lock(0, pg_catalog.hashtext(v_student_id::text));

  select eh.id, eh.employment_status_id, es.name
    into v_current_id, v_current_status_id, v_current_status_name
  from public.employment_history as eh
  join public.employment_statuses as es on es.id = eh.employment_status_id
  where eh.student_id = v_student_id and eh.is_current is true
  for update of eh;

  if v_current_id is not null then
    v_current_status_only := lower(btrim(v_current_status_name)) in ('unemployed', 'further studies');

    if v_current_status_only = v_status_only
       and (not v_status_only or lower(btrim(v_current_status_name)) = lower(btrim(v_status_name))) then
      if v_status_only then
        -- Preserve legacy values in a same-kind status row; never rewrite them from UI details.
        update public.employment_history
        set employment_status_id = p_status_id
        where id = v_current_id and student_id = v_student_id and is_current is true;
      else
        update public.employment_history
        set employment_status_id = p_status_id,
            job_title = p_job_title,
            employer_name = p_employer_name,
            country = p_country,
            state = p_state,
            city = p_city
        where id = v_current_id and student_id = v_student_id and is_current is true;
      end if;
      return;
    end if;

    update public.employment_history
    set is_current = false
    where id = v_current_id and student_id = v_student_id and is_current is true;
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then
      raise exception 'The current employment/status record could not be archived';
    end if;
  end if;

  insert into public.employment_history (
    student_id, employment_status_id, job_title, employer_name,
    country, state, city, is_current
  ) values (
    v_student_id, p_status_id,
    case when v_status_only then null else p_job_title end,
    case when v_status_only then null else p_employer_name end,
    case when v_status_only then null else p_country end,
    case when v_status_only then null else p_state end,
    case when v_status_only then null else p_city end,
    true
  );
end;
$$;

revoke all privileges on function public.save_student_employment_status(uuid,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.save_student_employment_status(uuid,text,text,text,text,text) to authenticated;

create table if not exists public.student_further_studies (
  student_id uuid primary key references auth.users(id) on delete cascade,
  institution_name text not null check (length(btrim(institution_name)) > 0),
  city text not null check (length(btrim(city)) > 0),
  country text not null check (length(btrim(country)) > 0),
  is_current boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.work_interest_options (
  code text primary key,
  label text not null unique,
  is_active boolean not null default true,
  is_custom boolean not null default false
);

insert into public.work_interest_options (code, label, is_active, is_custom)
values
  ('career_growth', 'Career growth', true, false),
  ('leadership', 'Leadership', true, false),
  ('research', 'Research', true, false),
  ('entrepreneurship', 'Entrepreneurship', true, false),
  ('public_service', 'Public service', true, false),
  ('education', 'Education', true, false),
  ('technology', 'Technology', true, false),
  ('healthcare', 'Healthcare', true, false),
  ('finance', 'Finance', true, false),
  ('consulting', 'Consulting', true, false),
  ('community_development', 'Community development', true, false),
  ('international_work', 'International work', true, false),
  ('others', 'Others', true, true)
on conflict (code) do nothing;

create table if not exists public.student_work_interests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete cascade,
  option_code text not null references public.work_interest_options(code) on delete restrict,
  custom_interest text,
  created_at timestamptz not null default now(),
  constraint student_work_interests_custom_value_check check (
    (option_code = 'others' and custom_interest is not null and length(btrim(custom_interest)) > 0)
    or (option_code <> 'others' and custom_interest is null)
  )
);

create unique index if not exists student_work_interests_standard_unique
  on public.student_work_interests (student_id, option_code)
  where option_code <> 'others';
create unique index if not exists student_work_interests_custom_unique
  on public.student_work_interests (student_id, lower(regexp_replace(btrim(custom_interest), '[[:space:]]+', ' ', 'g')))
  where custom_interest is not null;
create index if not exists student_work_interests_option_code_idx
  on public.student_work_interests (option_code);

create table if not exists public.student_custom_skills (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists student_custom_skills_student_name_unique
  on public.student_custom_skills (student_id, lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g')));

alter table public.student_further_studies enable row level security;
alter table public.work_interest_options enable row level security;
alter table public.student_work_interests enable row level security;
alter table public.student_custom_skills enable row level security;

-- Remove default/public or pre-existing table grants before applying least privilege.
revoke all privileges on table public.student_further_studies from public, anon, authenticated;
revoke all privileges on table public.work_interest_options from public, anon, authenticated;
revoke all privileges on table public.student_work_interests from public, anon, authenticated;
revoke all privileges on table public.student_custom_skills from public, anon, authenticated;

grant select, insert, update on table public.student_further_studies to authenticated;
grant select on table public.work_interest_options to anon, authenticated;
grant select, insert, update, delete on table public.student_work_interests to authenticated;
grant select, insert, update, delete on table public.student_custom_skills to authenticated;

create policy "Students manage their own further studies"
  on public.student_further_studies for all to authenticated
  using (auth.uid() = student_id)
  with check (auth.uid() = student_id);

create policy "Public can read active work interest options"
  on public.work_interest_options for select to anon, authenticated
  using (is_active = true);

create policy "Students read their own work interests"
  on public.student_work_interests for select to authenticated
  using (auth.uid() = student_id);

create policy "Students insert own interests from active options"
  on public.student_work_interests for insert to authenticated
  with check (
    auth.uid() = student_id
    and exists (
      select 1 from public.work_interest_options as interest_option
      where interest_option.code = option_code and interest_option.is_active is true
    )
  );

create policy "Students update own interests to active options"
  on public.student_work_interests for update to authenticated
  using (auth.uid() = student_id)
  with check (
    auth.uid() = student_id
    and exists (
      select 1 from public.work_interest_options as interest_option
      where interest_option.code = option_code and interest_option.is_active is true
    )
  );

create policy "Students delete their own work interests"
  on public.student_work_interests for delete to authenticated
  using (auth.uid() = student_id);

create policy "Students manage their own custom skills"
  on public.student_custom_skills for all to authenticated
  using (auth.uid() = student_id)
  with check (auth.uid() = student_id);
