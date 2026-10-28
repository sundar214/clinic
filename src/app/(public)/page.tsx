import Link from "next/link";

// The hero shows what the product is about: one doctor's day, at a glance.
const DAY = [
  { t: "8:30", who: "Follow-up", len: 1, state: "done" },
  { t: "8:45", who: "New patient", len: 2, state: "done" },
  { t: "9:15", who: "Lab review", len: 1, state: "here" },
  { t: "9:30", who: "", len: 1, state: "open" },
  { t: "9:45", who: "Annual physical", len: 2, state: "booked" },
  { t: "10:15", who: "", len: 1, state: "open" },
  { t: "10:30", who: "Telehealth check-in", len: 1, state: "booked" },
];
const STATE: Record<string, string> = {
  done: "bg-mist text-muted line-through decoration-muted/40",
  here: "bg-action text-white",
  booked: "bg-white text-ink border border-line",
  open: "border border-dashed border-action/50 text-action",
};

export default function Landing() {
  return (
    <>
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 sm:px-6 md:grid-cols-[1.1fr_1fr] md:py-20">
        <div>
          <h1 className="max-w-[16ch] text-4xl leading-[1.08] font-bold sm:text-5xl">The front desk&rsquo;s whole day, on one page.</h1>
          <p className="mt-5 max-w-[52ch] text-lg text-ink-soft">
            ClinicFlow keeps every doctor&rsquo;s calendar, every scheduler and every booking in one place,
            so the person answering the phone always knows the next open slot.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link href="/register" className="btn btn-primary px-5 py-3 text-base">Register your clinic, free</Link>
            <Link href="/features" className="link text-sm">See what&rsquo;s included</Link>
          </div>
          <p className="mt-4 text-sm text-muted">No card needed. Built for HIPAA safeguards; a Business Associate Agreement is part of sign-up.</p>
        </div>
        <figure aria-label="Example: one doctor's morning schedule" className="rounded-xl border border-line bg-mist p-5">
          <figcaption className="mb-4 flex items-baseline justify-between">
            <span className="font-bold">Dr. Rao, Family Medicine</span>
            <span className="text-sm text-muted">Tuesday morning</span>
          </figcaption>
          <ol className="grid gap-1.5">
            {DAY.map((s) => (
              <li key={s.t} className="grid grid-cols-[3.5rem_1fr] items-stretch gap-3">
                <span className="pt-2 text-right text-sm text-muted">{s.t}</span>
                <span className={`rounded-md px-3 py-2 text-sm font-semibold ${STATE[s.state]}`}
                  style={{ minHeight: `${s.len * 2.4}rem` }}>
                  {s.state === "open" ? "Open — 15 min" : s.who}
                  {s.state === "here" && <span className="ml-2 font-normal opacity-90">checked in</span>}
                </span>
              </li>
            ))}
          </ol>
        </figure>
      </section>
      <section className="border-t border-line bg-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-3">
          <div>
            <h2>One clinic, many doctors</h2>
            <p className="mt-2 text-ink-soft">Add each doctor and scheduler with their own sign-in. Schedulers only see the doctors you assign them.</p>
          </div>
          <div>
            <h2>No double-booking</h2>
            <p className="mt-2 text-ink-soft">Two people can&rsquo;t take the same slot, even clicking at the same second.</p>
          </div>
          <div>
            <h2>Your patients stay yours</h2>
            <p className="mt-2 text-ink-soft">Each clinic&rsquo;s records are walled off in the database itself, and every change is logged.</p>
          </div>
        </div>
      </section>
    </>
  );
}
