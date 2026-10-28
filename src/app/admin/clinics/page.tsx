import Link from "next/link";
import { PageHeader } from "@/components/app-shell";
import { StatusBadge } from "@/components/badges";
import { requirePage } from "@/server/page";
import { listClinics } from "@/server/platform";

export const metadata = { title: "Clinic directory" };

type SP = { q?: string; status?: string; from?: string; to?: string };

export default async function Clinics({ searchParams }: { searchParams: Promise<SP> }) {
  const s = await requirePage("platform.dashboard.view");
  const sp = await searchParams;
  const rows = await listClinics(s.ctx, sp);
  const filtered = Object.values(sp).some(Boolean);
  return (
    <>
      <PageHeader title="Clinic directory" />
      <form className="mb-4 flex flex-wrap items-end gap-3" role="search">
        <div className="field min-w-[14rem] flex-1">
          <label htmlFor="q">Search</label>
          <input id="q" name="q" defaultValue={sp.q} placeholder="Clinic name or email" className="input" />
        </div>
        <div className="field">
          <label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={sp.status ?? ""} className="input">
            <option value="">Any status</option><option value="active">Active</option>
            <option value="pending">Awaiting email check</option><option value="suspended">Suspended</option><option value="inactive">Inactive</option>
          </select>
        </div>
        <div className="field"><label htmlFor="from">Registered from</label><input id="from" name="from" type="date" defaultValue={sp.from} className="input" /></div>
        <div className="field"><label htmlFor="to">to</label><input id="to" name="to" type="date" defaultValue={sp.to} className="input" /></div>
        <button className="btn btn-quiet">Filter</button>
        {filtered && <Link href="/admin/clinics" className="link self-center text-sm">Clear</Link>}
      </form>
      {rows.length === 0 ? <p className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-ink-soft">{filtered ? "No clinics match these filters." : "No clinics have registered yet."}</p> : (
        <div className="overflow-x-auto rounded-lg border border-line bg-white">
          <table className="table">
            <thead><tr><th>Clinic</th><th>Registered</th><th className="text-right">Doctors</th><th className="text-right">Schedulers</th><th className="hidden text-right md:table-cell">All staff</th><th className="hidden text-right md:table-cell">Appointments</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td><Link href={`/admin/clinics/${c.id}`} className="font-semibold text-ink hover:underline">{c.name}</Link><div className="text-sm text-muted">{c.email}</div></td>
                  <td className="whitespace-nowrap">{new Date(c.registeredAt).toLocaleDateString("en-US", { dateStyle: "medium" })}</td>
                  <td className="text-right">{c.doctors}</td>
                  <td className="text-right">{c.schedulers}</td>
                  <td className="hidden text-right md:table-cell">{c.employees}</td>
                  <td className="hidden text-right md:table-cell">{c.appointments}{c.upcoming ? <span className="block text-xs text-muted">{c.upcoming} upcoming</span> : null}</td>
                  <td><StatusBadge status={c.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-sm text-muted">{rows.length} {rows.length === 1 ? "clinic" : "clinics"}</p>
    </>
  );
}
