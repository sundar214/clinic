// Tenant isolation: a user from Clinic A asking for Clinic B's records gets
// 404 (not 403, so B's existence is not leaked), on every route with an id.
import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { call, fullClinic, owner, resetDb } from "./helpers";
import * as employees from "@/app/api/employees/route";
import * as employee from "@/app/api/employees/[id]/route";
import * as empStatus from "@/app/api/employees/[id]/status/route";
import * as resend from "@/app/api/employees/[id]/resend-invite/route";
import * as pwReset from "@/app/api/employees/[id]/password-reset/route";
import * as assignments from "@/app/api/employees/[id]/assignments/route";
import * as doctorRole from "@/app/api/employees/[id]/doctor-role/route";
import * as activity from "@/app/api/employees/[id]/activity/route";
import * as audit from "@/app/api/clinic/audit/route";
import * as myDoctors from "@/app/api/my-doctors/route";
import * as hours from "@/app/api/doctors/[id]/hours/route";
import * as blocks from "@/app/api/doctors/[id]/blocks/route";
import * as block from "@/app/api/doctors/[id]/blocks/[blockId]/route";
import * as slots from "@/app/api/doctors/[id]/slots/route";
import * as holiday from "@/app/api/holidays/[id]/route";
import * as holidays from "@/app/api/holidays/route";
import * as apptType from "@/app/api/appointment-types/[id]/route";
import * as apptTypes from "@/app/api/appointment-types/route";
import * as patient from "@/app/api/patients/[id]/route";
import * as patientsR from "@/app/api/patients/route";
import * as appt from "@/app/api/appointments/[id]/route";
import * as apptStatus from "@/app/api/appointments/[id]/status/route";
import * as resched from "@/app/api/appointments/[id]/reschedule/route";
import * as apptList from "@/app/api/appointments/route";
import { addPatient, book, dayFromNow, setHours } from "./helpers";

type C = Awaited<ReturnType<typeof fullClinic>> & { patientId: string; apptId: string; blockId: string; holidayId: string; typeId: string };
let A: C, B: C;
const D = dayFromNow(22);

async function withData(base: Awaited<ReturnType<typeof fullClinic>>): Promise<C> {
  await setHours(base.admin, base.doc1.id);
  const patientId = (await addPatient(base.admin)).id;
  const a = await book(base.admin, { doctorId: base.doc1.id, patientId, date: D, startTime: "09:00", durationMinutes: 30 });
  const bl = await call(blocks.POST, { cookie: base.admin, params: { id: base.doc1.id }, body: { kind: "leave", startsAt: `${D}T15:00`, endsAt: `${D}T16:00` } });
  const h = await call(holidays.POST, { cookie: base.admin, body: { date: dayFromNow(40), name: "Closed" } });
  const t = await call(apptTypes.POST, { cookie: base.admin, body: { name: "Follow-up", defaultMinutes: 20 } });
  return { ...base, patientId, apptId: a.data.id, blockId: bl.data.id, holidayId: h.data.id, typeId: t.data.id };
}

beforeAll(async () => {
  await resetDb();
  A = await withData(await fullClinic("alpha"));
  B = await withData(await fullClinic("bravo"));
}, 120_000);

// Every API route whose path holds an id must appear here.
const ID_ROUTES: Record<string, (b: C, cookie: string) => ReturnType<typeof call>> = {
  "employees/[id]": (b, c) => call(employee.GET, { cookie: c, params: { id: b.doc1.id } }),
  "employees/[id]#patch": (b, c) => call(employee.PATCH, { method: "PATCH", cookie: c, params: { id: b.doc1.id }, body: { jobTitle: "x" } }),
  "employees/[id]/status": (b, c) => call(empStatus.POST, { cookie: c, params: { id: b.doc1.id }, body: { status: "deactivated" } }),
  "employees/[id]/resend-invite": (b, c) => call(resend.POST, { cookie: c, params: { id: b.doc1.id }, body: {} }),
  "employees/[id]/password-reset": (b, c) => call(pwReset.POST, { cookie: c, params: { id: b.doc1.id }, body: {} }),
  "employees/[id]/assignments": (b, c) => call(assignments.PUT, { method: "PUT", cookie: c, params: { id: b.sched.id }, body: { doctorIds: [] } }),
  "employees/[id]/doctor-role": (b, c) => call(doctorRole.POST, { cookie: c, params: { id: b.adminMembership }, body: { specialty: "x" } }),
  "employees/[id]/activity": (b, c) => call(activity.GET, { cookie: c, params: { id: b.doc1.id } }),
  "doctors/[id]/hours": (b, c) => call(hours.GET, { cookie: c, params: { id: b.doc1.id } }),
  "doctors/[id]/hours#put": (b, c) => call(hours.PUT, { method: "PUT", cookie: c, params: { id: b.doc1.id }, body: { hours: [] } }),
  "doctors/[id]/blocks": (b, c) => call(blocks.GET, { cookie: c, params: { id: b.doc1.id } }),
  "doctors/[id]/blocks#post": (b, c) => call(blocks.POST, { cookie: c, params: { id: b.doc1.id }, body: { kind: "block", startsAt: `${D}T10:00`, endsAt: `${D}T11:00` } }),
  "doctors/[id]/blocks/[blockId]": (b, c) => call(block.DELETE, { method: "DELETE", cookie: c, params: { id: b.doc1.id, blockId: b.blockId }, body: {} }),
  "doctors/[id]/slots": (b, c) => call(slots.GET, { cookie: c, params: { id: b.doc1.id }, path: `/x?date=${D}` }),
  "holidays/[id]": (b, c) => call(holiday.DELETE, { method: "DELETE", cookie: c, params: { id: b.holidayId }, body: {} }),
  "appointment-types/[id]": (b, c) => call(apptType.PATCH, { method: "PATCH", cookie: c, params: { id: b.typeId }, body: { archived: true } }),
  "patients/[id]": (b, c) => call(patient.GET, { cookie: c, params: { id: b.patientId } }),
  "patients/[id]#patch": (b, c) => call(patient.PATCH, { method: "PATCH", cookie: c, params: { id: b.patientId }, body: { phone: "+1 555 0000" } }),
  "appointments/[id]": (b, c) => call(appt.GET, { cookie: c, params: { id: b.apptId } }),
  "appointments/[id]#patch": (b, c) => call(appt.PATCH, { method: "PATCH", cookie: c, params: { id: b.apptId }, body: { version: 1, reason: "x" } }),
  "appointments/[id]#delete": (b, c) => call(appt.DELETE, { method: "DELETE", cookie: c, params: { id: b.apptId }, body: {} }),
  "appointments/[id]/status": (b, c) => call(apptStatus.POST, { cookie: c, params: { id: b.apptId }, body: { version: 1, status: "cancelled", reason: "xyz" } }),
  "appointments/[id]/reschedule": (b, c) => call(resched.POST, { cookie: c, params: { id: b.apptId }, body: { version: 1, date: D, startTime: "10:00" } }),
};
// Super Admin routes take a clinic id by design; they are covered by the permission test.
const PLATFORM_ROUTES = ["admin/clinics/[id]", "admin/clinics/[id]/status", "admin/clinics/[id]/admins/[userId]/access-link"];

function idRoutes(dir = path.join(__dirname, "..", "src", "app", "api"), prefix = ""): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    const full = path.join(dir, e.name);
    if (rel.includes("[") && fs.existsSync(path.join(full, "route.ts"))) out.push(rel);
    out.push(...idRoutes(full, rel));
  }
  return out;
}

describe("tenant isolation", () => {
  it("every id route is covered by this test", () => {
    const covered = new Set([...Object.keys(ID_ROUTES).map((k) => k.split("#")[0]), ...PLATFORM_ROUTES]);
    expect(idRoutes().filter((r) => !covered.has(r))).toEqual([]);
  });

  for (const [name, run] of Object.entries(ID_ROUTES)) {
    it(`${name}: Clinic A admin gets 404 for Clinic B's id`, async () => {
      const r = await run(B, A.cookies.clinic_admin);
      expect(r.status, JSON.stringify(r.data)).toBe(404);
    });
  }

  it("cannot assign another clinic's doctor to your scheduler", async () => {
    const r = await call(assignments.PUT, { method: "PUT", cookie: A.cookies.clinic_admin,
      params: { id: A.sched.id }, body: { doctorIds: [B.doc1.id] } });
    expect(r.status).toBe(400);
    const rows = await owner.query("select * from scheduler_doctor_assignments where doctor_membership_id = $1 and clinic_id = $2",
      [B.doc1.id, A.clinicId]);
    expect(rows.rowCount).toBe(0);
  });

  it("cannot invite a scheduler for another clinic's doctor", async () => {
    const r = await call(employees.POST, { cookie: A.cookies.clinic_admin, body: {
      category: "scheduler", firstName: "S", lastName: "X", email: "sx@alpha.test", phone: "+1 555 0100",
      address: "1 A St", jobTitle: "Desk", assignedDoctorIds: [B.doc1.id] } });
    expect(r.status).toBe(400);
    expect((await owner.query("select count(*)::int n from users where email = 'sx@alpha.test'")).rows[0].n).toBe(0);
  });

  it("lists contain only your own clinic", async () => {
    const list = await call(employees.GET, { cookie: A.cookies.clinic_admin });
    const emails: string[] = list.data.map((e: { email: string }) => e.email);
    expect(emails.length).toBeGreaterThanOrEqual(5);
    expect(emails.every((e) => e.endsWith("@alpha.test"))).toBe(true);
    const log = await call(audit.GET, { cookie: A.cookies.clinic_admin });
    const bravoIds = new Set([B.doc1.id, B.doc2.id, B.sched.id, B.other.id, B.adminMembership, B.clinicId]);
    expect(log.data.some((a: { entityId: string }) => bravoIds.has(a.entityId))).toBe(false);
  });

  it("cannot book Clinic B's doctor or patient", async () => {
    expect((await book(A.cookies.clinic_admin, { doctorId: B.doc1.id, patientId: A.patientId, date: D, startTime: "10:00" })).status).toBe(404);
    expect((await book(A.cookies.clinic_admin, { doctorId: A.doc1.id, patientId: B.patientId, date: D, startTime: "10:00" })).status).toBe(404);
    expect((await book(A.cookies.clinic_admin, { doctorId: A.doc1.id, patientId: A.patientId, typeId: B.typeId, date: D, startTime: "10:00" })).status).toBe(400);
  });

  it("appointment lists and patient search never include Clinic B", async () => {
    const l = await call(apptList.GET, { cookie: A.cookies.clinic_admin, path: `/x?from=${D}` });
    expect(l.data.map((x: { id: string }) => x.id)).toEqual([A.apptId]);
    const p = await call(patientsR.GET, { cookie: A.cookies.clinic_admin, path: "/x?q=Pat" });
    expect(p.data.map((x: { id: string }) => x.id)).toEqual([A.patientId]);
  });

  it("Clinic B's appointment is unchanged", async () => {
    const r = await owner.query("select status, version from appointments where id = $1", [B.apptId]);
    expect(r.rows[0]).toEqual({ status: "scheduled", version: 1 });
    expect((await owner.query("select count(*)::int n from doctor_blocked_time where id = $1", [B.blockId])).rows[0].n).toBe(1);
  });

  it("a scheduler sees only doctors assigned to them", async () => {
    const r = await call(myDoctors.GET, { cookie: A.cookies.scheduler });
    expect(r.data.map((d: { id: string }) => d.id)).toEqual([A.doc1.id]);
  });

  it("Clinic B's data is unchanged after all of Clinic A's attempts", async () => {
    const r = await owner.query("select status, job_title from clinic_memberships where id = $1", [B.doc1.id]);
    expect(r.rows[0]).toEqual({ status: "active", job_title: null });
  });
});
