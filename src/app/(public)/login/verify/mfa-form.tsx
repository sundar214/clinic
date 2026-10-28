"use client";
import { useRouter } from "next/navigation";
import { api, Field, FormError, formValues, useSubmit } from "@/components/form";

export function MfaForm() {
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  return (
    <form className="grid gap-4" onSubmit={(e) => {
      e.preventDefault();
      const v = formValues(e.currentTarget);
      run(async () => { await api("/api/auth/mfa", "POST", v); router.replace("/app"); router.refresh(); });
    }}>
      <FormError error={error} />
      <Field name="code" label="Code" required error={error} autoComplete="one-time-code" />
      <button className="btn btn-primary" disabled={busy}>{busy ? "Checking…" : "Continue"}</button>
    </form>
  );
}
