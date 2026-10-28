"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ApptBadge } from "@/components/badges";
import { api, FormError, type ApiError } from "@/components/form";
import { allowedTransitions, CORRECTABLE, OPEN, STATUS_LABEL, type Status } from "@/lib/appointments";
import { clock, longDate } from "@/lib/dates";
import type { Appointment } from "@/server/appointments";
import type { Slot } from "@/server/availability";
import type { Doctor } from "./schedule-board";

type Full = Appointment & { history: { id: string; action: string; from: string | null; to: string | null; at: string; actor: string; changes: Record<string, unknown> }[] };
type Mode = "view" | "cancel" | "reschedule" | "edit" | "correct";

const EVENT: Record<string, string> = {
  created: "Booked", edited: "Details edited", status_changed: "Status changed", status_corrected: "Status corrected",
  rescheduled: "Moved to a new time", deleted: "Deleted",
};

export function ApptPanel({ id, doctors, isAdmin, onClose, onChanged }: {
  id: string; doctors: Doctor[]; isAdmin: boolean; onClose: () => void; onChanged: (openId?: string) => void;
}) {
  const [a, setA] = useState<Full | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [mode, setMode] = useState<Mode>("view");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api<Full>(`/api/appointments/${id}`).then(setA).catch(setError), [id]);
  useEffect(() => { load(); }, [load]);

  async function act(fn: () => Promise<{ id: string }>, reopenNew = false) {
    setBusy(true); setError(null);
    try {
      const r = await fn();
      setMode("view");
      if (reopenNew && r.id !== id) onChanged(r.id);
      else { await load(); onChanged(); }
    } catch (e) {
      setError(e as ApiError);
      if ((e as ApiError).code === "stale") load();
    } finally { setBusy(false); }
  }

  if (!a) {
    return <div className="rounded-lg border border-line bg-white p-4">{error ? <FormError error={error} /> : <p className="text-ink-soft">Loading…</p>}</div>;
  }
  const doctor = doctors.find((d) => d.id === a.doctorId);
  const canEdit = (doctor?.canBook ?? false);
  const moves = allowedTransitions(a.status, a.relation, new Date(a.startsAt)).filter((t) => t.to !== "cancelled");
  const canCancel = OPEN.includes(a.status);
  const setStatus = (status: Status, reason?: string) =>
    act(() => api(`/api/appointments/${a.id}/status`, "POST", { version: a.version, status, reason }));

  return (
    <div className="rounded-lg border border-line bg-white">
      <div className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
        <div>
          <h2>{a.patient.firstName} {a.patient.lastName}</h2>
          <p className="text-sm text-muted">{longDate(a.date)}, {clock(a.startTime)}–{clock(a.endTime)}</p>
        </div>
        <button className="link text-sm" onClick={onClose}>Close</button>
      </div>
      <div className="grid gap-4 p-4">
        <div className="flex flex-wrap items-center gap-2"><ApptBadge status={a.status} />
          {a.overrideReason && <span className="text-xs text-wait">Double-booked: {a.overrideReason}</span>}</div>
        <FormError error={error} />

        {mode === "view" && (
          <>
            <dl className="grid grid-cols-[7rem_1fr] gap-y-1.5 text-sm">
              <dt className="text-muted">Doctor</dt><dd>{a.doctorName}</dd>
              <dt className="text-muted">Phone</dt><dd><a className="link" href={`tel:${a.patient.phone}`}>{a.patient.phone}</a></dd>
              {a.patient.email && <><dt className="text-muted">Email</dt><dd className="break-all">{a.patient.email}</dd></>}
              {a.typeName && <><dt className="text-muted">Visit type</dt><dd>{a.typeName} ({a.minutes} min)</dd></>}
              <dt className="text-muted">Reason</dt><dd>{a.reason ?? <span className="text-muted">—</span>}</dd>
              <dt className="text-muted">Notes</dt><dd className="whitespace-pre-wrap">{a.internalNotes ?? <span className="text-muted">—</span>}</dd>
              {a.cancellationReason && <><dt className="text-muted">Cancelled</dt><dd>{a.cancellationReason}</dd></>}
            </dl>
            <p className="text-sm"><Link className="link" href={`/app/patients/${a.patientId}`}>Patient record</Link>
              {a.rescheduledToId && <> · <button className="link" onClick={() => onChanged(a.rescheduledToId!)}>Go to the new time</button></>}
              {a.rescheduledFromId && <> · <button className="link" onClick={() => onChanged(a.rescheduledFromId!)}>Original booking</button></>}</p>
            <div className="flex flex-wrap gap-2">
              {moves.map((t) => (
                <button key={t.to} className={`btn ${t.to === "no_show" ? "btn-quiet" : "btn-primary"}`} disabled={busy} onClick={() => setStatus(t.to)}>{t.label}</button>
              ))}
              {canEdit && OPEN.includes(a.status) && <button className="btn btn-quiet" onClick={() => setMode("reschedule")}>Reschedule</button>}
              {canEdit && (OPEN.includes(a.status) || a.status === "checked_in") && <button className="btn btn-quiet" onClick={() => setMode("edit")}>Edit details</button>}
              {canCancel && <button className="btn btn-danger" onClick={() => setMode("cancel")}>Cancel appointment</button>}
              {isAdmin && CORRECTABLE.includes(a.status) && <button className="btn btn-quiet" onClick={() => setMode("correct")}>Correct status</button>}
            </div>
          </>
        )}

        {mode === "cancel" && (
          <ReasonForm label="Why is it being cancelled?" button="Cancel appointment" danger busy={busy}
            onBack={() => setMode("view")} onSubmit={(r) => setStatus("cancelled", r)} />
        )}
        {mode === "correct" && <Correct a={a} busy={busy} onBack={() => setMode("view")} onSubmit={(s, r) => setStatus(s, r)} />}
        {mode === "edit" && <EditDetails a={a} busy={busy} onBack={() => setMode("view")}
          onSubmit={(reason, internalNotes) => act(() => api(`/api/appointments/${a.id}`, "PATCH", { version: a.version, reason, internalNotes }))} />}
        {mode === "reschedule" && <Reschedule a={a} doctors={doctors.filter((d) => d.canBook)} busy={busy} onBack={() => setMode("view")}
          onSubmit={(body) => act(() => api(`/api/appointments/${a.id}/reschedule`, "POST", { version: a.version, ...body }), true)} />}

        <details className="text-sm">
          <summary className="cursor-pointer text-ink-soft">History ({a.history.length})</summary>
          <ol className="mt-2 grid gap-2 border-l border-line pl-3">
            {a.history.map((h) => (
              <li key={h.id}>
                <span className="font-semibold">{EVENT[h.action] ?? h.action}</span>
                {h.to && h.action.startsWith("status") && <> to {STATUS_LABEL[h.to as Status]}</>}
                {typeof h.changes.reason === "string" && <> — {h.changes.reason}</>}
                <span className="block text-muted">{h.actor}, {new Date(h.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</span>
              </li>
            ))}
          </ol>
        </details>
      </div>
    </div>
  );
}

function ReasonForm({ label, button, danger, busy, onBack, onSubmit }: {
  label: string; button: string; danger?: boolean; busy: boolean; onBack: () => void; onSubmit: (r: string) => void;
}) {
  const [r, setR] = useState("");
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); onSubmit(r); }}>
      <div className="field"><label htmlFor="why">{label}</label>
        <input id="why" className="input" value={r} onChange={(e) => setR(e.target.value)} required minLength={3} maxLength={500} autoFocus /></div>
      <div className="flex gap-2">
        <button className={`btn ${danger ? "btn-danger" : "btn-primary"}`} disabled={busy || r.trim().length < 3}>{button}</button>
        <button type="button" className="btn btn-quiet" onClick={onBack}>Back</button>
      </div>
    </form>
  );
}

function Correct({ a, busy, onBack, onSubmit }: { a: Appointment; busy: boolean; onBack: () => void; onSubmit: (s: Status, r: string) => void }) {
  const options = (["scheduled", "confirmed", "checked_in", "completed", "no_show"] as Status[]).filter((s) => s !== a.status);
  const [s, setS] = useState<Status>(options[0]);
  const [r, setR] = useState("");
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); onSubmit(s, r); }}>
      <p className="text-sm text-ink-soft">Use this to fix a status set by mistake. The change and your reason are recorded.</p>
      <div className="field"><label htmlFor="cs">Correct status</label>
        <select id="cs" className="input" value={s} onChange={(e) => setS(e.target.value as Status)}>
          {options.map((o) => <option key={o} value={o}>{STATUS_LABEL[o]}</option>)}</select></div>
      <div className="field"><label htmlFor="cr">Reason</label>
        <input id="cr" className="input" value={r} onChange={(e) => setR(e.target.value)} required minLength={3} /></div>
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={busy || r.trim().length < 3}>Save correction</button>
        <button type="button" className="btn btn-quiet" onClick={onBack}>Back</button>
      </div>
    </form>
  );
}

function EditDetails({ a, busy, onBack, onSubmit }: { a: Appointment; busy: boolean; onBack: () => void; onSubmit: (reason: string, notes: string) => void }) {
  const [reason, setReason] = useState(a.reason ?? "");
  const [notes, setNotes] = useState(a.internalNotes ?? "");
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); onSubmit(reason, notes); }}>
      <div className="field"><label htmlFor="er">Reason for visit</label>
        <input id="er" className="input" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></div>
      <div className="field"><label htmlFor="en">Scheduling notes</label>
        <textarea id="en" rows={3} className="input" value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} /></div>
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={busy}>Save details</button>
        <button type="button" className="btn btn-quiet" onClick={onBack}>Back</button>
      </div>
    </form>
  );
}

function Reschedule({ a, doctors, busy, onBack, onSubmit }: {
  a: Appointment; doctors: Doctor[]; busy: boolean; onBack: () => void;
  onSubmit: (b: { date: string; startTime: string; doctorId: string; acknowledgeOutsideHours?: boolean }) => Promise<void> | void;
}) {
  const [doctorId, setDoctorId] = useState(a.doctorId);
  const [date, setDate] = useState(a.date);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [time, setTime] = useState<string | null>(null);
  useEffect(() => {
    setSlots(null); setTime(null);
    api<{ slots: Slot[] }>(`/api/doctors/${doctorId}/slots?date=${date}&minutes=${a.minutes}`).then((r) => setSlots(r.slots)).catch(() => setSlots([]));
  }, [doctorId, date, a.minutes]);
  return (
    <div className="grid gap-3">
      <p className="text-sm text-ink-soft">The current booking is kept in the history and marked Rescheduled.</p>
      <div className="grid grid-cols-2 gap-3">
        <div className="field"><label htmlFor="rd">Doctor</label>
          <select id="rd" className="input" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
            {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
        <div className="field"><label htmlFor="rdate">Date</label>
          <input id="rdate" type="date" className="input" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></div>
      </div>
      <fieldset>
        <legend className="mb-1 text-[0.9rem] font-semibold">Open times ({a.minutes} min)</legend>
        {!slots ? <p className="text-sm text-muted">Finding open times…</p> : slots.length === 0 ? <p className="text-sm text-ink-soft">No open times this day.</p> : (
          <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
            {slots.map((s) => (
              <button key={s.startsAt} type="button" aria-pressed={time === s.time}
                className={`btn px-2 py-1 text-sm ${time === s.time ? "btn-primary" : "btn-quiet"}`} onClick={() => setTime(s.time)}>{clock(s.time)}</button>
            ))}
          </div>
        )}
      </fieldset>
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={busy || !time} onClick={() => time && onSubmit({ date, startTime: time, doctorId })}>
          {time ? `Move to ${clock(time)}` : "Pick a time"}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onBack}>Back</button>
      </div>
    </div>
  );
}
