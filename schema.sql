-- GradeOS Supabase Schema, RLS Policies, Triggers, and RPCs
-- Safe to run multiple times (idempotent migration).

create extension if not exists pgcrypto;

-- 1. App settings
create table if not exists public.app_settings (
  id integer primary key default 1 check (id = 1),
  school_name text not null default 'ระบบจัดการคะแนน',
  teacher_invite_code text not null default 'TEACHER-2026',
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id, school_name, teacher_invite_code)
values (1, 'ระบบจัดการคะแนน', 'TEACHER-2026')
on conflict (id) do nothing;

-- 2. User profiles linked to auth.users
create table if not exists public.profiles (
  id text primary key default ('usr_' || replace(gen_random_uuid()::text, '-', '')),
  auth_uid uuid unique references auth.users(id) on delete set null,
  role text not null default 'student' check (role in ('admin', 'teacher', 'student')),
  username text not null,
  email text not null,
  contact_email text not null default '',
  full_name text not null,
  avatar text not null default '',
  status text not null default 'active' check (status in ('active', 'disabled')),
  student_code text not null default '',
  grade_level text not null default '',
  school text not null default '',
  default_password_claim boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_profiles_username_lower on public.profiles (lower(username));
create unique index if not exists idx_profiles_email_lower on public.profiles (lower(email));
create index if not exists idx_profiles_student_code_lower on public.profiles (lower(student_code)) where student_code <> '';

-- 3. Core academic tables
create table if not exists public.subjects (
  id text primary key,
  teacher_id text not null references public.profiles(id) on delete cascade,
  name text not null,
  code text not null default '',
  teacher_name text not null default '',
  grade_level text not null default '',
  year integer not null default 2569,
  semester integer not null default 1,
  credits numeric not null default 1,
  max_score numeric not null default 100,
  description text not null default '',
  learning jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.classes (
  id text primary key,
  subject_id text not null references public.subjects(id) on delete cascade,
  name text not null,
  room text not null default '',
  class_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.enrollments (
  id text primary key,
  class_id text not null references public.classes(id) on delete cascade,
  student_id text not null references public.profiles(id) on delete cascade,
  seat_no integer not null default 1,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  unique (class_id, student_id)
);

create table if not exists public.categories (
  id text primary key,
  subject_id text not null references public.subjects(id) on delete cascade,
  name text not null,
  weight numeric not null default 0,
  sort_order integer not null default 1
);

create table if not exists public.items (
  id text primary key,
  subject_id text not null references public.subjects(id) on delete cascade,
  category_id text not null references public.categories(id) on delete cascade,
  parent_id text references public.items(id) on delete cascade,
  name text not null,
  description text not null default '',
  max_score numeric not null default 10,
  sort_order integer not null default 1,
  assigned_at text not null default '',
  due_at text not null default '',
  work_type text not null default 'individual',
  work_status text not null default 'open',
  resource_url text not null default '',
  note text not null default ''
);

create table if not exists public.scores (
  id text primary key,
  enrollment_id text not null references public.enrollments(id) on delete cascade,
  item_id text not null references public.items(id) on delete cascade,
  raw_score numeric,
  status text not null default 'empty',
  published boolean not null default false,
  reason text not null default '',
  comment text not null default '',
  group_id text not null default '',
  updated_at timestamptz,
  updated_by text,
  unique (enrollment_id, item_id)
);

create table if not exists public.groups (
  id text primary key,
  subject_id text not null references public.subjects(id) on delete cascade,
  class_id text not null references public.classes(id) on delete cascade,
  item_id text not null references public.items(id) on delete cascade,
  member_ids jsonb not null default '[]'::jsonb,
  raw_score numeric,
  status text not null default 'empty',
  reason text not null default '',
  comment text not null default '',
  adjustments jsonb not null default '[]'::jsonb,
  updated_at timestamptz
);

create table if not exists public.announcements (
  id text primary key,
  subject_id text not null references public.subjects(id) on delete cascade,
  class_id text not null default '',
  author_id text,
  title text not null,
  body text not null default '',
  level text not null default 'normal',
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id text primary key,
  subject_id text not null references public.subjects(id) on delete cascade,
  from_id text not null,
  to_id text not null,
  body text not null,
  reply text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id text primary key,
  user_id text not null references public.profiles(id) on delete cascade,
  read boolean not null default false,
  type text not null default 'info',
  title text not null,
  body text not null default '',
  subject_id text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id text primary key,
  actor_id text,
  subject_id text not null default '',
  entity text not null,
  entity_id text not null default '',
  enrollment_id text not null default '',
  item_id text not null default '',
  field text not null default '',
  old_value jsonb,
  new_value jsonb,
  old_status text not null default '',
  new_status text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.scales (
  id text primary key,
  subject_id text not null references public.subjects(id) on delete cascade,
  min numeric not null,
  max numeric not null,
  label text not null
);

create table if not exists public.journals (
  id text primary key,
  enrollment_id text not null references public.enrollments(id) on delete cascade,
  subject_id text not null references public.subjects(id) on delete cascade,
  item_id text not null references public.items(id) on delete cascade,
  parts jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (enrollment_id, item_id)
);

create table if not exists public.checks (
  id text primary key,
  enrollment_id text not null references public.enrollments(id) on delete cascade,
  subject_id text not null references public.subjects(id) on delete cascade,
  key text not null,
  level text not null default 'unknown',
  updated_at timestamptz not null default now(),
  unique (enrollment_id, subject_id, key)
);

-- 4. Security helper functions (SECURITY DEFINER to avoid RLS recursion)
create or replace function public.my_profile_id()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select id from public.profiles where auth_uid = auth.uid() limit 1;
$$;

create or replace function public.my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where auth_uid = auth.uid() limit 1;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles where auth_uid = auth.uid() and role = 'admin' and status = 'active'
  );
$$;

create or replace function public.is_subject_teacher(p_subject_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.subjects where id = p_subject_id and teacher_id = public.my_profile_id()
  );
$$;

create or replace function public.is_enrolled_student(p_subject_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.enrollments e
    join public.classes c on c.id = e.class_id
    where c.subject_id = p_subject_id
      and e.student_id = public.my_profile_id()
  );
$$;

-- 5. Safe login identifier resolution (username, email, contact_email, or unique student_code)
create or replace function public.resolve_login_account(p_login text)
returns table (
  profile_id text,
  email text,
  role text,
  status text,
  pending_claim boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_key text := lower(trim(coalesce(p_login, '')));
  v_count integer := 0;
begin
  if v_key = '' then
    return;
  end if;

  return query
  select p.id, p.email, p.role, p.status, (p.auth_uid is null and p.default_password_claim)
  from public.profiles p
  where lower(p.username) = v_key
     or lower(p.email) = v_key
     or (p.contact_email <> '' and lower(p.contact_email) = v_key)
  limit 1;

  if found then
    return;
  end if;

  select count(*) into v_count
  from public.profiles p
  where p.student_code <> '' and lower(p.student_code) = v_key;

  if v_count = 1 then
    return query
    select p.id, p.email, p.role, p.status, (p.auth_uid is null and p.default_password_claim)
    from public.profiles p
    where p.student_code <> '' and lower(p.student_code) = v_key
    limit 1;
  end if;
end;
$$;

grant execute on function public.resolve_login_account(text) to anon, authenticated;

-- 6. Check registration availability before signUp
create or replace function public.check_registration_available(
  p_username text,
  p_email text,
  p_contact_email text default '',
  p_student_code text default ''
)
returns table (available boolean, reason text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uname text := lower(trim(coalesce(p_username, '')));
  v_email text := lower(trim(coalesce(p_email, '')));
  v_contact text := lower(trim(coalesce(p_contact_email, '')));
  v_code text := lower(trim(coalesce(p_student_code, '')));
  v_conflict public.profiles%rowtype;
begin
  select * into v_conflict
  from public.profiles p
  where lower(p.username) = v_uname
     or lower(p.email) = v_email
     or (v_contact <> '' and lower(p.contact_email) = v_contact)
  limit 1;

  if found then
    -- Allow claiming a teacher-precreated student profile that hasn't signed up yet
    if v_conflict.role = 'student' and v_conflict.auth_uid is null and v_conflict.default_password_claim then
      if v_code <> '' and lower(v_conflict.student_code) = v_code then
        return query select true, ''::text;
        return;
      end if;
    end if;
    return query select false, 'ชื่อผู้ใช้หรืออีเมลนี้ถูกใช้แล้ว'::text;
    return;
  end if;

  return query select true, ''::text;
end;
$$;

grant execute on function public.check_registration_available(text, text, text, text) to anon, authenticated;

-- 7. Trigger: auto-create or claim profile when an auth.users row is created
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_role text := case when v_meta->>'role' = 'teacher' then 'teacher' else 'student' end;
  v_username text := trim(coalesce(v_meta->>'username', split_part(new.email, '@', 1)));
  v_full_name text := trim(coalesce(v_meta->>'full_name', v_username));
  v_student_code text := trim(coalesce(v_meta->>'student_code', ''));
  v_grade_level text := trim(coalesce(v_meta->>'grade_level', ''));
  v_contact_email text := lower(trim(coalesce(v_meta->>'contact_email', '')));
  v_existing_id text;
begin
  -- Claim pre-created student roster profile if matching
  if v_role = 'student' then
    select p.id into v_existing_id
    from public.profiles p
    where p.auth_uid is null
      and p.role = 'student'
      and (
        lower(p.email) = lower(new.email)
        or (v_student_code <> '' and lower(p.student_code) = lower(v_student_code))
      )
    limit 1;

    if v_existing_id is not null then
      update public.profiles
      set auth_uid = new.id,
          email = lower(new.email),
          contact_email = case when v_contact_email <> '' then v_contact_email else contact_email end,
          full_name = case when v_full_name <> '' then v_full_name else full_name end,
          grade_level = case when v_grade_level <> '' then v_grade_level else grade_level end,
          default_password_claim = false
      where id = v_existing_id;
      return new;
    end if;
  end if;

  -- Ensure unique username fallback
  if exists (select 1 from public.profiles where lower(username) = lower(v_username)) then
    v_username := v_username || '_' || substr(replace(new.id::text, '-', ''), 1, 6);
  end if;

  insert into public.profiles (
    id, auth_uid, role, username, email, contact_email, full_name,
    student_code, grade_level, status, default_password_claim
  ) values (
    'usr_' || replace(new.id::text, '-', ''),
    new.id,
    v_role,
    v_username,
    lower(new.email),
    v_contact_email,
    v_full_name,
    v_student_code,
    v_grade_level,
    'active',
    false
  )
  on conflict (auth_uid) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- 8. Student join class by 6-char class code RPC
create or replace function public.join_class_by_code(p_code text)
returns table (
  ok boolean,
  error text,
  subject_id text,
  subject_name text,
  class_id text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles%rowtype;
  v_room public.classes%rowtype;
  v_subject public.subjects%rowtype;
  v_seat integer := 1;
  v_enroll_id text;
begin
  select * into v_profile from public.profiles where auth_uid = auth.uid() limit 1;
  if not found then
    return query select false, 'กรุณาเข้าสู่ระบบก่อน'::text, ''::text, ''::text, ''::text;
    return;
  end if;

  select * into v_room from public.classes where upper(class_code) = upper(trim(coalesce(p_code, ''))) limit 1;
  if not found then
    return query select false, 'ไม่พบรหัสห้องเรียน'::text, ''::text, ''::text, ''::text;
    return;
  end if;

  select * into v_subject from public.subjects where id = v_room.subject_id limit 1;
  if not found or not v_subject.is_active then
    return query select false, 'รายวิชานี้ปิดรับแล้ว'::text, ''::text, ''::text, ''::text;
    return;
  end if;

  if exists (
    select 1
    from public.enrollments e
    join public.classes c on c.id = e.class_id
    where c.subject_id = v_subject.id and e.student_id = v_profile.id
  ) then
    return query select false, 'คุณอยู่ในรายวิชานี้แล้ว'::text, v_subject.id, v_subject.name, v_room.id;
    return;
  end if;

  select coalesce(max(seat_no), 0) + 1 into v_seat from public.enrollments where class_id = v_room.id;
  v_enroll_id := 'en_' || replace(gen_random_uuid()::text, '-', '');

  insert into public.enrollments (id, class_id, student_id, seat_no, status)
  values (v_enroll_id, v_room.id, v_profile.id, v_seat, 'active');

  insert into public.notifications (id, user_id, read, type, title, body, subject_id)
  values (
    'nt_' || replace(gen_random_uuid()::text, '-', ''),
    v_subject.teacher_id,
    false,
    'join',
    'มีนักเรียนเข้าร่วม',
    v_profile.full_name || ' เข้าร่วม ' || v_subject.name || ' ห้อง ' || v_room.name,
    v_subject.id
  );

  return query select true, ''::text, v_subject.id, v_subject.name, v_room.id;
end;
$$;

grant execute on function public.join_class_by_code(text) to authenticated;

-- 9. Admin user management RPC
create or replace function public.admin_update_user(
  p_user_id text,
  p_status text default null,
  p_role text default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  update public.profiles
  set status = coalesce(nullif(p_status, ''), status),
      role = coalesce(nullif(p_role, ''), role)
  where id = p_user_id;
  return found;
end;
$$;

grant execute on function public.admin_update_user(text, text, text) to authenticated;

-- 10. Enable RLS on all tables
alter table public.app_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.subjects enable row level security;
alter table public.classes enable row level security;
alter table public.enrollments enable row level security;
alter table public.categories enable row level security;
alter table public.items enable row level security;
alter table public.scores enable row level security;
alter table public.groups enable row level security;
alter table public.announcements enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.scales enable row level security;
alter table public.journals enable row level security;
alter table public.checks enable row level security;

-- app_settings policies
drop policy if exists app_settings_read on public.app_settings;
create policy app_settings_read on public.app_settings for select using (true);
drop policy if exists app_settings_write on public.app_settings;
create policy app_settings_write on public.app_settings for all
  using (public.is_admin() or public.my_role() = 'teacher')
  with check (public.is_admin() or public.my_role() = 'teacher');

-- profiles policies
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select using (
  auth_uid = auth.uid()
  or public.is_admin()
  or (public.my_role() = 'teacher' and role = 'student')
  or exists (
    select 1 from public.subjects s
    where s.teacher_id = profiles.id and public.is_enrolled_student(s.id)
  )
);

drop policy if exists profiles_insert on public.profiles;
create policy profiles_insert on public.profiles for insert with check (
  public.is_admin()
  or (auth_uid = auth.uid() and role in ('teacher', 'student'))
  or (public.my_role() = 'teacher' and role = 'student' and auth_uid is null)
);

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update
  using (auth_uid = auth.uid() or public.is_admin())
  with check (
    public.is_admin()
    or (auth_uid = auth.uid() and role = public.my_role())
  );

-- subjects policies
drop policy if exists subjects_select on public.subjects;
create policy subjects_select on public.subjects for select using (
  public.is_admin() or teacher_id = public.my_profile_id() or public.is_enrolled_student(id)
);
drop policy if exists subjects_write on public.subjects;
create policy subjects_write on public.subjects for all
  using (public.is_admin() or teacher_id = public.my_profile_id())
  with check (public.is_admin() or (public.my_role() in ('teacher', 'admin') and teacher_id = public.my_profile_id()));

-- classes policies
drop policy if exists classes_select on public.classes;
create policy classes_select on public.classes for select using (
  public.is_admin() or public.is_subject_teacher(subject_id) or public.is_enrolled_student(subject_id)
);
drop policy if exists classes_write on public.classes;
create policy classes_write on public.classes for all
  using (public.is_admin() or public.is_subject_teacher(subject_id))
  with check (public.is_admin() or public.is_subject_teacher(subject_id));

-- enrollments policies
drop policy if exists enrollments_select on public.enrollments;
create policy enrollments_select on public.enrollments for select using (
  public.is_admin()
  or student_id = public.my_profile_id()
  or exists (select 1 from public.classes c where c.id = class_id and public.is_subject_teacher(c.subject_id))
);
drop policy if exists enrollments_write on public.enrollments;
create policy enrollments_write on public.enrollments for all
  using (public.is_admin() or exists (select 1 from public.classes c where c.id = class_id and public.is_subject_teacher(c.subject_id)))
  with check (public.is_admin() or exists (select 1 from public.classes c where c.id = class_id and public.is_subject_teacher(c.subject_id)));

-- categories, items, scales, announcements, groups policies
drop policy if exists categories_select on public.categories;
create policy categories_select on public.categories for select using (
  public.is_admin() or public.is_subject_teacher(subject_id) or public.is_enrolled_student(subject_id)
);
drop policy if exists categories_write on public.categories;
create policy categories_write on public.categories for all
  using (public.is_admin() or public.is_subject_teacher(subject_id))
  with check (public.is_admin() or public.is_subject_teacher(subject_id));

drop policy if exists items_select on public.items;
create policy items_select on public.items for select using (
  public.is_admin() or public.is_subject_teacher(subject_id) or public.is_enrolled_student(subject_id)
);
drop policy if exists items_write on public.items;
create policy items_write on public.items for all
  using (public.is_admin() or public.is_subject_teacher(subject_id))
  with check (public.is_admin() or public.is_subject_teacher(subject_id));

drop policy if exists scales_select on public.scales;
create policy scales_select on public.scales for select using (
  public.is_admin() or public.is_subject_teacher(subject_id) or public.is_enrolled_student(subject_id)
);
drop policy if exists scales_write on public.scales;
create policy scales_write on public.scales for all
  using (public.is_admin() or public.is_subject_teacher(subject_id))
  with check (public.is_admin() or public.is_subject_teacher(subject_id));

drop policy if exists announcements_select on public.announcements;
create policy announcements_select on public.announcements for select using (
  public.is_admin() or public.is_subject_teacher(subject_id) or public.is_enrolled_student(subject_id)
);
drop policy if exists announcements_write on public.announcements;
create policy announcements_write on public.announcements for all
  using (public.is_admin() or public.is_subject_teacher(subject_id))
  with check (public.is_admin() or public.is_subject_teacher(subject_id));

drop policy if exists groups_select on public.groups;
create policy groups_select on public.groups for select using (
  public.is_admin() or public.is_subject_teacher(subject_id) or public.is_enrolled_student(subject_id)
);
drop policy if exists groups_write on public.groups;
create policy groups_write on public.groups for all
  using (public.is_admin() or public.is_subject_teacher(subject_id))
  with check (public.is_admin() or public.is_subject_teacher(subject_id));

-- scores policies (students only see published scores)
drop policy if exists scores_select on public.scores;
create policy scores_select on public.scores for select using (
  public.is_admin()
  or exists (
    select 1 from public.enrollments e
    join public.classes c on c.id = e.class_id
    where e.id = enrollment_id
      and (public.is_subject_teacher(c.subject_id) or (e.student_id = public.my_profile_id() and published = true))
  )
);
drop policy if exists scores_write on public.scores;
create policy scores_write on public.scores for all
  using (public.is_admin() or exists (select 1 from public.enrollments e join public.classes c on c.id = e.class_id where e.id = enrollment_id and public.is_subject_teacher(c.subject_id)))
  with check (public.is_admin() or exists (select 1 from public.enrollments e join public.classes c on c.id = e.class_id where e.id = enrollment_id and public.is_subject_teacher(c.subject_id)));

-- journals & checks policies
drop policy if exists journals_select on public.journals;
create policy journals_select on public.journals for select using (
  public.is_admin() or public.is_subject_teacher(subject_id) or exists (select 1 from public.enrollments e where e.id = enrollment_id and e.student_id = public.my_profile_id())
);
drop policy if exists journals_write on public.journals;
create policy journals_write on public.journals for all
  using (public.is_admin() or exists (select 1 from public.enrollments e where e.id = enrollment_id and e.student_id = public.my_profile_id()))
  with check (public.is_admin() or exists (select 1 from public.enrollments e where e.id = enrollment_id and e.student_id = public.my_profile_id()));

drop policy if exists checks_select on public.checks;
create policy checks_select on public.checks for select using (
  public.is_admin() or public.is_subject_teacher(subject_id) or exists (select 1 from public.enrollments e where e.id = enrollment_id and e.student_id = public.my_profile_id())
);
drop policy if exists checks_write on public.checks;
create policy checks_write on public.checks for all
  using (public.is_admin() or exists (select 1 from public.enrollments e where e.id = enrollment_id and e.student_id = public.my_profile_id()))
  with check (public.is_admin() or exists (select 1 from public.enrollments e where e.id = enrollment_id and e.student_id = public.my_profile_id()));

-- messages, notifications, audit_logs policies
drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages for select using (
  public.is_admin() or from_id = public.my_profile_id() or to_id = public.my_profile_id() or public.is_subject_teacher(subject_id)
);
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert with check (
  public.is_admin() or from_id = public.my_profile_id()
);
drop policy if exists messages_update on public.messages;
create policy messages_update on public.messages for update using (
  public.is_admin() or to_id = public.my_profile_id() or public.is_subject_teacher(subject_id)
);

drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select using (
  public.is_admin() or user_id = public.my_profile_id()
);
drop policy if exists notifications_insert on public.notifications;
create policy notifications_insert on public.notifications for insert with check (auth.uid() is not null);
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update using (
  public.is_admin() or user_id = public.my_profile_id()
);

drop policy if exists audit_select on public.audit_logs;
create policy audit_select on public.audit_logs for select using (
  public.is_admin() or public.is_subject_teacher(subject_id)
);
drop policy if exists audit_insert on public.audit_logs;
create policy audit_insert on public.audit_logs for insert with check (
  public.is_admin() or actor_id = public.my_profile_id()
);
