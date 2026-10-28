import { deleteHoliday } from "@/server/availability";
import { json, route } from "@/server/http";

export const DELETE = route<{ id: string }>(async ({ params, session }) => json(await deleteHoliday(session!.ctx, params.id)));
