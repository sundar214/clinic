import { SESSION_COOKIE } from "@/server/auth";
import { sha256 } from "@/server/crypto";
import { changePassword } from "@/server/profile";
import { json, parseBody, readCookie, route } from "@/server/http";
import { changePasswordSchema } from "@/lib/validation";

export const POST = route(async ({ req, session }) => {
  const input = await parseBody(req, changePasswordSchema);
  const current = readCookie(req, SESSION_COOKIE);
  await changePassword(session!.ctx, input.currentPassword, input.newPassword, current ? sha256(current) : undefined);
  return json({ ok: true });
});
