import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { StatusBadge, roleLabel } from "@/components/badges";
import { Notice } from "@/components/form";
import { requirePage } from "@/server/page";
import { clinicDoctors, employeeActivity, getEmployee } from "@/server/staff";
import { AppError } from "@/server/errors";
import { can } from "@/lib/permissions";
import { describeAction } from "@/lib/actions";
import { EmployeeActions, EditEmployee, AssignDoctors, DoctorRole } from "./employee-client";

export const metadata = { title: "Employee" };


export default async function EmployeePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ invited?: string }>;
}) {
  const s = await requirePage("staff.view");
  const { id } = await params;
  const { invited } = await searchParams;
  let e;
  try { e = await getEmployee(s.ctx, id); } catch (err) {
    if (err instanceof AppError && err.status === 404) notFound();
    throw err;
  }
  const canManage = can(s.ctx.actors, "staff.manage");
  const doctors = e.roles.includes("scheduler") && can(s.ctx.actors, "staff.assign")
    ? (await clinicDoctors(s.ctx)).map((d) => ({ id: d.id, name: `${d.firstName} ${d.lastName}`, specialty: d.specialty }))
    : [];
  const activity = can(s.ctx.actors, "clinic.audit.view") ? await employeeActivity(s.ctx, id, 25) : [];
  const isSelf = e.userId === s.ctx.userId;

  return (
    <>
      <p className="mb-2 text-sm"><Link href="/app/employees" className="link">Employees</Link></p>
      <PageHeader title={`${e.firstName} ${e.lastName}`}
        intro={<>{e.roles.map(roleLabel).join(", ")}{e.jobTitle ? ` · ${e.jobTitle}` : ""} <span className="ml-1 align-middle"><StatusBadge status={e.status} /></span></>}
        actions={canManage ? <EmployeeActions employee={e} isSelf={isSelf} /> : null} />
      {invited && <div className="mb-6"><Notice>Invitation sent to {e.email}.</Notice></div>}

      <div className="grid gap-10 lg:grid-cols-[1fr_20rem]">
        <div className="grid gap-10">
          <section>
            <h2>Details</h2>
            {canManage ? <EditEmployee employee={e} /> : (
              <dl className="mt-3 grid gap-2 text-sm">
                <div><dt className="text-muted">Email</dt><dd>{e.email}</dd></div>
                <div><dt className="text-muted">Phone</dt><dd>{e.phone}</dd></div>
              </dl>
            )}
          </section>
          {e.roles.includes("scheduler") && can(s.ctx.actors, "staff.assign") && (
            <section>
              <h2>Doctors they book for</h2>
              <p className="mt-1 text-sm text-ink-soft">This scheduler can only see and book appointments for the doctors ticked here.</p>
              <AssignDoctors employeeId={e.id} doctors={doctors} selected={e.assignedDoctors.map((d) => d.id)} />
            </section>
          )}
          {e.roles.includes("doctor") && (
            <section>
              <h2>Schedulers who book for them</h2>
              {e.assignedSchedulers.length
                ? <ul className="mt-2 list-inside list-disc">{e.assignedSchedulers.map((x) => <li key={x.id}><Link className="link" href={`/app/employees/${x.id}`}>{x.name}</Link></li>)}</ul>
                : <p className="mt-2 text-sm text-ink-soft">None yet. Assign schedulers from each scheduler&rsquo;s page.</p>}
            </section>
          )}
          {canManage && e.roles.includes("clinic_admin") && !e.roles.includes("doctor") && (
            <section>
              <h2>Also sees patients?</h2>
              <p className="mt-1 text-sm text-ink-soft">In a solo or small practice the administrator is often a doctor too. Adding the doctor role gives {isSelf ? "you" : "them"} a calendar of {isSelf ? "your" : "their"} own.</p>
              <DoctorRole employeeId={e.id} />
            </section>
          )}
        </div>
        <aside>
          <h2>Recent activity</h2>
          {activity.length === 0 ? <p className="mt-2 text-sm text-ink-soft">Nothing yet.</p> : (
            <ol className="mt-3 grid gap-3 border-l border-line pl-4 text-sm">
              {activity.map((a) => (
                <li key={a.id}>
                  <p>{describeAction(a.action)}</p>
                  <time className="text-muted" dateTime={a.at}>{new Date(a.at).toLocaleString("en-US", { timeZone: s.clinic?.timeZone, dateStyle: "medium", timeStyle: "short" })}</time>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-6 text-sm text-muted">Added {new Date(e.dateAdded).toLocaleDateString("en-US", { timeZone: s.clinic?.timeZone, dateStyle: "medium" })}</p>
        </aside>
      </div>
    </>
  );
}
