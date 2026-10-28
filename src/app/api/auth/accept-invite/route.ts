import { acceptInvite } from "@/server/auth";
import { json, parseBody, route } from "@/server/http";
import { acceptInviteSchema } from "@/lib/validation";

export const POST = route(async ({ req, meta }) => {
  const input = await parseBody(req, acceptInviteSchema);
  await acceptInvite(input.token, input.password, meta);
  return json({ ok: true });
}, { auth: "optional" });
