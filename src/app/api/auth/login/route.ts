import { login } from "@/server/auth";
import { json, parseBody, route, sessionCookie } from "@/server/http";
import { loginSchema } from "@/lib/validation";

export const POST = route(async ({ req, meta }) => {
  const input = await parseBody(req, loginSchema);
  const r = await login(input.email, input.password, meta);
  return json({ ok: true, mfaRequired: r.mfaRequired }, 200, { "set-cookie": sessionCookie(r.sessionToken, r.expiresAt) });
}, { auth: "optional" });
