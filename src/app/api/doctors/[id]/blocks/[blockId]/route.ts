import { deleteBlock } from "@/server/availability";
import { json, route } from "@/server/http";

export const DELETE = route<{ id: string; blockId: string }>(async ({ params, session }) =>
  json(await deleteBlock(session!.ctx, params.id, params.blockId)));
