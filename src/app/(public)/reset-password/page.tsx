import { AuthShell } from "@/components/auth-shell";
import { SetPasswordForm } from "@/components/set-password-form";

export const metadata = { title: "Choose a new password" };

export default async function Reset({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <AuthShell title="Choose a new password" intro="You'll be signed out everywhere else.">
      <SetPasswordForm token={token ?? ""} endpoint="/api/auth/reset-password" button="Save new password" />
    </AuthShell>
  );
}
