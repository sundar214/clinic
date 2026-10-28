// Second wall: the database itself refuses cross-clinic access even when the
// application forgets a WHERE clause.
import { beforeAll, describe, expect, it } from "vitest";
import { app, fullClinic, owner, resetDb } from "./helpers";

type C = Awaited<ReturnType<typeof fullClinic>>;
let A: C, B: C;

beforeAll(async () => {
  await resetDb();
  A = await fullClinic("rlsa");
  B = await fullClinic("rlsb");
}, 120_000);

async function asClinic<T>(clinicId: string | null, fn: (q: (sql: string, args?: unknown[]) => Promise<any[]>) => Promise<T>,
  opts: { superAdmin?: boolean; userId?: string } = {}) {
  const c = await app.connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.clinic_id', $1, true), set_config('app.is_super_admin', $2, true), set_config('app.user_id', $3, true)",
      [clinicId ?? "", opts.superAdmin ? "on" : "", opts.userId ?? ""]);
    return await fn(async (sql, args) => (await c.query(sql, args)).rows);
  } finally {
    await c.query("rollback");
    c.release();
  }
}

describe("row-level security", () => {
  it("an unfiltered query returns only the current clinic's rows", async () => {
    await asClinic(A.clinicId, async (q) => {
      const rows = await q("select clinic_id from clinic_memberships");
      expect(rows.length).toBe(5);
      expect(rows.every((r) => r.clinic_id === A.clinicId)).toBe(true);
      expect((await q("select id from clinics")).map((r) => r.id)).toEqual([A.clinicId]);
      const users = await q("select email from users");
      expect(users.every((u) => u.email.endsWith("@rlsa.test"))).toBe(true);
    });
  });

  it("no clinic context sees nothing", async () => {
    await asClinic(null, async (q) => {
      expect(await q("select * from clinic_memberships")).toEqual([]);
      expect(await q("select * from clinics")).toEqual([]);
      expect(await q("select * from users")).toEqual([]);
      expect(await q("select * from audit_logs")).toEqual([]);
    });
  });

  it("refuses writing a row into another clinic", async () => {
    await expect(asClinic(A.clinicId, (q) =>
      q("insert into membership_roles (membership_id, clinic_id, role_key) values ($1,$2,'doctor')", [B.doc2.id, B.clinicId])))
      .rejects.toThrow(/row-level security/);
  });

  it("updates to another clinic's rows silently affect nothing", async () => {
    await asClinic(A.clinicId, async (q) => {
      await q("update clinic_memberships set job_title = 'hacked' where id = $1", [B.doc1.id]);
    });
    const r = await owner.query("select job_title from clinic_memberships where id = $1", [B.doc1.id]);
    expect(r.rows[0].job_title).toBeNull();
  });

  it("a clinic cannot change its own status (only Super Admin)", async () => {
    await expect(asClinic(A.clinicId, (q) => q("update clinics set status = 'suspended' where id = $1", [A.clinicId])))
      .rejects.toThrow(/Super Admin/);
  });

  it("the app role cannot grant Super Admin or change login emails", async () => {
    const uid = (await owner.query("select user_id from clinic_memberships where id = $1", [A.adminMembership])).rows[0].user_id;
    await expect(asClinic(A.clinicId, (q) => q("update users set is_super_admin = true where id = $1", [uid]), { userId: uid }))
      .rejects.toThrow(/permission denied/);
    await expect(asClinic(A.clinicId, (q) => q("update users set email = 'x@y.test' where id = $1", [uid]), { userId: uid }))
      .rejects.toThrow(/permission denied/);
  });

  it("the audit log is append-only", async () => {
    await expect(asClinic(A.clinicId, (q) => q("update audit_logs set action = 'x'"))).rejects.toThrow(/permission denied/);
    await expect(asClinic(A.clinicId, (q) => q("delete from audit_logs"))).rejects.toThrow(/permission denied/);
  });

  it("Super Admin can read staff across clinics but write none of it", async () => {
    await asClinic(null, async (q) => {
      expect((await q("select distinct clinic_id from clinic_memberships")).length).toBe(2);
      await q("update clinic_memberships set job_title = 'x'");
      const changed = await q("select count(*)::int n from clinic_memberships where job_title = 'x'");
      expect(changed[0].n).toBe(0);
    }, { superAdmin: true });
  });

  it("Super Admin cannot read a single patient or appointment, only counts", async () => {
    const pid = (await (await import("./helpers")).addPatient(A.admin)).id;
    void pid;
    await asClinic(null, async (q) => {
      expect(await q("select * from patients")).toEqual([]);
      expect(await q("select * from appointments")).toEqual([]);
      expect(await q("select * from appointment_events")).toEqual([]);
      expect(Array.isArray(await q("select * from platform_appointment_counts()"))).toBe(true);
    }, { superAdmin: true });
  });

  it("only a Super Admin may call the appointment count function", async () => {
    await expect(asClinic(A.clinicId, (q) => q("select * from platform_appointment_counts()"))).rejects.toThrow(/Super Admin only/);
  });

  it("appointment time, doctor and patient can't be updated in place (moves are reschedules)", async () => {
    await expect(asClinic(A.clinicId, (q) => q("update appointments set starts_at = now()"))).rejects.toThrow(/permission denied/);
    await expect(asClinic(A.clinicId, (q) => q("update appointments set patient_id = null"))).rejects.toThrow(/permission denied/);
    await expect(asClinic(A.clinicId, (q) => q("delete from appointment_events"))).rejects.toThrow(/permission denied/);
  });

  it("an appointment can't reference another clinic's patient, even for the owner role", async () => {
    const pb = (await (await import("./helpers")).addPatient(B.admin)).id;
    await expect(owner.query(
      "insert into appointments (clinic_id, doctor_membership_id, patient_id, starts_at, ends_at) values ($1,$2,$3, now() + interval '1 day', now() + interval '1 day 30 minutes')",
      [A.clinicId, A.doc1.id, pb])).rejects.toThrow(/foreign key/);
  });

  it("cross-clinic scheduler assignment is impossible even for the owner role", async () => {
    await expect(owner.query(
      "insert into scheduler_doctor_assignments (clinic_id, scheduler_membership_id, doctor_membership_id) values ($1,$2,$3)",
      [A.clinicId, A.sched.id, B.doc1.id])).rejects.toThrow(/foreign key/);
  });
});
