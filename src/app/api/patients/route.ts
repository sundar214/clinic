import { createPatient, searchPatients } from "@/server/patients";
import { json, parseBody, route } from "@/server/http";
import { patientSchema } from "@/lib/validation";

export const GET = route(async ({ req, session }) =>
  json(await searchPatients(session!.ctx, new URL(req.url).searchParams.get("q") ?? "")));
export const POST = route(async ({ req, session }) =>
  json(await createPatient(session!.ctx, await parseBody(req, patientSchema)), 201));
