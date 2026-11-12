"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmButton } from "@/components/confirm";
import { api, Field, FormError, formValues, Notice, useSubmit } from "@/components/form";
import type { Employee } from "@/server/staff";

export function EmployeeActions({ employee: e, isSelf }: { employee: Employee; isSelf: boolean }) {
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  const [msg, setMsg] = useState<string | null>(null);
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const act = (path: string, body: unknown, done: string) => run(async () => {
    const res = await api<{ ok: boolean; inviteUrl?: string; resetUrl?: string }>(`/api/employees/${e.id}/${path}`, "POST", body);
    setMsg(done);
    if (res?.inviteUrl) setLinkUrl(res.inviteUrl);
    else if (res?.resetUrl) setLinkUrl(res.resetUrl);
    router.refresh();
  });
  return (
    <div className="grid justify-items-end gap-2">
      <div className="flex flex-wrap gap-2">
        {e.status === "invited" && (
          <button className="btn btn-quiet" disabled={busy} onClick={() => act("resend-invite", {}, `New invitation sent to ${e.email}. The old link no longer works.`)}>
            Resend invitation
          </button>
        )}
        {e.status === "active" && (
          <button className="btn btn-quiet" disabled={busy} onClick={() => act("password-reset", {}, `Password reset link sent to ${e.email}.`)}>
            Send password reset
          </button>
        )}
        {e.status === "deactivated" ? (
          <button className="btn btn-quiet" disabled={busy} onClick={() => act("status", { status: "active" }, "Account reactivated.")}>Reactivate</button>
        ) : !isSelf && (
          <ConfirmButton label="Deactivate" title={`Deactivate ${e.firstName} ${e.lastName}?`} confirmLabel="Deactivate" disabled={busy}
            body={<>They&rsquo;ll be signed out right away and can&rsquo;t sign in again. Their history and past appointments are kept, and you can reactivate them later.</>}
            onConfirm={() => act("status", { status: "deactivated" }, "Account deactivated.")} />
        )}
      </div>
      {msg && <Notice>{msg}</Notice>}
      {linkUrl && (
        <div className="w-full rounded-md border border-action/30 bg-white p-3 text-sm">
          <p className="font-semibold text-ink">Direct Link (copy and share with employee):</p>
          <input readOnly value={linkUrl} className="input mt-1 w-full select-all font-mono text-xs" />
        </div>
      )}
      <FormError error={error} />
    </div>
  );
}

export function EditEmployee({ employee: e }: { employee: Employee }) {
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  const [saved, setSaved] = useState(false);
  const isDoctor = e.roles.includes("doctor");
  return (
    <form className="mt-3 grid max-w-xl gap-4" noValidate onChange={() => setSaved(false)} onSubmit={(ev) => {
      ev.preventDefault();
      const v = formValues(ev.currentTarget);
      run(async () => {
        await api(`/api/employees/${e.id}`, "PATCH", {
          firstName: v.firstName, lastName: v.lastName, phone: v.phone, address: v.address, jobTitle: v.jobTitle,
          ...(isDoctor ? { specialty: v.specialty, licenseNumber: v.licenseNumber } : {}),
        });
        setSaved(true);
        router.refresh();
      });
    }}>
      <FormError error={error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="firstName" label="First name" required error={error} defaultValue={e.firstName} />
        <Field name="lastName" label="Last name" required error={error} defaultValue={e.lastName} />
      </div>
      <Field name="email" label="Email" required error={error} hint="The sign-in email can't be changed here.">
        <input id="f-email" className="input bg-mist" value={e.email} readOnly />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="phone" label="Phone" type="tel" required error={error} defaultValue={e.phone ?? ""} />
        <Field name="jobTitle" label="Job title" required={!isDoctor && e.category !== "admin"} error={error} defaultValue={e.jobTitle ?? ""} />
      </div>
      <Field name="address" label="Address" required error={error} defaultValue={e.address ?? ""} />
      {isDoctor && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="specialty" label="Medical specialty" required error={error} defaultValue={e.specialty ?? ""} />
          <Field name="licenseNumber" label="License or registration number" error={error} defaultValue={e.licenseNumber ?? ""} />
        </div>
      )}
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
        {saved && <span role="status" className="text-sm text-ok">Changes saved</span>}
      </div>
    </form>
  );
}

export function AssignDoctors({ employeeId, doctors, selected }: {
  employeeId: string; doctors: { id: string; name: string; specialty: string | null }[]; selected: string[];
}) {
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  const [saved, setSaved] = useState(false);
  if (doctors.length === 0) return <p className="mt-3 text-sm text-wait">Your clinic has no active doctors yet.</p>;
  return (
    <form className="mt-3 grid max-w-xl gap-3" onChange={() => setSaved(false)} onSubmit={(ev) => {
      ev.preventDefault();
      const doctorIds = new FormData(ev.currentTarget).getAll("doctor").map(String);
      run(async () => { await api(`/api/employees/${employeeId}/assignments`, "PUT", { doctorIds }); setSaved(true); router.refresh(); });
    }}>
      <FormError error={error} />
      <div className="grid gap-1 rounded-lg border border-line bg-white p-2 sm:grid-cols-2">
        {doctors.map((d) => (
          <label key={d.id} className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-mist">
            <input type="checkbox" name="doctor" value={d.id} defaultChecked={selected.includes(d.id)} className="size-4 accent-action" />
            <span>{d.name}{d.specialty && <span className="text-sm text-muted"> · {d.specialty}</span>}</span>
          </label>
        ))}
      </div>
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save assignments"}</button>
        {saved && <span role="status" className="text-sm text-ok">Assignments saved</span>}
      </div>
    </form>
  );
}

export function DoctorRole({ employeeId }: { employeeId: string }) {
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  const [open, setOpen] = useState(false);
  if (!open) return <button className="btn btn-quiet mt-3" onClick={() => setOpen(true)}>Add doctor role</button>;
  return (
    <form className="mt-3 grid max-w-xl gap-4 sm:grid-cols-2" noValidate onSubmit={(ev) => {
      ev.preventDefault();
      const v = formValues(ev.currentTarget);
      run(async () => {
        await api(`/api/employees/${employeeId}/doctor-role`, "POST", { specialty: v.specialty, licenseNumber: v.licenseNumber || undefined });
        router.refresh();
      });
    }}>
      <div className="sm:col-span-2"><FormError error={error} /></div>
      <Field name="specialty" label="Medical specialty" required error={error} />
      <Field name="licenseNumber" label="License or registration number" error={error} />
      <div className="flex gap-2 sm:col-span-2">
        <button className="btn btn-primary" disabled={busy}>{busy ? "Adding…" : "Add doctor role"}</button>
        <button type="button" className="btn btn-quiet" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}
