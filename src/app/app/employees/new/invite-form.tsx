"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, Field, FormError, formValues, useSubmit } from "@/components/form";

type Category = "doctor" | "scheduler" | "other";
const CHOICES: { value: Category; label: string; help: string }[] = [
  { value: "doctor", label: "Doctor", help: "Has their own calendar. Sees their own appointments." },
  { value: "scheduler", label: "Appointment scheduler", help: "Books for the doctors you choose below, and no one else." },
  { value: "other", label: "Other staff", help: "Can sign in, but has no scheduling access." },
];

export function InviteForm({ doctors, initialCategory }: {
  doctors: { id: string; name: string; specialty: string | null }[]; initialCategory: Category;
}) {
  const router = useRouter();
  const [category, setCategory] = useState<Category>(initialCategory);
  const { busy, error, run } = useSubmit();

  return (
    <form className="grid max-w-2xl gap-5" noValidate onSubmit={(e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const v = formValues(form);
      const assignedDoctorIds = new FormData(form).getAll("doctor").map(String);
      run(async () => {
        const created = await api<{ id: string; inviteUrl?: string }>("/api/employees", "POST", {
          category, firstName: v.firstName, lastName: v.lastName, email: v.email, phone: v.phone, address: v.address,
          jobTitle: v.jobTitle || undefined,
          password: v.password || undefined,
          ...(category === "doctor" ? { specialty: v.specialty, licenseNumber: v.licenseNumber || undefined } : {}),
          ...(category === "scheduler" ? { assignedDoctorIds } : {}),
        });
        router.push(`/app/employees/${created.id}?invited=1`);
        router.refresh();
      });
    }}>
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-semibold">Role</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {CHOICES.map((c) => (
            <label key={c.value} className={`cursor-pointer rounded-lg border p-3 ${category === c.value ? "border-action bg-white ring-2 ring-action/25" : "border-line bg-white hover:bg-mist"}`}>
              <span className="flex items-center gap-2 font-semibold">
                <input type="radio" name="category" value={c.value} checked={category === c.value}
                  onChange={() => setCategory(c.value)} className="accent-action" />
                {c.label}
              </span>
              <span className="mt-1 block text-sm text-ink-soft">{c.help}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <FormError error={error} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="firstName" label="First name" required error={error} />
        <Field name="lastName" label="Last name" required error={error} />
      </div>
      <Field name="email" label="Email" type="email" required error={error} hint="The invitation goes here, and they'll sign in with it." />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="phone" label="Phone" type="tel" required error={error} />
        <Field name="jobTitle" label="Job title" required={category !== "doctor"} error={error}
          hint={category === "doctor" ? "For example, Attending Physician." : "For example, Front Desk Coordinator."} />
      </div>
      <Field name="address" label="Address" required error={error} />
      <Field name="password" label="Initial password" type="password" error={error}
        hint="Optional. If set, this employee account is active immediately and can sign in without needing an invitation link." />
      {category === "doctor" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="specialty" label="Medical specialty" required error={error} />
          <Field name="licenseNumber" label="License or registration number" error={error} />
        </div>
      )}
      {category === "scheduler" && (
        <fieldset className="grid gap-2">
          <legend className="font-semibold">Doctors they book for</legend>
          {doctors.length === 0 ? (
            <p className="text-sm text-wait">Add a doctor first, then come back to add schedulers. <Link href="/app/employees/new?category=doctor" className="underline">Add a doctor</Link></p>
          ) : (
            <div className="grid gap-1 rounded-lg border border-line bg-white p-2 sm:grid-cols-2">
              {doctors.map((d) => (
                <label key={d.id} className="flex items-center gap-2 rounded px-2 py-1.5 hover:bg-mist">
                  <input type="checkbox" name="doctor" value={d.id} className="size-4 accent-action" />
                  <span>{d.name}{d.specialty && <span className="text-sm text-muted"> · {d.specialty}</span>}</span>
                </label>
              ))}
            </div>
          )}
          {error?.fields?.assignedDoctorIds && <p className="err text-sm">{error.fields.assignedDoctorIds}</p>}
        </fieldset>
      )}
      <div className="flex gap-3">
        <button className="btn btn-primary" disabled={busy || (category === "scheduler" && doctors.length === 0)}>
          {busy ? "Adding employee…" : "Add employee"}
        </button>
        <Link href="/app/employees" className="btn btn-quiet">Cancel</Link>
      </div>
    </form>
  );
}
