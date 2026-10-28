import { employeeActivity } from "@/server/staff";
import { json, route } from "@/server/http";

export const GET = route<{ id: string }>(async ({ params, session }) => json(await employeeActivity(session!.ctx, params.id)));
