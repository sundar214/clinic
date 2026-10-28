import { getProfile, updateProfile } from "@/server/profile";
import { json, parseBody, route } from "@/server/http";
import { profileSchema } from "@/lib/validation";

export const GET = route(async ({ session }) => json(await getProfile(session!.ctx)));
export const PATCH = route(async ({ req, session }) =>
  json(await updateProfile(session!.ctx, await parseBody(req, profileSchema))));
