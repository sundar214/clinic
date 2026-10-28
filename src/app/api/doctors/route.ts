import { bookableDoctors } from "@/server/appointments";
import { json, route } from "@/server/http";

export const GET = route(async ({ session }) => json(await bookableDoctors(session!.ctx)));
