import { login, registerClinic } from "@/server/auth";
import { json, parseBody, route, sessionCookie } from "@/server/http";
import { registerSchema } from "@/lib/validation";

export const POST = route(async ({ req, meta }) => {
  const input = await parseBody(req, registerSchema);
  const result = await registerClinic(input, meta);
  if ((result as any).existing) {
    return json({ ok: true, redirectTo: "/login" }, 200);
  }
  const session = await login(input.email, input.password, meta);
  return json(
    { ok: true, redirectTo: "/app" },
    201,
    { "set-cookie": sessionCookie(session.sessionToken, session.expiresAt) },
  );
}, { auth: "optional" });
