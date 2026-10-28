import { getPatient, updatePatient } from "@/server/patients";
import { json, parseBody, route } from "@/server/http";
import { patientUpdateSchema } from "@/lib/validation";

type P = { id: string };
export const GET = route<P>(async ({ params, session }) => json(await getPatient(session!.ctx, params.id)));
export const PATCH = route<P>(async ({ req, params, session }) =>
  json(await updatePatient(session!.ctx, params.id, await parseBody(req, patientUpdateSchema))));
