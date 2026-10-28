import { AuthShell } from "@/components/auth-shell";
import { TokenAction } from "./token-action";

export const metadata = { title: "Confirm your email" };

export default async function VerifyEmail({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <AuthShell title="Confirm your email">
      <TokenAction token={token ?? ""} />
    </AuthShell>
  );
}
