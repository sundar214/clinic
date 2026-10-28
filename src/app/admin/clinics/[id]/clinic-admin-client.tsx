"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { api, FormError, Notice, useSubmit } from "@/components/form";

export function ClinicStatus({ id, name, status }: { id: string; name: string; status: string }) {
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  const ref = useRef<HTMLDialogElement>(null);
  const [target, setTarget] = useState<"suspended" | "inactive">("suspended");
  if (status === "pending") return <p className="text-sm text-muted">Waiting for the clinic to confirm its email.</p>;
  if (status !== "active") {
    return (
      <div className="grid justify-items-end gap-2">
        <button className="btn btn-primary" disabled={busy} onClick={() => run(async () => {
          await api(`/api/admin/clinics/${id}/status`, "POST", { status: "active" }); router.refresh();
        })}>Reactivate clinic</button>
        <FormError error={error} />
      </div>
    );
  }
  return (
    <>
      <div className="flex gap-2">
        <button className="btn btn-danger" onClick={() => { setTarget("suspended"); ref.current?.showModal(); }}>Suspend</button>
        <button className="btn btn-quiet" onClick={() => { setTarget("inactive"); ref.current?.showModal(); }}>Deactivate</button>
      </div>
      <dialog ref={ref} className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-xl border border-line p-0 backdrop:bg-ink/40">
        <form className="grid gap-4 p-5" onSubmit={(e) => {
          e.preventDefault();
          const reason = String(new FormData(e.currentTarget).get("reason") ?? "");
          run(async () => {
            await api(`/api/admin/clinics/${id}/status`, "POST", { status: target, reason });
            ref.current?.close(); router.refresh();
          });
        }}>
          <h2>{target === "suspended" ? "Suspend" : "Deactivate"} {name}?</h2>
          <p className="text-ink-soft">Everyone at this clinic is signed out now and can&rsquo;t sign in until you reactivate it. Their data is kept.</p>
          <div className="field">
            <label htmlFor="reason">Reason</label>
            <textarea id="reason" name="reason" required minLength={3} rows={3} className="input" />
            <p className="hint">Recorded in the audit log and shown on this page.</p>
          </div>
          <FormError error={error} />
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-quiet" onClick={() => ref.current?.close()}>Cancel</button>
            <button className="btn btn-danger" disabled={busy}>{target === "suspended" ? "Suspend clinic" : "Deactivate clinic"}</button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export function AccessLink({ clinicId, userId }: { clinicId: string; userId: string }) {
  const { busy, error, run } = useSubmit();
  const [sent, setSent] = useState(false);
  if (sent) return <Notice>Link sent</Notice>;
  return (
    <>
      <button className="btn btn-quiet px-3 py-1.5 text-sm" disabled={busy} onClick={() => run(async () => {
        await api(`/api/admin/clinics/${clinicId}/admins/${userId}/access-link`, "POST", {}); setSent(true);
      })}>Send access link</button>
      <FormError error={error} />
    </>
  );
}
