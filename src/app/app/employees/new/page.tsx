import Link from "next/link";
import { PageHeader } from "@/components/app-shell";
import { requirePage } from "@/server/page";
import { clinicDoctors } from "@/server/staff";
import { InviteForm } from "./invite-form";

export const metadata = { title: "Add employee" };

export default async function NewEmployee({ searchParams }: { searchParams: Promise<{ category?: string }> }) {
  const s = await requirePage("staff.manage");
  const { category } = await searchParams;
  const doctors = (await clinicDoctors(s.ctx)).map((d) => ({ id: d.id, name: `${d.firstName} ${d.lastName}`, specialty: d.specialty }));
  const initial = category === "scheduler" || category === "other" ? category : "doctor";
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/app/employees" className="link">Employees</Link></p>
      <PageHeader title="Add employee" intro="They'll get an email with a link to set their own password. The link works once and expires in 72 hours." />
      <InviteForm doctors={doctors} initialCategory={initial} />
    </>
  );
}
