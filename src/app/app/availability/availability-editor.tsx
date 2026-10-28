"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ConfirmButton } from "@/components/confirm";
import { api, FormError, Notice, useSubmit } from "@/components/form";
import { clock, WEEKDAYS } from "@/lib/dates";
import type { Block, Shift } from "@/server/availability";

const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Monday first

export function AvailabilityEditor({ doctors, doctorId, hours, blocks, today, timeZone }: {
  doctors: { id: string; name: string }[]; doctorId: string; hours: Shift[]; blocks: Block[]; today: string; timeZone: string;
}) {
  const router = useRouter();
  return (
    <div className="grid gap-12">
      {doctors.length > 1 && (
        <div className="field max-w-xs">
          <label htmlFor="doc">Doctor</label>
          <select id="doc" className="input" value={doctorId} onChange={(e) => router.push(`/app/availability?doctor=${e.target.value}`)}>
            {doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
      )}
      <WeeklyHours doctorId={doctorId} initial={hours} timeZone={timeZone} />
      <TimeOff doctorId={doctorId} blocks={blocks} today={today} />
    </div>
  );
}

function WeeklyHours({ doctorId, initial, timeZone }: { doctorId: string; initial: Shift[]; timeZone: string }) {
  const router = useRouter();
  const [rows, setRows] = useState<Shift[]>(initial);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useSubmit();
  const update = (i: number, patch: Partial<Shift>) => { setSaved(false); setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r))); };
  const add = (weekday: number) => {
    setSaved(false);
    const last = rows.filter((r) => r.weekday === weekday).at(-1);
    setRows([...rows, last ? { weekday, start: last.end < "13:00" ? "13:00" : last.end, end: "17:00" } : { weekday, start: "09:00", end: "17:00" }]);
  };
  const copyWeekdays = () => {
    const mon = rows.filter((r) => r.weekday === 1);
    setSaved(false);
    setRows([...rows.filter((r) => ![2, 3, 4, 5].includes(r.weekday)), ...[2, 3, 4, 5].flatMap((d) => mon.map((r) => ({ ...r, weekday: d })))]);
  };
  return (
    <section>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2>Weekly hours</h2>
        <span className="text-sm text-muted">Times are in {timeZone.replaceAll("_", " ")}</span>
      </div>
      <p className="mt-1 text-sm text-ink-soft">Add a second shift on a day to leave a lunch break.</p>
      <div className="mt-3 divide-y divide-line rounded-lg border border-line bg-white">
        {ORDER.map((d) => {
          const shifts = rows.map((r, i) => ({ r, i })).filter((x) => x.r.weekday === d);
          return (
            <div key={d} className="grid gap-2 px-4 py-3 sm:grid-cols-[8rem_1fr]">
              <span className="pt-2 font-semibold">{WEEKDAYS[d]}</span>
              <div className="grid gap-2">
                {shifts.length === 0 && <span className="pt-2 text-sm text-muted">Not working</span>}
                {shifts.map(({ r, i }) => (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <input type="time" aria-label={`${WEEKDAYS[d]} start`} className="input w-32" value={r.start} onChange={(e) => update(i, { start: e.target.value })} />
                    <span className="text-muted">to</span>
                    <input type="time" aria-label={`${WEEKDAYS[d]} end`} className="input w-32" value={r.end} onChange={(e) => update(i, { end: e.target.value })} />
                    <button type="button" className="link text-sm" onClick={() => { setSaved(false); setRows(rows.filter((_, j) => j !== i)); }}>Remove</button>
                  </div>
                ))}
                <button type="button" className="link justify-self-start text-sm" onClick={() => add(d)}>{shifts.length ? "Add another shift" : "Add hours"}</button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-3"><FormError error={error} /></div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className="btn btn-primary" disabled={busy} onClick={() => run(async () => {
          await api(`/api/doctors/${doctorId}/hours`, "PUT", { hours: rows });
          setSaved(true); router.refresh();
        })}>{busy ? "Saving…" : "Save weekly hours"}</button>
        <button type="button" className="btn btn-quiet" onClick={copyWeekdays}>Copy Monday to Tue–Fri</button>
        {saved && <span role="status" className="text-sm text-ok">Hours saved</span>}
      </div>
    </section>
  );
}

function TimeOff({ doctorId, blocks, today }: { doctorId: string; blocks: Block[]; today: string }) {
  const router = useRouter();
  const { busy, error, run } = useSubmit();
  const [kind, setKind] = useState<"leave" | "block">("leave");
  const [msg, setMsg] = useState<string | null>(null);
  const fmt = (local: string) => {
    const [d, t] = local.split("T");
    return `${new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" })}, ${clock(t)}`;
  };
  return (
    <section>
      <h2>Leave and blocked time</h2>
      <p className="mt-1 text-sm text-ink-soft">Nobody can book into these times without confirming. Existing bookings are not cancelled for you.</p>
      {blocks.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-white">
          {blocks.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span>
                <span className="font-semibold">{b.kind === "leave" ? "Leave" : "Blocked"}</span>: {fmt(b.startLocal)} – {fmt(b.endLocal)}
                {b.note && <span className="block text-sm text-muted">{b.note}</span>}
              </span>
              <ConfirmButton label="Remove" tone="quiet" title="Remove this time off?" confirmLabel="Remove"
                body="Those times become bookable again." onConfirm={() => run(async () => {
                  await api(`/api/doctors/${doctorId}/blocks/${b.id}`, "DELETE", {}); router.refresh();
                })} />
            </li>
          ))}
        </ul>
      )}
      <form className="mt-4 grid max-w-2xl gap-3 rounded-lg border border-line bg-white p-4" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const allDay = kind === "leave";
        const sd = String(f.get("startDate")), ed = String(f.get("endDate") || sd);
        const body = {
          kind, note: String(f.get("note") ?? ""),
          startsAt: `${sd}T${allDay ? "00:00" : f.get("startTime")}`,
          endsAt: allDay ? `${ed}T23:59` : `${sd}T${f.get("endTime")}`,
        };
        const form = e.currentTarget;
        run(async () => {
          const r = await api<{ overlappingAppointments: number }>(`/api/doctors/${doctorId}/blocks`, "POST", body);
          setMsg(r.overlappingAppointments
            ? `Saved. ${r.overlappingAppointments} existing ${r.overlappingAppointments === 1 ? "appointment falls" : "appointments fall"} in this time; reschedule them from the Schedule.`
            : "Saved.");
          form.reset(); router.refresh();
        });
      }}>
        <fieldset className="flex gap-4">
          <legend className="mb-1 font-semibold">Add</legend>
          <label className="flex items-center gap-2"><input type="radio" name="kind" checked={kind === "leave"} onChange={() => setKind("leave")} className="accent-action" />Leave (whole days)</label>
          <label className="flex items-center gap-2"><input type="radio" name="kind" checked={kind === "block"} onChange={() => setKind("block")} className="accent-action" />Block part of a day</label>
        </fieldset>
        <FormError error={error} />
        {msg && <Notice tone={msg.startsWith("Saved. ") ? "wait" : "ok"}>{msg}</Notice>}
        {kind === "leave" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="field"><label htmlFor="sd">First day</label><input id="sd" name="startDate" type="date" min={today} required className="input" /></div>
            <div className="field"><label htmlFor="ed">Last day</label><input id="ed" name="endDate" type="date" min={today} className="input" /></div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="field"><label htmlFor="bd">Date</label><input id="bd" name="startDate" type="date" min={today} required className="input" /></div>
            <div className="field"><label htmlFor="st">From</label><input id="st" name="startTime" type="time" required className="input" /></div>
            <div className="field"><label htmlFor="et">To</label><input id="et" name="endTime" type="time" required className="input" /></div>
          </div>
        )}
        <div className="field"><label htmlFor="note">Note <span className="font-normal text-muted">(optional)</span></label>
          <input id="note" name="note" maxLength={200} className="input" placeholder="e.g. Conference, hospital rounds" /></div>
        <div><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : kind === "leave" ? "Add leave" : "Block time"}</button></div>
      </form>
    </section>
  );
}
