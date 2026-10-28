import { verifyEmail } from "@/server/auth";
import { json, parseBody, route } from "@/server/http";
import { tokenSchema } from "@/lib/validation";

export const POST = route(async ({ req, meta }) => {
  const { token } = await parseBody(req, tokenSchema);
  await verifyEmail(token, meta);
  return json({ ok: true });
}, { auth: "optional" });
