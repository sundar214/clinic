"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, Field, FormError, formValues, useSubmit } from "@/components/form";

export function LoginForm() {
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  return (
    <form className="grid gap-4" noValidate onSubmit={(e) => {
      e.preventDefault();
      const v = formValues(e.currentTarget);
      run(async () => {
        const r = await api<{ mfaRequired: boolean }>("/api/auth/login", "POST", v);
        router.replace(r.mfaRequired ? "/login/verify" : "/app");
        router.refresh();
      });
    }}>
      <FormError error={error} />
      <Field name="email" label="Email" type="email" required error={error} autoComplete="email" />
      <Field name="password" label="Password" type="password" required error={error} autoComplete="current-password" />
      <button className="btn btn-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <Link href="/forgot-password" className="link">Forgot your password?</Link>
        <Link href="/register" className="link">Register a clinic</Link>
      </div>
    </form>
  );
}
