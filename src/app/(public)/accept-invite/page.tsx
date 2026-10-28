import { AuthShell } from "@/components/auth-shell";
import { SetPasswordForm } from "@/components/set-password-form";

export const metadata = { title: "Activate your account" };

export default async function Accept({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <AuthShell title="Activate your account" intro="Choose the password you'll use to sign in.">
      <SetPasswordForm token={token ?? ""} endpoint="/api/auth/accept-invite" button="Activate account" requireTerms />
    </AuthShell>
  );
}
