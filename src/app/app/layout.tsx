import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { requirePage } from "@/server/page";

export default async function ClinicLayout({ children }: { children: React.ReactNode }) {
  const s = await requirePage();
  if (s.ctx.isSuperAdmin) redirect("/admin");
  return <AppShell session={s}>{children}</AppShell>;
}
