import Link from "next/link";
import { Figures, PageHeader } from "@/components/app-shell";
import { AuditTable } from "@/components/audit-table";
import { requirePage } from "@/server/page";
import { platformAudit, platformSummary } from "@/server/platform";

export const metadata = { title: "Platform dashboard" };

function lastTwelveMonths() {
  const out: string[] = [];
  const d = new Date();
  d.setUTCDate(1);
  for (let i = 11; i >= 0; i--) {
    const m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    out.push(m.toISOString().slice(0, 7));
  }
  return out;
}

export default async function AdminHome() {
  const s = await requirePage("platform.dashboard.view");
  const [sum, recent] = await Promise.all([platformSummary(s.ctx), platformAudit(s.ctx, 10)]);
  const months = lastTwelveMonths();
  const byMonth = new Map(sum.registrationsByMonth.map((r) => [r.month, r.n]));
  const max = Math.max(1, ...months.map((m) => byMonth.get(m) ?? 0));
  return (
    <>
      <PageHeader title="Platform" intro="Clinics and staff across ClinicFlow. Patient and appointment details are never shown here."
        actions={<Link href="/admin/clinics" className="btn btn-primary">Clinic directory</Link>} />
      <Figures items={[
        { label: "Registered clinics", value: sum.totalClinics },
        { label: "Active", value: sum.activeClinics },
        { label: "Awaiting email check", value: sum.pendingClinics, tone: sum.pendingClinics ? "wait" : undefined },
        { label: "Inactive or suspended", value: sum.inactiveOrSuspended },
        { label: "Doctors", value: sum.doctors },
        { label: "Schedulers", value: sum.schedulers },
        { label: "Appointments", value: sum.totalAppointments },
      ]} />
      <section className="mt-10">
        <h2>New clinics per month</h2>
        <figure className="mt-3 rounded-lg border border-line bg-white p-4">
          <div className="flex h-36 items-end gap-2" role="img" aria-label={`Clinic registrations, last 12 months: ${months.map((m) => `${m} ${byMonth.get(m) ?? 0}`).join(", ")}`}>
            {months.map((m) => {
              const n = byMonth.get(m) ?? 0;
              return (
                <div key={m} className="flex flex-1 flex-col items-center justify-end gap-1">
                  <span className="text-xs text-muted">{n || ""}</span>
                  <div className="w-full max-w-8 rounded-t bg-action" style={{ height: `${(n / max) * 100}%`, minHeight: n ? 4 : 1, opacity: n ? 1 : 0.2 }} />
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex gap-2 text-center text-xs text-muted">
            {months.map((m) => <span key={m} className="flex-1">{new Date(`${m}-01T00:00:00Z`).toLocaleString("en-US", { month: "short", timeZone: "UTC" })}</span>)}
          </div>
        </figure>
      </section>
      <section className="mt-10">
        <div className="flex items-baseline justify-between"><h2>Recent platform activity</h2><Link href="/admin/audit" className="link text-sm">Full audit log</Link></div>
        <div className="mt-3"><AuditTable rows={recent} showClinic /></div>
      </section>
    </>
  );
}
