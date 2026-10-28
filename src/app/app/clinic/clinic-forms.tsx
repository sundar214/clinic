"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Field, FormError, formValues, useSubmit } from "@/components/form";
import type { Clinic, ClinicSettings } from "@/server/clinic";

function Saved({ show, text }: { show: boolean; text: string }) {
  return show ? <span role="status" className="text-sm text-ok">{text}</span> : null;
}

export function ClinicProfileForm({ clinic, zones }: { clinic: Clinic; zones: string[] }) {
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  const [saved, setSaved] = useState(false);
  return (
    <form className="mt-3 grid max-w-xl gap-4" noValidate onChange={() => setSaved(false)} onSubmit={(e) => {
      e.preventDefault();
      const v = formValues(e.currentTarget);
      run(async () => {
        await api("/api/clinic", "PATCH", { name: v.name, address: v.address, phone: v.phone, timeZone: v.timeZone });
        setSaved(true); router.refresh();
      });
    }}>
      <FormError error={error} />
      <Field name="name" label="Clinic name" required error={error} defaultValue={clinic.name} />
      <Field name="address" label="Address" required error={error} defaultValue={clinic.address} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="phone" label="Phone" type="tel" required error={error} defaultValue={clinic.phone} />
        <Field name="timeZone" label="Time zone" required error={error} hint="All appointment times are shown in this zone.">
          <select id="f-timeZone" name="timeZone" defaultValue={clinic.timeZone} className="input">
            {zones.map((z) => <option key={z} value={z}>{z.replaceAll("_", " ")}</option>)}
          </select>
        </Field>
      </div>
      <Field name="email" label="Account email" required error={error} hint="This is the email the clinic registered with.">
        <input id="f-email" className="input bg-mist" value={clinic.email} readOnly />
      </Field>
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save profile"}</button>
        <Saved show={saved} text="Profile saved" />
      </div>
    </form>
  );
}

const TOGGLES: { key: keyof ClinicSettings; label: string; help: string }[] = [
  { key: "doctorsCanBook", label: "Doctors can book and edit their own appointments", help: "When off, only schedulers and admins book." },
  { key: "allowOverride", label: "Allow double-booking with a reason", help: "Admins, and doctors on their own calendar, can book over an existing appointment if they give a reason." },
  { key: "allowHardDelete", label: "Allow admins to permanently delete appointments", help: "Off is safer: cancelled appointments stay on record. The audit log always keeps a trace." },
];

export function ClinicSettingsForm({ settings }: { settings: ClinicSettings }) {
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  const [saved, setSaved] = useState(false);
  return (
    <form className="mt-3 grid max-w-xl gap-4" noValidate onChange={() => setSaved(false)} onSubmit={(e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      run(async () => {
        await api("/api/clinic/settings", "PATCH", {
          doctorsCanBook: fd.get("doctorsCanBook") === "on", allowOverride: fd.get("allowOverride") === "on",
          allowHardDelete: fd.get("allowHardDelete") === "on", retentionDays: Number(fd.get("retentionDays")),
        });
        setSaved(true); router.refresh();
      });
    }}>
      <FormError error={error} />
      <div className="divide-y divide-line rounded-lg border border-line bg-white">
        {TOGGLES.map((t) => (
          <label key={t.key} className="flex cursor-pointer gap-3 px-4 py-3">
            <input type="checkbox" name={t.key} defaultChecked={settings[t.key] as boolean} className="mt-1 size-4 shrink-0 accent-action" />
            <span><span className="font-semibold">{t.label}</span><span className="block text-sm text-ink-soft">{t.help}</span></span>
          </label>
        ))}
      </div>
      <Field name="retentionDays" label="Keep records for (days)" type="number" required error={error}
        defaultValue={String(settings.retentionDays)} hint="At least 2,190 days (6 years), the HIPAA documentation minimum." />
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save policies"}</button>
        <Saved show={saved} text="Policies saved" />
      </div>
    </form>
  );
}
