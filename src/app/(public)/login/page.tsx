import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { pageSession } from "@/server/page";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function Login() {
  const s = await pageSession();
  if (s && !s.mfaPending) redirect(s.ctx.isSuperAdmin ? "/admin" : "/app");
  return (
    <AuthShell title="Sign in">
      <LoginForm />
    </AuthShell>
  );
}
