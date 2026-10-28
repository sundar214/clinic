"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Field, FormError, formValues, Notice, useSubmit } from "./form";

type Profile = { firstName: string; lastName: string; phone: string | null; address: string | null };

export function ProfileForm({ profile }: { profile: Profile }) {
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  const [saved, setSaved] = useState(false);
  return (
    <form className="mt-3 grid max-w-xl gap-4" noValidate onChange={() => setSaved(false)} onSubmit={(e) => {
      e.preventDefault();
      const v = formValues(e.currentTarget);
      run(async () => { await api("/api/me", "PATCH", { ...v, address: v.address || undefined }); setSaved(true); router.refresh(); });
    }}>
      <FormError error={error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="firstName" label="First name" required error={error} defaultValue={profile.firstName} />
        <Field name="lastName" label="Last name" required error={error} defaultValue={profile.lastName} />
      </div>
      <Field name="phone" label="Phone" type="tel" required error={error} defaultValue={profile.phone ?? ""} />
      <Field name="address" label="Address" error={error} defaultValue={profile.address ?? ""} />
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save details"}</button>
        {saved && <span role="status" className="text-sm text-ok">Details saved</span>}
      </div>
    </form>
  );
}

export function PasswordForm() {
  const { busy, error, run, setError } = useSubmit();
  const [done, setDone] = useState(false);
  return (
    <form className="mt-3 grid max-w-xl gap-4" noValidate onSubmit={(e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const v = formValues(form);
      if (v.newPassword !== v.confirm) {
        setError({ code: "invalid", message: "Please fix the highlighted fields", fields: { confirm: "Passwords don't match" } });
        return;
      }
      run(async () => {
        await api("/api/me/password", "POST", { currentPassword: v.currentPassword, newPassword: v.newPassword });
        setDone(true); form.reset();
      });
    }}>
      {done && <Notice>Password changed. You&rsquo;ve been signed out on other devices.</Notice>}
      <FormError error={error} />
      <Field name="currentPassword" label="Current password" type="password" required error={error} autoComplete="current-password" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="newPassword" label="New password" type="password" required error={error} autoComplete="new-password" />
        <Field name="confirm" label="Type it again" type="password" required error={error} autoComplete="new-password" />
      </div>
      <p className="hint -mt-2 text-sm text-muted">12 or more characters, with at least three of: lowercase, uppercase, number, symbol.</p>
      <div><button className="btn btn-primary" disabled={busy}>{busy ? "Changing…" : "Change password"}</button></div>
    </form>
  );
}

export function MfaSetup({ enabled }: { enabled: boolean }) {
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string; qr: string } | null>(null);
  if (enabled) return <p className="mt-2"><span className="font-semibold text-ok">On.</span> <span className="text-ink-soft">You&rsquo;ll enter a code from your authenticator app each time you sign in.</span></p>;
  if (!setup) {
    return (
      <div className="mt-2 max-w-xl">
        <p className="text-ink-soft">Protect your account with a code from an authenticator app, such as Google Authenticator, Microsoft Authenticator or 1Password.</p>
        <FormError error={error} />
        <button className="btn btn-primary mt-3" disabled={busy} onClick={() => run(async () => {
          const r = await api<{ secret: string; otpauthUrl: string }>("/api/me/mfa", "POST", { action: "start" });
          const QR = (await import("qrcode")).default;
          setSetup({ ...r, qr: await QR.toDataURL(r.otpauthUrl, { margin: 1, width: 180 }) });
        })}>Set up two-step verification</button>
      </div>
    );
  }
  return (
    <form className="mt-3 grid max-w-xl gap-4" onSubmit={(e) => {
      e.preventDefault();
      const v = formValues(e.currentTarget);
      run(async () => { await api("/api/me/mfa", "POST", { action: "confirm", code: v.code }); router.refresh(); });
    }}>
      <div className="flex flex-wrap items-start gap-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={setup.qr} alt="QR code for your authenticator app" width={180} height={180} className="rounded border border-line" />
        <div className="text-sm">
          <p>1. Scan this code with your authenticator app.</p>
          <p className="mt-2">Can&rsquo;t scan? Enter this key instead:</p>
          <p className="mt-1 break-all rounded bg-mist px-2 py-1 font-semibold tracking-wide">{setup.secret.match(/.{1,4}/g)?.join(" ")}</p>
          <p className="mt-3">2. Enter the 6-digit code it shows.</p>
        </div>
      </div>
      <FormError error={error} />
      <Field name="code" label="Code" required error={error} autoComplete="one-time-code" />
      <div><button className="btn btn-primary" disabled={busy}>{busy ? "Checking…" : "Turn on"}</button></div>
    </form>
  );
}
