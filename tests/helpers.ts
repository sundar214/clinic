import pg from "pg";
import { setPool } from "@/server/db";
import { resetRateLimits } from "@/server/rate-limit";
import { SESSION_COOKIE } from "@/server/auth";

export const OWNER_URL = process.env.TEST_DATABASE_OWNER_URL ?? "postgres://clinicflow_owner:ownerpw@localhost:5432/clinicflow_test";
export const APP_URL = process.env.TEST_DATABASE_URL ?? "postgres://clinicflow_app:apppw@localhost:5432/clinicflow_test";

process.env.APP_URL = "http://localhost:3000";
process.env.MAIL_MODE = "outbox";

export const owner = new pg.Pool({ connectionString: OWNER_URL, max: 3 });
export const app = new pg.Pool({ connectionString: APP_URL, max: 20 });
setPool(app);

export async function resetDb() {
  resetRateLimits();
  await owner.query(`truncate appointment_events, appointments, patients, doctor_blocked_time, doctor_working_hours,
    clinic_holidays, appointment_types, audit_logs, mail_outbox, sessions, auth_tokens, scheduler_doctor_assignments,
    doctor_profiles, membership_roles, clinic_settings, clinic_memberships, users, clinics restart identity cascade`);
}

export const PASSWORD = "Correct-Horse-9";

/** The newest email to an address, and the token in its link (if any). */
export async function lastMail(to: string) {
  const r = await owner.query("select * from mail_outbox where to_address = $1 order by id desc limit 1", [to]);
  const m = r.rows[0];
  if (!m) throw new Error(`no mail to ${to}`);
  const token = /token=([A-Za-z0-9_-]+)/.exec(m.body_text)?.[1] ?? null;
  return { subject: m.subject as string, text: m.body_text as string, token };
}

// ------------------------------------------------------------- HTTP calls
type RouteFn = (req: Request, ctx: { params: Promise<any> }) => Promise<Response>;

export async function call(fn: RouteFn, opts: {
  method?: string; path?: string; body?: unknown; cookie?: string | null; params?: Record<string, string>;
  headers?: Record<string, string>;
} = {}) {
  const method = opts.method ?? (opts.body !== undefined ? "POST" : "GET");
  const headers: Record<string, string> = { host: "localhost:3000", "user-agent": "vitest", ...opts.headers };
  if (opts.cookie) headers.cookie = `${SESSION_COOKIE}=${opts.cookie}`;
  if (method !== "GET") {
    headers["content-type"] ??= "application/json";
    headers.origin ??= "http://localhost:3000";
  }
  const req = new Request(`http://localhost:3000${opts.path ?? "/api/x"}`, {
    method, headers, body: method === "GET" ? undefined : JSON.stringify(opts.body ?? {}),
  });
  const res = await fn(req, { params: Promise.resolve(opts.params ?? {}) });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  const setCookie = res.headers.get("set-cookie");
  const cookie = setCookie ? new RegExp(`${SESSION_COOKIE}=([^;]*)`).exec(setCookie)?.[1] ?? null : null;
  return { status: res.status, data, cookie };
}

// --------------------------------------------------------------- fixtures
import * as register from "@/app/api/auth/register/route";
import * as verify from "@/app/api/auth/verify-email/route";
import * as loginR from "@/app/api/auth/login/route";
import * as employees from "@/app/api/employees/route";
import * as accept from "@/app/api/auth/accept-invite/route";

export async function login(email: string, password = PASSWORD) {
  const r = await call(loginR.POST, { body: { email, password } });
  if (r.status !== 200) throw new Error(`login failed for ${email}: ${JSON.stringify(r.data)}`);
  return r.cookie!;
}

export async function createClinic(slug: string) {
  const email = `admin@${slug}.test`;
  const r = await call(register.POST, { body: {
    firstName: "Ada", lastName: `Admin-${slug}`, clinicName: `Clinic ${slug}`, clinicAddress: "1 Main St",
    phone: "+1 555 0100", email, password: PASSWORD, acceptTerms: true } });
  if (r.status !== 202) throw new Error(JSON.stringify(r.data));
  const { token } = await lastMail(email);
  const v = await call(verify.POST, { body: { token } });
  if (v.status !== 200) throw new Error(JSON.stringify(v.data));
  const admin = await login(email);
  const clinicId = (await owner.query("select id from clinics where email = $1", [email])).rows[0].id as string;
  return { email, admin, clinicId };
}

export async function addEmployee(adminCookie: string, body: Record<string, unknown>, activate = true) {
  const r = await call(employees.POST, { cookie: adminCookie, body: {
    phone: "+1 555 0111", address: "2 Side St", ...body } });
  if (r.status !== 201) throw new Error(`invite failed: ${JSON.stringify(r.data)}`);
  if (activate) {
    const { token } = await lastMail(body.email as string);
    const a = await call(accept.POST, { body: { token, password: PASSWORD, acceptTerms: true } });
    if (a.status !== 200) throw new Error(JSON.stringify(a.data));
  }
  return r.data as { id: string; userId: string };
}

/** A clinic with an admin, two doctors, a scheduler (assigned to doctor 1) and an "other" employee. */
export async function fullClinic(slug: string) {
  const c = await createClinic(slug);
  const doc1 = await addEmployee(c.admin, { category: "doctor", firstName: "Dee", lastName: `One-${slug}`, email: `doc1@${slug}.test`, specialty: "Family Medicine" });
  const doc2 = await addEmployee(c.admin, { category: "doctor", firstName: "Dan", lastName: `Two-${slug}`, email: `doc2@${slug}.test`, specialty: "Pediatrics" });
  const sched = await addEmployee(c.admin, { category: "scheduler", firstName: "Sam", lastName: `Sched-${slug}`, email: `sched@${slug}.test`, jobTitle: "Front Desk", assignedDoctorIds: [doc1.id] });
  const other = await addEmployee(c.admin, { category: "other", firstName: "Ola", lastName: `Other-${slug}`, email: `other@${slug}.test`, jobTitle: "Office Manager" });
  const adminMembership = (await owner.query(
    "select m.id from clinic_memberships m join users u on u.id = m.user_id where u.email = $1", [c.email])).rows[0].id as string;
  return {
    ...c, adminMembership, doc1, doc2, sched, other,
    cookies: {
      clinic_admin: c.admin,
      doctor: await login(`doc1@${slug}.test`),
      scheduler: await login(`sched@${slug}.test`),
      other: await login(`other@${slug}.test`),
    },
  };
}

export async function createSuperAdmin(email = "root@platform.test") {
  const { createHash, randomBytes, randomUUID } = await import("node:crypto");
  const id = randomUUID();
  const token = randomBytes(32).toString("base64url");
  await owner.query("insert into users (id, email, first_name, last_name, status, is_super_admin) values ($1,$2,'Root','Admin','invited',true)", [id, email]);
  await owner.query("insert into auth_tokens (user_id, purpose, token_hash, expires_at) values ($1,'invite',$2, now() + interval '1 hour')",
    [id, createHash("sha256").update(token).digest("hex")]);
  const a = await call(accept.POST, { body: { token, password: PASSWORD, acceptTerms: true } });
  if (a.status !== 200) throw new Error(JSON.stringify(a.data));
  return { id, email, cookie: await login(email) };
}

// ------------------------------------------------------- scheduling helpers
import * as hours from "@/app/api/doctors/[id]/hours/route";
import * as patients from "@/app/api/patients/route";
import * as appts from "@/app/api/appointments/route";

export const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: "08:00", end: "18:00" }));

export async function setHours(cookie: string, doctorId: string, h = ALL_WEEK) {
  const r = await call(hours.PUT, { method: "PUT", cookie, params: { id: doctorId }, body: { hours: h } });
  if (r.status !== 200) throw new Error(`hours: ${JSON.stringify(r.data)}`);
}

/** A clinic-local date n days from today (YYYY-MM-DD). */
export function dayFromNow(n: number) {
  return new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
}

let pCount = 0;
export async function addPatient(cookie: string, extra: Record<string, unknown> = {}) {
  pCount++;
  const r = await call(patients.POST, { cookie, body: { firstName: "Pat", lastName: `Ient${pCount}`,
    phone: `+1 555 01${String(pCount).padStart(2, "0")}`, ...extra } });
  if (r.status !== 201) throw new Error(`patient: ${JSON.stringify(r.data)}`);
  return r.data as { id: string };
}

export async function book(cookie: string, body: Record<string, unknown>) {
  return call(appts.POST, { cookie, body });
}
