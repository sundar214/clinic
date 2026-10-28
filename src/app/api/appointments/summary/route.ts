import { z } from "zod";
import { dayCounts } from "@/server/appointments";
import { json, route } from "@/server/http";

export const GET = route(async ({ req, session }) => {
  const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(new URL(req.url).searchParams.get("date"));
  return json(await dayCounts(session!.ctx, date));
});
