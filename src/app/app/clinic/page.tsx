import { PageHeader } from "@/components/app-shell";
import { requirePage } from "@/server/page";
import { getClinic, getSettings } from "@/server/clinic";
import { ClinicProfileForm, ClinicSettingsForm } from "./clinic-forms";
import { Holidays, VisitTypes } from "./schedule-settings";
import { listHolidays, listTypes } from "@/server/availability";
import { todayIn } from "@/lib/dates";

export const metadata = { title: "Clinic settings" };

export default async function ClinicPage() {
  const s = await requirePage("clinic.profile.manage");
  const [clinic, settings, types, holidays] = await Promise.all([getClinic(s.ctx), getSettings(s.ctx), listTypes(s.ctx, true), listHolidays(s.ctx)]);
  const zones = Intl.supportedValuesOf("timeZone");
  return (
    <>
      <PageHeader title="Clinic settings" />
      <div className="grid gap-12">
        <section>
          <h2>Clinic profile</h2>
          <ClinicProfileForm clinic={clinic} zones={zones} />
        </section>
        <section>
          <h2>Scheduling policies</h2>
          <ClinicSettingsForm settings={settings} />
        </section>
        <section>
          <h2>Visit types</h2>
          <p className="mt-1 max-w-[65ch] text-sm text-ink-soft">Each type sets a default length when booking. Types you stop offering stay on past appointments.</p>
          <VisitTypes types={types} />
        </section>
        <section>
          <h2>Clinic holidays</h2>
          <p className="mt-1 max-w-[65ch] text-sm text-ink-soft">No open times are offered on these days for any doctor.</p>
          <Holidays holidays={holidays} today={todayIn(clinic.timeZone)} />
        </section>
      </div>
    </>
  );
}
