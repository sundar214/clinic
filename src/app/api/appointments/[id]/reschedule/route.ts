import { rescheduleAppointment } from "@/server/appointments";
import { json, parseBody, route } from "@/server/http";
import { rescheduleSchema } from "@/lib/validation";

export const POST = route<{ id: string }>(async ({ req, params, session }) =>
  json(await rescheduleAppointment(session!.ctx, params.id, await parseBody(req, rescheduleSchema)), 201));
