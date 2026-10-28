"use client";
import { useState, type ReactNode } from "react";

export type ApiError = { code: string; message: string; fields?: Record<string, string> };

export async function api<T = any>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body !== undefined || method !== "GET" ? { "content-type": "application/json" } : undefined,
    body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw (data?.error ?? { code: "server_error", message: "Something went wrong. Please try again." }) as ApiError;
  return data as T;
}

/** Tracks a pending submit and the last error for a form. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(e as ApiError);
      return undefined;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run, setError };
}

export function formValues(form: HTMLFormElement) {
  const out: Record<string, string> = {};
  new FormData(form).forEach((v, k) => { out[k] = String(v); });
  return out;
}

export function Field(props: {
  name: string; label: string; type?: string; required?: boolean; hint?: string; error?: ApiError | null;
  defaultValue?: string; autoComplete?: string; placeholder?: string; children?: ReactNode;
}) {
  const msg = props.error?.fields?.[props.name];
  const id = `f-${props.name}`;
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}{props.required ? "" : <span className="font-normal text-muted"> (optional)</span>}</label>
      {props.children ?? (
        <input id={id} name={props.name} type={props.type ?? "text"} required={props.required}
          defaultValue={props.defaultValue} autoComplete={props.autoComplete} placeholder={props.placeholder}
          className="input" aria-invalid={msg ? true : undefined} aria-describedby={msg ? `${id}-err` : props.hint ? `${id}-hint` : undefined} />
      )}
      {props.hint && !msg && <p id={`${id}-hint`} className="hint">{props.hint}</p>}
      {msg && <p id={`${id}-err`} className="err">{msg}</p>}
    </div>
  );
}

export function FormError({ error }: { error: ApiError | null }) {
  if (!error) return null;
  return (
    <div role="alert" className="rounded-md border border-danger/30 bg-danger-bg px-3 py-2 text-sm text-danger">
      {error.message}
    </div>
  );
}

export function Notice({ children, tone = "ok" }: { children: ReactNode; tone?: "ok" | "wait" }) {
  const cls = tone === "ok" ? "border-ok/30 bg-ok-bg text-ok" : "border-wait/30 bg-wait-bg text-wait";
  return <div role="status" className={`rounded-md border px-3 py-2 text-sm ${cls}`}>{children}</div>;
}
