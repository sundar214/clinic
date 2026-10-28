import { inviteEmployee, listEmployees } from "@/server/staff";
import { json, parseBody, route } from "@/server/http";
import { inviteEmployeeSchema } from "@/lib/validation";

export const GET = route(async ({ req, session }) => {
  const p = new URL(req.url).searchParams;
  return json(await listEmployees(session!.ctx, {
    q: p.get("q") ?? undefined, category: p.get("category") ?? undefined,
    status: p.get("status") ?? undefined, role: p.get("role") ?? undefined }));
});
export const POST = route(async ({ req, session }) =>
  json(await inviteEmployee(session!.ctx, await parseBody(req, inviteEmployeeSchema)), 201));
