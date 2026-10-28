"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PatientPicker } from "@/components/patient-picker";

export function NewPatientButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  if (!open) return <button className="btn btn-primary" onClick={() => setOpen(true)}>Add patient</button>;
  return (
    <div className="w-full max-w-xl">
      <PatientPicker value={null} onChange={(p) => { if (p) router.push(`/app/patients/${p.id}`); }} />
      <button className="link mt-2 text-sm" onClick={() => setOpen(false)}>Close</button>
    </div>
  );
}
