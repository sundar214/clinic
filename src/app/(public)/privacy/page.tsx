export const metadata = { title: "Privacy Policy" };

export default function Privacy() {
  return (
    <article className="mx-auto max-w-[68ch] px-4 py-12 sm:px-6">
      <h1>Privacy Policy</h1>
      <p className="mt-4 rounded-md border border-wait/30 bg-wait-bg px-3 py-2 text-sm text-wait">
        Draft for development. Replace with a policy reviewed by counsel for each market you operate in.
      </p>
      <div className="mt-6 space-y-4 text-ink-soft">
        <p>Each clinic&rsquo;s data is kept separate from every other clinic&rsquo;s, enforced in the database as well as the application.</p>
        <p>Emails we send contain sign-in links and account notices only, never patient details.</p>
        <p>Passwords are stored only as one-way hashes. Sign-in links expire and work once.</p>
        <p>Every sensitive action is recorded in an audit log that cannot be edited.</p>
      </div>
    </article>
  );
}
