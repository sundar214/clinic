import Link from "next/link";
import type { SessionInfo } from "@/server/auth";
import { can } from "@/lib/permissions";
import { NavLinks, SignOut } from "./nav-client";
import { roleLabel } from "./badges";

export type NavItem = { href: string; label: string };

function navFor(s: SessionInfo): NavItem[] {
  if (s.ctx.isSuperAdmin) {
    return [
      { href: "/admin", label: "Dashboard" },
      { href: "/admin/clinics", label: "Clinics" },
      { href: "/admin/users", label: "Platform users" },
      { href: "/admin/audit", label: "Audit log" },
      { href: "/admin/profile", label: "My profile" },
    ];
  }
  const a = s.ctx.actors;
  const items: NavItem[] = [{ href: "/app", label: "Dashboard" }];
  if (can(a, "calendar.view")) items.push({ href: "/app/schedule", label: "Schedule" });
  if (can(a, "patient.manage")) items.push({ href: "/app/patients", label: "Patients" });
  if (can(a, "availability.manage")) items.push({ href: "/app/availability", label: "Working hours" });
  if (can(a, "staff.view")) items.push({ href: "/app/employees", label: "Employees" });
  if (can(a, "clinic.profile.manage")) items.push({ href: "/app/clinic", label: "Clinic settings" });
  if (can(a, "clinic.audit.view")) items.push({ href: "/app/audit", label: "Audit log" });
  items.push({ href: "/app/profile", label: "My profile" });
  return items;
}

export function AppShell({ session, children }: { session: SessionInfo; children: React.ReactNode }) {
  const items = navFor(session);
  const place = session.ctx.isSuperAdmin ? "Platform administration" : session.clinic?.name ?? "";
  const who = `${session.user.firstName} ${session.user.lastName}`;
  const roles = session.ctx.actors.map(roleLabel).join(", ");
  const adminWithoutMfa = !session.user.mfaEnabled &&
    (session.ctx.isSuperAdmin || session.ctx.actors.includes("clinic_admin"));
  const profileHref = session.ctx.isSuperAdmin ? "/admin/profile" : "/app/profile";

  return (
    <div className="min-h-screen md:grid md:grid-cols-[15rem_1fr]">
      <aside className="bg-ink text-white md:sticky md:top-0 md:h-screen md:overflow-y-auto">
        <details className="group md:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3">
            <span className="font-bold">ClinicFlow</span>
            <span className="text-sm text-white/80">Menu</span>
          </summary>
          <div className="px-2 pb-3"><NavLinks items={items} /><SignOut /></div>
        </details>
        <div className="hidden h-full flex-col px-3 py-5 md:flex">
          <div className="px-2">
            <p className="text-lg font-bold">ClinicFlow</p>
            <p className="mt-1 text-sm leading-snug text-white/75">{place}</p>
          </div>
          <div className="mt-6 flex-1"><NavLinks items={items} /></div>
          <div className="border-t border-white/15 px-2 pt-4 text-sm">
            <p className="font-semibold">{who}</p>
            <p className="text-white/70">{roles}</p>
            <SignOut />
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        {adminWithoutMfa && (
          <div className="border-b border-wait/30 bg-wait-bg px-4 py-2 text-sm text-wait sm:px-8">
            Admin accounts should use two-step verification. <Link href={`${profileHref}#security`} className="font-semibold underline">Turn it on</Link>
          </div>
        )}
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8">{children}</main>
      </div>
    </div>
  );
}

export function PageHeader({ title, intro, actions }: { title: string; intro?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1>{title}</h1>
        {intro && <p className="mt-1 max-w-[70ch] text-ink-soft">{intro}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** A row of figures separated by rules — one strip, not a grid of cards. */
export function Figures({ items }: { items: { label: string; value: React.ReactNode; tone?: "wait" }[] }) {
  return (
    <dl className="grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-white sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
      {items.map((i) => (
        <div key={i.label} className="border-b border-line px-4 py-3 sm:border-r sm:border-b-0 sm:last:border-r-0">
          <dt className="text-sm text-muted">{i.label}</dt>
          <dd className={`mt-1 text-2xl font-bold ${i.tone === "wait" ? "text-wait" : ""}`}>{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}
