import type { z } from "zod";
import { withTx, type Ctx } from "./db";
import { audit } from "./audit";
import { hashPassword, verifyPassword } from "./crypto";
import { badRequest, unauthorized } from "./errors";
import { requirePerm } from "./guard";
import { sendMail, templates } from "./mail";
import { rateLimit } from "./rate-limit";
import type { profileSchema } from "@/lib/validation";

export async function getProfile(ctx: Ctx) {
  if (!ctx.userId) throw unauthorized();
  return withTx(ctx, async (tx) => {
    const u = (await tx.query(
      "select id, email, first_name, last_name, phone, address, mfa_enabled_at from users where id = $1", [ctx.userId])).rows[0];
    let membership = null;
    if (ctx.membershipId) {
      const m = (await tx.query(`
        select m.category, m.job_title, d.specialty, d.license_number from clinic_memberships m
          left join doctor_profiles d on d.membership_id = m.id where m.id = $1`, [ctx.membershipId])).rows[0];
      membership = m ? { category: m.category, jobTitle: m.job_title, specialty: m.specialty, licenseNumber: m.license_number } : null;
    }
    return { id: u.id, email: u.email, firstName: u.first_name, lastName: u.last_name, phone: u.phone,
             address: u.address, mfaEnabled: !!u.mfa_enabled_at, actors: ctx.actors, membership };
  });
}

export async function updateProfile(ctx: Ctx, input: z.infer<typeof profileSchema>) {
  requirePerm(ctx, "profile.self.manage");
  await withTx(ctx, async (tx) => {
    const map = { first_name: input.firstName, last_name: input.lastName, phone: input.phone,
                  address: input.address === null ? null : input.address };
    const fields: string[] = [];
    for (const [col, v] of Object.entries(map)) {
      if (v === undefined) continue;
      await tx.query(`update users set ${col} = $2 where id = $1`, [ctx.userId, v]);
      fields.push(col);
    }
    await audit(tx, ctx, { action: "user.profile_updated", entityType: "user", entityId: ctx.userId, metadata: { fields } });
  });
  return getProfile(ctx);
}

/** Changing your password signs out every other session. */
export async function changePassword(ctx: Ctx, current: string, next: string, keepSessionHash?: string) {
  requirePerm(ctx, "profile.self.manage");
  rateLimit(`change-pw:${ctx.userId}`, 5, 15 * 60 * 1000);
  const nextHash = await hashPassword(next);
  await withTx(ctx, async (tx) => {
    const u = (await tx.query("select email, first_name, password_hash from users where id = $1", [ctx.userId])).rows[0];
    if (!u.password_hash || !(await verifyPassword(u.password_hash, current))) throw badRequest("Current password is incorrect");
    if (await verifyPassword(u.password_hash, next)) throw badRequest("Choose a password you haven't used here");
    await tx.query("update users set password_hash = $2 where id = $1", [ctx.userId, nextHash]);
    await tx.query("update sessions set revoked_at = now() where user_id = $1 and revoked_at is null and token_hash <> coalesce($2, '')",
      [ctx.userId, keepSessionHash ?? null]);
    await audit(tx, ctx, { action: "user.password_changed", entityType: "user", entityId: ctx.userId });
    await sendMail(tx, { to: u.email, ...templates.passwordChanged(u.first_name) });
  });
}
