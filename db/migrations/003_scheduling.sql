-- 003_scheduling.sql
-- Phase 3: availability (working hours, blocked time, holidays), appointment
-- types, patients, appointments and their history.
--
-- Patients and appointments are clinic-only. Unlike staff tables there is NO
-- Super Admin read policy: the platform sees appointment counts through one
-- aggregate function and nothing else.

-- ------------------------------------------------------- appointment types
create table appointment_types (
  id               uuid primary key default gen_random_uuid(),
  clinic_id        uuid not null references clinics(id),
  name             text not null check (length(name) between 1 and 80),
  default_minutes  integer not null check (default_minutes between 5 and 480),
  color            text not null default '#0e7c74' check (color ~ '^#[0-9a-fA-F]{6}$'),
  archived_at      timestamptz,
  created_at       timestamptz not null default now(),
  unique (clinic_id, name),
  unique (id, clinic_id)
);

-- ------------------------------------------------------------ availability
-- Several rows per weekday make split shifts and a lunch break.
create table doctor_working_hours (
  id                    uuid primary key default gen_random_uuid(),
  clinic_id             uuid not null,
  doctor_membership_id  uuid not null,
  weekday               smallint not null check (weekday between 0 and 6),  -- 0 = Sunday
  start_time            time not null,
  end_time              time not null,
  check (end_time > start_time),
  foreign key (doctor_membership_id, clinic_id) references clinic_memberships(id, clinic_id),
  exclude using gist (doctor_membership_id with =, weekday with =,
                      tsrange('2000-01-01'::date + start_time, '2000-01-01'::date + end_time) with &&)
);
create index dwh_doctor_idx on doctor_working_hours (clinic_id, doctor_membership_id, weekday);

create table doctor_blocked_time (
  id                    uuid primary key default gen_random_uuid(),
  clinic_id             uuid not null,
  doctor_membership_id  uuid not null,
  starts_at             timestamptz not null,
  ends_at               timestamptz not null,
  kind                  text not null check (kind in ('leave','block')),
  note                  text check (length(note) <= 200),
  created_by            uuid references users(id),
  created_at            timestamptz not null default now(),
  check (ends_at > starts_at),
  foreign key (doctor_membership_id, clinic_id) references clinic_memberships(id, clinic_id)
);
create index dbt_doctor_idx on doctor_blocked_time (clinic_id, doctor_membership_id, starts_at);

create table clinic_holidays (
  id          uuid primary key default gen_random_uuid(),
  clinic_id   uuid not null references clinics(id),
  date        date not null,
  name        text not null check (length(name) between 1 and 80),
  created_at  timestamptz not null default now(),
  unique (clinic_id, date)
);

-- ---------------------------------------------------------------- patients
-- Minimum necessary (A5): name and phone; email and date of birth optional.
create table patients (
  id             uuid primary key default gen_random_uuid(),
  clinic_id      uuid not null references clinics(id),
  first_name     text not null check (length(first_name) between 1 and 100),
  last_name      text not null check (length(last_name) between 1 and 100),
  phone          text not null check (length(phone) between 7 and 25),
  email          citext,
  date_of_birth  date check (date_of_birth > '1900-01-01'),
  archived_at    timestamptz,
  created_by     uuid references users(id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (id, clinic_id)
);
create index patients_name_idx on patients (clinic_id, lower(last_name), lower(first_name));
create index patients_phone_idx on patients (clinic_id, regexp_replace(phone, '[^0-9]', '', 'g'));
create trigger patients_updated_at before update on patients
  for each row execute function set_updated_at();

-- ------------------------------------------------------------ appointments
create table appointments (
  id                    uuid primary key default gen_random_uuid(),
  clinic_id             uuid not null,
  doctor_membership_id  uuid not null,
  patient_id            uuid not null,
  type_id               uuid,
  starts_at             timestamptz not null,
  ends_at               timestamptz not null,
  status                text not null default 'scheduled'
                        check (status in ('scheduled','confirmed','checked_in','in_progress',
                                          'completed','cancelled','no_show','rescheduled')),
  reason                text check (length(reason) <= 500),
  internal_notes        text check (length(internal_notes) <= 2000),
  cancellation_reason   text check (length(cancellation_reason) <= 500),
  override_reason       text check (length(override_reason) <= 500),
  rescheduled_from_id   uuid references appointments(id),
  created_by            uuid references users(id),
  updated_by            uuid references users(id),
  version               integer not null default 1,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (ends_at > starts_at and ends_at - starts_at <= interval '8 hours'),
  check (status <> 'cancelled' or cancellation_reason is not null),
  foreign key (doctor_membership_id, clinic_id) references clinic_memberships(id, clinic_id),
  foreign key (patient_id, clinic_id) references patients(id, clinic_id),
  foreign key (type_id, clinic_id) references appointment_types(id, clinic_id),
  -- The double-booking guarantee. Two concurrent inserts for the same doctor and
  -- overlapping time cannot both commit; the loser gets SQLSTATE 23P01.
  -- Cancelled, no-show and rescheduled bookings free the slot; an explicit
  -- override (with a reason) is allowed to overlap.
  constraint appointments_no_overlap exclude using gist (
    doctor_membership_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status in ('scheduled','confirmed','checked_in','in_progress','completed')
           and override_reason is null)
);
create index appointments_doctor_time_idx on appointments (clinic_id, doctor_membership_id, starts_at);
create index appointments_time_idx on appointments (clinic_id, starts_at);
create index appointments_patient_idx on appointments (clinic_id, patient_id, starts_at desc);
create trigger appointments_updated_at before update on appointments
  for each row execute function set_updated_at();

-- Append-only history. No foreign key to appointments, so a permitted hard
-- delete of an appointment never removes its history.
create table appointment_events (
  id              bigserial primary key,
  clinic_id       uuid not null references clinics(id),
  appointment_id  uuid not null,
  actor_user_id   uuid references users(id),
  action          text not null,
  from_status     text,
  to_status       text,
  changes         jsonb not null default '{}'::jsonb,
  at              timestamptz not null default now()
);
create index appointment_events_appt_idx on appointment_events (clinic_id, appointment_id, at);

-- ======================================================== row-level security
alter table appointment_types     enable row level security;
alter table doctor_working_hours  enable row level security;
alter table doctor_blocked_time   enable row level security;
alter table clinic_holidays       enable row level security;
alter table patients              enable row level security;
alter table appointments          enable row level security;
alter table appointment_events    enable row level security;

create policy at_own  on appointment_types    for all using (clinic_id = current_clinic_id()) with check (clinic_id = current_clinic_id());
create policy dwh_own on doctor_working_hours for all using (clinic_id = current_clinic_id()) with check (clinic_id = current_clinic_id());
create policy dbt_own on doctor_blocked_time  for all using (clinic_id = current_clinic_id()) with check (clinic_id = current_clinic_id());
create policy ch_own  on clinic_holidays      for all using (clinic_id = current_clinic_id()) with check (clinic_id = current_clinic_id());
create policy p_own   on patients             for all using (clinic_id = current_clinic_id()) with check (clinic_id = current_clinic_id());
create policy a_own   on appointments         for all using (clinic_id = current_clinic_id()) with check (clinic_id = current_clinic_id());
create policy ae_own  on appointment_events   for all using (clinic_id = current_clinic_id()) with check (clinic_id = current_clinic_id());

-- Super Admin: counts only.
create or replace function platform_appointment_counts()
returns table (clinic_id uuid, total bigint, upcoming bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_super_admin() then
    raise exception 'Super Admin only' using errcode = '42501';
  end if;
  return query
    select a.clinic_id, count(*), count(*) filter (where a.starts_at >= now()
           and a.status in ('scheduled','confirmed'))
      from appointments a group by a.clinic_id;
end $$;

-- ================================================================== grants
grant select, insert, update on appointment_types, patients to clinicflow_app;
grant select, insert, update, delete on doctor_working_hours, doctor_blocked_time, clinic_holidays to clinicflow_app;
grant select, insert on appointment_events to clinicflow_app;          -- append-only
grant usage on sequence appointment_events_id_seq to clinicflow_app;
grant select, insert, delete on appointments to clinicflow_app;        -- delete only when the clinic allows (A8)
grant update (type_id, ends_at, status, reason, internal_notes, cancellation_reason, updated_by, version)
  on appointments to clinicflow_app;                                    -- time, doctor and patient are fixed; move = reschedule
grant execute on function platform_appointment_counts() to clinicflow_app;
revoke all on function platform_appointment_counts() from public;
