import { beforeEach, describe, expect, it } from "vitest";
import { call, createClinic, createSuperAdmin, lastMail, owner, PASSWORD, resetDb } from "./helpers";
import * as status from "@/app/api/admin/clinics/[id]/status/route";
import * as detail from "@/app/api/admin/clinics/[id]/route";
import * as clinics from "@/app/api/admin/clinics/route";
import * as link from "@/app/api/admin/clinics/[id]/admins/[userId]/access-link/route";
import * as loginR from "@/app/api/auth/login/route";
import * as me from "@/app/api/me/route";

beforeEach(resetDb);

describe("Super Admin clinic management", () => {
  it("suspending a clinic signs its users out and blocks sign-in until reactivated", async () => {
    const sa = await createSuperAdmin();
    const c = await createClinic("susp");
    const noReason = await call(status.POST, { cookie: sa.cookie, params: { id: c.clinicId }, body: { status: "suspended" } });
    expect(noReason.status).toBe(400);
    const r = await call(status.POST, { cookie: sa.cookie, params: { id: c.clinicId }, body: { status: "suspended", reason: "Unpaid invoice" } });
    expect(r.status).toBe(200);
    expect((await call(me.GET, { cookie: c.admin })).status).toBe(401);
    const blocked = await call(loginR.POST, { body: { email: c.email, password: PASSWORD } });
    expect(blocked.data.error.code).toBe("clinic_suspended");
    await call(status.POST, { cookie: sa.cookie, params: { id: c.clinicId }, body: { status: "active" } });
    expect((await call(loginR.POST, { body: { email: c.email, password: PASSWORD } })).status).toBe(200);
    const actions = (await owner.query("select action from audit_logs where scope = 'platform' order by id")).rows.map((x) => x.action);
    expect(actions).toEqual(expect.arrayContaining(["clinic.suspended", "clinic.reactivated"]));
  });

  it("filters the directory by status and search text", async () => {
    const sa = await createSuperAdmin();
    await createClinic("north");
    const s = await createClinic("south");
    await call(status.POST, { cookie: sa.cookie, params: { id: s.clinicId }, body: { status: "inactive", reason: "Closed" } });
    const active = await call(clinics.GET, { cookie: sa.cookie, path: "/api/admin/clinics?status=active" });
    expect(active.data.map((x: { name: string }) => x.name)).toEqual(["Clinic north"]);
    const search = await call(clinics.GET, { cookie: sa.cookie, path: "/api/admin/clinics?q=south" });
    expect(search.data).toHaveLength(1);
  });

  it("returns 404 for an unknown clinic id", async () => {
    const sa = await createSuperAdmin();
    const r = await call(detail.GET, { cookie: sa.cookie, params: { id: "00000000-0000-4000-8000-000000000000" } });
    expect(r.status).toBe(404);
  });

  it("sends a locked-out admin a reset link without ever revealing a password", async () => {
    const sa = await createSuperAdmin();
    const c = await createClinic("lockout");
    const uid = (await owner.query("select id from users where email = $1", [c.email])).rows[0].id;
    const r = await call(link.POST, { cookie: sa.cookie, params: { id: c.clinicId, userId: uid }, body: {} });
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.data)).not.toMatch(/token|password/i);
    expect((await lastMail(c.email)).subject).toMatch(/Reset your ClinicFlow password/);
  });
});
