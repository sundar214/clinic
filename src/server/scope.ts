// Who may see which doctor's calendar, inside one clinic.
//   Clinic Admin → every doctor
//   Doctor       → their own calendar
//   Scheduler    → doctors assigned to them
// Cross-clinic access is already impossible (RLS); this narrows it further.
import { z } from "zod";
import type { Ctx, Tx } from "./db";
import { forbidden, notFound } from "./errors";
import type { Relation } from "@/lib/appointments";

export type Scope = { all: boolean; doctorIds: string[] };

export async function doctorScope(tx: Tx, ctx: Ctx): Promise<Scope> {
  if (ctx.actors.includes("clinic_admin")) return { all: true, doctorIds: [] };
  const ids = new Set<string>();
  if (ctx.actors.includes("doctor") && ctx.membershipId) ids.add(ctx.membershipId);
  if (ctx.actors.includes("scheduler") && ctx.membershipId) {
    const { rows } = await tx.query(
      "select doctor_membership_id from scheduler_doctor_assignments where scheduler_membership_id = $1", [ctx.membershipId]);
    rows.forEach((r) => ids.add(r.doctor_membership_id));
  }
  return { all: false, doctorIds: [...ids] };
}

/** SQL fragment + arg restricting a doctor column to the scope. */
export function scopeFilter(scope: Scope, column: string, args: unknown[]) {
  if (scope.all) return "true";
  args.push(scope.doctorIds);
  return `${column} = any($${args.length}::uuid[])`;
}

/** How the current user relates to a doctor's calendar, or null if out of scope. */
export function relationTo(ctx: Ctx, scope: Scope, doctorId: string): Relation | null {
  if (scope.all) return "admin";
  if (ctx.actors.includes("doctor") && ctx.membershipId === doctorId) return "doctor";
  if (ctx.actors.includes("scheduler") && scope.doctorIds.includes(doctorId)) return "scheduler";
  return null;
}

/**
 * Resolve a doctor id for an action. Unknown id (or another clinic's) → 404.
 * A real doctor in this clinic but outside your scope → 403 with a clear message.
 */
export async function requireDoctor(tx: Tx, ctx: Ctx, doctorId: string, scope: Scope) {
  if (!z.string().uuid().safeParse(doctorId).success) throw notFound("Doctor");
  const { rows } = await tx.query(
    `select m.id, m.status, u.first_name || ' ' || u.last_name as name, d.default_slot_minutes
       from clinic_memberships m
       join membership_roles r on r.membership_id = m.id and r.role_key = 'doctor'
       join users u on u.id = m.user_id
       left join doctor_profiles d on d.membership_id = m.id
      where m.id = $1`, [doctorId]);
  const d = rows[0];
  if (!d) throw notFound("Doctor");
  const rel = relationTo(ctx, scope, doctorId);
  if (!rel) {
    throw forbidden(ctx.actors.includes("scheduler")
      ? "You can only work with doctors assigned to you"
      : "You can only work with your own calendar");
  }
  return { id: d.id as string, name: d.name as string, status: d.status as string,
           slotMinutes: (d.default_slot_minutes as number) ?? 15, relation: rel };
}
