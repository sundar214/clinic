import { createAppointment, listAppointments } from "@/server/appointments";
import { json, parseBody, route } from "@/server/http";
import { appointmentQuerySchema, createAppointmentSchema } from "@/lib/validation";

export const GET = route(async ({ req, session }) => {
  const p = new URL(req.url).searchParams;
  const q = appointmentQuerySchema.parse({ from: p.get("from"), to: p.get("to") ?? p.get("from"),
    doctorId: p.get("doctorId") ?? undefined, status: p.get("status") ?? undefined, patientId: p.get("patientId") ?? undefined });
  return json(await listAppointments(session!.ctx, q));
});
export const POST = route(async ({ req, session }) =>
  json(await createAppointment(session!.ctx, await parseBody(req, createAppointmentSchema)), 201));
