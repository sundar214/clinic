import { PageHeader } from "@/components/app-shell";
import { requirePage } from "@/server/page";
import { bookableDoctors } from "@/server/appointments";
import { getWeeklyHours, listBlocks } from "@/server/availability";
import { todayIn } from "@/lib/dates";
import { AvailabilityEditor } from "./availability-editor";

export const metadata = { title: "Working hours" };

export default async function Availability({ searchParams }: { searchParams: Promise<{ doctor?: string }> }) {
  const s = await requirePage("availability.manage");
  const { doctor } = await searchParams;
  const doctors = (await bookableDoctors(s.ctx)).filter((d) => d.relation !== "scheduler");
  if (!doctors.length) {
    return <><PageHeader title="Working hours" /><p className="text-ink-soft">There are no doctors yet.</p></>;
  }
  const current = doctors.find((d) => d.id === doctor) ?? doctors[0];
  const [hours, blocks] = await Promise.all([getWeeklyHours(s.ctx, current.id), listBlocks(s.ctx, current.id)]);
  return (
    <>
      <PageHeader title="Working hours" intro="Open times for booking come from these hours, minus leave, blocked time and clinic holidays." />
      <AvailabilityEditor key={current.id} doctors={doctors.map((d) => ({ id: d.id, name: d.name }))} doctorId={current.id}
        hours={hours} blocks={blocks} today={todayIn(s.clinic!.timeZone)} timeZone={s.clinic!.timeZone} />
    </>
  );
}
