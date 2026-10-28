import { platformAudit } from "@/server/platform";
import { json, route } from "@/server/http";

export const GET = route(async ({ session }) => json(await platformAudit(session!.ctx)));
