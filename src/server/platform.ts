import { z } from "zod";
import { withTx, type Ctx } from "./db";
import { audit } from "./audit";
import { issueToken, TTL } from "./auth";
import { badRequest, notFound } from "./errors";
import { requirePerm } from "./guard";
import { link, sendMail, templates } from "./mail";

// Super Admin sees clinics, staff counts and statuses. It has no clinic
// context, so RLS gives it no write path into any clinic's staff tables and,
// from Phase 3, no read path into patients or appointments at all.

const COUNTS = `
  (select count(*) from clinic_memberships m join membership_roles r on r.membership_id = m.id
    where m.clinic_id = c.id and r.role_key = 'doctor' and m.status <> 'deactivated')::int doctors,
  (select count(*) from clinic_memberships m join membership_roles r on r.membership_id = m.id
    where m.clinic_id = c.id and r.role_key = 'scheduler' and m.status <> 'deactivated')::int schedulers,
  (select count(*) from clinic_memberships m where m.clinic_id = c.id and m.status <> 'deactivated')::int employees`;

export async function platformSummary(ctx: Ctx) {
  requirePerm(ctx, "platform.dashboard.view");
  return withTx(ctx, async (tx) => {
    const c = (await tx.query(`
      select count(*)::int total,
             count(*) filter (where status = 'active')::int active,
             count(*) filter (where status = 'pending')::int pending,
             count(*) filter (where status in ('inactive','suspended'))::int inactive_or_suspended
        from clinics`)).rows[0];
    const s = (await tx.query(`
      select count(*) filter (where r.role_key = 'doctor')::int doctors,
             count(*) filter (where r.role_key = 'scheduler')::int schedulers
        from clinic_memberships m join membership_roles r on r.membership_id = m.id
       where m.status <> 'deactivated'`)).rows[0];
    const trend = (await tx.query(`
      select to_char(date_trunc('month', registered_at), 'YYYY-MM') as month, count(*)::int as n
        from clinics where registered_at > now() - interval '12 months'
       group by 1 order by 1`)).rows as { month: string; n: number }[];
    const appts = (await tx.query("select coalesce(sum(total),0)::int total from platform_appointment_counts()")).rows[0].total as number;
    return { totalClinics: c.total, activeClinics: c.active, pendingClinics: c.pending,
             inactiveOrSuspended: c.inactive_or_suspended, doctors: s.doctors, schedulers: s.schedulers,
             totalAppointments: appts,
             registrationsByMonth: trend };
  });
}

export async function listClinics(ctx: Ctx, f: { q?: string; status?: string; from?: string; to?: string } = {}) {
  requirePerm(ctx, "platform.dashboard.view");
  return withTx(ctx, async (tx) => {
    const where: string[] = [];
    const args: unknown[] = [];
    if (f.q) { args.push(`%${f.q.trim().toLowerCase()}%`); where.push(`(lower(c.name) like $${args.length} or lower(c.email::text) like $${args.length})`); }
    if (f.status && ["pending", "active", "inactive", "suspended"].includes(f.status)) { args.push(f.status); where.push(`c.status = $${args.length}`); }
    if (f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from)) { args.push(f.from); where.push(`c.registered_at >= $${args.length}::date`); }
    if (f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to)) { args.push(f.to); where.push(`c.registered_at < $${args.length}::date + 1`); }
    const { rows } = await tx.query(
      `select c.id, c.name, c.email, c.status, c.registered_at, c.time_zone, ${COUNTS},
              coalesce(pc.total, 0)::int appointments, coalesce(pc.upcoming, 0)::int upcoming
         from clinics c left join platform_appointment_counts() pc on pc.clinic_id = c.id
         ${where.length ? "where " + where.join(" and ") : ""}
        order by c.registered_at desc limit 500`, args);
    return rows.map((r) => ({ id: r.id, name: r.name, email: r.email, status: r.status, timeZone: r.time_zone,
      registeredAt: new Date(r.registered_at).toISOString(), doctors: r.doctors, schedulers: r.schedulers,
      employees: r.employees, appointments: r.appointments as number, upcoming: r.upcoming as number }));
  });
}

export async function getClinicDetail(ctx: Ctx, id: string) {
  requirePerm(ctx, "platform.dashboard.view");
  if (!z.string().uuid().safeParse(id).success) throw notFound("Clinic");
  return withTx(ctx, async (tx) => {
    const c = (await tx.query(`select c.*, ${COUNTS}, coalesce(pc.total, 0)::int appointments, coalesce(pc.upcoming, 0)::int upcoming
      from clinics c left join platform_appointment_counts() pc on pc.clinic_id = c.id where c.id = $1`, [id])).rows[0];
    if (!c) throw notFound("Clinic");
    const admins = (await tx.query(`
      select u.id user_id, u.first_name || ' ' || u.last_name name, u.email, m.status
        from clinic_memberships m join users u on u.id = m.user_id
        join membership_roles r on r.membership_id = m.id and r.role_key = 'clinic_admin'
       where m.clinic_id = $1 order by u.last_name`, [id])).rows;
    const activity = (await tx.query(`
      select a.id, a.action, a.at, a.metadata, u.first_name || ' ' || u.last_name actor
        from audit_logs a left join users u on u.id = a.actor_user_id
       where a.scope = 'platform' and a.clinic_id = $1 order by a.at desc limit 50`, [id])).rows;
    return {
      id: c.id, name: c.name, address: c.address, phone: c.phone, email: c.email, timeZone: c.time_zone,
      status: c.status, statusReason: c.status_reason, registeredAt: new Date(c.registered_at).toISOString(),
      activatedAt: c.activated_at ? new Date(c.activated_at).toISOString() : null,
      doctors: c.doctors, schedulers: c.schedulers, employees: c.employees,
      appointments: c.appointments as number, upcomingAppointments: c.upcoming as number,
      admins: admins.map((a) => ({ userId: a.user_id, name: a.name, email: a.email, status: a.status })),
      activity: activity.map((a) => ({ id: String(a.id), action: a.action, at: new Date(a.at).toISOString(),
        actor: a.actor ?? "System", metadata: a.metadata })),
    };
  });
}

export async function setClinicStatus(ctx: Ctx, id: string, status: "active" | "inactive" | "suspended", reason?: string) {
  requirePerm(ctx, "platform.clinics.manage");
  if (!z.string().uuid().safeParse(id).success) throw notFound("Clinic");
  return withTx(ctx, async (tx) => {
    const c = (await tx.query("select status from clinics where id = $1", [id])).rows[0];
    if (!c) throw notFound("Clinic");
    if (c.status === "pending" && status !== "active") throw badRequest("This clinic hasn't verified its email yet");
    if (c.status === status) return { ok: true as const };
    await tx.query(
      `update clinics set status = $2, status_reason = $3,
              activated_at = case when $2 = 'active' then coalesce(activated_at, now()) else activated_at end
        where id = $1`, [id, status, status === "active" ? null : reason ?? null]);
    if (status !== "active") {
      // sign everyone in that clinic out immediately
      await tx.query("update sessions set revoked_at = now() where clinic_id = $1 and revoked_at is null", [id]);
    }
    await audit(tx, ctx, { action: `clinic.${status === "active" ? "reactivated" : status}`, entityType: "clinic",
      entityId: id, scope: "platform", clinicId: id, metadata: { from: c.status, to: status, reason: reason ?? null } });
    return { ok: true as const };
  });
}

/** Support path for a locked-out Clinic Admin: emails them a reset or invite link. */
export async function sendAdminAccessLink(ctx: Ctx, clinicId: string, userId: string) {
  requirePerm(ctx, "platform.admins.reset");
  if (!z.string().uuid().safeParse(clinicId).success || !z.string().uuid().safeParse(userId).success) throw notFound("Admin");
  return withTx(ctx, async (tx) => {
    const a = (await tx.query(`
      select u.email, u.first_name, u.password_hash is not null has_pw, m.status, c.name clinic
        from clinic_memberships m join users u on u.id = m.user_id join clinics c on c.id = m.clinic_id
        join membership_roles r on r.membership_id = m.id and r.role_key = 'clinic_admin'
       where m.clinic_id = $1 and m.user_id = $2`, [clinicId, userId])).rows[0];
    if (!a) throw notFound("Admin");
    if (a.status === "deactivated") throw badRequest("This admin is deactivated");
    if (a.has_pw) {
      const token = await issueToken(tx, userId, clinicId, "reset_password", TTL.reset);
      await sendMail(tx, { to: a.email, ...templates.resetPassword(a.first_name, link(`/reset-password?token=${token}`)) });
    } else {
      const token = await issueToken(tx, userId, clinicId, "verify_email", TTL.verify);
      await sendMail(tx, { to: a.email, ...templates.verifyEmail(a.first_name, link(`/verify-email?token=${token}`)) });
    }
    await audit(tx, ctx, { action: "platform.admin_access_link_sent", entityType: "user", entityId: userId,
      scope: "platform", clinicId });
    return { ok: true as const };
  });
}

export async function platformAudit(ctx: Ctx, limit = 200) {
  requirePerm(ctx, "platform.audit.view");
  return withTx(ctx, async (tx) => {
    const { rows } = await tx.query(`
      select a.id, a.action, a.entity_type, a.entity_id, a.at, a.ip, a.metadata, a.clinic_id, c.name clinic,
             u.first_name || ' ' || u.last_name actor
        from audit_logs a left join users u on u.id = a.actor_user_id left join clinics c on c.id = a.clinic_id
       order by a.at desc limit $1`, [Math.min(limit, 500)]);
    return rows.map((r) => ({ id: String(r.id), action: r.action, entityType: r.entity_type, entityId: r.entity_id,
      at: new Date(r.at).toISOString(), ip: r.ip, clinicId: r.clinic_id, clinic: r.clinic, actor: r.actor ?? "System",
      metadata: r.metadata }));
  });
}

export async function platformUsers(ctx: Ctx, q?: string) {
  requirePerm(ctx, "platform.dashboard.view");
  return withTx(ctx, async (tx) => {
    const args: unknown[] = [];
    let where = "";
    if (q) { args.push(`%${q.trim().toLowerCase()}%`); where = `where lower(u.first_name || ' ' || u.last_name) like $1 or lower(u.email::text) like $1 or lower(c.name) like $1`; }
    const { rows } = await tx.query(`
      select u.id, u.first_name || ' ' || u.last_name name, u.email, u.is_super_admin, u.status user_status,
             m.status membership_status, m.category, c.id clinic_id, c.name clinic,
             coalesce((select array_agg(r.role_key order by r.role_key) from membership_roles r where r.membership_id = m.id), '{}') roles
        from users u left join clinic_memberships m on m.user_id = u.id left join clinics c on c.id = m.clinic_id
        ${where} order by c.name nulls first, u.last_name limit 500`, args);
    return rows.map((r) => ({ id: r.id, name: r.name, email: r.email, superAdmin: r.is_super_admin,
      status: r.membership_status ?? r.user_status, roles: r.roles as string[], clinicId: r.clinic_id, clinic: r.clinic }));
  });
}
