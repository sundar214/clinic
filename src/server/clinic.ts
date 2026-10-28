import type { z } from "zod";
import { withTx, type Ctx } from "./db";
import { audit } from "./audit";
import { notFound } from "./errors";
import { requireClinic, requirePerm } from "./guard";
import type { clinicProfileSchema, clinicSettingsSchema } from "@/lib/validation";

export type Clinic = {
  id: string; name: string; address: string; phone: string; email: string; timeZone: string;
  status: string; registeredAt: string;
};
export type ClinicSettings = {
  doctorsCanBook: boolean; allowHardDelete: boolean; allowOverride: boolean; retentionDays: number;
};

const toClinic = (r: any): Clinic => ({
  id: r.id, name: r.name, address: r.address, phone: r.phone, email: r.email, timeZone: r.time_zone,
  status: r.status, registeredAt: new Date(r.registered_at).toISOString(),
});

export async function getClinic(ctx: Ctx): Promise<Clinic> {
  const id = requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const r = (await tx.query("select * from clinics where id = $1", [id])).rows[0];
    if (!r) throw notFound("Clinic");
    return toClinic(r);
  });
}

export async function updateClinicProfile(ctx: Ctx, input: z.infer<typeof clinicProfileSchema>) {
  requirePerm(ctx, "clinic.profile.manage");
  const id = requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const map = { name: input.name, address: input.address, phone: input.phone, time_zone: input.timeZone };
    const fields: string[] = [];
    for (const [col, v] of Object.entries(map)) {
      if (v === undefined) continue;
      await tx.query(`update clinics set ${col} = $2 where id = $1`, [id, v]);
      fields.push(col);
    }
    await audit(tx, ctx, { action: "clinic.profile_updated", entityType: "clinic", entityId: id, metadata: { fields } });
    return toClinic((await tx.query("select * from clinics where id = $1", [id])).rows[0]);
  });
}

export async function getSettings(ctx: Ctx): Promise<ClinicSettings> {
  requirePerm(ctx, "clinic.settings.manage");
  const id = requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const r = (await tx.query("select * from clinic_settings where clinic_id = $1", [id])).rows[0];
    return { doctorsCanBook: r.doctors_can_book, allowHardDelete: r.allow_hard_delete,
             allowOverride: r.allow_override, retentionDays: r.retention_days };
  });
}

export async function updateSettings(ctx: Ctx, input: z.infer<typeof clinicSettingsSchema>) {
  requirePerm(ctx, "clinic.settings.manage");
  const id = requireClinic(ctx);
  await withTx(ctx, async (tx) => {
    const map = { doctors_can_book: input.doctorsCanBook, allow_hard_delete: input.allowHardDelete,
                  allow_override: input.allowOverride, retention_days: input.retentionDays };
    const changes: Record<string, unknown> = {};
    for (const [col, v] of Object.entries(map)) {
      if (v === undefined) continue;
      await tx.query(`update clinic_settings set ${col} = $2 where clinic_id = $1`, [id, v]);
      changes[col] = v;
    }
    await audit(tx, ctx, { action: "clinic.settings_updated", entityType: "clinic", entityId: id, metadata: changes });
  });
  return getSettings(ctx);
}

export async function clinicAudit(ctx: Ctx, opts: { limit?: number; action?: string } = {}) {
  requirePerm(ctx, "clinic.audit.view");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const args: unknown[] = [Math.min(opts.limit ?? 100, 500)];
    let filter = "";
    if (opts.action) { args.push(`${opts.action}%`); filter = "and a.action like $2"; }
    const { rows } = await tx.query(
      `select a.id, a.action, a.entity_type, a.entity_id, a.at, a.ip, a.metadata,
              u.first_name || ' ' || u.last_name actor
         from audit_logs a left join users u on u.id = a.actor_user_id
        where true ${filter}
        order by a.at desc limit $1`, args);
    return rows.map((r) => ({ id: String(r.id), action: r.action, entityType: r.entity_type, entityId: r.entity_id,
      at: new Date(r.at).toISOString(), ip: r.ip, actor: r.actor ?? "System", metadata: r.metadata }));
  });
}

/** Counts for the Clinic Admin dashboard. Appointment cards arrive in Phase 3. */
export async function clinicSummary(ctx: Ctx) {
  requirePerm(ctx, "staff.view");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const r = (await tx.query(`
      select
        count(*) filter (where m.status <> 'deactivated')::int employees,
        count(*) filter (where m.status <> 'deactivated' and exists (select 1 from membership_roles r where r.membership_id = m.id and r.role_key = 'doctor'))::int doctors,
        count(*) filter (where m.status <> 'deactivated' and exists (select 1 from membership_roles r where r.membership_id = m.id and r.role_key = 'scheduler'))::int schedulers,
        count(*) filter (where m.status = 'invited')::int pending_invites,
        count(*) filter (where m.status = 'deactivated')::int deactivated
      from clinic_memberships m`)).rows[0];
    const unassigned = (await tx.query(`
      select count(*)::int n from clinic_memberships m
        join membership_roles r on r.membership_id = m.id and r.role_key = 'scheduler'
       where m.status <> 'deactivated'
         and not exists (select 1 from scheduler_doctor_assignments a where a.scheduler_membership_id = m.id)`)).rows[0].n;
    const noHours = (await tx.query(`
      select count(*)::int n from clinic_memberships m
        join membership_roles r on r.membership_id = m.id and r.role_key = 'doctor'
       where m.status <> 'deactivated'
         and not exists (select 1 from doctor_working_hours w where w.doctor_membership_id = m.id)`)).rows[0].n;
    return { hoursSet: r.doctors > 0 && noHours === 0, employees: r.employees, doctors: r.doctors, schedulers: r.schedulers,
             pendingInvites: r.pending_invites, deactivated: r.deactivated, unassignedSchedulers: unassigned };
  });
}
