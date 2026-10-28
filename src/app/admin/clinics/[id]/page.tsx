import Link from "next/link";
import { notFound } from "next/navigation";
import { Figures, PageHeader } from "@/components/app-shell";
import { AuditTable } from "@/components/audit-table";
import { StatusBadge } from "@/components/badges";
import { requirePage } from "@/server/page";
import { getClinicDetail } from "@/server/platform";
import { AppError } from "@/server/errors";
import { AccessLink, ClinicStatus } from "./clinic-admin-client";

export const metadata = { title: "Clinic" };

export default async function ClinicDetail({ params }: { params: Promise<{ id: string }> }) {
  const s = await requirePage("platform.dashboard.view");
  const { id } = await params;
  let c;
  try { c = await getClinicDetail(s.ctx, id); } catch (e) {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  }
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/admin/clinics" className="link">Clinic directory</Link></p>
      <PageHeader title={c.name} intro={<><StatusBadge status={c.status} />{c.statusReason && <span className="ml-2 text-sm">Reason: {c.statusReason}</span>}</>}
        actions={<ClinicStatus id={c.id} name={c.name} status={c.status} />} />
      <Figures items={[
        { label: "Doctors", value: c.doctors }, { label: "Schedulers", value: c.schedulers }, { label: "All staff", value: c.employees },
        { label: "Appointments", value: c.appointments }, { label: "Upcoming", value: c.upcomingAppointments },
      ]} />
      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        <section>
          <h2>Clinic</h2>
          <dl className="mt-3 grid grid-cols-[9rem_1fr] gap-y-2 text-sm">
            <dt className="text-muted">Email</dt><dd>{c.email}</dd>
            <dt className="text-muted">Phone</dt><dd>{c.phone}</dd>
            <dt className="text-muted">Address</dt><dd>{c.address}</dd>
            <dt className="text-muted">Time zone</dt><dd>{c.timeZone}</dd>
            <dt className="text-muted">Registered</dt><dd>{new Date(c.registeredAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}</dd>
            <dt className="text-muted">Activated</dt><dd>{c.activatedAt ? new Date(c.activatedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "Not yet"}</dd>
          </dl>
        </section>
        <section>
          <h2>Clinic administrators</h2>
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-white">
            {c.admins.map((a) => (
              <li key={a.userId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div><p className="font-semibold">{a.name}</p><p className="text-sm text-muted">{a.email}</p></div>
                <div className="flex items-center gap-2"><StatusBadge status={a.status} /><AccessLink clinicId={c.id} userId={a.userId} /></div>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-muted">Use the access link when an administrator is locked out. It emails them a reset or activation link; you never see their password.</p>
        </section>
      </div>
      <section className="mt-10">
        <h2>Platform activity for this clinic</h2>
        <div className="mt-3"><AuditTable rows={c.activity} /></div>
      </section>
    </>
  );
}
