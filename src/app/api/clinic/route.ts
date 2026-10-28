import { getClinic, updateClinicProfile } from "@/server/clinic";
import { json, parseBody, route } from "@/server/http";
import { clinicProfileSchema } from "@/lib/validation";

export const GET = route(async ({ session }) => json(await getClinic(session!.ctx)));
export const PATCH = route(async ({ req, session }) =>
  json(await updateClinicProfile(session!.ctx, await parseBody(req, clinicProfileSchema))));
