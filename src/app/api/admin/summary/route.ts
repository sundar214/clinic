import { platformSummary } from "@/server/platform";
import { json, route } from "@/server/http";

export const GET = route(async ({ session }) => json(await platformSummary(session!.ctx)));
