"use client";
import { useEffect, useState } from "react";
import { api, Field, FormError, formValues, useSubmit, type ApiError } from "./form";
import type { PatientSummary } from "@/server/patients";

/** Find a returning patient, or add a new one (with a duplicate check). */
export function PatientPicker({ value, onChange }: { value: PatientSummary | null; onChange: (p: PatientSummary | null) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PatientSummary[] | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (q.trim().length < 2) { setResults(null); return; }
    const t = setTimeout(() => {
      api<PatientSummary[]>(`/api/patients?q=${encodeURIComponent(q)}`).then(setResults).catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border border-line bg-white px-3 py-2">
        <span>
          <span className="font-semibold">{value.lastName}, {value.firstName}</span>
          <span className="block text-sm text-muted">{describe(value)}</span>
        </span>
        <button type="button" className="link text-sm" onClick={() => onChange(null)}>Change</button>
      </div>
    );
  }
  if (adding) return <NewPatient initial={q} onCreated={(p) => { onChange(p); setAdding(false); }} onCancel={() => setAdding(false)} />;

  return (
    <div className="grid gap-2">
      <input className="input" placeholder="Name, phone or birth date (YYYY-MM-DD)" value={q} autoFocus
        aria-label="Find patient" onChange={(e) => setQ(e.target.value)} />
      {results && (
        <ul className="max-h-60 divide-y divide-line overflow-y-auto rounded-md border border-line bg-white" aria-label="Matching patients">
          {results.map((p) => (
            <li key={p.id}>
              <button type="button" className="w-full px-3 py-2 text-left hover:bg-mist" onClick={() => onChange(p)}>
                <span className="font-semibold">{p.lastName}, {p.firstName}</span>
                <span className="block text-sm text-muted">{describe(p)}</span>
              </button>
            </li>
          ))}
          {results.length === 0 && <li className="px-3 py-2 text-sm text-ink-soft">No matches.</li>}
        </ul>
      )}
      <button type="button" className="link justify-self-start text-sm" onClick={() => setAdding(true)}>Add a new patient</button>
    </div>
  );
}

function describe(p: PatientSummary) {
  const bits = [];
  if (p.dateOfBirth) bits.push(`born ${p.dateOfBirth}`);
  bits.push(p.phone ?? `phone ending ${p.phoneLast4}`);
  return bits.join(" · ");
}

function NewPatient({ initial, onCreated, onCancel }: { initial: string; onCreated: (p: PatientSummary) => void; onCancel: () => void }) {
  const { busy, error, run, setError } = useSubmit();
  const [dups, setDups] = useState<PatientSummary[] | null>(null);
  const [values, setValues] = useState<Record<string, string> | null>(null);
  const words = /\d/.test(initial) ? [] : initial.trim().split(/\s+/);

  async function save(v: Record<string, string>, confirmDuplicate = false) {
    setValues(v);
    await run(async () => {
      try {
        onCreated(await api<PatientSummary>("/api/patients", "POST", { ...v, confirmDuplicate }));
      } catch (e) {
        const err = e as ApiError & { details?: { matches: PatientSummary[] } };
        if (err.code === "possible_duplicate") { setDups(err.details?.matches ?? []); setError(null); return; }
        throw e;
      }
    });
  }

  if (dups && values) {
    return (
      <div className="grid gap-3 rounded-md border border-wait/30 bg-wait-bg p-3 text-sm">
        <p className="text-wait">This looks like someone already on file. Use the existing record?</p>
        <ul className="divide-y divide-line rounded-md border border-line bg-white">
          {dups.map((p) => (
            <li key={p.id}><button type="button" className="w-full px-3 py-2 text-left hover:bg-mist" onClick={() => onCreated(p)}>
              <span className="font-semibold">{p.lastName}, {p.firstName}</span><span className="block text-muted">{describe(p)}</span>
            </button></li>
          ))}
        </ul>
        <button type="button" className="btn btn-quiet justify-self-start" disabled={busy} onClick={() => save(values, true)}>No, this is a different person</button>
      </div>
    );
  }

  return (
    <form className="grid gap-3 rounded-md border border-line bg-mist p-3" noValidate
      onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); save(formValues(e.currentTarget)); }}>
      <FormError error={error} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="firstName" label="First name" required error={error} defaultValue={words[0] ?? ""} />
        <Field name="lastName" label="Last name" required error={error} defaultValue={words.slice(1).join(" ")} />
      </div>
      <Field name="phone" label="Phone" type="tel" required error={error} defaultValue={/\d/.test(initial) ? initial : ""} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="dateOfBirth" label="Date of birth" type="date" error={error} hint="Helps tell patients with the same name apart." />
        <Field name="email" label="Email" type="email" error={error} />
      </div>
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Add patient"}</button>
        <button type="button" className="btn btn-quiet" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
