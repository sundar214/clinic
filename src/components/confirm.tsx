"use client";
import { useRef, type ReactNode } from "react";

/** A button that asks before doing something hard to undo. */
export function ConfirmButton({ label, title, body, confirmLabel, onConfirm, tone = "danger", disabled }: {
  label: string; title: string; body: ReactNode; confirmLabel: string; onConfirm: () => void;
  tone?: "danger" | "quiet"; disabled?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={`btn ${tone === "danger" ? "btn-danger" : "btn-quiet"}`} disabled={disabled}
        onClick={() => ref.current?.showModal()}>{label}</button>
      <dialog ref={ref} className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-line p-0 backdrop:bg-ink/40">
        <form method="dialog" className="grid gap-4 p-5">
          <h2>{title}</h2>
          <div className="text-ink-soft">{body}</div>
          <div className="flex justify-end gap-2">
            <button className="btn btn-quiet" value="cancel" autoFocus>Cancel</button>
            <button className={`btn ${tone === "danger" ? "btn-danger" : "btn-primary"}`} value="ok"
              onClick={() => { ref.current?.close(); onConfirm(); }}>{confirmLabel}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
