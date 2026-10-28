import { availableSlots } from "@/server/availability";
import { json, route } from "@/server/http";
import { slotQuerySchema } from "@/lib/validation";

export const GET = route<{ id: string }>(async ({ req, params, session }) => {
  const p = new URL(req.url).searchParams;
  const q = slotQuerySchema.parse({ doctorId: params.id, date: p.get("date"), minutes: p.get("minutes") ?? undefined });
  return json(await availableSlots(session!.ctx, q.doctorId, q.date, q.minutes));
});
