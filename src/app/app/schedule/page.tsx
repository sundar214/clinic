import Link from "next/link";
import { PageHeader } from "@/components/app-shell";
import { requirePage } from "@/server/page";
import { bookableDoctors } from "@/server/appointments";
import { listTypes } from "@/server/availability";
import { todayIn } from "@/lib/dates";
import { can } from "@/lib/permissions";
import { ScheduleBoard } from "./schedule-board";

export const metadata = { title: "Schedule" };

type SP = { date?: string; doctor?: string; appt?: string };

export default async function Schedule({ searchParams }: { searchParams: Promise<SP> }) {
  const s = await requirePage("calendar.view");
  const sp = await searchParams;
  const [doctors, types] = await Promise.all([bookableDoctors(s.ctx), listTypes(s.ctx)]);
  const tz = s.clinic!.timeZone;
  const today = todayIn(tz);
  const date = sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;
  const doctorId = doctors.find((d) => d.id === sp.doctor)?.id ?? doctors[0]?.id ?? null;

  if (!doctors.length) {
    return (
      <>
        <PageHeader title="Schedule" />
        <p className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-ink-soft">
          {can(s.ctx.actors, "staff.manage")
            ? <>There are no doctors yet. <Link href="/app/employees/new?category=doctor" className="link">Add a doctor</Link> to start booking.</>
            : "No doctors are assigned to you yet. Ask your clinic administrator to assign you."}
        </p>
      </>
    );
  }
  return (
    <ScheduleBoard doctors={doctors} types={types} timeZone={tz} today={today}
      initialDate={date} initialDoctorId={doctorId!} initialAppt={sp.appt ?? null}
      isAdmin={s.ctx.actors.includes("clinic_admin")} />
  );
}
