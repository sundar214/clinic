import { clinicSummary } from "@/server/clinic";
import { json, route } from "@/server/http";

export const GET = route(async ({ session }) => json(await clinicSummary(session!.ctx)));
