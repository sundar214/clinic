"use client";
import Link from "next/link";
import { useState } from "react";
import { api, Field, FormError, formValues, Notice, useSubmit } from "@/components/form";

/** Shared by reset-password and accept-invite. */
export function SetPasswordForm({ token, endpoint, button, requireTerms }: {
  token: string; endpoint: string; button: string; requireTerms?: boolean;
}) {
  const { busy, error, run, setError } = useSubmit();
  const [done, setDone] = useState(false);
  if (done) {
    return (
      <div className="space-y-4">
        <Notice>Your password is set.</Notice>
        <Link href="/login" className="btn btn-primary">Sign in</Link>
      </div>
    );
  }
  return (
    <form className="grid gap-4" noValidate onSubmit={(e) => {
      e.preventDefault();
      const v = formValues(e.currentTarget);
      if (v.password !== v.confirm) {
        setError({ code: "invalid", message: "Please fix the highlighted fields", fields: { confirm: "Passwords don't match" } });
        return;
      }
      run(async () => {
        await api(endpoint, "POST", { token, password: v.password, ...(requireTerms ? { acceptTerms: v.acceptTerms === "on" } : {}) });
        setDone(true);
      });
    }}>
      <FormError error={error} />
      <Field name="password" label="New password" type="password" required error={error} autoComplete="new-password"
        hint="12 or more characters, with at least three of: lowercase, uppercase, number, symbol." />
      <Field name="confirm" label="Type it again" type="password" required error={error} autoComplete="new-password" />
      {requireTerms && (
        <div className="field">
          <label className="flex items-start gap-2 font-normal">
            <input type="checkbox" name="acceptTerms" className="mt-1 size-4 accent-action" />
            <span>I agree to the <Link href="/terms" className="link" target="_blank">Terms of Service</Link>.</span>
          </label>
          {error?.fields?.acceptTerms && <p className="err">{error.fields.acceptTerms}</p>}
        </div>
      )}
      <button className="btn btn-primary" disabled={busy || !token}>{busy ? "Saving…" : button}</button>
      {!token && <p className="err text-sm">This link is missing its code. Open the link from your email again.</p>}
    </form>
  );
}
