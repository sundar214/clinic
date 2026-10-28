import { AuthShell } from "@/components/auth-shell";
import { ForgotForm } from "./forgot-form";

export const metadata = { title: "Reset your password" };

export default function Forgot() {
  return (
    <AuthShell title="Reset your password" intro="Enter your email and we'll send a link to choose a new password.">
      <ForgotForm />
    </AuthShell>
  );
}
