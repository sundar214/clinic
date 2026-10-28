import Link from "next/link";
import { PageHeader } from "@/components/app-shell";
import { StatusBadge, roleLabel } from "@/components/badges";
import { requirePage } from "@/server/page";
import { listEmployees } from "@/server/staff";

export const metadata = { title: "Employees" };

type SP = { q?: string; role?: string; status?: string };

export default async function Employees({ searchParams }: { searchParams: Promise<SP> }) {
  const s = await requirePage("staff.view");
  const sp = await searchParams;
  const rows = await listEmployees(s.ctx, sp);
  const filtered = !!(sp.q || sp.role || sp.status);
  return (
    <>
      <PageHeader title="Employees" intro="Everyone who can sign in to your clinic. Roles decide what each person can do; job titles don't."
        actions={<Link href="/app/employees/new" className="btn btn-primary">Add employee</Link>} />
      <form className="mb-4 flex flex-wrap items-end gap-3" role="search">
        <div className="field min-w-[14rem] flex-1">
          <label htmlFor="q">Search</label>
          <input id="q" name="q" defaultValue={sp.q} placeholder="Name, email or job title" className="input" />
        </div>
        <div className="field">
          <label htmlFor="role">Role</label>
          <select id="role" name="role" defaultValue={sp.role ?? ""} className="input">
            <option value="">All roles</option>
            <option value="clinic_admin">Clinic Admin</option>
            <option value="doctor">Doctor</option>
            <option value="scheduler">Scheduler</option>
            <option value="other">Staff</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={sp.status ?? ""} className="input">
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="invited">Invite sent</option>
            <option value="deactivated">Deactivated</option>
          </select>
        </div>
        <button className="btn btn-quiet">Filter</button>
        {filtered && <Link href="/app/employees" className="link self-center text-sm">Clear</Link>}
      </form>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-ink-soft">
          {filtered ? "Nobody matches these filters." : <>No employees yet. <Link className="link" href="/app/employees/new">Add your first doctor</Link>.</>}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-white">
          <table className="table">
            <thead>
              <tr><th>Name</th><th>Role</th><th className="hidden md:table-cell">Job title</th><th className="hidden lg:table-cell">Works with</th><th>Status</th></tr>
            </thead>
            <tbody>
              {rows.map((e) => {
                const ties = e.roles.includes("scheduler") ? e.assignedDoctors : e.assignedSchedulers;
                return (
                  <tr key={e.id}>
                    <td>
                      <Link href={`/app/employees/${e.id}`} className="font-semibold text-ink hover:underline">{e.firstName} {e.lastName}</Link>
                      <div className="text-sm text-muted">{e.email}</div>
                    </td>
                    <td>{e.roles.map(roleLabel).join(", ")}{e.specialty && <div className="text-sm text-muted">{e.specialty}</div>}</td>
                    <td className="hidden md:table-cell">{e.jobTitle ?? <span className="text-muted">—</span>}</td>
                    <td className="hidden text-sm lg:table-cell">
                      {ties.length ? ties.map((t) => t.name).join(", ")
                        : e.roles.includes("scheduler") ? <span className="text-wait">No doctors assigned</span> : <span className="text-muted">—</span>}
                    </td>
                    <td><StatusBadge status={e.status} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-sm text-muted">{rows.length} {rows.length === 1 ? "person" : "people"}</p>
    </>
  );
}
