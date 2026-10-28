import { grantDoctorRole } from "@/server/staff";
import { json, parseBody, route } from "@/server/http";
import { doctorRoleSchema } from "@/lib/validation";

export const POST = route<{ id: string }>(async ({ req, params, session }) =>
  json(await grantDoctorRole(session!.ctx, params.id, await parseBody(req, doctorRoleSchema))));
