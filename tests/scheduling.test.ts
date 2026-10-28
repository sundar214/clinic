import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addPatient, book, call, dayFromNow, fullClinic, owner, resetDb, setHours, login } from "./helpers";
import * as slotsR from "@/app/api/doctors/[id]/slots/route";
import * as blocks from "@/app/api/doctors/[id]/blocks/route";
import * as holidays from "@/app/api/holidays/route";
import * as appt from "@/app/api/appointments/[id]/route";
import * as status from "@/app/api/appointments/[id]/status/route";
import * as resched from "@/app/api/appointments/[id]/reschedule/route";
import * as list from "@/app/api/appointments/route";
import * as types from "@/app/api/appointment-types/route";
import * as patientsR from "@/app/api/patients/route";
import * as patientR from "@/app/api/patients/[id]/route";
import * as settings from "@/app/api/clinic/settings/route";
import * as clinicR from "@/app/api/clinic/route";
import { createAppointment } from "@/server/appointments";
import { getSession } from "@/server/auth";
import { checkTransition, TRANSITIONS, type Relation, type Status } from "@/lib/appointments";

type C = Awaited<ReturnType<typeof fullClinic>>;
let c: C;
let patient: string;
const D = dayFromNow(21);

beforeAll(async () => {
  await resetDb();
  c = await fullClinic("sched");
  // doc1: Mon–Sun 09:00–12:00 and 13:00–17:00 (lunch 12–13); doc2 the same
  const split = [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => [
    { weekday, start: "09:00", end: "12:00" }, { weekday, start: "13:00", end: "17:00" }]);
  await setHours(c.admin, c.doc1.id, split);
  await setHours(c.admin, c.doc2.id, split);
  patient = (await addPatient(c.admin, { firstName: "Rita", lastName: "Gomez", phone: "+1 916 555 4242", dateOfBirth: "1980-05-01" })).id;
}, 120_000);

beforeEach(async () => {
  await owner.query("delete from appointment_events; delete from appointments; delete from doctor_blocked_time; delete from clinic_holidays");
  await owner.query("update clinic_settings set doctors_can_book = true, allow_override = true, allow_hard_delete = false");
});

const admin = () => c.cookies.clinic_admin;
const b = (cookie: string, x: Record<string, unknown>) =>
  book(cookie, { doctorId: c.doc1.id, patientId: patient, date: D, durationMinutes: 30, ...x });

describe("open slots", () => {
  it("follow working hours, skip lunch, and step by the doctor's slot length", async () => {
    const r = await call(slotsR.GET, { cookie: admin(), params: { id: c.doc1.id }, path: `/x?date=${D}&minutes=30` });
    const times = r.data.slots.map((s: { time: string }) => s.time);
    expect(times[0]).toBe("09:00");
    expect(times).toContain("11:30");
    expect(times).not.toContain("11:45");           // would run into lunch
    expect(times).not.toContain("12:00");
    expect(times).toContain("13:00");
    expect(times.at(-1)).toBe("16:30");
  });

  it("drop booked times, blocked time and holidays", async () => {
    await b(admin(), { startTime: "09:00" });
    await call(blocks.POST, { cookie: admin(), params: { id: c.doc1.id }, body: { kind: "block", startsAt: `${D}T14:00`, endsAt: `${D}T15:00` } });
    const r = await call(slotsR.GET, { cookie: admin(), params: { id: c.doc1.id }, path: `/x?date=${D}&minutes=30` });
    const times = r.data.slots.map((s: { time: string }) => s.time);
    expect(times).not.toContain("09:00");
    expect(times).not.toContain("09:15");
    expect(times).toContain("09:30");
    expect(times).not.toContain("14:30");
    await call(holidays.POST, { cookie: admin(), body: { date: D, name: "Founders Day" } });
    const h = await call(slotsR.GET, { cookie: admin(), params: { id: c.doc1.id }, path: `/x?date=${D}` });
    expect(h.data.slots).toEqual([]);
    expect(h.data.holiday).toBe("Founders Day");
  });
});

describe("booking rules", () => {
  it("allows back-to-back appointments but refuses an overlap", async () => {
    expect((await b(admin(), { startTime: "10:00" })).status).toBe(201);
    expect((await b(admin(), { startTime: "10:30" })).status).toBe(201);
    const clash = await b(admin(), { startTime: "10:15" });
    expect(clash.status).toBe(409);
    expect(clash.data.error.code).toBe("slot_taken");
  });

  it("asks for confirmation outside working hours, on leave and on holidays", async () => {
    const lunch = await b(admin(), { startTime: "12:00" });
    expect(lunch.data.error.code).toBe("outside_hours");
    expect((await b(admin(), { startTime: "12:00", acknowledgeOutsideHours: true })).status).toBe(201);
    await call(blocks.POST, { cookie: admin(), params: { id: c.doc1.id }, body: { kind: "leave", startsAt: `${D}T15:00`, endsAt: `${D}T17:00` } });
    expect((await b(admin(), { startTime: "15:00" })).data.error.message).toMatch(/on leave/);
  });

  it("refuses times in the past", async () => {
    const r = await b(admin(), { date: dayFromNow(-2), startTime: "10:00", acknowledgeOutsideHours: true });
    expect(r.status).toBe(400);
  });

  it("stores clinic time correctly across daylight-saving changes", async () => {
    // Los Angeles: Sat 13 Mar 2027 is PST (UTC−8); Mon 15 Mar 2027 is PDT (UTC−7)
    await b(admin(), { date: "2027-03-13", startTime: "09:00" });
    await b(admin(), { date: "2027-03-15", startTime: "09:00" });
    const rows = (await owner.query("select starts_at from appointments order by starts_at")).rows;
    expect(new Date(rows[0].starts_at).toISOString()).toBe("2027-03-13T17:00:00.000Z");
    expect(new Date(rows[1].starts_at).toISOString()).toBe("2027-03-15T16:00:00.000Z");
  });

  it("uses the clinic's own time zone (an Indian clinic stores 09:00 IST as 03:30 UTC)", async () => {
    await call(clinicR.PATCH, { method: "PATCH", cookie: admin(), body: { timeZone: "Asia/Kolkata" } });
    try {
      await b(admin(), { startTime: "09:00" });
      const r = (await owner.query("select starts_at from appointments")).rows[0];
      expect(new Date(r.starts_at).toISOString()).toBe(`${D}T03:30:00.000Z`);
      const l = await call(list.GET, { cookie: admin(), path: `/x?from=${D}` });
      expect(l.data[0].startTime).toBe("09:00");
    } finally {
      await call(clinicR.PATCH, { method: "PATCH", cookie: admin(), body: { timeZone: "America/Los_Angeles" } });
    }
  });

  it("an appointment type sets the default length", async () => {
    const t = await call(types.POST, { cookie: admin(), body: { name: `New patient ${Date.now()}`, defaultMinutes: 45 } });
    const r = await b(admin(), { startTime: "09:00", durationMinutes: undefined, typeId: t.data.id });
    expect(r.data.minutes).toBe(45);
    expect(r.data.endTime).toBe("09:45");
  });
});

describe("double-booking under concurrency (Phase 3 exit gate)", () => {
  it("50 simultaneous bookings for one slot: exactly 1 succeeds", async () => {
    const s = await getSession(c.admin);
    const attempts = Array.from({ length: 50 }, () => createAppointment(s!.ctx, {
      doctorId: c.doc1.id, patientId: patient, date: D, startTime: "11:00", durationMinutes: 30,
      reason: null, internalNotes: null }).then(() => "ok", (e) => e.code ?? "error"));
    const results = await Promise.all(attempts);
    expect(results.filter((r) => r === "ok")).toHaveLength(1);
    expect(results.filter((r) => r === "slot_taken")).toHaveLength(49);
    const n = (await owner.query("select count(*)::int n from appointments where status = 'scheduled'")).rows[0].n;
    expect(n).toBe(1);
  }, 60_000);

  it("overlapping (not identical) concurrent bookings also resolve to one", async () => {
    const s = await getSession(c.admin);
    const starts = ["09:00", "09:15", "09:20", "09:25", "09:10", "09:05"];
    const results = await Promise.all(starts.map((t) => createAppointment(s!.ctx, {
      doctorId: c.doc1.id, patientId: patient, date: D, startTime: t, durationMinutes: 30,
      reason: null, internalNotes: null, acknowledgeOutsideHours: true }).then(() => "ok", (e) => e.code)));
    expect(results.filter((r) => r === "ok")).toHaveLength(1);
  }, 60_000);
});

describe("who can book for whom", () => {
  it("a scheduler books only for assigned doctors", async () => {
    expect((await b(c.cookies.scheduler, { startTime: "09:00" })).status).toBe(201);
    const other = await b(c.cookies.scheduler, { doctorId: c.doc2.id, startTime: "09:00" });
    expect(other.status).toBe(403);
    expect(other.data.error.message).toMatch(/assigned to you/);
  });

  it("other doctors' appointments are invisible (404) to doctors and schedulers", async () => {
    const x = await b(admin(), { doctorId: c.doc2.id, startTime: "09:00" });
    expect((await call(appt.GET, { cookie: c.cookies.doctor, params: { id: x.data.id } })).status).toBe(404);
    expect((await call(appt.GET, { cookie: c.cookies.scheduler, params: { id: x.data.id } })).status).toBe(404);
    const docList = await call(list.GET, { cookie: c.cookies.doctor, path: `/x?from=${D}` });
    expect(docList.data).toEqual([]);
  });

  it("when the clinic turns doctor booking off, doctors can't book but can still cancel", async () => {
    const mine = await b(admin(), { startTime: "09:00" });
    await call(settings.PATCH, { method: "PATCH", cookie: admin(), body: { doctorsCanBook: false } });
    expect((await b(c.cookies.doctor, { startTime: "10:00" })).status).toBe(403);
    const cancel = await call(status.POST, { cookie: c.cookies.doctor, params: { id: mine.data.id },
      body: { version: mine.data.version, status: "cancelled", reason: "Doctor unwell" } });
    expect(cancel.status).toBe(200);
  });

  it("double-booking needs a reason, the clinic's permission, and an admin or the doctor", async () => {
    const first = await b(admin(), { startTime: "09:00" });
    expect((await b(c.cookies.scheduler, { startTime: "09:00", overrideReason: "Urgent" })).status).toBe(403);
    const ok = await b(c.cookies.doctor, { startTime: "09:00", overrideReason: "Urgent add-on" });
    expect(ok.status).toBe(201);
    // the original booking still blocks normal bookings
    expect((await b(admin(), { startTime: "09:00" })).status).toBe(409);
    await call(settings.PATCH, { method: "PATCH", cookie: admin(), body: { allowOverride: false } });
    expect((await b(admin(), { startTime: "09:00", overrideReason: "Urgent" })).status).toBe(403);
    void first;
  });
});

describe("status changes", () => {
  it("follow the state machine for every role", () => {
    const all: Status[] = ["scheduled", "confirmed", "checked_in", "in_progress", "completed", "cancelled", "no_show", "rescheduled"];
    const future = new Date(Date.now() + 864e5), past = new Date(Date.now() - 3600e3);
    for (const rel of ["admin", "doctor", "scheduler"] as Relation[]) {
      for (const from of all) for (const to of all) {
        const r = checkTransition(from, to, rel, past, "a reason");
        const rule = TRANSITIONS.find((t) => t.from.includes(from) && t.to === to && t.who.includes(rel));
        const correction = rel === "admin" && ["completed", "cancelled", "no_show"].includes(from) && to !== "rescheduled" && from !== to;
        expect(r.ok, `${rel}: ${from} → ${to}`).toBe(!!rule || correction);
      }
    }
    expect(checkTransition("scheduled", "no_show", "admin", future).ok).toBe(false);
    expect(checkTransition("scheduled", "cancelled", "admin", future).ok).toBe(false); // no reason
    expect(checkTransition("checked_in", "completed", "scheduler", past).ok).toBe(false);
  });

  it("walks a visit from booked to completed and records every step", async () => {
    let a = (await b(admin(), { startTime: "09:00" })).data;
    for (const [who, s] of [[c.cookies.scheduler, "confirmed"], [c.cookies.scheduler, "checked_in"],
      [c.cookies.doctor, "in_progress"], [c.cookies.doctor, "completed"]] as const) {
      const r = await call(status.POST, { cookie: who, params: { id: a.id }, body: { version: a.version, status: s } });
      expect(r.status, JSON.stringify(r.data)).toBe(200);
      a = r.data;
    }
    const full = await call(appt.GET, { cookie: admin(), params: { id: a.id } });
    expect(full.data.history.map((h: { to: string }) => h.to)).toEqual(["scheduled", "confirmed", "checked_in", "in_progress", "completed"]);
  });

  it("a scheduler can't complete a visit; no-show waits for the start time; cancelling needs a reason", async () => {
    const a = (await b(admin(), { startTime: "09:00" })).data;
    expect((await call(status.POST, { cookie: c.cookies.scheduler, params: { id: a.id }, body: { version: a.version, status: "no_show" } })).status).toBe(400);
    expect((await call(status.POST, { cookie: c.cookies.scheduler, params: { id: a.id }, body: { version: a.version, status: "cancelled" } })).status).toBe(400);
    const ci = await call(status.POST, { cookie: c.cookies.scheduler, params: { id: a.id }, body: { version: a.version, status: "checked_in" } });
    const ip = await call(status.POST, { cookie: c.cookies.scheduler, params: { id: a.id }, body: { version: ci.data.version, status: "in_progress" } });
    expect(ip.status).toBe(400);
  });

  it("stale edits are refused instead of silently overwriting", async () => {
    const a = (await b(admin(), { startTime: "09:00" })).data;
    expect((await call(appt.PATCH, { method: "PATCH", cookie: admin(), params: { id: a.id }, body: { version: a.version, reason: "One" } })).status).toBe(200);
    const stale = await call(appt.PATCH, { method: "PATCH", cookie: c.cookies.scheduler, params: { id: a.id }, body: { version: a.version, reason: "Two" } });
    expect(stale.status).toBe(409);
    expect(stale.data.error.code).toBe("stale");
  });

  it("cancelling frees the slot", async () => {
    const a = (await b(admin(), { startTime: "09:00" })).data;
    await call(status.POST, { cookie: admin(), params: { id: a.id }, body: { version: a.version, status: "cancelled", reason: "Patient request" } });
    expect((await b(admin(), { startTime: "09:00" })).status).toBe(201);
  });
});

describe("rescheduling", () => {
  it("keeps the original with its history, links the new booking, and frees the old time", async () => {
    const a = (await b(c.cookies.scheduler, { startTime: "09:00", reason: "Knee pain" })).data;
    const r = await call(resched.POST, { cookie: c.cookies.scheduler, params: { id: a.id },
      body: { version: a.version, date: D, startTime: "14:00" } });
    expect(r.status, JSON.stringify(r.data)).toBe(201);
    expect(r.data.rescheduledFromId).toBe(a.id);
    expect(r.data.reason).toBe("Knee pain");
    const old = await call(appt.GET, { cookie: admin(), params: { id: a.id } });
    expect(old.data.status).toBe("rescheduled");
    expect(old.data.rescheduledToId).toBe(r.data.id);
    expect(old.data.history.map((h: { action: string }) => h.action)).toEqual(["created", "rescheduled"]);
    expect((await b(admin(), { startTime: "09:00" })).status).toBe(201);
  });

  it("refuses to move onto a taken time and leaves the original untouched", async () => {
    const a = (await b(admin(), { startTime: "09:00" })).data;
    await b(admin(), { startTime: "10:00" });
    const r = await call(resched.POST, { cookie: admin(), params: { id: a.id }, body: { version: a.version, date: D, startTime: "10:00" } });
    expect(r.status).toBe(409);
    expect((await call(appt.GET, { cookie: admin(), params: { id: a.id } })).data.status).toBe("scheduled");
  });
});

describe("deleting", () => {
  it("is off by default and, when on, keeps the history", async () => {
    const a = (await b(admin(), { startTime: "09:00" })).data;
    expect((await call(appt.DELETE, { method: "DELETE", cookie: admin(), params: { id: a.id }, body: {} })).status).toBe(403);
    await call(settings.PATCH, { method: "PATCH", cookie: admin(), body: { allowHardDelete: true } });
    expect((await call(appt.DELETE, { method: "DELETE", cookie: admin(), params: { id: a.id }, body: {} })).status).toBe(200);
    const ev = (await owner.query("select action from appointment_events where appointment_id = $1 order by id", [a.id])).rows;
    expect(ev.map((e) => e.action)).toEqual(["created", "deleted"]);
  });
});

describe("patients", () => {
  it("warns about likely duplicates", async () => {
    const r = await call(patientsR.POST, { cookie: admin(), body: { firstName: "rita", lastName: "GOMEZ", phone: "(916) 555-4242" } });
    expect(r.status).toBe(409);
    expect(r.data.error.code).toBe("possible_duplicate");
    expect(r.data.error.details.matches[0].id).toBe(patient);
    const ok = await call(patientsR.POST, { cookie: admin(), body: { firstName: "Rita", lastName: "Gomez", phone: "+1 916 555 4242", confirmDuplicate: true } });
    expect(ok.status).toBe(201);
  });

  it("finds patients by name, phone digits and birth date", async () => {
    for (const q of ["gom", "Rita Gomez", "5554242", "1980-05-01"]) {
      const r = await call(patientsR.GET, { cookie: c.cookies.scheduler, path: `/x?q=${encodeURIComponent(q)}` });
      expect(r.data.map((p: { id: string }) => p.id), q).toContain(patient);
    }
  });

  it("shows full contact details only to staff whose doctors see the patient", async () => {
    const stranger = (await addPatient(c.cookies.doctor, { firstName: "Sol", lastName: "Stranger", phone: "+1 916 555 9876" })).id;
    // created by doctor 1, never booked with the scheduler's doctors... except doc1 IS the scheduler's doctor;
    // so book the stranger with doc2 only, created by doc1, and check from a second scheduler's point of view
    const s2 = await (await import("./helpers")).addEmployee(c.admin, { category: "scheduler", firstName: "Sue", lastName: "Two",
      email: `sue${Date.now()}@sched.test`, jobTitle: "Desk", assignedDoctorIds: [c.doc2.id] });
    void s2;
    const cookie = await login((await owner.query("select email from users where first_name = 'Sue' order by created_at desc limit 1")).rows[0].email);
    const search = await call(patientsR.GET, { cookie, path: "/x?q=Stranger" });
    expect(search.data[0].contactVisible).toBe(false);
    expect(search.data[0].phone).toBeNull();
    expect(search.data[0].phoneLast4).toBe("9876");
    expect((await call(patientR.PATCH, { method: "PATCH", cookie, params: { id: stranger }, body: { phone: "+1 916 555 0000" } })).status).toBe(403);
    await b(admin(), { doctorId: c.doc2.id, patientId: stranger, startTime: "09:00" });
    const after = await call(patientR.GET, { cookie, params: { id: stranger } });
    expect(after.data.contactVisible).toBe(true);
    expect(after.data.phone).toBe("+1 916 555 9876");
  });
});
