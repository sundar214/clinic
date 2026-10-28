import { PageHeader } from "@/components/app-shell";
import { AuditTable } from "@/components/audit-table";
import { requirePage } from "@/server/page";
import { clinicAudit } from "@/server/clinic";

export const metadata = { title: "Audit log" };

export default async function Audit() {
  const s = await requirePage("clinic.audit.view");
  const rows = await clinicAudit(s.ctx, { limit: 200 });
  return (
    <>
      <PageHeader title="Audit log" intro="Every sign-in and change in your clinic, newest first. Entries can't be edited or deleted." />
      <AuditTable rows={rows} timeZone={s.clinic?.timeZone} />
    </>
  );
}
