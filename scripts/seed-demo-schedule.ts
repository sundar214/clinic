// Development only: working hours, visit types, a holiday, demo patients and a
// few days of appointments for the demo clinic created by seed-demo.ts.
import "./env";
import pg from "pg";
import { setPool } from "../src/server/db";
import { getSession, login } from "../src/server/auth";
import { createType, setWeeklyHours, addHoliday, listTypes } from "../src/server/availability";
import { createPatient } from "../src/server/patients";
import { createAppointment, changeStatus } from "../src/server/appointments";
import { bookableDoctors } from "../src/server/appointments";
import { addDays, todayIn } from "../src/lib/dates";

if (process.env.NODE_ENV === "production") throw new Error("never in production");

async function main() {
  setPool(new pg.Pool({ connectionString: process.env.DATABASE_URL }));
  const meta = { ip: "127.0.0.1", userAgent: "seed" };
  const s = await getSession((await login("admin@demo-sunrise.test", "Demo-Password-1", meta)).sessionToken, meta);
  const ctx = s!.ctx;
  const tz = s!.clinic!.timeZone;
  if ((await listTypes(ctx, true)).length) { console.log("Demo schedule already present."); process.exit(0); }
  const doctors = await bookableDoctors(ctx);
  const weekdays = [1, 2, 3, 4, 5];
  for (const d of doctors) {
    await setWeeklyHours(ctx, d.id, { hours: [
      ...weekdays.flatMap((w) => [{ weekday: w, start: "08:30", end: "12:00" }, { weekday: w, start: "13:00", end: "17:00" }]),
      { weekday: 6, start: "09:00", end: "12:00" }, { weekday: 0, start: "09:00", end: "12:00" } ] });
  }
  const types: Record<string, string> = {};
  for (const [name, m, color] of [["New patient", 30, "#7c3aed"], ["Follow-up", 15, "#0e7c74"], ["Annual physical", 45, "#b45309"], ["Telehealth", 15, "#2563eb"]] as const) {
    types[name] = (await createType(ctx, { name, defaultMinutes: m, color })).id;
  }
  const today = todayIn(tz);
  await addHoliday(ctx, { date: addDays(today, 30), name: "Clinic retreat (demo)" });
  const names = [["Rita", "Gomez"], ["Ken", "Watanabe"], ["Amara", "Diallo"], ["Luis", "Ferreira"], ["Hannah", "Schmidt"],
    ["Omar", "Haddad"], ["Grace", "Okoro"], ["Vikram", "Iyer"], ["Sofia", "Rossi"], ["Ben", "Carter"]];
  const pts: string[] = [];
  for (const [i, [f, l]] of names.entries()) {
    pts.push((await createPatient(ctx, { firstName: f, lastName: l, phone: `+1 916 555 ${String(2000 + i)}`, email: null,
      dateOfBirth: `19${60 + i * 3}-0${(i % 9) + 1}-1${i % 9}` })).id);
  }
  const plan: [number, string, string, number][] = [
    [0, "09:00", "Follow-up", 0], [0, "09:30", "New patient", 1], [0, "10:15", "Annual physical", 2], [0, "13:30", "Telehealth", 3], [0, "14:00", "Follow-up", 4],
    [1, "08:30", "New patient", 5], [1, "11:00", "Follow-up", 6], [1, "15:00", "Annual physical", 7],
    [2, "10:00", "Follow-up", 8], [2, "16:00", "Telehealth", 9],
  ];
  let k = 0;
  for (const d of doctors) {
    for (const [day, time, type, p] of plan) {
      const date = addDays(today, day + (k % 2));
      try {
        const a = await createAppointment(ctx, { doctorId: d.id, patientId: pts[(p + k) % pts.length], typeId: types[type], date,
          startTime: time, reason: type === "Follow-up" ? "Blood pressure review" : null, internalNotes: null, acknowledgeOutsideHours: true });
        if (day === 0 && time < "10:00") await changeStatus(ctx, a.id, { version: a.version, status: "confirmed" });
      } catch (e) { console.warn(`skipped ${date} ${time}: ${(e as Error).message}`); }
    }
    k++;
  }
  console.log("Demo schedule ready.");
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
