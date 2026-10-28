import { notFound } from "next/navigation";
import { pool } from "@/server/db";

// Development only: shows emails the app would have sent (MAIL_MODE=outbox).
export const dynamic = "force-dynamic";
export const metadata = { title: "Dev mailbox" };

export default async function DevMail() {
  if (process.env.NODE_ENV === "production" && process.env.DEV_MAILBOX !== "on") notFound();
  const { rows } = await pool().query("select id, to_address, subject, body_text, created_at from mail_outbox order by id desc limit 50");
  const linkify = (t: string) => t.split(/(https?:\/\/\S+)/g).map((p, i) => p.startsWith("http") ? <a key={i} href={p} className="link break-all">{p}</a> : p);
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <h1>Dev mailbox</h1>
      <p className="mt-1 text-sm text-ink-soft">Emails the app would have sent, newest first. Not available in production.</p>
      <ol className="mt-6 grid gap-4">
        {rows.map((m) => (
          <li key={m.id} className="rounded-lg border border-line bg-white p-4">
            <p className="text-sm text-muted">To {m.to_address} · {new Date(m.created_at).toLocaleString()}</p>
            <p className="mt-1 font-semibold">{m.subject}</p>
            <p className="mt-2 text-sm whitespace-pre-wrap">{linkify(m.body_text)}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}
