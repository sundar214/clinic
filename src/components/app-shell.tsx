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
    <div className="min-h-screen md:grid md:grid-cols-[17rem_1fr]">
      <aside className="bg-ink text-white md:sticky md:top-0 md:h-screen md:overflow-y-auto">
        {/* Mobile nav */}
        <details className="group md:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4">
            <span className="text-lg font-bold tracking-tight">ClinicFlow</span>
            <span className="rounded-md bg-white/10 px-2 py-1 text-xs font-semibold text-white/80">Menu</span>
          </summary>
          <div className="border-t border-white/10 px-3 pb-4 pt-2"><NavLinks items={items} /><SignOut /></div>
        </details>
        {/* Desktop sidebar */}
        <div className="hidden h-full flex-col px-4 py-6 md:flex">
          <div className="px-2 pb-6">
            <p className="text-xl font-bold tracking-tight">ClinicFlow</p>
            <p className="mt-1.5 text-sm leading-snug text-white/60">{place}</p>
          </div>
          <div className="flex-1 overflow-y-auto"><NavLinks items={items} /></div>
          <div className="mt-4 rounded-xl bg-white/5 px-3 py-3 text-sm">
            <p className="font-semibold">{who}</p>
            <p className="mt-0.5 text-white/60">{roles}</p>
            <SignOut />
          </div>
        </div>
      </aside>
      <div className="min-w-0">
        {adminWithoutMfa && (
          <div className="border-b border-wait/30 bg-wait-bg px-5 py-2.5 text-sm text-wait sm:px-10">
            Admin accounts should use two-step verification. <Link href={`${profileHref}#security`} className="font-semibold underline">Turn it on</Link>
          </div>
        )}
        <main className="mx-auto max-w-6xl px-5 py-10 sm:px-10">{children}</main>
      </div>
    </div>
  );
}

export function PageHeader({ title, intro, actions }: { title: string; intro?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1>{title}</h1>
        {intro && <p className="mt-1.5 max-w-[70ch] text-ink-soft">{intro}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** A row of figures separated by rules — one strip, not a grid of cards. */
export function Figures({ items }: { items: { label: string; value: React.ReactNode; tone?: "wait" }[] }) {
  return (
    <dl className="grid grid-cols-2 overflow-hidden rounded-2xl border border-line bg-white shadow-[0_1px_3px_rgb(0,0,0,0.07)] sm:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
      {items.map((i) => (
        <div key={i.label} className="border-b border-line px-5 py-4 sm:border-r sm:border-b-0 sm:last:border-r-0">
          <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{i.label}</dt>
          <dd className={`mt-1.5 text-3xl font-bold ${i.tone === "wait" ? "text-wait" : ""}`}>{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}
