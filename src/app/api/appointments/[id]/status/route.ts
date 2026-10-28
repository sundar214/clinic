import { changeStatus } from "@/server/appointments";
import { json, parseBody, route } from "@/server/http";
import { statusChangeSchema } from "@/lib/validation";

export const POST = route<{ id: string }>(async ({ req, params, session }) =>
  json(await changeStatus(session!.ctx, params.id, await parseBody(req, statusChangeSchema))));
