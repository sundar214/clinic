import { resendInvite } from "@/server/staff";
import { json, route } from "@/server/http";

export const POST = route<{ id: string }>(async ({ params, session }) => json(await resendInvite(session!.ctx, params.id)));
