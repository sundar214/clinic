"use client";
import { useState } from "react";
import { api, Field, FormError, type ApiError } from "@/components/form";
import { PatientPicker } from "@/components/patient-picker";
import { clock, longDate } from "@/lib/dates";
import type { Appointment } from "@/server/appointments";
import type { AppointmentType, Slot } from "@/server/availability";
import type { PatientSummary } from "@/server/patients";
import type { Doctor } from "./schedule-board";

const LENGTHS = [10, 15, 20, 30, 45, 60, 90];

export function BookPanel({ doctor, types, date, time, openSlots, onClose, onBooked }: {
  doctor: Doctor; types: AppointmentType[]; date: string; time: string | null; openSlots: Slot[];
  onClose: () => void; onBooked: (id: string) => void;
}) {
  const [patient, setPatient] = useState<PatientSummary | null>(null);
  const [typeId, setTypeId] = useState("");
  const [minutes, setMinutes] = useState(doctor.slotMinutes);
  const [start, setStart] = useState(time ?? openSlots[0]?.time ?? "09:00");
  const [bookDate, setBookDate] = useState(date);
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [override, setOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [needsAck, setNeedsAck] = useState<string | null>(null);
  const [suggest, setSuggest] = useState<Slot[] | null>(null);

  async function submit(ack = false) {
    if (!patient) { setError({ code: "invalid", message: "Choose or add a patient first" }); return; }
    setBusy(true); setError(null); setSuggest(null);
    try {
      const a = await api<Appointment>("/api/appointments", "POST", {
        doctorId: doctor.id, patientId: patient.id, typeId: typeId || undefined, date: bookDate, startTime: start,
        durationMinutes: minutes, reason, internalNotes: notes, acknowledgeOutsideHours: ack || undefined,
        overrideReason: override ? overrideReason : undefined,
      });
      onBooked(a.id);
    } catch (e) {
      const err = e as ApiError & { details?: { reason?: string; nextSlots?: Slot[] } };
      if (err.code === "outside_hours") { setNeedsAck(err.message); }
      else {
        setNeedsAck(null);
        setError(err);
        if (err.code === "slot_taken" && err.details?.nextSlots?.length) setSuggest(err.details.nextSlots);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-line bg-white">
      <div className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
        <div>
          <h2>Book appointment</h2>
          <p className="text-sm text-muted">{doctor.name} · {longDate(bookDate)}</p>
        </div>
        <button className="link text-sm" onClick={onClose}>Close</button>
      </div>
      <div className="grid gap-4 p-4">
        <div className="field">
          <span className="text-[0.9rem] font-semibold">Patient</span>
          <PatientPicker value={patient} onChange={setPatient} />
        </div>
        <form className="grid gap-4" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <FormError error={error} />
          {suggest && (
            <div className="text-sm">
              <p className="mb-1">Next open times:</p>
              <div className="flex flex-wrap gap-1.5">
                {suggest.map((s) => (
                  <button key={s.startsAt} type="button" className="btn btn-quiet px-2 py-1 text-sm" onClick={() => { setStart(s.time); setSuggest(null); setError(null); }}>
                    {clock(s.time)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {types.length > 0 && (
            <Field name="typeId" label="Visit type" error={error}>
              <select id="f-typeId" className="input" value={typeId} onChange={(e) => {
                setTypeId(e.target.value);
                const t = types.find((x) => x.id === e.target.value);
                if (t) setMinutes(t.defaultMinutes);
              }}>
                <option value="">No specific type</option>
                {types.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.defaultMinutes} min)</option>)}
              </select>
            </Field>
          )}
          <div className="grid grid-cols-3 gap-3">
            <Field name="date" label="Date" required error={error}>
              <input id="f-date" type="date" className="input" value={bookDate} onChange={(e) => setBookDate(e.target.value)} />
            </Field>
            <Field name="startTime" label="Start" required error={error}>
              <input id="f-startTime" type="time" step={300} className="input" value={start} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field name="durationMinutes" label="Length" required error={error}>
              <select id="f-durationMinutes" className="input" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
                {[...new Set([...LENGTHS, minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m} min</option>)}
              </select>
            </Field>
          </div>
          <Field name="reason" label="Reason for visit" error={error}>
            <input id="f-reason" className="input" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <Field name="internalNotes" label="Scheduling notes" error={error} hint="Staff only. Not for clinical notes.">
            <textarea id="f-internalNotes" rows={2} className="input" value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          {doctor.canOverride && (
            <div className="grid gap-2">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-action" checked={override} onChange={(e) => setOverride(e.target.checked)} />
                Double-book on purpose
              </label>
              {override && (
                <Field name="overrideReason" label="Why double-book?" required error={error}>
                  <input id="f-overrideReason" className="input" value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} />
                </Field>
              )}
            </div>
          )}
          {needsAck ? (
            <div role="alert" className="grid gap-2 rounded-md border border-wait/30 bg-wait-bg p-3 text-sm text-wait">
              <p>{needsAck}</p>
              <div className="flex gap-2">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => submit(true)}>Book anyway</button>
                <button type="button" className="btn btn-quiet" onClick={() => setNeedsAck(null)}>Change the time</button>
              </div>
            </div>
          ) : (
            <button className="btn btn-primary" disabled={busy || !patient}>{busy ? "Booking…" : `Book ${clock(start)}`}</button>
          )}
        </form>
      </div>
    </div>
  );
}
