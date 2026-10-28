import { ZodError, type ZodType } from "zod";
import { getSession, SESSION_COOKIE, type SessionInfo } from "./auth";
import { AppError, forbidden, unauthorized } from "./errors";

export type Meta = { ip: string | null; userAgent: string | null };

export function metaFrom(req: Request): Meta {
  const fwd = req.headers.get("x-forwarded-for");
  return {
    ip: fwd ? fwd.split(",")[0].trim() : req.headers.get("x-real-ip"),
    userAgent: req.headers.get("user-agent"),
  };
}

export function readCookie(req: Request, name: string): string | null {
  const raw = req.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

export function sessionCookie(token: string, expires: Date) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Expires=${expires.toUTCString()}${secure}`;
}
export const clearSessionCookie = () => `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers },
  });

/** Mutations must be same-origin JSON: blocks cross-site form posts (CSRF). */
function checkMutation(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const ct = req.headers.get("content-type") ?? "";
  if (!ct.includes("application/json")) throw new AppError(415, "unsupported", "Send JSON");
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw forbidden("Cross-site request blocked");
  const origin = req.headers.get("origin");
  if (origin) {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    try {
      if (new URL(origin).host !== host) throw forbidden("Cross-site request blocked");
    } catch (e) {
      if (e instanceof AppError) throw e;
      throw forbidden("Cross-site request blocked");
    }
  }
}

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new AppError(400, "invalid", "Body must be JSON");
  }
  return schema.parse(body);
}

type Handler<P> = (args: { req: Request; params: P; session: SessionInfo | null; meta: Meta }) => Promise<Response>;

/**
 * Wrap a route handler: CSRF check, session lookup, error → JSON.
 * auth: "required" rejects anonymous and MFA-pending sessions.
 */
export function route<P = Record<string, string>>(
  handler: Handler<P>, opts: { auth: "required" | "optional" | "mfa-pending" } = { auth: "required" },
) {
  return async (req: Request, ctx: { params: Promise<P> }) => {
    try {
      checkMutation(req);
      const meta = metaFrom(req);
      const session = await getSession(readCookie(req, SESSION_COOKIE), meta);
      if (opts.auth === "required") {
        if (!session) throw unauthorized();
        if (session.mfaPending) throw forbidden("Finish two-step verification first");
      }
      const params = ctx?.params ? await ctx.params : ({} as P);
      return await handler({ req, params, session, meta });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function errorResponse(e: unknown) {
  if (e instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const i of e.issues) fields[i.path.join(".") || "_"] ??= i.message;
    return json({ error: { code: "invalid", message: "Please fix the highlighted fields", fields } }, 400);
  }
  if (e instanceof AppError) {
    return json({ error: { code: e.code, message: e.message, details: e.details } }, e.status);
  }
  const pg = e as { code?: string };
  if (pg?.code === "42501") return json({ error: { code: "forbidden", message: "You do not have permission to do that" } }, 403);
  if (pg?.code === "23505") return json({ error: { code: "conflict", message: "That already exists" } }, 409);
  console.error(e);
  return json({ error: { code: "server_error", message: "Something went wrong. Please try again." } }, 500);
}
