export const metadata = { title: "Features" };

const AVAILABLE = [
  ["Free clinic registration", "Sign up with your clinic's details and confirm your email. No payment details."],
  ["Doctors, schedulers and staff", "Invite each person by email. They set their own password; nobody's password is ever emailed."],
  ["Scheduler assignments", "Choose which doctors each scheduler books for. They can't see or book anyone else."],
  ["Two-step sign-in", "Admins can protect their account with an authenticator app."],
  ["Audit log", "Every sign-in, invitation, role change and settings change is recorded with who did it and when."],
];
const NEXT = [
  ["Calendars", "Day, week, month and agenda views for each doctor and the whole clinic."],
  ["Booking rules", "Working hours, lunch breaks, leave and holidays, with conflict checks on every booking."],
  ["Reports", "Appointments by doctor, scheduler and status, with date filters and export."],
];

export default function Features() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <h1>What ClinicFlow does</h1>
      <h2 className="mt-10">Available now</h2>
      <dl className="mt-3 divide-y divide-line border-y border-line">
        {AVAILABLE.map(([t, d]) => (
          <div key={t} className="grid gap-1 py-4 sm:grid-cols-[14rem_1fr]">
            <dt className="font-semibold">{t}</dt><dd className="text-ink-soft">{d}</dd>
          </div>
        ))}
      </dl>
      <h2 className="mt-10">Coming next</h2>
      <dl className="mt-3 divide-y divide-line border-y border-line">
        {NEXT.map(([t, d]) => (
          <div key={t} className="grid gap-1 py-4 sm:grid-cols-[14rem_1fr]">
            <dt className="font-semibold">{t}</dt><dd className="text-ink-soft">{d}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
