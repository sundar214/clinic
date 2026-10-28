import { z } from "zod";
import { withTx, type Ctx, type Tx } from "./db";
import { audit } from "./audit";
import { AppError, badRequest, forbidden, notFound } from "./errors";
import { requireClinic, requirePerm } from "./guard";
import { doctorScope, relationTo, requireDoctor, scopeFilter, type Scope } from "./scope";
import { TZ, outsideHoursReason, slotsTx } from "./availability";
import { checkTransition, OPEN, type Relation, type Status } from "@/lib/appointments";
import type {
  appointmentQuerySchema, createAppointmentSchema, rescheduleSchema, statusChangeSchema, updateAppointmentSchema,
} from "@/lib/validation";

export type Appointment = {
  id: string; doctorId: string; doctorName: string; patientId: string;
  patient: { firstName: string; lastName: string; phone: string; email: string | null };
  typeId: string | null; typeName: string | null; color: string | null;
  startsAt: string; endsAt: string; date: string; startTime: string; endTime: string; minutes: number;
  status: Status; reason: string | null; internalNotes: string | null; cancellationReason: string | null;
  overrideReason: string | null; rescheduledFromId: string | null; rescheduledToId: string | null;
  createdBy: string | null; updatedBy: string | null; createdAt: string; updatedAt: string; version: number;
  relation: Relation;
};

const SELECT = `
  select a.*, p.first_name p_first, p.last_name p_last, p.phone p_phone, p.email p_email,
         du.first_name || ' ' || du.last_name doctor_name, t.name type_name, t.color,
         cu.first_name || ' ' || cu.last_name created_name, uu.first_name || ' ' || uu.last_name updated_name,
         to_char(a.starts_at at time zone ${TZ}, 'YYYY-MM-DD') local_date,
         to_char(a.starts_at at time zone ${TZ}, 'HH24:MI') local_start,
         to_char(a.ends_at at time zone ${TZ}, 'HH24:MI') local_end,
         (select n.id from appointments n where n.rescheduled_from_id = a.id limit 1) rescheduled_to
    from appointments a
    join patients p on p.id = a.patient_id
    join clinic_memberships dm on dm.id = a.doctor_membership_id
    join users du on du.id = dm.user_id
    left join appointment_types t on t.id = a.type_id
    left join users cu on cu.id = a.created_by
    left join users uu on uu.id = a.updated_by`;

function toAppt(r: any, rel: Relation): Appointment {
  return {
    id: r.id, doctorId: r.doctor_membership_id, doctorName: r.doctor_name, patientId: r.patient_id,
    patient: { firstName: r.p_first, lastName: r.p_last, phone: r.p_phone, email: r.p_email },
    typeId: r.type_id, typeName: r.type_name, color: r.color,
    startsAt: new Date(r.starts_at).toISOString(), endsAt: new Date(r.ends_at).toISOString(),
    date: r.local_date, startTime: r.local_start, endTime: r.local_end,
    minutes: Math.round((new Date(r.ends_at).getTime() - new Date(r.starts_at).getTime()) / 60000),
    status: r.status, reason: r.reason, internalNotes: r.internal_notes, cancellationReason: r.cancellation_reason,
    overrideReason: r.override_reason, rescheduledFromId: r.rescheduled_from_id, rescheduledToId: r.rescheduled_to,
    createdBy: r.created_name, updatedBy: r.updated_name, createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(), version: r.version, relation: rel,
  };
}

/** Load one appointment the user may see; anything else is a 404. */
async function load(tx: Tx, ctx: Ctx, id: string, scope?: Scope) {
  if (!z.string().uuid().safeParse(id).success) throw notFound("Appointment");
  const s = scope ?? await doctorScope(tx, ctx);
  const { rows } = await tx.query(`${SELECT} where a.id = $1`, [id]);
  const r = rows[0];
  const rel = r ? relationTo(ctx, s, r.doctor_membership_id) : null;
  if (!r || !rel) throw notFound("Appointment");
  return { appt: toAppt(r, rel), scope: s };
}

async function settings(tx: Tx) {
  const r = (await tx.query("select * from clinic_settings where clinic_id = current_clinic_id()")).rows[0];
  return { doctorsCanBook: r.doctors_can_book as boolean, allowOverride: r.allow_override as boolean,
           allowHardDelete: r.allow_hard_delete as boolean };
}

/** A7: doctors book and edit only when the clinic allows it. */
function assertCanBook(rel: Relation, s: { doctorsCanBook: boolean }) {
  if (rel === "doctor" && !s.doctorsCanBook) throw forbidden("Your clinic has booking done by schedulers and admins");
}

async function event(tx: Tx, ctx: Ctx, apptId: string, action: string, from: string | null, to: string | null,
  changes: Record<string, unknown> = {}) {
  await tx.query(
    `insert into appointment_events (clinic_id, appointment_id, actor_user_id, action, from_status, to_status, changes)
     values (current_clinic_id(), $1, $2, $3, $4, $5, $6)`, [apptId, ctx.userId, action, from, to, JSON.stringify(changes)]);
  await audit(tx, ctx, { action: `appointment.${action}`, entityType: "appointment", entityId: apptId,
    metadata: { from, to, ...changes } });
}

/** Turn the database's no-overlap refusal into a helpful 409 with the next free times. */
async function slotTaken(ctx: Ctx, doctorId: string, date: string, minutes: number) {
  const next = await withTx(ctx, (tx) => slotsTx(tx, doctorId, date, minutes, 15)).catch(() => []);
  return new AppError(409, "slot_taken", "That time was just booked for this doctor. Pick another time.",
    { nextSlots: next.slice(0, 6) });
}
const isOverlap = (e: unknown) => (e as { code?: string })?.code === "23P01";

type Placement = { doctorId: string; date: string; startTime: string; durationMinutes?: number; typeId?: string | null;
  acknowledgeOutsideHours?: boolean; overrideReason?: string };

/** Shared checks for booking and rescheduling. Returns the instant range and duration. */
async function place(tx: Tx, ctx: Ctx, scope: Scope, p: Placement, opts: { excludeId?: string } = {}) {
  const doctor = await requireDoctor(tx, ctx, p.doctorId, scope);
  if (doctor.status === "deactivated") throw badRequest("This doctor's account is deactivated");
  let minutes = p.durationMinutes;
  if (p.typeId) {
    const t = (await tx.query("select default_minutes, archived_at from appointment_types where id = $1", [p.typeId])).rows[0];
    if (!t) throw badRequest("Unknown appointment type");
    if (t.archived_at) throw badRequest("That appointment type is no longer offered");
    minutes ??= t.default_minutes;
  }
  minutes ??= doctor.slotMinutes;
  const r = (await tx.query(
    `select ($1::date + $2::time) at time zone ${TZ} as s,
            ($1::date + $2::time) at time zone ${TZ} + make_interval(mins => $3) as e`,
    [p.date, p.startTime, minutes])).rows[0];
  const startsAt: Date = r.s, endsAt: Date = r.e;
  if (startsAt.getTime() < Date.now() - 10 * 60_000) throw badRequest("That time has already passed");

  const s = await settings(tx);
  if (p.overrideReason) {
    if (!s.allowOverride) throw forbidden("Your clinic doesn't allow double-booking");
    if (doctor.relation === "scheduler") throw forbidden("Only an admin, or the doctor on their own calendar, can double-book");
    requirePerm(ctx, "appointment.override");
  }
  const why = await outsideHoursReason(tx, p.doctorId, startsAt, endsAt);
  if (why && !p.acknowledgeOutsideHours) {
    throw new AppError(409, "outside_hours", `This booking needs confirming: ${why}.`, { reason: why });
  }
  // Friendly pre-check. The exclusion constraint is still the real guarantee under concurrency.
  if (!p.overrideReason) {
    const args: unknown[] = [p.doctorId, startsAt, endsAt];
    let excl = "";
    if (opts.excludeId) { args.push(opts.excludeId); excl = `and a.id <> $4`; }
    const clash = await tx.query(
      `select 1 from appointments a where a.doctor_membership_id = $1 and a.override_reason is null
          and a.status in ('scheduled','confirmed','checked_in','in_progress','completed')
          and tstzrange(a.starts_at, a.ends_at) && tstzrange($2, $3) ${excl} limit 1`, args);
    if (clash.rowCount) throw new AppError(409, "slot_taken", "This doctor already has an appointment at that time.");
  }
  return { doctor, startsAt, endsAt, minutes, outsideHours: why };
}

// ------------------------------------------------------------------ create
export async function createAppointment(ctx: Ctx, input: z.infer<typeof createAppointmentSchema>) {
  requirePerm(ctx, "appointment.create");
  const clinicId = requireClinic(ctx);
  try {
    return await withTx(ctx, async (tx) => {
      const scope = await doctorScope(tx, ctx);
      const pt = await tx.query("select archived_at from patients where id = $1", [input.patientId]);
      if (!pt.rows[0]) throw notFound("Patient");
      if (pt.rows[0].archived_at) throw badRequest("This patient record is archived");
      const pl = await place(tx, ctx, scope, input);
      if (pl.doctor.relation === "doctor") assertCanBook("doctor", await settings(tx));
      const { rows } = await tx.query(
        `insert into appointments (clinic_id, doctor_membership_id, patient_id, type_id, starts_at, ends_at, reason,
                                   internal_notes, override_reason, created_by, updated_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10) returning id`,
        [clinicId, input.doctorId, input.patientId, input.typeId ?? null, pl.startsAt, pl.endsAt, input.reason,
         input.internalNotes, input.overrideReason ?? null, ctx.userId]);
      await event(tx, ctx, rows[0].id, "created", null, "scheduled", {
        minutes: pl.minutes, outsideHours: !!pl.outsideHours, override: !!input.overrideReason });
      return (await load(tx, ctx, rows[0].id, scope)).appt;
    });
  } catch (e) {
    if (isOverlap(e)) throw await slotTaken(ctx, input.doctorId, input.date, input.durationMinutes ?? 15);
    throw e;
  }
}

// ------------------------------------------------------------- read / list
export async function getAppointment(ctx: Ctx, id: string) {
  requirePerm(ctx, "calendar.view");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const { appt } = await load(tx, ctx, id);
    const ev = await tx.query(
      `select e.id, e.action, e.from_status, e.to_status, e.changes, e.at, u.first_name || ' ' || u.last_name actor
         from appointment_events e left join users u on u.id = e.actor_user_id
        where e.appointment_id = $1 order by e.at, e.id`, [id]);
    return { ...appt, history: ev.rows.map((r) => ({ id: String(r.id), action: r.action, from: r.from_status, to: r.to_status,
      changes: r.changes, at: new Date(r.at).toISOString(), actor: r.actor ?? "System" })) };
  });
}

export async function listAppointments(ctx: Ctx, q: z.infer<typeof appointmentQuerySchema>) {
  requirePerm(ctx, "calendar.view");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const scope = await doctorScope(tx, ctx);
    const args: unknown[] = [q.from, q.to];
    const where = [
      `a.starts_at >= ($1::date)::timestamp at time zone ${TZ}`,
      `a.starts_at < ($2::date + 1)::timestamp at time zone ${TZ}`,
      scopeFilter(scope, "a.doctor_membership_id", args),
    ];
    if (q.doctorId) { args.push(q.doctorId); where.push(`a.doctor_membership_id = $${args.length}`); }
    if (q.patientId) { args.push(q.patientId); where.push(`a.patient_id = $${args.length}`); }
    if (q.status) {
      const st = q.status.split(",").filter((s) => /^[a-z_]+$/.test(s));
      if (st.length) { args.push(st); where.push(`a.status = any($${args.length}::text[])`); }
    }
    const { rows } = await tx.query(`${SELECT} where ${where.join(" and ")} order by a.starts_at, du.last_name limit 2000`, args);
    return rows.map((r) => toAppt(r, relationTo(ctx, scope, r.doctor_membership_id)!));
  });
}

/** Doctors the user can see calendars for (the doctor picker). */
export async function bookableDoctors(ctx: Ctx) {
  requirePerm(ctx, "calendar.view");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const scope = await doctorScope(tx, ctx);
    const args: unknown[] = [];
    const f = scopeFilter(scope, "m.id", args);
    const s = await settings(tx);
    const { rows } = await tx.query(
      `select m.id, u.first_name || ' ' || u.last_name name, d.specialty, d.default_slot_minutes, d.color
         from clinic_memberships m join membership_roles r on r.membership_id = m.id and r.role_key = 'doctor'
         join users u on u.id = m.user_id left join doctor_profiles d on d.membership_id = m.id
        where m.status <> 'deactivated' and ${f} order by u.last_name, u.first_name`, args);
    return rows.map((r) => {
      const rel = relationTo(ctx, scope, r.id)!;
      return { id: r.id as string, name: r.name as string, specialty: r.specialty as string | null,
        slotMinutes: r.default_slot_minutes as number, color: r.color as string, relation: rel,
        canBook: !(rel === "doctor" && !s.doctorsCanBook),
        canOverride: s.allowOverride && rel !== "scheduler" };
    });
  });
}

// ------------------------------------------------------------------ update
export async function updateAppointment(ctx: Ctx, id: string, input: z.infer<typeof updateAppointmentSchema>) {
  requirePerm(ctx, "appointment.edit");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const { appt, scope } = await load(tx, ctx, id);
    assertCanBook(appt.relation, await settings(tx));
    if (!OPEN.includes(appt.status) && appt.status !== "checked_in") throw badRequest("This appointment can no longer be edited");
    const sets: string[] = []; const args: unknown[] = [id, input.version, ctx.userId];
    const changed: string[] = [];
    if (input.typeId !== undefined && input.typeId !== appt.typeId) {
      if (input.typeId) {
        const t = (await tx.query("select default_minutes from appointment_types where id = $1 and archived_at is null", [input.typeId])).rows[0];
        if (!t) throw badRequest("Unknown appointment type");
        args.push(input.typeId); sets.push(`type_id = $${args.length}`);
        if (t.default_minutes !== appt.minutes) {
          args.push(t.default_minutes); sets.push(`ends_at = starts_at + make_interval(mins => $${args.length})`);
        }
      } else { sets.push("type_id = null"); }
      changed.push("type");
    }
    if (input.reason !== undefined && input.reason !== appt.reason) { args.push(input.reason); sets.push(`reason = $${args.length}`); changed.push("reason"); }
    if (input.internalNotes !== undefined && input.internalNotes !== appt.internalNotes) {
      args.push(input.internalNotes); sets.push(`internal_notes = $${args.length}`); changed.push("internal_notes");
    }
    if (!sets.length) return appt;
    const r = await tx.query(
      `update appointments set ${sets.join(", ")}, updated_by = $3, version = version + 1
        where id = $1 and version = $2`, args);
    if (!r.rowCount) throw staleError();
    await event(tx, ctx, id, "edited", appt.status, appt.status, { fields: changed });
    return (await load(tx, ctx, id, scope)).appt;
  }).catch((e) => {
    if (isOverlap(e)) throw new AppError(409, "slot_taken", "The longer appointment type would overlap the next booking.");
    throw e;
  });
}

const staleError = () => new AppError(409, "stale", "Someone else changed this appointment a moment ago. Reload to see the latest.");

// ------------------------------------------------------------------ status
export async function changeStatus(ctx: Ctx, id: string, input: z.infer<typeof statusChangeSchema>) {
  const perm = input.status === "cancelled" ? "appointment.cancel" : "appointment.status";
  requirePerm(ctx, perm);
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const { appt, scope } = await load(tx, ctx, id);
    const chk = checkTransition(appt.status, input.status, appt.relation, new Date(appt.startsAt), input.reason);
    if (!chk.ok) throw badRequest(chk.message);
    const r = await tx.query(
      `update appointments set status = $3, updated_by = $4, version = version + 1,
              cancellation_reason = case when $3 = 'cancelled' then $5 else cancellation_reason end
        where id = $1 and version = $2`, [id, input.version, input.status, ctx.userId, input.reason ?? null]);
    if (!r.rowCount) throw staleError();
    await event(tx, ctx, id, chk.correction ? "status_corrected" : "status_changed", appt.status, input.status,
      input.reason ? { reason: input.reason } : {});
    return (await load(tx, ctx, id, scope)).appt;
  }).catch((e) => {
    if (isOverlap(e)) throw new AppError(409, "slot_taken", "That time has been booked since; this appointment can't be restored there.");
    throw e;
  });
}

// -------------------------------------------------------------- reschedule
/** The original keeps its history and becomes Rescheduled; a new linked booking takes its place. */
export async function rescheduleAppointment(ctx: Ctx, id: string, input: z.infer<typeof rescheduleSchema>) {
  requirePerm(ctx, "appointment.edit");
  const clinicId = requireClinic(ctx);
  try {
    return await withTx(ctx, async (tx) => {
      const { appt, scope } = await load(tx, ctx, id);
      assertCanBook(appt.relation, await settings(tx));
      if (!OPEN.includes(appt.status)) throw badRequest("Only scheduled or confirmed appointments can be rescheduled");
      const r = await tx.query(
        "update appointments set status = 'rescheduled', updated_by = $3, version = version + 1 where id = $1 and version = $2",
        [id, input.version, ctx.userId]);
      if (!r.rowCount) throw staleError();
      const pl = await place(tx, ctx, scope, {
        doctorId: input.doctorId ?? appt.doctorId, date: input.date, startTime: input.startTime,
        durationMinutes: input.durationMinutes ?? appt.minutes, typeId: null,
        acknowledgeOutsideHours: input.acknowledgeOutsideHours, overrideReason: input.overrideReason,
      });
      if (pl.doctor.relation === "doctor") assertCanBook("doctor", await settings(tx));
      const { rows } = await tx.query(
        `insert into appointments (clinic_id, doctor_membership_id, patient_id, type_id, starts_at, ends_at, status, reason,
                                   internal_notes, override_reason, rescheduled_from_id, created_by, updated_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12) returning id`,
        [clinicId, pl.doctor.id, appt.patientId, appt.typeId, pl.startsAt, pl.endsAt,
         appt.status === "confirmed" && pl.doctor.id === appt.doctorId ? "confirmed" : "scheduled",
         appt.reason, appt.internalNotes, input.overrideReason ?? null, id, ctx.userId]);
      await event(tx, ctx, id, "rescheduled", appt.status, "rescheduled", { to: rows[0].id });
      await event(tx, ctx, rows[0].id, "created", null, "scheduled", { from: id, minutes: pl.minutes,
        outsideHours: !!pl.outsideHours, override: !!input.overrideReason });
      return (await load(tx, ctx, rows[0].id, scope)).appt;
    });
  } catch (e) {
    if (isOverlap(e)) throw await slotTaken(ctx, input.doctorId ?? "", input.date, input.durationMinutes ?? 15);
    throw e;
  }
}

// ----------------------------------------------------------------- delete
export async function deleteAppointment(ctx: Ctx, id: string) {
  requirePerm(ctx, "appointment.delete");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const { appt } = await load(tx, ctx, id);
    if (!(await settings(tx)).allowHardDelete) throw forbidden("Your clinic keeps cancelled appointments on record. Cancel it instead.");
    if (appt.rescheduledToId || appt.rescheduledFromId) throw badRequest("Appointments in a reschedule chain can't be deleted");
    await event(tx, ctx, id, "deleted", appt.status, null);
    await tx.query("delete from appointments where id = $1", [id]);
    return { ok: true as const };
  });
}

/** Counts for dashboards, within the user's scope, for a clinic-local date. */
export async function dayCounts(ctx: Ctx, date: string) {
  requirePerm(ctx, "calendar.view");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const scope = await doctorScope(tx, ctx);
    const args: unknown[] = [date];
    const f = scopeFilter(scope, "a.doctor_membership_id", args);
    const r = (await tx.query(
      `select count(*) filter (where a.starts_at >= ($1::date)::timestamp at time zone ${TZ} and a.starts_at < ($1::date + 1)::timestamp at time zone ${TZ}
                                 and a.status not in ('cancelled','rescheduled'))::int today,
              count(*) filter (where a.starts_at >= now() and a.status in ('scheduled','confirmed'))::int upcoming,
              count(*) filter (where a.starts_at >= now() and a.status = 'scheduled')::int to_confirm
         from appointments a where ${f}`, args)).rows[0];
    return { today: r.today as number, upcoming: r.upcoming as number, toConfirm: r.to_confirm as number };
  });
}

export async function platformAppointmentCounts(ctx: Ctx) {
  // Super Admin only; returns per-clinic counts and never a single appointment.
  return withTx(ctx, async (tx) => (await tx.query("select * from platform_appointment_counts()")).rows);
}
