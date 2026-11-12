import { z } from "zod";
import { withTx, type Ctx, type Tx } from "./db";
import { audit } from "./audit";
import { issueToken, TTL } from "./auth";
import { hashPassword, newId } from "./crypto";
import { badRequest, conflict, notFound } from "./errors";
import { requireClinic, requirePerm } from "./guard";
import { link, sendMail, templates } from "./mail";
import { ROLES, rolesForCategory, type RoleKey } from "@/lib/permissions";
import type {
  InviteEmployeeInput, assignmentsSchema, doctorRoleSchema, updateEmployeeSchema,
} from "@/lib/validation";

export type Employee = {
  id: string; // membership id
  userId: string;
  firstName: string; lastName: string; email: string; phone: string | null; address: string | null;
  category: "admin" | "doctor" | "scheduler" | "other";
  jobTitle: string | null;
  status: "invited" | "active" | "deactivated";
  roles: RoleKey[];
  specialty: string | null; licenseNumber: string | null;
  assignedDoctors: { id: string; name: string }[];
  assignedSchedulers: { id: string; name: string }[];
  dateAdded: string;
};

const SELECT = `
  select m.id, m.user_id, u.first_name, u.last_name, u.email, u.phone, u.address,
         m.category, m.job_title, m.status, m.created_at,
         coalesce((select array_agg(r.role_key order by r.role_key) from membership_roles r where r.membership_id = m.id), '{}') roles,
         d.specialty, d.license_number,
         coalesce((select json_agg(json_build_object('id', dm.id, 'name', du.first_name || ' ' || du.last_name) order by du.last_name)
                     from scheduler_doctor_assignments a
                     join clinic_memberships dm on dm.id = a.doctor_membership_id
                     join users du on du.id = dm.user_id
                    where a.scheduler_membership_id = m.id), '[]') assigned_doctors,
         coalesce((select json_agg(json_build_object('id', sm.id, 'name', su.first_name || ' ' || su.last_name) order by su.last_name)
                     from scheduler_doctor_assignments a
                     join clinic_memberships sm on sm.id = a.scheduler_membership_id
                     join users su on su.id = sm.user_id
                    where a.doctor_membership_id = m.id), '[]') assigned_schedulers
    from clinic_memberships m
    join users u on u.id = m.user_id
    left join doctor_profiles d on d.membership_id = m.id`;

function toEmployee(r: Record<string, any>): Employee {
  return {
    id: r.id, userId: r.user_id, firstName: r.first_name, lastName: r.last_name, email: r.email,
    phone: r.phone, address: r.address, category: r.category, jobTitle: r.job_title, status: r.status,
    roles: r.roles, specialty: r.specialty, licenseNumber: r.license_number,
    assignedDoctors: r.assigned_doctors, assignedSchedulers: r.assigned_schedulers,
    dateAdded: new Date(r.created_at).toISOString(),
  };
}

async function load(tx: Tx, id: string): Promise<Employee> {
  if (!z.string().uuid().safeParse(id).success) throw notFound("Employee");
  // RLS: a membership from another clinic is simply not visible → 404, never 403.
  const { rows } = await tx.query(`${SELECT} where m.id = $1`, [id]);
  if (!rows[0]) throw notFound("Employee");
  return toEmployee(rows[0]);
}

export async function listEmployees(ctx: Ctx, f: { q?: string; category?: string; status?: string; role?: string } = {}) {
  requirePerm(ctx, "staff.view");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const where: string[] = [];
    const args: unknown[] = [];
    if (f.q) {
      args.push(`%${f.q.trim().toLowerCase()}%`);
      where.push(`(lower(u.first_name || ' ' || u.last_name) like $${args.length} or lower(u.email::text) like $${args.length} or lower(coalesce(m.job_title,'')) like $${args.length})`);
    }
    if (f.category && ["admin", "doctor", "scheduler", "other"].includes(f.category)) {
      args.push(f.category); where.push(`m.category = $${args.length}`);
    }
    if (f.status && ["invited", "active", "deactivated"].includes(f.status)) {
      args.push(f.status); where.push(`m.status = $${args.length}`);
    }
    if (f.role && f.role in ROLES) {
      args.push(f.role); where.push(`exists (select 1 from membership_roles r where r.membership_id = m.id and r.role_key = $${args.length})`);
    }
    const sql = `${SELECT} ${where.length ? "where " + where.join(" and ") : ""}
      order by case m.status when 'active' then 0 when 'invited' then 1 else 2 end, u.last_name, u.first_name`;
    return (await tx.query(sql, args)).rows.map(toEmployee);
  });
}

export async function getEmployee(ctx: Ctx, id: string) {
  requirePerm(ctx, "staff.view");
  requireClinic(ctx);
  return withTx(ctx, (tx) => load(tx, id));
}

async function setAssignmentsTx(tx: Tx, ctx: Ctx, schedulerId: string, doctorIds: string[]) {
  const clinicId = requireClinic(ctx);
  const unique = [...new Set(doctorIds)];
  if (unique.length) {
    // every doctor must be visible (same clinic, via RLS), hold the doctor role and not be deactivated
    const ok = await tx.query(
      `select m.id from clinic_memberships m join membership_roles r on r.membership_id = m.id and r.role_key = 'doctor'
        where m.id = any($1::uuid[]) and m.status <> 'deactivated'`, [unique]);
    if (ok.rowCount !== unique.length) throw badRequest("One or more selected doctors can't be assigned");
  }
  const before = (await tx.query(
    "select doctor_membership_id from scheduler_doctor_assignments where scheduler_membership_id = $1", [schedulerId]))
    .rows.map((r) => r.doctor_membership_id as string);
  await tx.query("delete from scheduler_doctor_assignments where scheduler_membership_id = $1 and doctor_membership_id <> all($2::uuid[])",
    [schedulerId, unique]);
  for (const d of unique) {
    await tx.query(
      `insert into scheduler_doctor_assignments (clinic_id, scheduler_membership_id, doctor_membership_id, assigned_by)
       values ($1,$2,$3,$4) on conflict do nothing`, [clinicId, schedulerId, d, ctx.userId]);
  }
  return {
    added: unique.filter((d) => !before.includes(d)),
    removed: before.filter((d) => !unique.includes(d)),
  };
}

export async function inviteEmployee(ctx: Ctx, input: InviteEmployeeInput) {
  requirePerm(ctx, "staff.manage");
  const clinicId = requireClinic(ctx);
  const userId = newId();
  const membershipId = newId();
  return withTx(ctx, async (tx) => {
    const inUse = (await tx.query("select auth_email_in_use($1) used", [input.email])).rows[0].used;
    if (inUse) throw conflict("That email can't be used for a new account. Ask the person for a different address.");
    const hasPassword = !!(input as any).password;
    const passwordHash = hasPassword ? await hashPassword((input as any).password) : null;
    await tx.query(
      `insert into users (id, email, password_hash, first_name, last_name, phone, address, status, email_verified_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [userId, input.email, passwordHash, input.firstName, input.lastName, input.phone, input.address,
       hasPassword ? "active" : "invited", hasPassword ? new Date() : null]);
    await tx.query(
      `insert into clinic_memberships (id, clinic_id, user_id, category, job_title, status, joined_at)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [membershipId, clinicId, userId, input.category, input.jobTitle ?? null,
       hasPassword ? "active" : "invited", hasPassword ? new Date() : null]);
    for (const role of rolesForCategory(input.category)) {
      await tx.query("insert into membership_roles (membership_id, clinic_id, role_key) values ($1,$2,$3)",
        [membershipId, clinicId, role]);
    }
    if (input.category === "doctor") {
      await tx.query("insert into doctor_profiles (membership_id, clinic_id, specialty, license_number) values ($1,$2,$3,$4)",
        [membershipId, clinicId, input.specialty, input.licenseNumber ?? null]);
    }
    if (input.category === "scheduler") {
      await setAssignmentsTx(tx, ctx, membershipId, input.assignedDoctorIds);
    }
    let inviteUrl: string | null = null;
    if (!hasPassword) {
      const clinic = (await tx.query("select name from clinics where id = $1", [clinicId])).rows[0];
      const token = await issueToken(tx, userId, clinicId, "invite", TTL.invite);
      inviteUrl = link(`/accept-invite?token=${token}`);
      const roleName = input.category === "doctor" ? "a Doctor" : input.category === "scheduler" ? "an Appointment Scheduler" : (input.jobTitle ?? "staff");
      await sendMail(tx, { to: input.email, ...templates.invite(input.firstName, clinic.name, roleName, inviteUrl) });
    }
    await audit(tx, ctx, { action: hasPassword ? "staff.created" : "staff.invited", entityType: "membership", entityId: membershipId,
      metadata: { category: input.category, directActive: hasPassword } });
    const emp = await load(tx, membershipId);
    return { ...emp, inviteUrl };
  });
}

export async function updateEmployee(ctx: Ctx, id: string, input: z.infer<typeof updateEmployeeSchema>) {
  requirePerm(ctx, "staff.manage");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const e = await load(tx, id);
    const changed: string[] = [];
    const userCols: Record<string, unknown> = {
      first_name: input.firstName, last_name: input.lastName, phone: input.phone, address: input.address ?? undefined,
    };
    for (const [col, v] of Object.entries(userCols)) {
      if (v === undefined) continue;
      await tx.query(`update users set ${col} = $2 where id = $1`, [e.userId, v]);
      changed.push(col);
    }
    if (input.jobTitle !== undefined && input.jobTitle !== e.jobTitle) {
      if ((e.category === "scheduler" || e.category === "other") && !input.jobTitle) throw badRequest("Job title is required");
      await tx.query("update clinic_memberships set job_title = $2 where id = $1", [id, input.jobTitle]);
      changed.push("job_title");
    }
    if (e.roles.includes("doctor") && (input.specialty !== undefined || input.licenseNumber !== undefined)) {
      if (input.specialty !== undefined) {
        await tx.query("update doctor_profiles set specialty = $2 where membership_id = $1", [id, input.specialty]);
        changed.push("specialty");
      }
      if (input.licenseNumber !== undefined) {
        await tx.query("update doctor_profiles set license_number = $2 where membership_id = $1", [id, input.licenseNumber]);
        changed.push("license_number");
      }
    }
    // record which fields changed, not their values (no personal data in the log)
    await audit(tx, ctx, { action: "staff.updated", entityType: "membership", entityId: id, metadata: { fields: changed } });
    return load(tx, id);
  });
}

export async function setEmployeeStatus(ctx: Ctx, id: string, status: "active" | "deactivated") {
  requirePerm(ctx, "staff.manage");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const e = await load(tx, id);
    if (e.userId === ctx.userId && status === "deactivated") throw badRequest("You can't deactivate your own account");
    if (status === "deactivated" && e.roles.includes("clinic_admin")) {
      const admins = await tx.query(
        `select count(*)::int n from clinic_memberships m join membership_roles r on r.membership_id = m.id
          where r.role_key = 'clinic_admin' and m.status = 'active' and m.id <> $1`, [id]);
      if (admins.rows[0].n === 0) throw badRequest("A clinic needs at least one active Clinic Admin");
    }
    if (e.status === status || (status === "active" && e.status === "invited")) return e;
    if (status === "deactivated") {
      await tx.query("update clinic_memberships set status = 'deactivated', deactivated_at = now() where id = $1", [id]);
      // history is kept: appointments and audit rows still point at this membership
      await tx.query("update sessions set revoked_at = now() where user_id = $1 and revoked_at is null", [e.userId]);
      await tx.query("update auth_tokens set used_at = now() where user_id = $1 and used_at is null", [e.userId]);
    } else {
      const hasPassword = (await tx.query("select password_hash is not null p from users where id = $1", [e.userId])).rows[0].p;
      await tx.query("update clinic_memberships set status = $2, deactivated_at = null where id = $1",
        [id, hasPassword ? "active" : "invited"]);
    }
    await audit(tx, ctx, { action: status === "deactivated" ? "staff.deactivated" : "staff.reactivated",
      entityType: "membership", entityId: id });
    return load(tx, id);
  });
}

export async function resendInvite(ctx: Ctx, id: string) {
  requirePerm(ctx, "staff.invite_reset");
  const clinicId = requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const e = await load(tx, id);
    if (e.status !== "invited") throw badRequest("Only people who haven't activated their account can be re-invited");
    const clinic = (await tx.query("select name from clinics where id = $1", [clinicId])).rows[0];
    const token = await issueToken(tx, e.userId, clinicId, "invite", TTL.invite);
    const inviteUrl = link(`/accept-invite?token=${token}`);
    const roleName = e.category === "doctor" ? "a Doctor" : e.category === "scheduler" ? "an Appointment Scheduler" : (e.jobTitle ?? "staff");
    await sendMail(tx, { to: e.email, ...templates.invite(e.firstName, clinic.name, roleName, inviteUrl) });
    await audit(tx, ctx, { action: "staff.invite_resent", entityType: "membership", entityId: id });
    return { ok: true as const, inviteUrl };
  });
}

export async function sendPasswordReset(ctx: Ctx, id: string) {
  requirePerm(ctx, "staff.invite_reset");
  const clinicId = requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const e = await load(tx, id);
    if (e.status !== "active") throw badRequest("Password resets are only for active accounts. Resend the invitation instead.");
    const token = await issueToken(tx, e.userId, clinicId, "reset_password", TTL.reset);
    const resetUrl = link(`/reset-password?token=${token}`);
    await sendMail(tx, { to: e.email, ...templates.resetPassword(e.firstName, resetUrl) });
    await audit(tx, ctx, { action: "staff.password_reset_sent", entityType: "membership", entityId: id });
    return { ok: true as const, resetUrl };
  });
}

export async function setAssignments(ctx: Ctx, schedulerId: string, input: z.infer<typeof assignmentsSchema>) {
  requirePerm(ctx, "staff.assign");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const e = await load(tx, schedulerId);
    if (!e.roles.includes("scheduler")) throw badRequest("Only schedulers can be assigned to doctors");
    const diff = await setAssignmentsTx(tx, ctx, schedulerId, input.doctorIds);
    await audit(tx, ctx, { action: "staff.assignments_changed", entityType: "membership", entityId: schedulerId, metadata: diff });
    return load(tx, schedulerId);
  });
}

/** A3: a Clinic Admin who also sees patients (solo practice) adds the doctor role. */
export async function grantDoctorRole(ctx: Ctx, id: string, input: z.infer<typeof doctorRoleSchema>) {
  requirePerm(ctx, "staff.manage");
  const clinicId = requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const e = await load(tx, id);
    if (e.roles.includes("doctor")) throw badRequest("Already a doctor");
    if (!e.roles.includes("clinic_admin")) throw badRequest("Only a Clinic Admin can add the doctor role this way");
    await tx.query("insert into membership_roles (membership_id, clinic_id, role_key) values ($1,$2,'doctor')", [id, clinicId]);
    await tx.query("insert into doctor_profiles (membership_id, clinic_id, specialty, license_number) values ($1,$2,$3,$4)",
      [id, clinicId, input.specialty, input.licenseNumber ?? null]);
    await audit(tx, ctx, { action: "staff.role_granted", entityType: "membership", entityId: id, metadata: { role: "doctor" } });
    return load(tx, id);
  });
}

export async function employeeActivity(ctx: Ctx, id: string, limit = 50) {
  requirePerm(ctx, "clinic.audit.view");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const e = await load(tx, id);
    const { rows } = await tx.query(
      `select id, action, entity_type, entity_id, at, metadata from audit_logs
        where actor_user_id = $1 order by at desc limit $2`, [e.userId, Math.min(limit, 200)]);
    return rows.map((r) => ({ id: String(r.id), action: r.action, entityType: r.entity_type, entityId: r.entity_id,
      at: new Date(r.at).toISOString(), metadata: r.metadata }));
  });
}

/** Doctors the current scheduler may book for (used by the scheduler dashboard now, booking in Phase 3). */
export async function myAssignedDoctors(ctx: Ctx) {
  requireClinic(ctx);
  if (!ctx.membershipId) return [];
  return withTx(ctx, async (tx) => {
    const { rows } = await tx.query(
      `select m.id, u.first_name || ' ' || u.last_name as name, d.specialty, m.status
         from scheduler_doctor_assignments a
         join clinic_memberships m on m.id = a.doctor_membership_id
         join users u on u.id = m.user_id
         left join doctor_profiles d on d.membership_id = m.id
        where a.scheduler_membership_id = $1 and m.status <> 'deactivated'
        order by u.last_name`, [ctx.membershipId]);
    return rows as { id: string; name: string; specialty: string | null; status: string }[];
  });
}

export async function clinicDoctors(ctx: Ctx) {
  requirePerm(ctx, "staff.view");
  return (await listEmployees(ctx, { role: "doctor" })).filter((e) => e.status !== "deactivated");
}

/** Schedulers who book for the current doctor (doctor dashboard). */
export async function mySchedulers(ctx: Ctx) {
  requireClinic(ctx);
  if (!ctx.membershipId) return [];
  return withTx(ctx, async (tx) => {
    const { rows } = await tx.query(
      `select m.id, u.first_name || ' ' || u.last_name as name, m.job_title
         from scheduler_doctor_assignments a
         join clinic_memberships m on m.id = a.scheduler_membership_id
         join users u on u.id = m.user_id
        where a.doctor_membership_id = $1 and m.status <> 'deactivated'
        order by u.last_name`, [ctx.membershipId]);
    return rows as { id: string; name: string; job_title: string | null }[];
  });
}
