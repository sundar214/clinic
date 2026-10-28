import { SESSION_COOKIE, verifyMfaLogin } from "@/server/auth";
import { unauthorized } from "@/server/errors";
import { json, parseBody, readCookie, route } from "@/server/http";
import { mfaCodeSchema } from "@/lib/validation";

export const POST = route(async ({ req, meta }) => {
  const { code } = await parseBody(req, mfaCodeSchema);
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) throw unauthorized();
  await verifyMfaLogin(token, code, meta);
  return json({ ok: true });
}, { auth: "optional" });
