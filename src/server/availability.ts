import type { z } from "zod";
import { withTx, type Ctx, type Tx } from "./db";
import { audit } from "./audit";
import { badRequest, forbidden, notFound } from "./errors";
import { requireClinic, requirePerm } from "./guard";
import { doctorScope, requireDoctor } from "./scope";
import type {
  appointmentTypeSchema, appointmentTypeUpdateSchema, blockSchema, holidaySchema, weeklyHoursSchema,
} from "@/lib/validation";

// All times are stored in UTC. Converting "a date and a wall-clock time in the
// clinic" to an instant is done by Postgres with `at time zone`, which handles
// daylight-saving changes correctly.
export const TZ = "(select time_zone from clinics where id = current_clinic_id())";

export async function clinicTimeZone(tx: Tx): Promise<string> {
  return (await tx.query(`select ${TZ} as tz`)).rows[0].tz;
}

/** For a doctor the clinic can see and the user may act on, checking a write permission. */
async function doctorForAvailabilityWrite(tx: Tx, ctx: Ctx, doctorId: string) {
  requirePerm(ctx, "availability.manage");
  const scope = await doctorScope(tx, ctx);
  const d = await requireDoctor(tx, ctx, doctorId, scope);
  if (d.relation === "scheduler") throw forbidden("Schedulers can't change working hours");
  return d;
}

async function doctorForRead(tx: Tx, ctx: Ctx, doctorId: string) {
  requirePerm(ctx, "calendar.view");
  return requireDoctor(tx, ctx, doctorId, await doctorScope(tx, ctx));
}

// --------------------------------------------------------- working hours
export type Shift = { weekday: number; start: string; end: string };

export async function getWeeklyHours(ctx: Ctx, doctorId: string): Promise<Shift[]> {
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    await doctorForRead(tx, ctx, doctorId);
    const { rows } = await tx.query(
      `select weekday, to_char(start_time, 'HH24:MI') start, to_char(end_time, 'HH24:MI') "end"
         from doctor_working_hours where doctor_membership_id = $1 order by weekday, start_time`, [doctorId]);
    return rows as Shift[];
  });
}

export async function setWeeklyHours(ctx: Ctx, doctorId: string, input: z.infer<typeof weeklyHoursSchema>) {
  const clinicId = requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    await doctorForAvailabilityWrite(tx, ctx, doctorId);
    await tx.query("delete from doctor_working_hours where doctor_membership_id = $1", [doctorId]);
    for (const h of input.hours) {
      try {
        await tx.query(
          `insert into doctor_working_hours (clinic_id, doctor_membership_id, weekday, start_time, end_time)
           values ($1,$2,$3,$4,$5)`, [clinicId, doctorId, h.weekday, h.start, h.end]);
      } catch (e) {
        if ((e as { code?: string }).code === "23P01") throw badRequest("Two shifts on the same day overlap");
        throw e;
      }
    }
    await audit(tx, ctx, { action: "availability.hours_set", entityType: "membership", entityId: doctorId,
      metadata: { shifts: input.hours.length } });
    return input.hours;
  });
}

// ------------------------------------------------------ blocked time, leave
export type Block = { id: string; kind: "leave" | "block"; startsAt: string; endsAt: string; startLocal: string; endLocal: string; note: string | null };

export async function listBlocks(ctx: Ctx, doctorId: string, fromDate?: string): Promise<Block[]> {
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    await doctorForRead(tx, ctx, doctorId);
    const { rows } = await tx.query(
      `select id, kind, starts_at, ends_at, note,
              to_char(starts_at at time zone ${TZ}, 'YYYY-MM-DD"T"HH24:MI') start_local,
              to_char(ends_at at time zone ${TZ}, 'YYYY-MM-DD"T"HH24:MI') end_local
         from doctor_blocked_time
        where doctor_membership_id = $1 and ends_at >= coalesce(($2::date)::timestamp at time zone ${TZ}, now())
        order by starts_at limit 200`, [doctorId, fromDate ?? null]);
    return rows.map((r) => ({ id: r.id, kind: r.kind, startsAt: new Date(r.starts_at).toISOString(),
      endsAt: new Date(r.ends_at).toISOString(), startLocal: r.start_local, endLocal: r.end_local, note: r.note }));
  });
}

export async function addBlock(ctx: Ctx, doctorId: string, input: z.infer<typeof blockSchema>) {
  const clinicId = requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    await doctorForAvailabilityWrite(tx, ctx, doctorId);
    const { rows } = await tx.query(
      `insert into doctor_blocked_time (clinic_id, doctor_membership_id, starts_at, ends_at, kind, note, created_by)
       values ($1,$2, ($3::timestamp) at time zone ${TZ}, ($4::timestamp) at time zone ${TZ}, $5, $6, $7)
       returning id`, [clinicId, doctorId, input.startsAt, input.endsAt, input.kind, input.note, ctx.userId]);
    // Existing bookings are not cancelled automatically; tell the caller how many overlap.
    const clash = await tx.query(
      `select count(*)::int n from appointments where doctor_membership_id = $1
          and status in ('scheduled','confirmed')
          and tstzrange(starts_at, ends_at) && tstzrange(($2::timestamp) at time zone ${TZ}, ($3::timestamp) at time zone ${TZ})`,
      [doctorId, input.startsAt, input.endsAt]);
    await audit(tx, ctx, { action: "availability.block_added", entityType: "membership", entityId: doctorId,
      metadata: { kind: input.kind } });
    return { id: rows[0].id as string, overlappingAppointments: clash.rows[0].n as number };
  });
}

export async function deleteBlock(ctx: Ctx, doctorId: string, blockId: string) {
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    await doctorForAvailabilityWrite(tx, ctx, doctorId);
    const r = await tx.query("delete from doctor_blocked_time where id = $1 and doctor_membership_id = $2", [blockId, doctorId]);
    if (!r.rowCount) throw notFound("Blocked time");
    await audit(tx, ctx, { action: "availability.block_removed", entityType: "membership", entityId: doctorId });
    return { ok: true as const };
  });
}

// ---------------------------------------------------------------- holidays
export async function listHolidays(ctx: Ctx) {
  requirePerm(ctx, "calendar.view");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => (await tx.query(
    `select id, to_char(date, 'YYYY-MM-DD') date, name from clinic_holidays
      where date >= (now() at time zone ${TZ})::date - 30 order by date`)).rows as { id: string; date: string; name: string }[]);
}

export async function addHoliday(ctx: Ctx, input: z.infer<typeof holidaySchema>) {
  requirePerm(ctx, "clinic.settings.manage");
  const clinicId = requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    try {
      const { rows } = await tx.query("insert into clinic_holidays (clinic_id, date, name) values ($1,$2,$3) returning id",
        [clinicId, input.date, input.name]);
      await audit(tx, ctx, { action: "clinic.holiday_added", entityType: "clinic", entityId: clinicId, metadata: { date: input.date } });
      return { id: rows[0].id as string };
    } catch (e) {
      if ((e as { code?: string }).code === "23505") throw badRequest("That date is already a holiday");
      throw e;
    }
  });
}

export async function deleteHoliday(ctx: Ctx, id: string) {
  requirePerm(ctx, "clinic.settings.manage");
  const clinicId = requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const r = await tx.query("delete from clinic_holidays where id = $1", [id]);
    if (!r.rowCount) throw notFound("Holiday");
    await audit(tx, ctx, { action: "clinic.holiday_removed", entityType: "clinic", entityId: clinicId });
    return { ok: true as const };
  });
}

// ------------------------------------------------------- appointment types
export type AppointmentType = { id: string; name: string; defaultMinutes: number; color: string; archived: boolean };

export async function listTypes(ctx: Ctx, includeArchived = false): Promise<AppointmentType[]> {
  requirePerm(ctx, "calendar.view");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => (await tx.query(
    `select id, name, default_minutes, color, archived_at is not null archived from appointment_types
      ${includeArchived ? "" : "where archived_at is null"} order by archived_at nulls first, name`)).rows
    .map((r) => ({ id: r.id, name: r.name, defaultMinutes: r.default_minutes, color: r.color, archived: r.archived })));
}

export async function createType(ctx: Ctx, input: z.infer<typeof appointmentTypeSchema>) {
  requirePerm(ctx, "clinic.settings.manage");
  const clinicId = requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    try {
      const { rows } = await tx.query(
        "insert into appointment_types (clinic_id, name, default_minutes, color) values ($1,$2,$3,coalesce($4,'#0e7c74')) returning id",
        [clinicId, input.name, input.defaultMinutes, input.color ?? null]);
      await audit(tx, ctx, { action: "clinic.type_added", entityType: "appointment_type", entityId: rows[0].id });
      return { id: rows[0].id as string };
    } catch (e) {
      if ((e as { code?: string }).code === "23505") throw badRequest("There's already a type with that name");
      throw e;
    }
  });
}

export async function updateType(ctx: Ctx, id: string, input: z.infer<typeof appointmentTypeUpdateSchema>) {
  requirePerm(ctx, "clinic.settings.manage");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const r = await tx.query(
      `update appointment_types set name = coalesce($2, name), default_minutes = coalesce($3, default_minutes),
              color = coalesce($4, color),
              archived_at = case when $5::boolean is null then archived_at when $5 then coalesce(archived_at, now()) else null end
        where id = $1`, [id, input.name ?? null, input.defaultMinutes ?? null, input.color ?? null, input.archived ?? null]);
    if (!r.rowCount) throw notFound("Appointment type");
    await audit(tx, ctx, { action: "clinic.type_updated", entityType: "appointment_type", entityId: id });
    return { ok: true as const };
  });
}

// -------------------------------------------------------------------- slots
export type Slot = { startsAt: string; time: string };

/**
 * Free start times for one doctor on one clinic-local date: inside working
 * hours, not on a holiday, not over blocked time or leave, not overlapping an
 * active booking, and not in the past.
 */
export async function slotsTx(tx: Tx, doctorId: string, date: string, minutes: number, step: number): Promise<Slot[]> {
  const { rows } = await tx.query(
    `with tz as (select ${TZ} as tz),
     shifts as (
       select ($2::date + w.start_time) at time zone tz.tz as s, ($2::date + w.end_time) at time zone tz.tz as e
         from doctor_working_hours w, tz
        where w.doctor_membership_id = $1 and w.weekday = extract(dow from $2::date)),
     cand as (
       select generate_series(s, e - make_interval(mins => $3), make_interval(mins => $4)) as st from shifts)
     select c.st, to_char(c.st at time zone (select tz from tz), 'HH24:MI') as t
       from cand c
      where c.st >= now()
        and not exists (select 1 from clinic_holidays h where h.date = $2::date)
        and not exists (select 1 from doctor_blocked_time b where b.doctor_membership_id = $1
                          and tstzrange(b.starts_at, b.ends_at) && tstzrange(c.st, c.st + make_interval(mins => $3)))
        and not exists (select 1 from appointments a where a.doctor_membership_id = $1
                          and a.status in ('scheduled','confirmed','checked_in','in_progress','completed')
                          and tstzrange(a.starts_at, a.ends_at) && tstzrange(c.st, c.st + make_interval(mins => $3)))
      order by c.st`, [doctorId, date, minutes, step]);
  return rows.map((r) => ({ startsAt: new Date(r.st).toISOString(), time: r.t }));
}

export async function availableSlots(ctx: Ctx, doctorId: string, date: string, minutes?: number) {
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const d = await doctorForRead(tx, ctx, doctorId);
    const len = minutes ?? d.slotMinutes;
    const holiday = (await tx.query("select name from clinic_holidays where date = $1", [date])).rows[0]?.name ?? null;
    return { doctorId, date, minutes: len, holiday, slots: await slotsTx(tx, doctorId, date, len, d.slotMinutes) };
  });
}

/** Why a booking falls outside normal hours, or null when it doesn't. */
export async function outsideHoursReason(tx: Tx, doctorId: string, startsAt: Date, endsAt: Date): Promise<string | null> {
  const { rows } = await tx.query(
    `with tz as (select ${TZ} as tz),
     loc as (select ($2::timestamptz at time zone tz.tz) ls, ($3::timestamptz at time zone tz.tz) le from tz)
     select
       (select name from clinic_holidays h, loc where h.date = loc.ls::date) as holiday,
       (select kind from doctor_blocked_time b where b.doctor_membership_id = $1
          and tstzrange(b.starts_at, b.ends_at) && tstzrange($2, $3) limit 1) as blocked,
       exists (select 1 from doctor_working_hours w, loc
                where w.doctor_membership_id = $1 and w.weekday = extract(dow from loc.ls)
                  and loc.ls::date = loc.le::date
                  and loc.ls::time >= w.start_time and loc.le::time <= w.end_time) as within`,
    [doctorId, startsAt, endsAt]);
  const r = rows[0];
  if (r.holiday) return `the clinic is closed for ${r.holiday}`;
  if (r.blocked === "leave") return "the doctor is on leave";
  if (r.blocked === "block") return "that time is blocked on the doctor's calendar";
  if (!r.within) return "it's outside the doctor's working hours";
  return null;
}
