import { sendAdminAccessLink } from "@/server/platform";
import { json, route } from "@/server/http";

export const POST = route<{ id: string; userId: string }>(async ({ params, session }) =>
  json(await sendAdminAccessLink(session!.ctx, params.id, params.userId)));
