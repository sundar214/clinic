import { getSettings, updateSettings } from "@/server/clinic";
import { json, parseBody, route } from "@/server/http";
import { clinicSettingsSchema } from "@/lib/validation";

export const GET = route(async ({ session }) => json(await getSettings(session!.ctx)));
export const PATCH = route(async ({ req, session }) =>
  json(await updateSettings(session!.ctx, await parseBody(req, clinicSettingsSchema))));
