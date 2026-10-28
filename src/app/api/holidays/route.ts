import { addHoliday, listHolidays } from "@/server/availability";
import { json, parseBody, route } from "@/server/http";
import { holidaySchema } from "@/lib/validation";

export const GET = route(async ({ session }) => json(await listHolidays(session!.ctx)));
export const POST = route(async ({ req, session }) => json(await addHoliday(session!.ctx, await parseBody(req, holidaySchema)), 201));
