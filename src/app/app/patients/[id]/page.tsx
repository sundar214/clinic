import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/app-shell";
import { ApptBadge } from "@/components/badges";
import { requirePage } from "@/server/page";
import { getPatient } from "@/server/patients";
import { AppError } from "@/server/errors";
import { todayIn } from "@/lib/dates";
import { EditPatient } from "./edit-patient";

export const metadata = { title: "Patient" };

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await requirePage("patient.manage");
  const { id } = await params;
  let p;
  try { p = await getPatient(s.ctx, id); } catch (e) {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  }
  const tz = s.clinic!.timeZone;
  const today = todayIn(tz);
  const fmt = (iso: string) => new Date(iso).toLocaleString("en-US", { timeZone: tz, dateStyle: "medium", timeStyle: "short" });
  const dateOf = (iso: string) => todayIn(tz, new Date(iso));
  const upcoming = p.appointments.filter((a) => dateOf(a.startsAt) >= today).reverse();
  const past = p.appointments.filter((a) => dateOf(a.startsAt) < today);
  const row = (a: (typeof p.appointments)[number]) => (
    <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
      <span>
        <Link className="font-semibold text-ink hover:underline" href={`/app/schedule?date=${dateOf(a.startsAt)}&appt=${a.id}`}>{fmt(a.startsAt)}</Link>
        <span className="block text-sm text-muted">{a.doctor}{a.type ? ` · ${a.type}` : ""}</span>
      </span>
      <ApptBadge status={a.status} />
    </li>
  );
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/app/patients" className="link">Patients</Link></p>
      <PageHeader title={`${p.firstName} ${p.lastName}`} intro={p.dateOfBirth ? `Born ${p.dateOfBirth}` : undefined}
        actions={<Link href="/app/schedule" className="btn btn-primary">Book from the schedule</Link>} />
      <div className="grid gap-10 lg:grid-cols-2">
        <section>
          <h2>Contact</h2>
          {p.contactVisible ? <EditPatient patient={p} /> : (
            <p className="mt-2 text-sm text-ink-soft">Phone ending {p.phoneLast4}. Full contact details are shown to staff who work with this patient&rsquo;s doctors.</p>
          )}
        </section>
        <section>
          <h2>Upcoming</h2>
          {upcoming.length ? <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-white">{upcoming.map(row)}</ul>
            : <p className="mt-2 text-sm text-ink-soft">No upcoming appointments{s.ctx.actors.includes("clinic_admin") ? "" : " with your doctors"}.</p>}
          <h2 className="mt-8">Past</h2>
          {past.length ? <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-white">{past.map(row)}</ul>
            : <p className="mt-2 text-sm text-ink-soft">None.</p>}
        </section>
      </div>
    </>
  );
}
