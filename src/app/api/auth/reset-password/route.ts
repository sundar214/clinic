import { resetPassword } from "@/server/auth";
import { clearSessionCookie, json, parseBody, route } from "@/server/http";
import { resetSchema } from "@/lib/validation";

export const POST = route(async ({ req, meta }) => {
  const input = await parseBody(req, resetSchema);
  await resetPassword(input.token, input.password, meta);
  return json({ ok: true }, 200, { "set-cookie": clearSessionCookie() });
}, { auth: "optional" });
