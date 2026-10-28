import { setAssignments } from "@/server/staff";
import { json, parseBody, route } from "@/server/http";
import { assignmentsSchema } from "@/lib/validation";

export const PUT = route<{ id: string }>(async ({ req, params, session }) =>
  json(await setAssignments(session!.ctx, params.id, await parseBody(req, assignmentsSchema))));
