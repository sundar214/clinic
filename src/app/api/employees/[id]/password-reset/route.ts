import { sendPasswordReset } from "@/server/staff";
import { json, route } from "@/server/http";

export const POST = route<{ id: string }>(async ({ params, session }) => json(await sendPasswordReset(session!.ctx, params.id)));
