"use client";
import Link from "next/link";
import { useState } from "react";
import { api, Field, FormError, formValues, Notice, useSubmit } from "@/components/form";

export function RegisterForm() {
  const { busy, error, run } = useSubmit();
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (sentTo) {
    return (
      <div className="space-y-4">
        <Notice>Check {sentTo} for a link to activate your clinic. It expires in 24 hours.</Notice>
        <p className="text-sm text-ink-soft">No email after a few minutes? Check spam, or <ResendLink email={sentTo} />.</p>
      </div>
    );
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={(e) => {
      e.preventDefault();
      const v = formValues(e.currentTarget);
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      run(async () => {
        await api("/api/auth/register", "POST", { ...v, timeZone, acceptTerms: v.acceptTerms === "on" });
        setSentTo(v.email);
      });
    }}>
      <FormError error={error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="firstName" label="First name" required error={error} autoComplete="given-name" />
        <Field name="lastName" label="Last name" required error={error} autoComplete="family-name" />
      </div>
      <Field name="clinicName" label="Clinic or practice name" required error={error} autoComplete="organization" />
      <Field name="clinicAddress" label="Clinic address" required error={error} autoComplete="street-address" />
      <Field name="phone" label="Phone" type="tel" required error={error} autoComplete="tel" />
      <Field name="email" label="Email" type="email" required error={error} autoComplete="email" hint="You'll sign in with this." />
      <Field name="password" label="Password" type="password" required error={error} autoComplete="new-password"
        hint="12 or more characters, with at least three of: lowercase, uppercase, number, symbol." />
      <div className="field">
        <label className="flex items-start gap-2 font-normal">
          <input type="checkbox" name="acceptTerms" className="mt-1 size-4 accent-action" />
          <span>I agree to the <Link href="/terms" className="link" target="_blank">Terms of Service and Business Associate Agreement</Link>.</span>
        </label>
        {error?.fields?.acceptTerms && <p className="err">{error.fields.acceptTerms}</p>}
      </div>
      <button className="btn btn-primary" disabled={busy}>{busy ? "Registering…" : "Register clinic"}</button>
      <p className="text-sm text-ink-soft">Already registered? <Link href="/login" className="link">Sign in</Link></p>
    </form>
  );
}

function ResendLink({ email }: { email: string }) {
  const [done, setDone] = useState(false);
  if (done) return <span>a new link is on its way</span>;
  return (
    <button type="button" className="link" onClick={async () => { await api("/api/auth/resend-verification", "POST", { email }).catch(() => {}); setDone(true); }}>
      send a new link
    </button>
  );
}
