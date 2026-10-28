import { getWeeklyHours, setWeeklyHours } from "@/server/availability";
import { json, parseBody, route } from "@/server/http";
import { weeklyHoursSchema } from "@/lib/validation";

type P = { id: string };
export const GET = route<P>(async ({ params, session }) => json(await getWeeklyHours(session!.ctx, params.id)));
export const PUT = route<P>(async ({ req, params, session }) =>
  json(await setWeeklyHours(session!.ctx, params.id, await parseBody(req, weeklyHoursSchema))));
