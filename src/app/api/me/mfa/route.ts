import { z } from "zod";
import { confirmMfaSetup, startMfaSetup } from "@/server/auth";
import { json, parseBody, route } from "@/server/http";
import { mfaCodeSchema } from "@/lib/validation";

/** POST {action:"start"} → secret + otpauth URL; POST {action:"confirm", code} → turns MFA on. */
export const POST = route(async ({ req, session }) => {
  const body = await parseBody(req, z.union([
    z.object({ action: z.literal("start") }),
    mfaCodeSchema.extend({ action: z.literal("confirm") }),
  ]));
  if (body.action === "start") return json(await startMfaSetup(session!.ctx));
  await confirmMfaSetup(session!.ctx, body.code);
  return json({ ok: true });
});
