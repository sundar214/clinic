import Link from "next/link";
import { Figures, PageHeader } from "@/components/app-shell";
import { requirePage } from "@/server/page";
import { clinicSummary } from "@/server/clinic";
import { myAssignedDoctors, mySchedulers } from "@/server/staff";
import { can } from "@/lib/permissions";
import { dayCounts } from "@/server/appointments";
import { todayIn } from "@/lib/dates";

export const metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const s = await requirePage();
  const a = s.ctx.actors;
  const greeting = `Hello, ${s.user.firstName}`;
  const today = s.clinic ? todayIn(s.clinic.timeZone) : "";
  const counts = can(a, "calendar.view") ? await dayCounts(s.ctx, today) : null;
  const apptFigures = counts ? [
    { label: "Today's appointments", value: counts.today },
    { label: "Upcoming", value: counts.upcoming },
    { label: "Awaiting confirmation", value: counts.toConfirm, tone: counts.toConfirm ? ("wait" as const) : undefined },
  ] : [];

  if (can(a, "staff.view")) {
    const sum = await clinicSummary(s.ctx);
    const steps = [
      { done: true, label: "Register clinic", href: null },
      { done: sum.doctors > 0, label: "Add your first doctor", href: "/app/employees/new?category=doctor" },
      { done: sum.hoursSet, label: "Set each doctor's working hours", href: "/app/availability" },
      { done: sum.schedulers > 0, label: "Add a scheduler and choose their doctors", href: "/app/employees/new?category=scheduler" },
      { done: s.user.mfaEnabled, label: "Turn on two-step verification for your account", href: "/app/profile#security" },
    ];
    const setupDone = steps.every((x) => x.done);
    return (
      <>
        <PageHeader title={greeting} intro={s.clinic?.name}
          actions={<>
            <Link href="/app/employees/new?category=doctor" className="btn btn-primary">Add doctor</Link>
            <Link href="/app/employees/new?category=scheduler" className="btn btn-quiet">Add scheduler</Link>
          </>} />
        <Figures items={[
          ...apptFigures,
          { label: "Doctors", value: sum.doctors },
          { label: "Schedulers", value: sum.schedulers },
          { label: "Invites not yet accepted", value: sum.pendingInvites, tone: sum.pendingInvites ? "wait" : undefined },
        ]} />
        {sum.unassignedSchedulers > 0 && (
          <p className="mt-4 rounded-md border border-wait/30 bg-wait-bg px-3 py-2 text-sm text-wait">
            {sum.unassignedSchedulers === 1 ? "1 scheduler has" : `${sum.unassignedSchedulers} schedulers have`} no doctors assigned and can&rsquo;t book anything.{" "}
            <Link href="/app/employees?role=scheduler" className="font-semibold underline">Review schedulers</Link>
          </p>
        )}
        {!setupDone && (
          <section className="mt-8 max-w-xl">
            <h2>Set up your clinic</h2>
            <ol className="mt-4 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white shadow-[0_1px_3px_rgb(0,0,0,0.07)]">
              {steps.map((st, i) => (
                <li key={st.label} className="flex items-center gap-3 px-5 py-3.5">
                  <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ${st.done ? "bg-ok text-white" : "border-2 border-line text-muted"}`}>
                    {st.done ? "✓" : i + 1}
                  </span>
                  {st.done || !st.href
                    ? <span className={st.done ? "text-muted line-through" : ""}>{st.label}</span>
                    : <Link href={st.href} className="link">{st.label}</Link>}
                  <span className="sr-only">{st.done ? "(done)" : "(to do)"}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
        <p className="mt-8"><Link href="/app/schedule" className="btn btn-quiet">Open today&rsquo;s schedule</Link></p>
      </>
    );
  }

  if (a.includes("scheduler")) {
    const docs = await myAssignedDoctors(s.ctx);
    return (
      <>
        <PageHeader title={greeting} intro="You book appointments for these doctors."
          actions={<Link href="/app/schedule" className="btn btn-primary">Open schedule</Link>} />
        {counts && <div className="mb-6"><Figures items={apptFigures} /></div>}
        {docs.length === 0
          ? <p className="text-ink-soft">No doctors are assigned to you yet. Ask your clinic administrator to assign you.</p>
          : <ul className="divide-y divide-line rounded-lg border border-line bg-white">
              {docs.map((d) => (
                <li key={d.id} className="flex justify-between px-4 py-3">
                  <span className="font-semibold">{d.name}</span><span className="text-muted">{d.specialty}</span>
                </li>
              ))}
            </ul>}
      </>
    );
  }

  if (a.includes("doctor")) {
    const sch = await mySchedulers(s.ctx);
    return (
      <>
        <PageHeader title={greeting} actions={<Link href="/app/schedule" className="btn btn-primary">Open my schedule</Link>} />
        {counts && <div className="mb-8"><Figures items={apptFigures} /></div>}
        <h2>Who books for you</h2>
        {sch.length === 0
          ? <p className="mt-2 text-ink-soft">No schedulers are assigned to you yet.</p>
          : <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-white">
              {sch.map((x) => (
                <li key={x.id} className="flex justify-between px-4 py-3">
                  <span className="font-semibold">{x.name}</span><span className="text-muted">{x.job_title}</span>
                </li>
              ))}
            </ul>}
      </>
    );
  }

  return (
    <PageHeader title={greeting}
      intro="Your account is active. Your clinic administrator decides which parts of ClinicFlow you can use." />
  );
}
