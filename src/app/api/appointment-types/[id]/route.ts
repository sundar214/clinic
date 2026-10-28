import { updateType } from "@/server/availability";
import { json, parseBody, route } from "@/server/http";
import { appointmentTypeUpdateSchema } from "@/lib/validation";

export const PATCH = route<{ id: string }>(async ({ req, params, session }) =>
  json(await updateType(session!.ctx, params.id, await parseBody(req, appointmentTypeUpdateSchema))));
