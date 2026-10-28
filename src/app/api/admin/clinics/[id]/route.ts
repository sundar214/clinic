import { getClinicDetail } from "@/server/platform";
import { json, route } from "@/server/http";

export const GET = route<{ id: string }>(async ({ params, session }) => json(await getClinicDetail(session!.ctx, params.id)));
