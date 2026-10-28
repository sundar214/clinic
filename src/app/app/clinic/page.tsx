import { PageHeader } from "@/components/app-shell";
import { requirePage } from "@/server/page";
import { getClinic, getSettings } from "@/server/clinic";
import { ClinicProfileForm, ClinicSettingsForm } from "./clinic-forms";

export const metadata = { title: "Clinic settings" };

export default async function ClinicPage() {
  const s = await requirePage("clinic.profile.manage");
  const [clinic, settings] = await Promise.all([getClinic(s.ctx), getSettings(s.ctx)]);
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
          <p className="mt-1 max-w-[65ch] text-sm text-ink-soft">These take effect when calendars launch. Set them now so the right people have the right rights from day one.</p>
          <ClinicSettingsForm settings={settings} />
        </section>
      </div>
    </>
  );
}
