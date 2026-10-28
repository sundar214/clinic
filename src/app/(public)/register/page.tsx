import { AuthShell } from "@/components/auth-shell";
import { RegisterForm } from "./register-form";

export const metadata = { title: "Register your clinic" };

export default function Register() {
  return (
    <AuthShell title="Register your clinic" intro="Free to start. You'll add doctors and schedulers after you confirm your email.">
      <RegisterForm />
    </AuthShell>
  );
}
