import Link from "next/link";
import { Figures, PageHeader } from "@/components/app-shell";
import { requirePage } from "@/server/page";
import { clinicSummary } from "@/server/clinic";
import { myAssignedDoctors, mySchedulers } from "@/server/staff";
import { can } from "@/lib/permissions";

export const metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const s = await requirePage();
  const a = s.ctx.actors;
  const greeting = `Hello, ${s.user.firstName}`;

  if (can(a, "staff.view")) {
    const sum = await clinicSummary(s.ctx);
    const steps = [
      { done: true, label: "Register and confirm your email", href: null },
      { done: sum.doctors > 0, label: "Add your first doctor", href: "/app/employees/new?category=doctor" },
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
          { label: "Doctors", value: sum.doctors },
          { label: "Schedulers", value: sum.schedulers },
          { label: "All employees", value: sum.employees },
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
            <ol className="mt-3 divide-y divide-line rounded-lg border border-line bg-white">
              {steps.map((st, i) => (
                <li key={st.label} className="flex items-center gap-3 px-4 py-3">
                  <span aria-hidden className={`grid size-6 place-items-center rounded-full text-xs font-bold ${st.done ? "bg-ok text-white" : "border border-line text-muted"}`}>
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
        <p className="mt-8 text-sm text-muted">Calendars and appointment counts will appear here in the next release.</p>
      </>
    );
  }

  if (a.includes("scheduler")) {
    const docs = await myAssignedDoctors(s.ctx);
    return (
      <>
        <PageHeader title={greeting} intro="You book appointments for these doctors." />
        {docs.length === 0
          ? <p className="text-ink-soft">No doctors are assigned to you yet. Ask your clinic administrator to assign you.</p>
          : <ul className="divide-y divide-line rounded-lg border border-line bg-white">
              {docs.map((d) => (
                <li key={d.id} className="flex justify-between px-4 py-3">
                  <span className="font-semibold">{d.name}</span><span className="text-muted">{d.specialty}</span>
                </li>
              ))}
            </ul>}
        <p className="mt-8 text-sm text-muted">Their calendars and booking will appear here in the next release.</p>
      </>
    );
  }

  if (a.includes("doctor")) {
    const sch = await mySchedulers(s.ctx);
    return (
      <>
        <PageHeader title={greeting} intro="Your appointment calendar will appear here in the next release." />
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
