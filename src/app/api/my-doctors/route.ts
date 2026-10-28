import { myAssignedDoctors } from "@/server/staff";
import { json, route } from "@/server/http";

export const GET = route(async ({ session }) => json(await myAssignedDoctors(session!.ctx)));
