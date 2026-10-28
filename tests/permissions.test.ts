// Table-driven test of the role-permission matrix (design doc §Role-permission matrix).
// For every implemented permission and every actor, the API must succeed when
// the matrix allows it and return 403 when it does not.
import { beforeAll, describe, expect, it } from "vitest";
import { addEmployee, call, createSuperAdmin, fullClinic, resetDb } from "./helpers";
import { PERMISSIONS, can, type Actor, type Permission } from "@/lib/permissions";
import * as employees from "@/app/api/employees/route";
import * as employee from "@/app/api/employees/[id]/route";
import * as empStatus from "@/app/api/employees/[id]/status/route";
import * as resend from "@/app/api/employees/[id]/resend-invite/route";
import * as pwReset from "@/app/api/employees/[id]/password-reset/route";
import * as assignments from "@/app/api/employees/[id]/assignments/route";
import * as doctorRole from "@/app/api/employees/[id]/doctor-role/route";
import * as activity from "@/app/api/employees/[id]/activity/route";
import * as clinic from "@/app/api/clinic/route";
import * as settings from "@/app/api/clinic/settings/route";
import * as clinicAudit from "@/app/api/clinic/audit/route";
import * as summary from "@/app/api/clinic/summary/route";
import * as adminSummary from "@/app/api/admin/summary/route";
import * as adminClinics from "@/app/api/admin/clinics/route";
import * as adminClinic from "@/app/api/admin/clinics/[id]/route";
import * as adminStatus from "@/app/api/admin/clinics/[id]/status/route";
import * as adminLink from "@/app/api/admin/clinics/[id]/admins/[userId]/access-link/route";
import * as adminAudit from "@/app/api/admin/audit/route";
import * as adminUsers from "@/app/api/admin/users/route";
import * as me from "@/app/api/me/route";

type F = Awaited<ReturnType<typeof fullClinic>> & { pendingId: string; adminUserId: string };
type Op = { name: string; perm: Permission; run: (f: F, cookie: string) => ReturnType<typeof call>; once?: boolean };

let n = 0;
const OPS: Op[] = [
  { name: "list employees", perm: "staff.view", run: (_f, c) => call(employees.GET, { cookie: c }) },
  { name: "view employee", perm: "staff.view", run: (f, c) => call(employee.GET, { cookie: c, params: { id: f.doc1.id } }) },
  { name: "clinic summary", perm: "staff.view", run: (_f, c) => call(summary.GET, { cookie: c }) },
  { name: "invite employee", perm: "staff.manage", run: (_f, c) => call(employees.POST, { cookie: c, body: {
      category: "other", firstName: "New", lastName: "Hire", email: `hire${++n}@perm.test`, phone: "+1 555 0123",
      address: "3 Elm St", jobTitle: "Billing" } }) },
  { name: "edit employee", perm: "staff.manage", run: (f, c) => call(employee.PATCH, { method: "PATCH", cookie: c,
      params: { id: f.doc2.id }, body: { jobTitle: "Attending Physician" } }) },
  { name: "change employee status", perm: "staff.manage", run: (f, c) => call(empStatus.POST, { cookie: c,
      params: { id: f.doc2.id }, body: { status: "active" } }) },
  { name: "add doctor role to admin", perm: "staff.manage", once: true, run: (f, c) => call(doctorRole.POST, { cookie: c,
      params: { id: f.adminMembership }, body: { specialty: "Internal Medicine" } }) },
  { name: "resend invite", perm: "staff.invite_reset", run: (f, c) => call(resend.POST, { cookie: c, params: { id: f.pendingId }, body: {} }) },
  { name: "send password reset", perm: "staff.invite_reset", run: (f, c) => call(pwReset.POST, { cookie: c, params: { id: f.doc2.id }, body: {} }) },
  { name: "assign scheduler", perm: "staff.assign", run: (f, c) => call(assignments.PUT, { method: "PUT", cookie: c,
      params: { id: f.sched.id }, body: { doctorIds: [f.doc1.id] } }) },
  { name: "edit clinic profile", perm: "clinic.profile.manage", run: (_f, c) => call(clinic.PATCH, { method: "PATCH", cookie: c, body: { phone: "+1 555 0199" } }) },
  { name: "read clinic settings", perm: "clinic.settings.manage", run: (_f, c) => call(settings.GET, { cookie: c }) },
  { name: "edit clinic settings", perm: "clinic.settings.manage", run: (_f, c) => call(settings.PATCH, { method: "PATCH", cookie: c, body: { doctorsCanBook: true } }) },
  { name: "clinic audit log", perm: "clinic.audit.view", run: (_f, c) => call(clinicAudit.GET, { cookie: c }) },
  { name: "employee activity", perm: "clinic.audit.view", run: (f, c) => call(activity.GET, { cookie: c, params: { id: f.sched.id } }) },
  { name: "platform summary", perm: "platform.dashboard.view", run: (_f, c) => call(adminSummary.GET, { cookie: c }) },
  { name: "clinic directory", perm: "platform.dashboard.view", run: (_f, c) => call(adminClinics.GET, { cookie: c }) },
  { name: "clinic detail", perm: "platform.dashboard.view", run: (f, c) => call(adminClinic.GET, { cookie: c, params: { id: f.clinicId } }) },
  { name: "platform users", perm: "platform.dashboard.view", run: (_f, c) => call(adminUsers.GET, { cookie: c }) },
  { name: "set clinic status", perm: "platform.clinics.manage", run: (f, c) => call(adminStatus.POST, { cookie: c,
      params: { id: f.clinicId }, body: { status: "active" } }) },
  { name: "platform audit", perm: "platform.audit.view", run: (_f, c) => call(adminAudit.GET, { cookie: c }) },
  { name: "admin access link", perm: "platform.admins.reset", run: (f, c) => call(adminLink.POST, { cookie: c,
      params: { id: f.clinicId, userId: f.adminUserId }, body: {} }) },
  { name: "edit own profile", perm: "profile.self.manage", run: (_f, c) => call(me.PATCH, { method: "PATCH", cookie: c, body: { phone: "+1 555 0177" } }) },
];

const ACTORS: Actor[] = ["clinic_admin", "doctor", "scheduler", "other", "super_admin"];
let f: F;
let cookies: Record<Actor, string>;

beforeAll(async () => {
  await resetDb();
  const base = await fullClinic("perm");
  const pending = await addEmployee(base.admin, { category: "doctor", firstName: "Pat", lastName: "Pending",
    email: "pending@perm.test", specialty: "Dermatology" }, false);
  const sa = await createSuperAdmin();
  const { owner } = await import("./helpers");
  const adminUserId = (await owner.query("select id from users where email = $1", [base.email])).rows[0].id;
  f = { ...base, pendingId: pending.id, adminUserId };
  cookies = { ...base.cookies, super_admin: sa.cookie };
}, 120_000);

describe("role-permission matrix", () => {
  it("covers every permission implemented so far (phase 1–2)", () => {
    const implemented = (Object.keys(PERMISSIONS) as Permission[]).filter((p) => PERMISSIONS[p].phase <= 2);
    const tested = new Set(OPS.map((o) => o.perm));
    expect(implemented.filter((p) => !tested.has(p))).toEqual([]);
  });

  for (const op of OPS) {
    describe(op.name, () => {
      for (const actor of ACTORS) {
        const allowed = can([actor], op.perm);
        it(`${actor} → ${allowed ? "allowed" : "403"}`, async () => {
          const r = await op.run(f, cookies[actor]);
          if (allowed) {
            expect(r.status, JSON.stringify(r.data)).toBeGreaterThanOrEqual(200);
            expect(r.status, JSON.stringify(r.data)).toBeLessThan(300);
          } else {
            expect(r.status, JSON.stringify(r.data)).toBe(403);
          }
        });
      }
    });
  }

  it("job titles never grant permissions", async () => {
    // "other" employee has the title "Office Manager" but no admin role
    const r = await call(employees.GET, { cookie: cookies.other });
    expect(r.status).toBe(403);
  });

  it("the database holds the same matrix as the code", async () => {
    const { owner } = await import("./helpers");
    const rows = (await owner.query("select role_key, permission_key from role_permissions")).rows;
    for (const [perm, def] of Object.entries(PERMISSIONS)) {
      for (const actor of def.actors.filter((a) => a !== "super_admin")) {
        expect(rows).toContainEqual({ role_key: actor, permission_key: perm });
      }
    }
    expect(rows.length).toBe(Object.values(PERMISSIONS).reduce((s, d) => s + d.actors.filter((a) => a !== "super_admin").length, 0));
  });
});
