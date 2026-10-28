import { logout, SESSION_COOKIE } from "@/server/auth";
import { clearSessionCookie, json, readCookie, route } from "@/server/http";

export const POST = route(async ({ req, session }) => {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) await logout(token);
  void session;
  return json({ ok: true }, 200, { "set-cookie": clearSessionCookie() });
}, { auth: "optional" });
