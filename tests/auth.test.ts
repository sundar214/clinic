import { beforeEach, describe, expect, it } from "vitest";
import { call, createClinic, addEmployee, lastMail, login, owner, PASSWORD, resetDb } from "./helpers";
import * as register from "@/app/api/auth/register/route";
import * as verify from "@/app/api/auth/verify-email/route";
import * as loginR from "@/app/api/auth/login/route";
import * as logoutR from "@/app/api/auth/logout/route";
import * as forgot from "@/app/api/auth/forgot-password/route";
import * as reset from "@/app/api/auth/reset-password/route";
import * as accept from "@/app/api/auth/accept-invite/route";
import * as mfa from "@/app/api/auth/mfa/route";
import * as me from "@/app/api/me/route";
import * as mePw from "@/app/api/me/password/route";
import * as meMfa from "@/app/api/me/mfa/route";
import * as status from "@/app/api/employees/[id]/status/route";
import { totp } from "@/server/totp";

const reg = (email: string, extra: Record<string, unknown> = {}) => call(register.POST, { body: {
  firstName: "Ada", lastName: "Admin", clinicName: "Sunrise Clinic", clinicAddress: "1 Main St",
  phone: "+1 555 0100", email, password: PASSWORD, acceptTerms: true, ...extra } });

beforeEach(resetDb);

describe("clinic registration", () => {
  it("registers free, verifies email, activates the clinic and allows login", async () => {
    const r = await reg("owner@sunrise.test");
    expect(r.status).toBe(202);
    const clinic = (await owner.query("select status from clinics where email = 'owner@sunrise.test'")).rows[0];
    expect(clinic.status).toBe("pending");

    const blocked = await call(loginR.POST, { body: { email: "owner@sunrise.test", password: PASSWORD } });
    expect(blocked.status).toBe(403);
    expect(blocked.data.error.code).toBe("inactive");

    const mail = await lastMail("owner@sunrise.test");
    expect(mail.subject).toMatch(/Confirm your email/);
    expect((await call(verify.POST, { body: { token: mail.token } })).status).toBe(200);
    expect((await owner.query("select status from clinics where email = 'owner@sunrise.test'")).rows[0].status).toBe("active");

    const cookie = await login("owner@sunrise.test");
    const profile = await call(me.GET, { cookie });
    expect(profile.data.actors).toEqual(["clinic_admin"]);

    const roles = await owner.query("select r.role_key from membership_roles r");
    expect(roles.rows.map((x) => x.role_key)).toEqual(["clinic_admin"]);
    const audit = await owner.query("select action, scope from audit_logs order by id");
    expect(audit.rows).toContainEqual({ action: "clinic.registered", scope: "platform" });
    expect(audit.rows).toContainEqual({ action: "clinic.activated", scope: "platform" });
  });

  it("does not reveal whether an email is already registered", async () => {
    await reg("owner@sunrise.test");
    const again = await reg("owner@sunrise.test", { clinicName: "Other Clinic" });
    expect(again.status).toBe(202);
    expect((await owner.query("select count(*)::int n from clinics")).rows[0].n).toBe(1);
    expect((await lastMail("owner@sunrise.test")).subject).toMatch(/tried to register/);
  });

  it("rejects weak passwords and missing BAA acceptance", async () => {
    const weak = await reg("x@a.test", { password: "short" });
    expect(weak.status).toBe(400);
    expect(weak.data.error.fields.password).toBeTruthy();
    const noTerms = await reg("y@a.test", { acceptTerms: false });
    expect(noTerms.status).toBe(400);
  });

  it("verification links are single use", async () => {
    await reg("owner@sunrise.test");
    const { token } = await lastMail("owner@sunrise.test");
    expect((await call(verify.POST, { body: { token } })).status).toBe(200);
    const again = await call(verify.POST, { body: { token } });
    expect(again.status).toBe(400);
    expect(again.data.error.code).toBe("invalid_token");
  });

  it("stores only token hashes and argon2id password hashes", async () => {
    await reg("owner@sunrise.test");
    const { token } = await lastMail("owner@sunrise.test");
    const t = (await owner.query("select token_hash from auth_tokens")).rows[0].token_hash;
    expect(t).not.toBe(token);
    expect(t).toMatch(/^[0-9a-f]{64}$/);
    const h = (await owner.query("select password_hash from users")).rows[0].password_hash;
    expect(h.startsWith("$argon2id$")).toBe(true);
  });
});

describe("login", () => {
  it("locks the account after 5 wrong passwords", async () => {
    const c = await createClinic("lock");
    for (let i = 0; i < 5; i++) {
      expect((await call(loginR.POST, { body: { email: c.email, password: "Wrong-Password-1" } })).status).toBe(401);
    }
    const locked = await call(loginR.POST, { body: { email: c.email, password: PASSWORD } });
    expect(locked.status).toBe(423);
  });

  it("gives the same error for unknown email and wrong password", async () => {
    const c = await createClinic("same");
    const a = await call(loginR.POST, { body: { email: "nobody@x.test", password: PASSWORD } });
    const b = await call(loginR.POST, { body: { email: c.email, password: "Wrong-Password-1" } });
    expect(a.status).toBe(401);
    expect(a.data).toEqual(b.data);
  });

  it("logout revokes the session", async () => {
    const c = await createClinic("out");
    expect((await call(me.GET, { cookie: c.admin })).status).toBe(200);
    await call(logoutR.POST, { cookie: c.admin, body: {} });
    expect((await call(me.GET, { cookie: c.admin })).status).toBe(401);
  });

  it("expires idle sessions", async () => {
    const c = await createClinic("idle");
    await owner.query("update sessions set last_seen_at = now() - interval '31 minutes'");
    expect((await call(me.GET, { cookie: c.admin })).status).toBe(401);
  });

  it("rejects cross-site and non-JSON mutations", async () => {
    const c = await createClinic("csrf");
    const cross = await call(mePw.POST, { cookie: c.admin, body: {}, headers: { origin: "https://evil.example" } });
    expect(cross.status).toBe(403);
    const form = await call(mePw.POST, { cookie: c.admin, body: {}, headers: { "content-type": "application/x-www-form-urlencoded" } });
    expect(form.status).toBe(415);
  });
});

describe("password reset and change", () => {
  it("resets with a single-use link and signs out every session", async () => {
    const c = await createClinic("reset");
    expect((await call(forgot.POST, { body: { email: c.email } })).status).toBe(202);
    const { token } = await lastMail(c.email);
    expect((await call(reset.POST, { body: { token, password: "New-Password-42" } })).status).toBe(200);
    expect((await call(me.GET, { cookie: c.admin })).status).toBe(401);
    expect((await call(reset.POST, { body: { token, password: "Other-Password-42" } })).status).toBe(400);
    await login(c.email, "New-Password-42");
    expect((await lastMail(c.email)).subject).toMatch(/password was changed/);
  });

  it("answers the same for unknown emails", async () => {
    const r = await call(forgot.POST, { body: { email: "ghost@nowhere.test" } });
    expect(r.status).toBe(202);
    expect((await owner.query("select count(*)::int n from mail_outbox")).rows[0].n).toBe(0);
  });

  it("change password needs the current one and keeps only this session", async () => {
    const c = await createClinic("change");
    const other = await login(c.email);
    const wrong = await call(mePw.POST, { cookie: c.admin, body: { currentPassword: "nope", newPassword: "New-Password-42" } });
    expect(wrong.status).toBe(400);
    const ok = await call(mePw.POST, { cookie: c.admin, body: { currentPassword: PASSWORD, newPassword: "New-Password-42" } });
    expect(ok.status).toBe(200);
    expect((await call(me.GET, { cookie: c.admin })).status).toBe(200);
    expect((await call(me.GET, { cookie: other })).status).toBe(401);
  });
});

describe("employee invitations", () => {
  it("invite link activates the account once; no password is ever emailed", async () => {
    const c = await createClinic("inv");
    await addEmployee(c.admin, { category: "doctor", firstName: "Dee", lastName: "Doc", email: "dee@inv.test", specialty: "Cardiology" }, false);
    const mail = await lastMail("dee@inv.test");
    expect(mail.text).not.toMatch(/password:/i);
    expect(mail.text).toMatch(/72 hours/);
    expect((await call(loginR.POST, { body: { email: "dee@inv.test", password: PASSWORD } })).status).toBe(401);
    expect((await call(accept.POST, { body: { token: mail.token, password: PASSWORD, acceptTerms: true } })).status).toBe(200);
    expect((await call(accept.POST, { body: { token: mail.token, password: PASSWORD, acceptTerms: true } })).status).toBe(400);
    const cookie = await login("dee@inv.test");
    expect((await call(me.GET, { cookie })).data.actors).toEqual(["doctor"]);
  });

  it("expired invite links are refused", async () => {
    const c = await createClinic("exp");
    await addEmployee(c.admin, { category: "other", firstName: "O", lastName: "T", email: "o@exp.test", jobTitle: "Billing" }, false);
    const { token } = await lastMail("o@exp.test");
    await owner.query("update auth_tokens set expires_at = now() - interval '1 minute' where purpose = 'invite'");
    expect((await call(accept.POST, { body: { token, password: PASSWORD, acceptTerms: true } })).status).toBe(400);
  });

  it("deactivating an employee ends their session immediately", async () => {
    const c = await createClinic("deact");
    const d = await addEmployee(c.admin, { category: "doctor", firstName: "Dee", lastName: "Doc", email: "dee@deact.test", specialty: "ENT" });
    const cookie = await login("dee@deact.test");
    expect((await call(me.GET, { cookie })).status).toBe(200);
    expect((await call(status.POST, { cookie: c.admin, params: { id: d.id }, body: { status: "deactivated" } })).status).toBe(200);
    expect((await call(me.GET, { cookie })).status).toBe(401);
    expect((await call(loginR.POST, { body: { email: "dee@deact.test", password: PASSWORD } })).status).toBe(403);
  });
});

describe("two-step verification", () => {
  it("enrolls with a TOTP app and requires the code at next login", async () => {
    const c = await createClinic("mfa");
    const start = await call(meMfa.POST, { cookie: c.admin, body: { action: "start" } });
    expect(start.data.otpauthUrl).toMatch(/^otpauth:\/\/totp\//);
    const bad = await call(meMfa.POST, { cookie: c.admin, body: { action: "confirm", code: "000000" } });
    expect(bad.status).toBe(400);
    expect((await call(meMfa.POST, { cookie: c.admin, body: { action: "confirm", code: totp(start.data.secret) } })).status).toBe(200);

    const r = await call(loginR.POST, { body: { email: c.email, password: PASSWORD } });
    expect(r.data.mfaRequired).toBe(true);
    expect((await call(me.GET, { cookie: r.cookie })).status).toBe(403);
    expect((await call(mfa.POST, { cookie: r.cookie, body: { code: "123456" } })).status).toBe(401);
    expect((await call(mfa.POST, { cookie: r.cookie, body: { code: totp(start.data.secret) } })).status).toBe(200);
    expect((await call(me.GET, { cookie: r.cookie })).status).toBe(200);
  });
});
