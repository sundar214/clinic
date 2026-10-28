import { platformUsers } from "@/server/platform";
import { json, route } from "@/server/http";

export const GET = route(async ({ req, session }) =>
  json(await platformUsers(session!.ctx, new URL(req.url).searchParams.get("q") ?? undefined)));
