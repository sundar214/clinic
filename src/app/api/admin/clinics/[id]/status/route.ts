import { setClinicStatus } from "@/server/platform";
import { json, parseBody, route } from "@/server/http";
import { clinicStatusSchema } from "@/lib/validation";

export const POST = route<{ id: string }>(async ({ req, params, session }) => {
  const b = await parseBody(req, clinicStatusSchema);
  return json(await setClinicStatus(session!.ctx, params.id, b.status, b.reason));
});
