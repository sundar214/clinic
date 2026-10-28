import { createType, listTypes } from "@/server/availability";
import { json, parseBody, route } from "@/server/http";
import { appointmentTypeSchema } from "@/lib/validation";

export const GET = route(async ({ req, session }) =>
  json(await listTypes(session!.ctx, new URL(req.url).searchParams.get("all") === "1")));
export const POST = route(async ({ req, session }) =>
  json(await createType(session!.ctx, await parseBody(req, appointmentTypeSchema)), 201));
