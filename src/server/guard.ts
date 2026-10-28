import { can, type Permission } from "@/lib/permissions";
import type { Ctx } from "./db";
import { forbidden, unauthorized } from "./errors";

/** Server-side permission check. The UI hiding a button is never the control. */
export function requirePerm(ctx: Ctx, perm: Permission) {
  if (!ctx.userId) throw unauthorized();
  if (!can(ctx.actors, perm)) throw forbidden();
}

export function requireClinic(ctx: Ctx): string {
  if (!ctx.clinicId) throw forbidden();
  return ctx.clinicId;
}
