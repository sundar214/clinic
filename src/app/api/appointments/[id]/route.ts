import { deleteAppointment, getAppointment, updateAppointment } from "@/server/appointments";
import { json, parseBody, route } from "@/server/http";
import { updateAppointmentSchema } from "@/lib/validation";

type P = { id: string };
export const GET = route<P>(async ({ params, session }) => json(await getAppointment(session!.ctx, params.id)));
export const PATCH = route<P>(async ({ req, params, session }) =>
  json(await updateAppointment(session!.ctx, params.id, await parseBody(req, updateAppointmentSchema))));
export const DELETE = route<P>(async ({ params, session }) => json(await deleteAppointment(session!.ctx, params.id)));
