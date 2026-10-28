import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-20">
      <h1>Page not found</h1>
      <p className="mt-2 text-ink-soft">That page doesn&rsquo;t exist, or you don&rsquo;t have access to it.</p>
      <Link href="/" className="btn btn-quiet mt-6">Go to the home page</Link>
    </main>
  );
}
