"use client";
import { useState } from "react";
import { api, Field, FormError, formValues, Notice, useSubmit } from "@/components/form";

export function ForgotForm() {
  const { busy, error, run } = useSubmit();
  const [sent, setSent] = useState(false);
  if (sent) return <Notice>If that email has an active account, a reset link is on its way. It works once, within 1 hour.</Notice>;
  return (
    <form className="grid gap-4" noValidate onSubmit={(e) => {
      e.preventDefault();
      const v = formValues(e.currentTarget);
      run(async () => { await api("/api/auth/forgot-password", "POST", v); setSent(true); });
    }}>
      <FormError error={error} />
      <Field name="email" label="Email" type="email" required error={error} autoComplete="email" />
      <button className="btn btn-primary" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
    </form>
  );
}
