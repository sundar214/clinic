import Link from "next/link";
import { PageHeader } from "@/components/app-shell";
import { requirePage } from "@/server/page";
import { searchPatients } from "@/server/patients";
import { NewPatientButton } from "./new-patient";

export const metadata = { title: "Patients" };

export default async function Patients({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const s = await requirePage("patient.manage");
  const { q } = await searchParams;
  const rows = q ? await searchPatients(s.ctx, q) : [];
  return (
    <>
      <PageHeader title="Patients" intro="Search by name, phone number or birth date (YYYY-MM-DD)." actions={<NewPatientButton />} />
      <form className="mb-4 flex max-w-xl items-end gap-3" role="search">
        <div className="field flex-1"><label htmlFor="q" className="sr-only">Search patients</label>
          <input id="q" name="q" defaultValue={q} placeholder="e.g. Gomez, 555 4242, 1980-05-01" className="input" autoFocus /></div>
        <button className="btn btn-quiet">Search</button>
      </form>
      {!q ? <p className="text-ink-soft">Patients are only listed when you search, so no one browses records they don&rsquo;t need.</p>
        : rows.length === 0 ? <p className="text-ink-soft">No patients match &ldquo;{q}&rdquo;.</p> : (
        <div className="overflow-x-auto rounded-lg border border-line bg-white">
          <table className="table">
            <thead><tr><th>Name</th><th>Date of birth</th><th>Phone</th></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/app/patients/${p.id}`} className="font-semibold text-ink hover:underline">{p.lastName}, {p.firstName}</Link></td>
                  <td>{p.dateOfBirth ?? <span className="text-muted">—</span>}</td>
                  <td>{p.phone ?? <span className="text-muted">ending {p.phoneLast4}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
