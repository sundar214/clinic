import { clinicAudit } from "@/server/clinic";
import { json, route } from "@/server/http";

export const GET = route(async ({ req, session }) => {
  const u = new URL(req.url);
  return json(await clinicAudit(session!.ctx, {
    limit: Number(u.searchParams.get("limit") ?? 100), action: u.searchParams.get("action") ?? undefined }));
});
