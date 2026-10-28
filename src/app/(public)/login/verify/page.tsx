import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { pageSession } from "@/server/page";
import { MfaForm } from "./mfa-form";

export const metadata = { title: "Two-step verification" };

export default async function Verify() {
  const s = await pageSession();
  if (!s) redirect("/login");
  if (!s.mfaPending) redirect("/app");
  return (
    <AuthShell title="Enter your code" intro="Open your authenticator app and enter the 6-digit code for ClinicFlow.">
      <MfaForm />
    </AuthShell>
  );
}
