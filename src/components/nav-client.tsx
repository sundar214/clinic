"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { NavItem } from "./app-shell";

export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Sections">
      <ul className="grid gap-0.5">
        {items.map((i) => {
          const active = i.href === path || (i.href !== "/app" && i.href !== "/admin" && path.startsWith(i.href));
          return (
            <li key={i.href}>
              <Link href={i.href} aria-current={active ? "page" : undefined}
                className={`block rounded-md px-2 py-2 text-[0.95rem] ${active ? "bg-white/15 font-semibold" : "text-white/85 hover:bg-white/10 hover:text-white"}`}>
                {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SignOut() {
  const router = useRouter();
  return (
    <button type="button" className="mt-2 text-sm text-white/80 underline underline-offset-2 hover:text-white"
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
        router.replace("/login");
        router.refresh();
      }}>
      Sign out
    </button>
  );
}
