import { PageHeader } from "@/components/app-shell";
import { AuditTable } from "@/components/audit-table";
import { requirePage } from "@/server/page";
import { platformAudit } from "@/server/platform";

export const metadata = { title: "Platform audit log" };

export default async function AdminAudit() {
  const s = await requirePage("platform.audit.view");
  return (
    <>
      <PageHeader title="Platform audit log" intro="Registrations, clinic status changes and Super Admin actions. Clinic-internal activity stays in each clinic's own log." />
      <AuditTable rows={await platformAudit(s.ctx)} showClinic />
    </>
  );
}
