import { z } from "zod";
import { resendVerification } from "@/server/auth";
import { json, parseBody, route } from "@/server/http";
import { email } from "@/lib/validation";

export const POST = route(async ({ req, meta }) => {
  const input = await parseBody(req, z.object({ email }));
  await resendVerification(input.email, meta);
  return json({ ok: true }, 202);
}, { auth: "optional" });
