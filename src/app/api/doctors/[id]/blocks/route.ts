import { addBlock, listBlocks } from "@/server/availability";
import { json, parseBody, route } from "@/server/http";
import { blockSchema } from "@/lib/validation";

type P = { id: string };
export const GET = route<P>(async ({ req, params, session }) =>
  json(await listBlocks(session!.ctx, params.id, new URL(req.url).searchParams.get("from") ?? undefined)));
export const POST = route<P>(async ({ req, params, session }) =>
  json(await addBlock(session!.ctx, params.id, await parseBody(req, blockSchema)), 201));
