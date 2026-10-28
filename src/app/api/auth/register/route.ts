import { registerClinic } from "@/server/auth";
import { json, parseBody, route } from "@/server/http";
import { registerSchema } from "@/lib/validation";

export const POST = route(async ({ req, meta }) => {
  const input = await parseBody(req, registerSchema);
  await registerClinic(input, meta);
  return json({ ok: true, message: "Check your email for a link to activate your clinic." }, 202);
}, { auth: "optional" });
