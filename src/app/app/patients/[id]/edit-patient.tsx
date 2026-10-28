"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Field, FormError, formValues, useSubmit } from "@/components/form";
import type { PatientSummary } from "@/server/patients";

export function EditPatient({ patient: p }: { patient: PatientSummary }) {
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  const [saved, setSaved] = useState(false);
  return (
    <form className="mt-3 grid gap-4" noValidate onChange={() => setSaved(false)} onSubmit={(e) => {
      e.preventDefault();
      const v = formValues(e.currentTarget);
      run(async () => { await api(`/api/patients/${p.id}`, "PATCH", v); setSaved(true); router.refresh(); });
    }}>
      <FormError error={error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="firstName" label="First name" required error={error} defaultValue={p.firstName} />
        <Field name="lastName" label="Last name" required error={error} defaultValue={p.lastName} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="phone" label="Phone" type="tel" required error={error} defaultValue={p.phone ?? ""} />
        <Field name="dateOfBirth" label="Date of birth" type="date" error={error} defaultValue={p.dateOfBirth ?? ""} />
      </div>
      <Field name="email" label="Email" type="email" error={error} defaultValue={p.email ?? ""} />
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save contact details"}</button>
        {saved && <span role="status" className="text-sm text-ok">Saved</span>}
      </div>
    </form>
  );
}
