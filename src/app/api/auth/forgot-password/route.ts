import { z } from "zod";
import { requestPasswordReset } from "@/server/auth";
import { json, parseBody, route } from "@/server/http";
import { email } from "@/lib/validation";

export const POST = route(async ({ req, meta }) => {
  const input = await parseBody(req, z.object({ email }));
  await requestPasswordReset(input.email, meta);
  return json({ ok: true, message: "If that email has an active account, a reset link is on its way." }, 202);
}, { auth: "optional" });
