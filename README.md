# ClinicFlow — Patient Appointment Scheduling SaaS

Phases 1–3 of the build plan in the *Patient Scheduling SaaS — Phase 1 Design Package*:
foundation (auth, tenancy, audit), clinic and people management, and availability and booking.

| Area | Status |
| --- | --- |
| Free clinic registration, email verification, welcome checklist | Done |
| Sign-in, sign-out, idle and absolute session expiry, account lockout | Done |
| Password reset, password change, two-step verification (TOTP) | Done |
| Employee management: invite, edit, deactivate/reactivate, resend invite, reset password, search and filter, activity | Done |
| Scheduler ↔ doctor assignments; Clinic Admin can also hold the doctor role (solo practice) | Done |
| Clinic profile, time zone and scheduling policies | Done |
| Super Admin: dashboard, clinic directory, clinic detail, suspend/deactivate/reactivate, admin access link, platform users, audit log | Done |
| Tenant isolation (app + Postgres Row-Level Security) and append-only audit log | Done |
| Working hours (split shifts), leave, blocked time, clinic holidays, visit types | Done (Phase 3) |
| Patients: search by name/phone/birth date, duplicate warning, minimum-necessary contact visibility | Done (Phase 3) |
| Appointments: book, edit, confirm, check in, start, complete, no-show, cancel, reschedule, admin correction, permitted hard delete | Done (Phase 3) |
| Conflict-safe booking (database exclusion constraint), outside-hours confirmation, deliberate double-booking with reason | Done (Phase 3) |
| Day schedule per doctor with open times and a booking panel; today's counts on dashboards | Done (Phase 3) |
| Week, month and agenda calendar views; clinic-wide calendar; live dashboards | Phase 4 |
| Reports, export, notifications, load and penetration tests | Phase 5 |

## Stack

Next.js 15 (App Router, TypeScript) · PostgreSQL 16 · `pg` with plain SQL migrations · Argon2id (`@node-rs/argon2`) ·
Zod validation · Tailwind CSS 4 · Vitest against a real Postgres.

## Run it locally

Requires Node 20+ and PostgreSQL 16.

```bash
# 1. Database roles: an owner (runs migrations) and an app role with NO bypass of row-level security
psql -U postgres <<'SQL'
create role clinicflow_owner login password 'ownerpw';
create role clinicflow_app   login password 'apppw' nosuperuser nobypassrls;
create database clinicflow      owner clinicflow_owner;
create database clinicflow_test owner clinicflow_owner;
SQL

# 2. Config
cp .env.example .env.local      # then set the two database URLs

# 3. Install, migrate, seed demo data (development only)
npm install
npm run db:migrate
npm run db:seed-demo            # demo clinic, staff, hours, patients, appointments; password Demo-Password-1

# 4. Start
npm run dev                     # http://localhost:3000 — emails appear at /dev/mail
```

Create a real Super Admin (prints a one-time activation link; no password is ever printed):

```bash
npm run create-super-admin -- you@yourcompany.com First Last
```

## Tests

```bash
npm test          # 274 tests, rebuilds clinicflow_test from scratch each run
npm run typecheck
```

| Suite | What it proves |
| --- | --- |
| `permissions.test.ts` | Every implemented row of the role-permission matrix (Phases 1–3) × all 5 actors: allowed → 2xx, otherwise 403. Fails if an implemented permission has no test, or if the database matrix drifts from the code. |
| `scheduling.test.ts` | **50 simultaneous bookings for one slot → exactly 1 succeeds** (Phase 3 gate); back-to-back vs overlapping; lunch, leave, holidays; daylight-saving and Asia/Kolkata conversions; scheduler/doctor scope; every status transition for every role; reschedule history; stale-edit protection; duplicate patients; contact visibility. |
| `tenancy.test.ts` | Clinic A gets **404** (not 403) for every Clinic B id on every API route — staff, hours, leave, holidays, visit types, patients, appointments. Fails if a new route with an id is added without a case. |
| `rls.test.ts` | Postgres itself refuses cross-clinic reads/writes with no WHERE clause; the app role cannot grant Super Admin, change emails, edit/delete audit or appointment history, or move an appointment in place; Super Admin reads no patient or appointment rows. |
| `auth.test.ts` | Registration, single-use and expiring links, lockout, idle expiry, CSRF, reset/change password, invitations, deactivation, TOTP. |
| `platform.test.ts` | Suspending a clinic signs everyone out and blocks sign-in; directory filters; admin access link. |

## How tenancy is enforced

1. **Server checks** — every service function calls `requirePerm` against `src/lib/permissions.ts` (the single source of the matrix).
2. **Database wall** — each request runs in a transaction that sets `app.clinic_id`, `app.user_id` and `app.is_super_admin`.
   Row-Level Security policies on every clinic-owned table filter by `clinic_id`, so a query that forgets its filter still
   returns only that clinic's rows. The app connects as `clinicflow_app`, which has no `BYPASSRLS` and column-level grants
   that exclude `is_super_admin` and `email`.
3. **Super Admin** has no clinic context: it can read staff counts and statuses but has no write path into any clinic's
   staff tables and no read path into patients or appointments — only per-clinic counts through one
   `security definer` function.
4. **Inside a clinic**, a doctor sees only their own calendar and a scheduler only their assigned doctors'
   (`src/server/scope.ts`). Another doctor's appointment id returns 404.

## How double-booking is prevented

`appointments` carries a Postgres exclusion constraint: no two active bookings (scheduled, confirmed, checked in,
in progress, completed) for the same doctor may have overlapping `[start, end)` ranges. Back-to-back bookings are
allowed. The app checks first to give a friendly message, but the constraint is what holds under concurrency: the
losing request gets a 409 with the next open times. Cancelled, no-show and rescheduled bookings free their slot.
A deliberate double-booking needs a reason, the clinic setting, and an admin or the doctor themself.

## Security notes

- Passwords: Argon2id. Tokens (verify, invite, reset, session): only SHA-256 hashes stored; single use; 24 h / 72 h / 1 h.
- Sessions: HttpOnly, SameSite=Lax, Secure in production; 30 min idle and 12 h absolute (configurable). Deactivation,
  clinic suspension and password resets revoke sessions immediately.
- Mutations accept only same-origin JSON (CSRF). Security headers in `next.config.mjs`.
- Lockout after 5 failed sign-ins for 15 minutes; per-IP and per-email rate limits on every auth endpoint.
- Emails never contain patient data or passwords.
- Audit log is append-only (no UPDATE/DELETE grant) and stores which fields changed, not their values.

## Deployment

1. Use HIPAA-eligible services covered by a signed BAA: e.g. AWS (ECS/Fargate or App Runner + RDS PostgreSQL 16 + SES).
2. Create the two roles above in the managed database; store both URLs in a secrets manager, never in the image.
3. Run `npm run db:migrate` with `DATABASE_OWNER_URL` as a release step; run the app with `DATABASE_URL` only.
4. Set `APP_URL`, `MAIL_MODE=smtp`, `SMTP_URL`, `MAIL_FROM`. `/dev/mail` returns 404 in production.
5. `npm run build && npm start` behind TLS. Before running more than one instance, move the rate limiter
   (`src/server/rate-limit.ts`) to Redis or the database.
6. Check the client bundle carries no secrets: `grep -rE "DATABASE|apppw|token_hash" .next/static` must print nothing.

### Backups

Enable automated daily snapshots and point-in-time recovery (RDS: 35-day retention), encrypted with KMS.
Restore into a scratch instance every quarter and run `npm test` against it with `TEST_DATABASE_OWNER_URL` /
`TEST_DATABASE_URL` pointed there. Keep audit logs at least 6 years (clinic setting `retention_days`, minimum 2190).

### Account administration

| Task | How |
| --- | --- |
| Create a Super Admin | `npm run create-super-admin -- email First Last` |
| Clinic Admin locked out | Super Admin → Clinics → clinic → *Send access link* |
| Suspend / reactivate a clinic | Super Admin → Clinics → clinic → *Suspend* (reason required) |
| Employee left the practice | Clinic Admin → Employees → person → *Deactivate* (history kept) |
| Employee lost their invite | Clinic Admin → Employees → person → *Resend invitation* (old link stops working) |

## Decisions made while building (beyond the design doc)

- **Same response for known and unknown emails** on registration and password reset; a duplicate registration emails the
  existing owner instead.
- **Invited employees whose email already exists anywhere** are refused with a neutral message (assumption A1: one
  clinic per user). Drop the `clinic_memberships_one_clinic_per_user` index to allow multi-clinic doctors later.
- **Sign-in email cannot be changed** in Phase 2; it is the identity key. A verified email-change flow can follow.
- **Two-step verification is offered, not forced** for admins; a banner prompts until it is on. Making it mandatory is a
  one-line check in `getSession`.
- **A clinic must keep one active Clinic Admin**; you cannot deactivate yourself.
- **TOTP is implemented in-house** (`src/server/totp.ts`, RFC 6238) to avoid a dependency with an unstable API.
- **Terms and Privacy pages are placeholders** marked as drafts; replace with counsel-reviewed text and the BAA.

Phase 3:

- **Patient contact details, minimum necessary.** Anyone who books can *find* a patient (name, birth date, last four
  phone digits) to avoid duplicates. Full phone and email are shown to the Clinic Admin, the person who created the
  record, and staff whose doctors have an appointment with the patient. Opening a patient record is audited.
- **Phone is required, date of birth optional** (assumption A5; open question still with you).
- **Moving an appointment is always a reschedule**: the original is kept as Rescheduled and linked to the new one.
  The database does not allow changing an appointment's time, doctor or patient in place.
- **Leave and blocks don't cancel existing bookings**; the app tells you how many overlap so staff can call patients.
- **Bookings outside hours, on leave or on a holiday** are allowed only after an explicit "Book anyway".
- **Times in the past** (more than 10 minutes ago) can't be booked.
- **Working hours repeat weekly**; date-ranged schedules (e.g. a summer timetable) are not modelled yet.
- **Patient notifications are not sent yet** — waiting on your answer about email, SMS or WhatsApp.

## Layout

```
db/migrations/        SQL migrations (001 schema + RLS, 002 column grants, 003 scheduling)
scripts/              migrate, seed-demo, seed-demo-schedule, create-super-admin
src/lib/              permission matrix, status machine, validation schemas, dates, audit labels
src/server/           services (auth, staff, clinic, platform, profile, availability, patients, appointments, scope), db/tx, http
src/app/api/          thin route handlers
src/app/(public)/     landing, features, auth pages
src/app/app/          clinic pages (admin, doctor, scheduler, staff)
src/app/admin/        Super Admin pages
tests/                Vitest suites against a real database
```
