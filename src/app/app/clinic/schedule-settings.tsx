"use client";
import { useRouter } from "next/navigation";
import { api, FormError, useSubmit } from "@/components/form";
import { ConfirmButton } from "@/components/confirm";
import type { AppointmentType } from "@/server/availability";

export function VisitTypes({ types }: { types: AppointmentType[] }) {
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  return (
    <div className="mt-3 grid max-w-xl gap-3">
      {types.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line bg-white">
          {types.map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
              <span className={t.archived ? "text-muted line-through" : ""}>
                <span aria-hidden className="mr-2 inline-block size-3 rounded-full align-middle" style={{ background: t.color }} />
                {t.name} <span className="text-sm text-muted">· {t.defaultMinutes} min</span>
              </span>
              <button className="link text-sm" disabled={busy} onClick={() => run(async () => {
                await api(`/api/appointment-types/${t.id}`, "PATCH", { archived: !t.archived }); router.refresh();
              })}>{t.archived ? "Offer again" : "Stop offering"}</button>
            </li>
          ))}
        </ul>
      )}
      <FormError error={error} />
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget); const form = e.currentTarget;
        run(async () => {
          await api("/api/appointment-types", "POST", { name: f.get("name"), defaultMinutes: Number(f.get("minutes")), color: f.get("color") });
          form.reset(); router.refresh();
        });
      }}>
        <div className="field flex-1"><label htmlFor="tn">New visit type</label><input id="tn" name="name" required maxLength={80} className="input" placeholder="e.g. New patient" /></div>
        <div className="field w-28"><label htmlFor="tm">Minutes</label><input id="tm" name="minutes" type="number" min={5} max={480} defaultValue={30} required className="input" /></div>
        <div className="field"><label htmlFor="tc">Colour</label><input id="tc" name="color" type="color" defaultValue="#0e7c74" className="h-[42px] w-14 rounded border border-line" /></div>
        <button className="btn btn-quiet" disabled={busy}>Add type</button>
      </form>
    </div>
  );
}

export function Holidays({ holidays, today }: { holidays: { id: string; date: string; name: string }[]; today: string }) {
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  return (
    <div className="mt-3 grid max-w-xl gap-3">
      {holidays.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line bg-white">
          {holidays.map((h) => (
            <li key={h.id} className={`flex items-center justify-between gap-2 px-4 py-2.5 ${h.date < today ? "text-muted" : ""}`}>
              <span>{new Date(`${h.date}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "long", day: "numeric", year: "numeric" })} · {h.name}</span>
              <ConfirmButton label="Remove" tone="quiet" title={`Remove ${h.name}?`} confirmLabel="Remove"
                body="The clinic becomes bookable on that day again." onConfirm={() => run(async () => {
                  await api(`/api/holidays/${h.id}`, "DELETE", {}); router.refresh();
                })} />
            </li>
          ))}
        </ul>
      )}
      <FormError error={error} />
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget); const form = e.currentTarget;
        run(async () => { await api("/api/holidays", "POST", { date: f.get("date"), name: f.get("name") }); form.reset(); router.refresh(); });
      }}>
        <div className="field"><label htmlFor="hd">Date</label><input id="hd" name="date" type="date" min={today} required className="input" /></div>
        <div className="field flex-1"><label htmlFor="hn">Name</label><input id="hn" name="name" required maxLength={80} className="input" placeholder="e.g. Thanksgiving" /></div>
        <button className="btn btn-quiet" disabled={busy}>Add holiday</button>
      </form>
    </div>
  );
}
