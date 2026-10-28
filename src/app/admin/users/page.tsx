import Link from "next/link";
import { PageHeader } from "@/components/app-shell";
import { StatusBadge, roleLabel } from "@/components/badges";
import { requirePage } from "@/server/page";
import { platformUsers } from "@/server/platform";

export const metadata = { title: "Platform users" };

export default async function Users({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const s = await requirePage("platform.dashboard.view");
  const { q } = await searchParams;
  const rows = await platformUsers(s.ctx, q);
  return (
    <>
      <PageHeader title="Platform users" intro="Staff accounts across all clinics. Patients are never listed here." />
      <form className="mb-4 flex items-end gap-3" role="search">
        <div className="field min-w-[14rem] flex-1"><label htmlFor="q">Search</label>
          <input id="q" name="q" defaultValue={q} placeholder="Name, email or clinic" className="input" /></div>
        <button className="btn btn-quiet">Search</button>
      </form>
      <div className="overflow-x-auto rounded-lg border border-line bg-white">
        <table className="table">
          <thead><tr><th>Name</th><th>Clinic</th><th>Role</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id}>
                <td><span className="font-semibold">{u.name}</span><div className="text-sm text-muted">{u.email}</div></td>
                <td>{u.clinicId ? <Link href={`/admin/clinics/${u.clinicId}`} className="link">{u.clinic}</Link> : <span className="text-muted">Platform</span>}</td>
                <td>{u.superAdmin ? "Super Admin" : u.roles.map(roleLabel).join(", ")}</td>
                <td><StatusBadge status={u.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
