"use client";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, type ApiError } from "@/components/form";
import { ApptBadge } from "@/components/badges";
import { addDays, clock, longDate } from "@/lib/dates";
import type { Appointment, bookableDoctors } from "@/server/appointments";
import type { AppointmentType, Slot } from "@/server/availability";
import { BookPanel } from "./book-panel";
import { ApptPanel } from "./appt-panel";

export type Doctor = Awaited<ReturnType<typeof bookableDoctors>>[number];
type Day = { appointments: Appointment[]; slots: Slot[]; holiday: string | null };
type Panel = { kind: "book"; time: string | null } | { kind: "appt"; id: string } | null;

export function ScheduleBoard(props: {
  doctors: Doctor[]; types: AppointmentType[]; timeZone: string; today: string;
  initialDate: string; initialDoctorId: string; initialAppt: string | null; isAdmin: boolean;
}) {
  const router = useRouter();
  const path = usePathname();
  const [date, setDate] = useState(props.initialDate);
  const [doctorId, setDoctorId] = useState(props.initialDoctorId);
  const [day, setDay] = useState<Day | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [panel, setPanel] = useState<Panel>(props.initialAppt ? { kind: "appt", id: props.initialAppt } : null);
  const [showClosed, setShowClosed] = useState(false);
  const doctor = props.doctors.find((d) => d.id === doctorId)!;

  const load = useCallback(async () => {
    setError(null);
    try {
      const [appointments, slots] = await Promise.all([
        api<Appointment[]>(`/api/appointments?from=${date}&to=${date}&doctorId=${doctorId}`),
        api<{ slots: Slot[]; holiday: string | null }>(`/api/doctors/${doctorId}/slots?date=${date}`),
      ]);
      setDay({ appointments, slots: slots.slots, holiday: slots.holiday });
    } catch (e) {
      setError(e as ApiError);
    }
  }, [date, doctorId]);

  useEffect(() => { setDay(null); load(); }, [load]);
  useEffect(() => {
    const q = new URLSearchParams({ date, doctor: doctorId });
    if (panel?.kind === "appt") q.set("appt", panel.id);
    router.replace(`${path}?${q}`, { scroll: false });
  }, [date, doctorId, panel, path, router]);

  const rows = useMemo(() => {
    if (!day) return [];
    const appts = day.appointments.filter((a) => showClosed || !["cancelled", "rescheduled"].includes(a.status));
    const items: ({ t: string; kind: "appt"; a: Appointment } | { t: string; kind: "slot"; s: Slot })[] = [
      ...appts.map((a) => ({ t: a.startTime, kind: "appt" as const, a })),
      ...day.slots.map((s) => ({ t: s.time, kind: "slot" as const, s })),
    ];
    return items.sort((x, y) => x.t.localeCompare(y.t) || (x.kind === "appt" ? -1 : 1));
  }, [day, showClosed]);

  const closedCount = day?.appointments.filter((a) => ["cancelled", "rescheduled"].includes(a.status)).length ?? 0;
  const active = day?.appointments.filter((a) => !["cancelled", "rescheduled"].includes(a.status)).length ?? 0;

  const afterChange = (openId?: string) => { load(); if (openId) setPanel({ kind: "appt", id: openId }); };

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1>{longDate(date)}</h1>
          <p className="mt-1 text-ink-soft">
            {doctor.name}{doctor.specialty ? `, ${doctor.specialty}` : ""}
            {day && <> · {active} {active === 1 ? "appointment" : "appointments"} · {day.slots.length} open</>}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="field">
            <label htmlFor="doctor">Doctor</label>
            <select id="doctor" className="input" value={doctorId} onChange={(e) => { setDoctorId(e.target.value); setPanel(null); }}>
              {props.doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
          <div className="flex items-end gap-1">
            <button className="btn btn-quiet px-3" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>‹</button>
            <button className="btn btn-quiet" disabled={date === props.today} onClick={() => setDate(props.today)}>Today</button>
            <button className="btn btn-quiet px-3" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}>›</button>
          </div>
          <div className="field">
            <label htmlFor="date" className="sr-only">Date</label>
            <input id="date" type="date" className="input" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </div>
          {doctor.canBook && <button className="btn btn-primary" onClick={() => setPanel({ kind: "book", time: null })}>Book appointment</button>}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <section aria-label="Day schedule" className="min-w-0">
          {error && <p role="alert" className="rounded-md border border-danger/30 bg-danger-bg px-3 py-2 text-sm text-danger">{error.message}</p>}
          {!day && !error && <p className="text-ink-soft">Loading the day…</p>}
          {day?.holiday && <p className="mb-3 rounded-md border border-wait/30 bg-wait-bg px-3 py-2 text-sm text-wait">Clinic closed: {day.holiday}.</p>}
          {day && rows.length === 0 && (
            <div className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-ink-soft">
              <p>Nothing booked and no open times on this day.</p>
              <p className="mt-1 text-sm">The doctor may not work this day, or the day is over.{" "}
                {(props.isAdmin || doctor.relation === "doctor") && <a href={`/app/availability?doctor=${doctorId}`} className="link">Check working hours</a>}</p>
            </div>
          )}
          {rows.length > 0 && (
            <ol className="grid gap-1.5">
              {rows.map((r) => r.kind === "appt" ? (
                <li key={r.a.id} className="grid grid-cols-[4.5rem_1fr] gap-3">
                  <span className="pt-2.5 text-right text-sm text-muted">{clock(r.t)}</span>
                  <button onClick={() => setPanel({ kind: "appt", id: r.a.id })}
                    aria-current={panel?.kind === "appt" && panel.id === r.a.id ? "true" : undefined}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-left hover:border-action aria-[current=true]:ring-2 aria-[current=true]:ring-action/40 ${["cancelled", "rescheduled", "no_show"].includes(r.a.status) ? "border-line bg-mist" : "border-line bg-white"}`}
                    style={{ minHeight: `${Math.max(2.6, (r.a.minutes / 15) * 1.3)}rem`, borderLeft: `4px solid ${r.a.color ?? "var(--color-ink)"}` }}>
                    <span>
                      <span className={`font-semibold ${["cancelled", "rescheduled"].includes(r.a.status) ? "text-muted line-through" : ""}`}>{r.a.patient.lastName}, {r.a.patient.firstName}</span>
                      <span className="block text-sm text-muted">{clock(r.a.startTime)}–{clock(r.a.endTime)}{r.a.typeName ? ` · ${r.a.typeName}` : ""}{r.a.reason ? ` · ${r.a.reason}` : ""}</span>
                    </span>
                    <span className="flex items-center gap-2">{r.a.overrideReason && <span className="text-xs text-wait">Double-booked</span>}<ApptBadge status={r.a.status} /></span>
                  </button>
                </li>
              ) : (
                <li key={`s-${r.s.startsAt}`} className="grid grid-cols-[4.5rem_1fr] gap-3">
                  <span className="pt-1.5 text-right text-sm text-muted">{clock(r.t)}</span>
                  {doctor.canBook ? (
                    <button onClick={() => setPanel({ kind: "book", time: r.s.time })}
                      className="rounded-md border border-dashed border-action/50 px-3 py-1.5 text-left text-sm font-semibold text-action hover:bg-action/5">
                      Open <span className="font-normal">— book {clock(r.s.time)}</span>
                    </button>
                  ) : <span className="rounded-md border border-dashed border-line px-3 py-1.5 text-sm text-muted">Open</span>}
                </li>
              ))}
            </ol>
          )}
          {closedCount > 0 && (
            <button className="link mt-3 text-sm" onClick={() => setShowClosed(!showClosed)}>
              {showClosed ? "Hide" : "Show"} {closedCount} cancelled or moved
            </button>
          )}
        </section>

        <aside className={panel
          ? "fixed inset-x-0 bottom-0 z-30 max-h-[88vh] overflow-y-auto rounded-t-xl shadow-[0_-8px_24px_rgb(15_61_68/0.18)] lg:z-auto lg:max-h-none lg:overflow-visible lg:rounded-none lg:shadow-none lg:sticky lg:top-6 lg:self-start"
          : "hidden lg:sticky lg:top-6 lg:block lg:self-start"}>
          {panel?.kind === "book" && (
            <BookPanel key={`${doctorId}-${date}-${panel.time}`} doctor={doctor} types={props.types} date={date}
              time={panel.time} openSlots={day?.slots ?? []} onClose={() => setPanel(null)}
              onBooked={(id) => afterChange(id)} />
          )}
          {panel?.kind === "appt" && (
            <ApptPanel key={panel.id} id={panel.id} doctors={props.doctors} isAdmin={props.isAdmin}
              onClose={() => setPanel(null)} onChanged={(openId) => afterChange(openId)} />
          )}
          {!panel && (
            <div className="rounded-lg border border-line bg-white p-4 text-sm text-ink-soft">
              {doctor.canBook ? "Pick an open time to book it, or an appointment to see its details." : "Pick an appointment to see its details."}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
