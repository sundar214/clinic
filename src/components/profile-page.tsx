import { PageHeader } from "./app-shell";
import { roleLabel } from "./badges";
import type { SessionInfo } from "@/server/auth";
import { getProfile } from "@/server/profile";
import { MfaSetup, PasswordForm, ProfileForm } from "./profile-forms";

export async function ProfilePage({ session }: { session: SessionInfo }) {
  const p = await getProfile(session.ctx);
  return (
    <>
      <PageHeader title="My profile" intro={`${p.email} · ${p.actors.map(roleLabel).join(", ")}`} />
      <div className="grid gap-12">
        <section><h2>Your details</h2><ProfileForm profile={p} /></section>
        <section><h2>Password</h2><PasswordForm /></section>
        <section id="security"><h2>Two-step verification</h2><MfaSetup enabled={p.mfaEnabled} /></section>
      </div>
    </>
  );
}
