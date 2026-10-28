import { getEmployee, updateEmployee } from "@/server/staff";
import { json, parseBody, route } from "@/server/http";
import { updateEmployeeSchema } from "@/lib/validation";

type P = { id: string };
export const GET = route<P>(async ({ params, session }) => json(await getEmployee(session!.ctx, params.id)));
export const PATCH = route<P>(async ({ req, params, session }) =>
  json(await updateEmployee(session!.ctx, params.id, await parseBody(req, updateEmployeeSchema))));
