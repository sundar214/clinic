import { setEmployeeStatus } from "@/server/staff";
import { json, parseBody, route } from "@/server/http";
import { statusSchema } from "@/lib/validation";

export const POST = route<{ id: string }>(async ({ req, params, session }) => {
  const { status } = await parseBody(req, statusSchema);
  return json(await setEmployeeStatus(session!.ctx, params.id, status));
});
