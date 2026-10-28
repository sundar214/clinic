import { z } from "zod";
import { withTx, type Ctx, type Tx } from "./db";
import { audit } from "./audit";
import { AppError, notFound } from "./errors";
import { requireClinic, requirePerm } from "./guard";
import { doctorScope, scopeFilter, type Scope } from "./scope";
import type { patientSchema, patientUpdateSchema } from "@/lib/validation";

// Minimum necessary: anyone who books can FIND a patient (name, birth date,
// last four phone digits) so returning patients aren't duplicated. Full contact
// details are shown only to the Clinic Admin, to whoever created the record,
// and to staff whose doctors have seen or will see this patient.

export type PatientSummary = {
  id: string; firstName: string; lastName: string; dateOfBirth: string | null; phoneLast4: string;
  contactVisible: boolean; phone: string | null; email: string | null;
};

const digits = (s: string) => s.replace(/\D/g, "");

function visibleSql(scope: Scope, args: unknown[], ctx: Ctx) {
  if (scope.all) return "true";
  args.push(ctx.userId);
  const me = `$${args.length}`;
  const f = scopeFilter(scope, "a.doctor_membership_id", args);
  return `(p.created_by = ${me} or exists (select 1 from appointments a where a.patient_id = p.id and ${f}))`;
}

function toSummary(r: any): PatientSummary {
  return {
    id: r.id, firstName: r.first_name, lastName: r.last_name, dateOfBirth: r.dob,
    phoneLast4: digits(r.phone).slice(-4), contactVisible: r.visible,
    phone: r.visible ? r.phone : null, email: r.visible ? r.email : null,
  };
}

const COLS = "p.id, p.first_name, p.last_name, to_char(p.date_of_birth, 'YYYY-MM-DD') dob, p.phone, p.email";

export async function searchPatients(ctx: Ctx, q: string): Promise<PatientSummary[]> {
  requirePerm(ctx, "patient.manage");
  requireClinic(ctx);
  const term = q.trim();
  if (term.length < 2) return [];
  return withTx(ctx, async (tx) => {
    const scope = await doctorScope(tx, ctx);
    const args: unknown[] = [];
    const vis = visibleSql(scope, args, ctx);
    const conds: string[] = [];
    const d = digits(term);
    if (d.length >= 4) {
      args.push(`%${d}%`);
      conds.push(`regexp_replace(p.phone, '[^0-9]', '', 'g') like $${args.length}`);
    }
    const words = term.toLowerCase().split(/\s+/).filter((w) => /[a-z]/.test(w)).slice(0, 3);
    if (words.length) {
      const parts = words.map((w) => {
        args.push(`${w}%`);
        return `(lower(p.first_name) like $${args.length} or lower(p.last_name) like $${args.length})`;
      });
      conds.push(`(${parts.join(" and ")})`);
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(term)) { args.push(term); conds.push(`p.date_of_birth = $${args.length}::date`); }
    if (!conds.length) return [];
    const { rows } = await tx.query(
      `select ${COLS}, ${vis} as visible from patients p
        where p.archived_at is null and (${conds.join(" or ")})
        order by lower(p.last_name), lower(p.first_name) limit 25`, args);
    return rows.map(toSummary);
  });
}

async function loadPatient(tx: Tx, ctx: Ctx, id: string, scope: Scope) {
  if (!z.string().uuid().safeParse(id).success) throw notFound("Patient");
  const args: unknown[] = [id];
  const vis = visibleSql(scope, args, ctx);
  const { rows } = await tx.query(`select ${COLS}, p.archived_at, ${vis} as visible from patients p where p.id = $1`, args);
  if (!rows[0]) throw notFound("Patient");
  return toSummary(rows[0]);
}

export async function createPatient(ctx: Ctx, input: z.infer<typeof patientSchema>) {
  requirePerm(ctx, "patient.manage");
  const clinicId = requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    if (!input.confirmDuplicate) {
      const dup = await tx.query(
        `select ${COLS}, false as visible from patients p
          where p.archived_at is null and lower(p.first_name) = lower($1) and lower(p.last_name) = lower($2)
            and (right(regexp_replace(p.phone, '[^0-9]', '', 'g'), 10) = right($3, 10) or p.date_of_birth = $4::date)
          limit 5`, [input.firstName, input.lastName, digits(input.phone), input.dateOfBirth]);
      if (dup.rowCount) {
        throw new AppError(409, "possible_duplicate",
          "A patient with this name and phone or birth date already exists. Use the existing record, or confirm this is someone else.",
          { matches: dup.rows.map(toSummary) });
      }
    }
    const { rows } = await tx.query(
      `insert into patients (clinic_id, first_name, last_name, phone, email, date_of_birth, created_by)
       values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [clinicId, input.firstName, input.lastName, input.phone, input.email, input.dateOfBirth, ctx.userId]);
    await audit(tx, ctx, { action: "patient.created", entityType: "patient", entityId: rows[0].id });
    return loadPatient(tx, ctx, rows[0].id, await doctorScope(tx, ctx));
  });
}

export async function getPatient(ctx: Ctx, id: string) {
  requirePerm(ctx, "patient.manage");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const scope = await doctorScope(tx, ctx);
    const p = await loadPatient(tx, ctx, id, scope);
    const args: unknown[] = [id];
    const f = scopeFilter(scope, "a.doctor_membership_id", args);
    const { rows } = await tx.query(
      `select a.id, a.starts_at, a.ends_at, a.status, t.name type_name, u.first_name || ' ' || u.last_name doctor
         from appointments a join clinic_memberships m on m.id = a.doctor_membership_id join users u on u.id = m.user_id
         left join appointment_types t on t.id = a.type_id
        where a.patient_id = $1 and ${f} order by a.starts_at desc limit 100`, args);
    await audit(tx, ctx, { action: "patient.viewed", entityType: "patient", entityId: id });
    return { ...p, appointments: rows.map((r) => ({ id: r.id, startsAt: new Date(r.starts_at).toISOString(),
      endsAt: new Date(r.ends_at).toISOString(), status: r.status, type: r.type_name, doctor: r.doctor })) };
  });
}

export async function updatePatient(ctx: Ctx, id: string, input: z.infer<typeof patientUpdateSchema>) {
  requirePerm(ctx, "patient.manage");
  requireClinic(ctx);
  return withTx(ctx, async (tx) => {
    const scope = await doctorScope(tx, ctx);
    const p = await loadPatient(tx, ctx, id, scope);
    if (!p.contactVisible) throw new AppError(403, "forbidden", "You can only edit patients of the doctors you work with");
    const map: Record<string, unknown> = { first_name: input.firstName, last_name: input.lastName, phone: input.phone,
      email: input.email, date_of_birth: input.dateOfBirth };
    const fields: string[] = [];
    for (const [col, v] of Object.entries(map)) {
      if (v === undefined) continue;
      await tx.query(`update patients set ${col} = $2 where id = $1`, [id, v]);
      fields.push(col);
    }
    await audit(tx, ctx, { action: "patient.updated", entityType: "patient", entityId: id, metadata: { fields } });
    return loadPatient(tx, ctx, id, scope);
  });
}
