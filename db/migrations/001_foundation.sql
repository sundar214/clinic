-- 001_foundation.sql
-- Phase 1 + 2 schema: identity, clinics, memberships, roles, doctor profiles,
-- scheduler assignments, settings, auth tokens, sessions, audit log.
--
-- Tenancy model: the app connects as clinicflow_app (no BYPASSRLS). Each
-- request runs in a transaction that sets:
--   app.user_id         current user
--   app.clinic_id       current clinic (null for Super Admin and anonymous)
--   app.is_super_admin  'on' for Super Admin sessions
-- Row-Level Security then filters every clinic-owned table by clinic_id, so a
-- query that forgets a WHERE clause still cannot read another clinic's rows.

create extension if not exists btree_gist;
create extension if not exists citext;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- context
create or replace function current_app_user() returns uuid
language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

create or replace function current_clinic_id() returns uuid
language sql stable as $$
  select nullif(current_setting('app.clinic_id', true), '')::uuid
$$;

create or replace function is_super_admin() returns boolean
language sql stable as $$
  select coalesce(current_setting('app.is_super_admin', true), '') = 'on'
$$;

create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------- clinics
create table clinics (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (length(name) between 1 and 200),
  address        text not null check (length(address) between 1 and 500),
  phone          text not null check (length(phone) between 5 and 40),
  email          citext not null unique,
  time_zone      text not null default 'America/Los_Angeles',
  status         text not null default 'pending'
                 check (status in ('pending','active','inactive','suspended')),
  status_reason  text,
  registered_at  timestamptz not null default now(),
  activated_at   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index clinics_status_registered_idx on clinics (status, registered_at desc);
create trigger clinics_updated_at before update on clinics
  for each row execute function set_updated_at();

-- Only the Super Admin (or the email-verification system step) may change a
-- clinic's status. A bug in clinic-admin code cannot reactivate a suspended clinic.
create or replace function guard_clinic_status() returns trigger
language plpgsql as $$
begin
  if new.status is distinct from old.status
     and not is_super_admin()
     and not (coalesce(current_setting('app.system_action', true), '') = 'verify_email'
              and old.status = 'pending' and new.status = 'active') then
    raise exception 'clinic status may only be changed by a Super Admin'
      using errcode = '42501';
  end if;
  return new;
end $$;
create trigger clinics_status_guard before update on clinics
  for each row execute function guard_clinic_status();

-- ------------------------------------------------------------------ users
-- Single source of identity (assumption A2). Role-specific data lives elsewhere.
create table users (
  id                 uuid primary key default gen_random_uuid(),
  email              citext not null unique,
  password_hash      text,                       -- argon2id; null until activated
  first_name         text not null check (length(first_name) between 1 and 100),
  last_name          text not null check (length(last_name) between 1 and 100),
  phone              text,
  address            text,
  email_verified_at  timestamptz,
  status             text not null default 'invited'
                     check (status in ('invited','active','deactivated')),
  is_super_admin     boolean not null default false,
  mfa_secret         text,
  mfa_enabled_at     timestamptz,
  failed_login_count integer not null default 0,
  locked_until       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create trigger users_updated_at before update on users
  for each row execute function set_updated_at();

-- ----------------------------------------------------- roles & permissions
-- Seeded from src/lib/permissions.ts by scripts/migrate.ts (single source of truth).
create table roles (
  key   text primary key,
  name  text not null
);
create table permissions (
  key          text primary key,
  description  text not null
);
create table role_permissions (
  role_key        text not null references roles(key) on delete cascade,
  permission_key  text not null references permissions(key) on delete cascade,
  primary key (role_key, permission_key)
);

-- ------------------------------------------------------------ memberships
create table clinic_memberships (
  id              uuid primary key default gen_random_uuid(),
  clinic_id       uuid not null references clinics(id),
  user_id         uuid not null references users(id),
  category        text not null check (category in ('admin','doctor','scheduler','other')),
  job_title       text check (length(job_title) <= 120),
  status          text not null default 'invited'
                  check (status in ('invited','active','deactivated')),
  joined_at       timestamptz,
  deactivated_at  timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (clinic_id, user_id),
  unique (id, clinic_id)
);
-- Assumption A1: one clinic per user in Phase 1. Drop this index to allow more.
create unique index clinic_memberships_one_clinic_per_user on clinic_memberships (user_id);
create index clinic_memberships_clinic_idx on clinic_memberships (clinic_id, category, status);
create trigger clinic_memberships_updated_at before update on clinic_memberships
  for each row execute function set_updated_at();

-- Roles are additive (A3): a Clinic Admin may also hold the doctor role.
create table membership_roles (
  membership_id  uuid not null,
  clinic_id      uuid not null,
  role_key       text not null references roles(key),
  granted_at     timestamptz not null default now(),
  primary key (membership_id, role_key),
  foreign key (membership_id, clinic_id) references clinic_memberships(id, clinic_id)
);

create table doctor_profiles (
  membership_id         uuid primary key,
  clinic_id             uuid not null,
  specialty             text not null check (length(specialty) between 1 and 120),
  license_number        text check (length(license_number) <= 60),
  default_slot_minutes  integer not null default 15 check (default_slot_minutes between 5 and 240),
  color                 text not null default '#2563eb' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  foreign key (membership_id, clinic_id) references clinic_memberships(id, clinic_id)
);
create trigger doctor_profiles_updated_at before update on doctor_profiles
  for each row execute function set_updated_at();

-- -------------------------------------------- scheduler ↔ doctor assignment
create table scheduler_doctor_assignments (
  clinic_id                uuid not null,
  scheduler_membership_id  uuid not null,
  doctor_membership_id     uuid not null,
  assigned_by              uuid references users(id),
  assigned_at              timestamptz not null default now(),
  primary key (scheduler_membership_id, doctor_membership_id),
  -- composite FKs force both memberships to belong to the same clinic
  foreign key (scheduler_membership_id, clinic_id) references clinic_memberships(id, clinic_id),
  foreign key (doctor_membership_id, clinic_id) references clinic_memberships(id, clinic_id)
);
create index sda_doctor_idx on scheduler_doctor_assignments (clinic_id, doctor_membership_id);

create or replace function check_assignment_roles() returns trigger
language plpgsql as $$
begin
  if not exists (select 1 from membership_roles
                 where membership_id = new.scheduler_membership_id and role_key = 'scheduler') then
    raise exception 'assignment source is not a scheduler' using errcode = '23514';
  end if;
  if not exists (select 1 from membership_roles
                 where membership_id = new.doctor_membership_id and role_key = 'doctor') then
    raise exception 'assignment target is not a doctor' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger sda_role_check before insert or update on scheduler_doctor_assignments
  for each row execute function check_assignment_roles();

-- --------------------------------------------------------- clinic settings
create table clinic_settings (
  clinic_id          uuid primary key references clinics(id),
  doctors_can_book   boolean not null default true,   -- A7
  allow_hard_delete  boolean not null default false,  -- A8
  allow_override     boolean not null default true,   -- A9
  retention_days     integer not null default 2555 check (retention_days >= 2190), -- >= 6 years
  updated_at         timestamptz not null default now()
);
create trigger clinic_settings_updated_at before update on clinic_settings
  for each row execute function set_updated_at();

-- ------------------------------------------------------------ auth tokens
-- Only the SHA-256 of a token is stored. Single use, short expiry.
create table auth_tokens (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references users(id),
  clinic_id   uuid references clinics(id),
  purpose     text not null check (purpose in ('verify_email','invite','reset_password')),
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index auth_tokens_user_idx on auth_tokens (user_id, purpose) where used_at is null;

-- --------------------------------------------------------------- sessions
create table sessions (
  id             uuid primary key default gen_random_uuid(),
  token_hash     text not null unique,
  user_id        uuid not null references users(id),
  membership_id  uuid references clinic_memberships(id),
  clinic_id      uuid references clinics(id),
  mfa_pending    boolean not null default false,
  ip             text,
  user_agent     text,
  created_at     timestamptz not null default now(),
  last_seen_at   timestamptz not null default now(),
  expires_at     timestamptz not null,
  revoked_at     timestamptz
);
create index sessions_user_idx on sessions (user_id) where revoked_at is null;

-- -------------------------------------------------------------- audit log
create table audit_logs (
  id             bigserial primary key,
  clinic_id      uuid references clinics(id),
  scope          text not null check (scope in ('clinic','platform')),
  actor_user_id  uuid references users(id),
  action         text not null,
  entity_type    text,
  entity_id      text,
  ip             text,
  user_agent     text,
  metadata       jsonb not null default '{}'::jsonb,
  at             timestamptz not null default now()
);
create index audit_logs_clinic_idx on audit_logs (clinic_id, at desc);
create index audit_logs_scope_idx on audit_logs (scope, at desc);
create index audit_logs_actor_idx on audit_logs (actor_user_id, at desc);

-- -------------------------------------------------- dev mail outbox (no PHI)
create table mail_outbox (
  id          bigserial primary key,
  to_address  citext not null,
  subject     text not null,
  body_text   text not null,
  created_at  timestamptz not null default now()
);

-- ===================================================== row-level security
alter table clinics                       enable row level security;
alter table users                         enable row level security;
alter table clinic_memberships            enable row level security;
alter table membership_roles              enable row level security;
alter table doctor_profiles               enable row level security;
alter table scheduler_doctor_assignments  enable row level security;
alter table clinic_settings               enable row level security;
alter table audit_logs                    enable row level security;

-- clinics: own clinic, or Super Admin. Registration inserts with app.clinic_id
-- already set to the new clinic's id.
create policy clinics_own on clinics
  for all using (id = current_clinic_id()) with check (id = current_clinic_id());
create policy clinics_super_read on clinics for select using (is_super_admin());
create policy clinics_super_update on clinics for update using (is_super_admin()) with check (is_super_admin());

-- users: yourself, people in your clinic, or Super Admin. New users may be
-- inserted (invitations); the membership row is what ties them to a clinic.
create policy users_self on users
  for all using (id = current_app_user()) with check (id = current_app_user());
create policy users_same_clinic on users
  for select using (exists (select 1 from clinic_memberships m where m.user_id = users.id));
create policy users_same_clinic_update on users
  for update using (exists (select 1 from clinic_memberships m where m.user_id = users.id))
  with check (exists (select 1 from clinic_memberships m where m.user_id = users.id));
create policy users_insert on users
  for insert with check (current_clinic_id() is not null or is_super_admin()
                         or id = current_app_user());
create policy users_super_read on users for select using (is_super_admin());

-- staff tables: own clinic for everything; Super Admin may read (staff, not patients).
create policy cm_own on clinic_memberships
  for all using (clinic_id = current_clinic_id()) with check (clinic_id = current_clinic_id());
create policy cm_super_read on clinic_memberships for select using (is_super_admin());

create policy mr_own on membership_roles
  for all using (clinic_id = current_clinic_id()) with check (clinic_id = current_clinic_id());
create policy mr_super_read on membership_roles for select using (is_super_admin());

create policy dp_own on doctor_profiles
  for all using (clinic_id = current_clinic_id()) with check (clinic_id = current_clinic_id());
create policy dp_super_read on doctor_profiles for select using (is_super_admin());

create policy sda_own on scheduler_doctor_assignments
  for all using (clinic_id = current_clinic_id()) with check (clinic_id = current_clinic_id());
create policy sda_super_read on scheduler_doctor_assignments for select using (is_super_admin());

create policy cs_own on clinic_settings
  for all using (clinic_id = current_clinic_id()) with check (clinic_id = current_clinic_id());

-- audit: clinic rows to that clinic; platform rows to the Super Admin.
create policy audit_clinic_read on audit_logs
  for select using (scope = 'clinic' and clinic_id = current_clinic_id());
create policy audit_platform_read on audit_logs
  for select using (scope = 'platform' and is_super_admin());
create policy audit_insert on audit_logs
  for insert with check (
    (scope = 'clinic' and clinic_id = current_clinic_id())
    or (scope = 'platform'));

-- =========================================== auth lookups (security definer)
-- Login happens before a clinic is known, so these narrow functions read
-- across tenants and return only what the auth flow needs.
create or replace function auth_find_user(p_email citext)
returns table (id uuid, password_hash text, status text, is_super_admin boolean,
               mfa_enabled boolean, failed_login_count integer, locked_until timestamptz,
               email_verified_at timestamptz)
language sql stable security definer set search_path = public as $$
  select u.id, u.password_hash, u.status, u.is_super_admin, u.mfa_enabled_at is not null,
         u.failed_login_count, u.locked_until, u.email_verified_at
  from users u where u.email = p_email
$$;

create or replace function auth_user_memberships(p_user_id uuid)
returns table (membership_id uuid, clinic_id uuid, clinic_status text,
               membership_status text, roles text[])
language sql stable security definer set search_path = public as $$
  select m.id, m.clinic_id, c.status, m.status,
         coalesce(array_agg(r.role_key order by r.role_key)
                  filter (where r.role_key is not null), '{}')
  from clinic_memberships m
  join clinics c on c.id = m.clinic_id
  left join membership_roles r on r.membership_id = m.id
  where m.user_id = p_user_id
  group by m.id, m.clinic_id, c.status, m.status
$$;

create or replace function auth_email_in_use(p_email citext) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from users where email = p_email)
      or exists (select 1 from clinics where email = p_email)
$$;

create or replace function auth_record_login(p_user_id uuid, p_success boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_success then
    update users set failed_login_count = 0, locked_until = null where id = p_user_id;
  else
    update users
       set failed_login_count = failed_login_count + 1,
           locked_until = case when failed_login_count + 1 >= 5
                               then now() + interval '15 minutes' else locked_until end
     where id = p_user_id;
  end if;
end $$;

-- ================================================================= grants
grant usage on schema public to clinicflow_app;
grant select, insert, update on clinics, users, clinic_memberships, doctor_profiles,
  clinic_settings to clinicflow_app;
grant select, insert, update, delete on membership_roles, scheduler_doctor_assignments
  to clinicflow_app;
grant select on roles, permissions, role_permissions to clinicflow_app;
grant select, insert, update on auth_tokens, sessions to clinicflow_app;
grant select, insert on audit_logs, mail_outbox to clinicflow_app;   -- append-only
grant usage on sequence audit_logs_id_seq, mail_outbox_id_seq to clinicflow_app;
grant execute on function auth_find_user(citext), auth_user_memberships(uuid),
  auth_email_in_use(citext), auth_record_login(uuid, boolean) to clinicflow_app;
revoke all on function auth_find_user(citext), auth_user_memberships(uuid),
  auth_email_in_use(citext), auth_record_login(uuid, boolean) from public;
