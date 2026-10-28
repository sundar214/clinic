import { generateSecret, keyUri, verifyTotp } from "./totp";
import { anonymous, pool, setTxContext, withTx, type Ctx, type Tx } from "./db";
import { audit } from "./audit";
import { dummyHash, hashPassword, newId, newToken, sha256, verifyPassword } from "./crypto";
import { badRequest, forbidden, unauthorized, AppError } from "./errors";
import { link, sendMail, templates } from "./mail";
import { rateLimit } from "./rate-limit";
import type { Actor, RoleKey } from "@/lib/permissions";
import type { z } from "zod";
import type { registerSchema } from "@/lib/validation";

export const SESSION_COOKIE = "cf_session";
const minutes = (n: number) => n * 60 * 1000;
const idleMinutes = () => Number(process.env.SESSION_IDLE_MINUTES ?? 30);
const absoluteMinutes = () => Number(process.env.SESSION_ABSOLUTE_MINUTES ?? 720);

type Meta = { ip?: string | null; userAgent?: string | null };

// ------------------------------------------------------------------ tokens
async function issueToken(tx: Tx, userId: string, clinicId: string | null,
  purpose: "verify_email" | "invite" | "reset_password", ttlMs: number) {
  // a new token voids any earlier unused token for the same purpose
  await tx.query("update auth_tokens set used_at = now() where user_id = $1 and purpose = $2 and used_at is null",
    [userId, purpose]);
  const token = newToken();
  await tx.query(
    "insert into auth_tokens (user_id, clinic_id, purpose, token_hash, expires_at) values ($1,$2,$3,$4,$5)",
    [userId, clinicId, purpose, sha256(token), new Date(Date.now() + ttlMs)]);
  return token;
}

async function consumeToken(tx: Tx, token: string, purpose: string) {
  const { rows } = await tx.query(
    `update auth_tokens set used_at = now()
      where token_hash = $1 and purpose = $2 and used_at is null and expires_at > now()
      returning user_id, clinic_id`, [sha256(token), purpose]);
  if (!rows[0]) {
    throw new AppError(400, "invalid_token", "This link is invalid or has expired. Ask for a new one.");
  }
  return rows[0] as { user_id: string; clinic_id: string | null };
}

export const TTL = { verify: minutes(24 * 60), invite: minutes(72 * 60), reset: minutes(60) };

export { issueToken };

// ------------------------------------------------------------ registration
export async function registerClinic(input: z.infer<typeof registerSchema>, meta: Meta) {
  rateLimit(`register:${meta.ip ?? "?"}`, 5, minutes(60));
  const ctx = anonymous(meta);
  const inUse = (await pool().query("select auth_email_in_use($1) as used", [input.email])).rows[0].used;
  if (inUse) {
    // Same response either way so the form can't be used to test which emails exist.
    await withTx(ctx, async (tx) => {
      await sendMail(tx, { to: input.email, ...templates.registrationAttempt(link("/login")) });
    });
    return { ok: true as const };
  }
  const clinicId = newId();
  const userId = newId();
  const membershipId = newId();
  const passwordHash = await hashPassword(input.password);
  await withTx(ctx, async (tx) => {
    await setTxContext(tx, { userId, clinicId });
    await tx.query(
      `insert into clinics (id, name, address, phone, email, time_zone, status)
       values ($1,$2,$3,$4,$5,$6,'pending')`,
      [clinicId, input.clinicName, input.clinicAddress, input.phone, input.email,
       input.timeZone ?? "America/Los_Angeles"]);
    await tx.query(
      `insert into users (id, email, password_hash, first_name, last_name, phone, status)
       values ($1,$2,$3,$4,$5,$6,'invited')`,
      [userId, input.email, passwordHash, input.firstName, input.lastName, input.phone]);
    await tx.query(
      `insert into clinic_memberships (id, clinic_id, user_id, category, job_title, status)
       values ($1,$2,$3,'admin','Clinic Administrator','invited')`, [membershipId, clinicId, userId]);
    await tx.query("insert into membership_roles (membership_id, clinic_id, role_key) values ($1,$2,'clinic_admin')",
      [membershipId, clinicId]);
    await tx.query("insert into clinic_settings (clinic_id) values ($1)", [clinicId]);
    const c = { ...ctx, userId, clinicId };
    await audit(tx, c, { action: "clinic.registered", entityType: "clinic", entityId: clinicId, scope: "clinic" });
    await audit(tx, c, { action: "clinic.registered", entityType: "clinic", entityId: clinicId, scope: "platform",
      metadata: { clinicName: input.clinicName } });
    const token = await issueToken(tx, userId, clinicId, "verify_email", TTL.verify);
    await sendMail(tx, { to: input.email, ...templates.verifyEmail(input.firstName, link(`/verify-email?token=${token}`)) });
  });
  return { ok: true as const };
}

export async function resendVerification(email: string, meta: Meta) {
  rateLimit(`resend-verify:${meta.ip ?? "?"}`, 5, minutes(60));
  const u = (await pool().query("select * from auth_find_user($1)", [email])).rows[0];
  if (!u || u.email_verified_at || u.is_super_admin) return { ok: true as const };
  const m = (await pool().query("select * from auth_user_memberships($1)", [u.id])).rows[0];
  if (!m || !m.roles.includes("clinic_admin") || m.clinic_status !== "pending") return { ok: true as const };
  await withTx({ ...anonymous(meta), userId: u.id, clinicId: m.clinic_id }, async (tx) => {
    const { rows } = await tx.query("select first_name from users where id = $1", [u.id]);
    const token = await issueToken(tx, u.id, m.clinic_id, "verify_email", TTL.verify);
    await sendMail(tx, { to: email, ...templates.verifyEmail(rows[0].first_name, link(`/verify-email?token=${token}`)) });
  });
  return { ok: true as const };
}

export async function verifyEmail(token: string, meta: Meta) {
  rateLimit(`verify:${meta.ip ?? "?"}`, 20, minutes(15));
  return withTx({ ...anonymous(meta), systemAction: "verify_email" }, async (tx) => {
    const t = await consumeToken(tx, token, "verify_email");
    await setTxContext(tx, { userId: t.user_id, clinicId: t.clinic_id });
    const ctx: Ctx = { ...anonymous(meta), userId: t.user_id, clinicId: t.clinic_id };
    await tx.query("update users set email_verified_at = now(), status = 'active' where id = $1", [t.user_id]);
    await tx.query(
      "update clinic_memberships set status = 'active', joined_at = coalesce(joined_at, now()) where user_id = $1 and status = 'invited'",
      [t.user_id]);
    // A4: clinic goes live as soon as the admin's email is verified.
    await tx.query("update clinics set status = 'active', activated_at = now() where id = $1 and status = 'pending'",
      [t.clinic_id]);
    await audit(tx, ctx, { action: "user.email_verified", entityType: "user", entityId: t.user_id });
    await audit(tx, ctx, { action: "clinic.activated", entityType: "clinic", entityId: t.clinic_id, scope: "platform",
      clinicId: t.clinic_id });
    return { ok: true as const };
  });
}

// ----------------------------------------------------------- invitations
export async function acceptInvite(token: string, password: string, meta: Meta) {
  rateLimit(`invite:${meta.ip ?? "?"}`, 20, minutes(15));
  const passwordHash = await hashPassword(password);
  return withTx(anonymous(meta), async (tx) => {
    const t = await consumeToken(tx, token, "invite");
    await setTxContext(tx, { userId: t.user_id, clinicId: t.clinic_id });
    const ctx: Ctx = { ...anonymous(meta), userId: t.user_id, clinicId: t.clinic_id };
    const m = await tx.query("select status from clinic_memberships where user_id = $1", [t.user_id]);
    if (m.rows[0]?.status === "deactivated") {
      throw new AppError(400, "invalid_token", "This account has been deactivated. Contact your clinic administrator.");
    }
    await tx.query(
      `update users set password_hash = $2, status = 'active', email_verified_at = coalesce(email_verified_at, now())
        where id = $1`, [t.user_id, passwordHash]);
    await tx.query(
      "update clinic_memberships set status = 'active', joined_at = now() where user_id = $1 and status = 'invited'",
      [t.user_id]);
    await audit(tx, ctx, { action: "user.invite_accepted", entityType: "user", entityId: t.user_id });
    return { ok: true as const };
  });
}

// --------------------------------------------------------- password reset
export async function requestPasswordReset(email: string, meta: Meta) {
  rateLimit(`forgot:${meta.ip ?? "?"}`, 5, minutes(15));
  rateLimit(`forgot-email:${email}`, 3, minutes(15));
  const u = (await pool().query("select * from auth_find_user($1)", [email])).rows[0];
  if (!u || u.status !== "active") return { ok: true as const }; // same response either way
  const memberships = (await pool().query("select * from auth_user_memberships($1)", [u.id])).rows;
  const clinicId = memberships[0]?.clinic_id ?? null;
  if (!u.is_super_admin && memberships[0]?.membership_status !== "active") return { ok: true as const };
  await withTx({ ...anonymous(meta), userId: u.id, clinicId }, async (tx) => {
    const { rows } = await tx.query("select first_name from users where id = $1", [u.id]);
    const token = await issueToken(tx, u.id, clinicId, "reset_password", TTL.reset);
    await sendMail(tx, { to: email, ...templates.resetPassword(rows[0].first_name, link(`/reset-password?token=${token}`)) });
    await audit(tx, { ...anonymous(meta), userId: u.id, clinicId },
      { action: "user.password_reset_requested", entityType: "user", entityId: u.id });
  });
  return { ok: true as const };
}

export async function resetPassword(token: string, password: string, meta: Meta) {
  rateLimit(`reset:${meta.ip ?? "?"}`, 20, minutes(15));
  const passwordHash = await hashPassword(password);
  return withTx(anonymous(meta), async (tx) => {
    const t = await consumeToken(tx, token, "reset_password");
    await setTxContext(tx, { userId: t.user_id, clinicId: t.clinic_id });
    const ctx: Ctx = { ...anonymous(meta), userId: t.user_id, clinicId: t.clinic_id };
    const { rows } = await tx.query(
      "update users set password_hash = $2, failed_login_count = 0, locked_until = null where id = $1 returning email, first_name",
      [t.user_id, passwordHash]);
    await tx.query("update sessions set revoked_at = now() where user_id = $1 and revoked_at is null", [t.user_id]);
    await audit(tx, ctx, { action: "user.password_reset", entityType: "user", entityId: t.user_id,
      scope: t.clinic_id ? "clinic" : "platform" });
    await sendMail(tx, { to: rows[0].email, ...templates.passwordChanged(rows[0].first_name) });
    return { ok: true as const };
  });
}

// ------------------------------------------------------------ login/logout
export type LoginResult = { sessionToken: string; mfaRequired: boolean; expiresAt: Date };

export async function login(email: string, password: string, meta: Meta): Promise<LoginResult> {
  rateLimit(`login:${meta.ip ?? "?"}`, 20, minutes(15));
  rateLimit(`login-email:${email}`, 10, minutes(15));
  const bad = new AppError(401, "invalid_credentials", "Email or password is incorrect");
  const u = (await pool().query("select * from auth_find_user($1)", [email])).rows[0];
  if (!u || !u.password_hash) {
    await verifyPassword(await dummyHash(), password);
    throw bad;
  }
  if (u.locked_until && new Date(u.locked_until) > new Date()) {
    throw new AppError(423, "locked", "Too many failed attempts. Try again in 15 minutes or reset your password.");
  }
  const ok = await verifyPassword(u.password_hash, password);
  await pool().query("select auth_record_login($1, $2)", [u.id, ok]);
  if (!ok) throw bad;
  if (u.status !== "active") throw new AppError(403, "inactive", "This account is not active. Check your email for an activation link.");

  let membershipId: string | null = null;
  let clinicId: string | null = null;
  if (!u.is_super_admin) {
    const m = (await pool().query("select * from auth_user_memberships($1)", [u.id])).rows[0];
    if (!m || m.membership_status !== "active") {
      throw new AppError(403, "inactive", "This account is not active. Contact your clinic administrator.");
    }
    if (m.clinic_status === "pending") throw new AppError(403, "unverified", "Please confirm your email to activate your clinic.");
    if (m.clinic_status !== "active") {
      throw new AppError(403, "clinic_suspended", "Your clinic's account is not active. Contact support.");
    }
    membershipId = m.membership_id;
    clinicId = m.clinic_id;
  }
  const sessionToken = newToken();
  const expiresAt = new Date(Date.now() + minutes(absoluteMinutes()));
  await withTx({ ...anonymous(meta), userId: u.id, clinicId }, async (tx) => {
    await tx.query(
      `insert into sessions (token_hash, user_id, membership_id, clinic_id, mfa_pending, ip, user_agent, expires_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [sha256(sessionToken), u.id, membershipId, clinicId, u.mfa_enabled, meta.ip ?? null,
       meta.userAgent?.slice(0, 300) ?? null, expiresAt]);
    await audit(tx, { ...anonymous(meta), userId: u.id, clinicId }, {
      action: "user.login", entityType: "user", entityId: u.id, scope: clinicId ? "clinic" : "platform",
      metadata: { mfaPending: u.mfa_enabled } });
  });
  return { sessionToken, mfaRequired: u.mfa_enabled, expiresAt };
}

export async function logout(sessionToken: string) {
  await pool().query("update sessions set revoked_at = now() where token_hash = $1", [sha256(sessionToken)]);
}

// --------------------------------------------------------------- sessions
export type SessionInfo = {
  ctx: Ctx;
  mfaPending: boolean;
  user: { id: string; email: string; firstName: string; lastName: string; mfaEnabled: boolean };
  clinic: { id: string; name: string; timeZone: string } | null;
};

/** Resolve a session cookie to a request context, or null if it is not valid. */
export async function getSession(sessionToken: string | undefined | null, meta: Meta = {}): Promise<SessionInfo | null> {
  if (!sessionToken || sessionToken.length > 200) return null;
  const { rows } = await pool().query(
    `select id, user_id, membership_id, clinic_id, mfa_pending, last_seen_at, expires_at
       from sessions where token_hash = $1 and revoked_at is null`, [sha256(sessionToken)]);
  const s = rows[0];
  if (!s) return null;
  const now = Date.now();
  if (new Date(s.expires_at).getTime() <= now || new Date(s.last_seen_at).getTime() + minutes(idleMinutes()) <= now) {
    await pool().query("update sessions set revoked_at = now() where id = $1", [s.id]);
    return null;
  }
  let actors: Actor[] = [];
  let isSuperAdmin = false;
  // Re-check every request: deactivation or clinic suspension takes effect immediately.
  const base = await withTx({ ...anonymous(meta), userId: s.user_id }, async (tx) => {
    const r = await tx.query(
      "select id, email, first_name, last_name, status, is_super_admin, mfa_enabled_at from users where id = $1", [s.user_id]);
    return r.rows[0];
  });
  if (!base || base.status !== "active") return revoke(s.id);
  if (base.is_super_admin) {
    isSuperAdmin = true;
    actors = ["super_admin"];
  } else {
    const m = (await pool().query("select * from auth_user_memberships($1)", [s.user_id]))
      .rows.find((r) => r.membership_id === s.membership_id);
    if (!m || m.membership_status !== "active" || m.clinic_status !== "active") return revoke(s.id);
    actors = m.roles as RoleKey[];
  }
  if (now - new Date(s.last_seen_at).getTime() > 60_000) {
    await pool().query("update sessions set last_seen_at = now() where id = $1", [s.id]);
  }
  const ctx: Ctx = {
    userId: s.user_id, clinicId: s.clinic_id, membershipId: s.membership_id,
    isSuperAdmin, actors: s.mfa_pending ? [] : actors, ...meta,
  };
  let clinic: SessionInfo["clinic"] = null;
  if (s.clinic_id) {
    clinic = await withTx(ctx, async (tx) => {
      const r = await tx.query("select id, name, time_zone from clinics where id = $1", [s.clinic_id]);
      return r.rows[0] ? { id: r.rows[0].id, name: r.rows[0].name, timeZone: r.rows[0].time_zone } : null;
    });
  }
  return {
    ctx, mfaPending: s.mfa_pending, clinic,
    user: { id: base.id, email: base.email, firstName: base.first_name, lastName: base.last_name,
            mfaEnabled: !!base.mfa_enabled_at },
  };
}

async function revoke(id: string) {
  await pool().query("update sessions set revoked_at = now() where id = $1", [id]);
  return null;
}

// -------------------------------------------------------------------- MFA
export async function verifyMfaLogin(sessionToken: string, code: string, meta: Meta) {
  rateLimit(`mfa:${sha256(sessionToken)}`, 5, minutes(15));
  const { rows } = await pool().query(
    "select id, user_id, clinic_id from sessions where token_hash = $1 and revoked_at is null and mfa_pending and expires_at > now()",
    [sha256(sessionToken)]);
  const s = rows[0];
  if (!s) throw unauthorized();
  await withTx({ ...anonymous(meta), userId: s.user_id, clinicId: s.clinic_id }, async (tx) => {
    const u = (await tx.query("select mfa_secret from users where id = $1", [s.user_id])).rows[0];
    if (!u?.mfa_secret || !verifyTotp(code, u.mfa_secret)) {
      throw new AppError(401, "invalid_code", "That code didn't match. Try the newest code from your app.");
    }
    await tx.query("update sessions set mfa_pending = false where id = $1", [s.id]);
    await audit(tx, { ...anonymous(meta), userId: s.user_id, clinicId: s.clinic_id }, {
      action: "user.mfa_verified", entityType: "user", entityId: s.user_id,
      scope: s.clinic_id ? "clinic" : "platform" });
  });
}

export async function startMfaSetup(ctx: Ctx) {
  if (!ctx.userId) throw unauthorized();
  const secret = generateSecret();
  return withTx(ctx, async (tx) => {
    const u = (await tx.query("select email, mfa_enabled_at from users where id = $1", [ctx.userId])).rows[0];
    if (u.mfa_enabled_at) throw badRequest("Two-step verification is already on");
    await tx.query("update users set mfa_secret = $2 where id = $1", [ctx.userId, secret]);
    return { secret, otpauthUrl: keyUri(u.email, "ClinicFlow", secret) };
  });
}

export async function confirmMfaSetup(ctx: Ctx, code: string) {
  if (!ctx.userId) throw unauthorized();
  return withTx(ctx, async (tx) => {
    const u = (await tx.query("select mfa_secret, mfa_enabled_at from users where id = $1", [ctx.userId])).rows[0];
    if (!u.mfa_secret || u.mfa_enabled_at) throw badRequest("Start setup first");
    if (!verifyTotp(code, u.mfa_secret)) throw badRequest("That code didn't match. Try again.");
    await tx.query("update users set mfa_enabled_at = now() where id = $1", [ctx.userId]);
    await audit(tx, ctx, { action: "user.mfa_enabled", entityType: "user", entityId: ctx.userId });
  });
}

export function requireSignedIn(s: SessionInfo | null): SessionInfo {
  if (!s) throw unauthorized();
  if (s.mfaPending) throw forbidden("Finish two-step verification first");
  return s;
}
