import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession, SESSION_COOKIE, type SessionInfo } from "./auth";
import { can, type Permission } from "@/lib/permissions";

export async function pageSession(): Promise<SessionInfo | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const h = await headers();
  return getSession(token, { ip: h.get("x-forwarded-for")?.split(",")[0] ?? null, userAgent: h.get("user-agent") });
}

/** Signed-in page guard. Permission failures send people home, not to an error. */
export async function requirePage(perm?: Permission): Promise<SessionInfo> {
  const s = await pageSession();
  if (!s) redirect("/login");
  if (s.mfaPending) redirect("/login/verify");
  if (perm && !can(s.ctx.actors, perm)) redirect(s.ctx.isSuperAdmin ? "/admin" : "/app");
  return s;
}
