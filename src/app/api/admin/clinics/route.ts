import { listClinics } from "@/server/platform";
import { json, route } from "@/server/http";

export const GET = route(async ({ req, session }) => {
  const p = new URL(req.url).searchParams;
  return json(await listClinics(session!.ctx, { q: p.get("q") ?? undefined, status: p.get("status") ?? undefined,
    from: p.get("from") ?? undefined, to: p.get("to") ?? undefined }));
});
