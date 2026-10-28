import Link from "next/link";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line bg-white">
        <nav className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3 sm:px-6" aria-label="Main">
          <Link href="/" className="text-lg font-bold text-ink">ClinicFlow</Link>
          <Link href="/features" className="hidden text-sm text-ink-soft hover:text-ink sm:inline">Features</Link>
          <div className="ml-auto flex items-center gap-3">
            <Link href="/login" className="text-sm font-semibold whitespace-nowrap text-ink hover:underline">Sign in</Link>
            <Link href="/register" className="btn btn-primary"><span className="sm:hidden">Register</span><span className="hidden sm:inline">Register your clinic</span></Link>
          </div>
        </nav>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap gap-5 px-4 py-6 text-sm text-muted sm:px-6">
          <span>ClinicFlow</span>
          <Link href="/terms" className="hover:text-ink">Terms of Service</Link>
          <Link href="/privacy" className="hover:text-ink">Privacy Policy</Link>
        </div>
      </footer>
    </div>
  );
}
