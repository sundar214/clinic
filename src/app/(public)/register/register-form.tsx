"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, Field, FormError, formValues, useSubmit } from "@/components/form";

export function RegisterForm() {
  const router = useRouter();
  const { busy, error, run } = useSubmit();

  return (
    <form className="grid gap-4" noValidate onSubmit={(e) => {
      e.preventDefault();
      const v = formValues(e.currentTarget);
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      run(async () => {
        const res = await api<{ ok: boolean; redirectTo?: string }>("/api/auth/register", "POST", {
          ...v, timeZone, acceptTerms: v.acceptTerms === "on",
        });
        router.push(res.redirectTo || "/app");
        router.refresh();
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
