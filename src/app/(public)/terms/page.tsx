export const metadata = { title: "Terms of Service" };

export default function Terms() {
  return (
    <article className="mx-auto max-w-[68ch] px-4 py-12 sm:px-6">
      <h1>Terms of Service</h1>
      <p className="mt-4 rounded-md border border-wait/30 bg-wait-bg px-3 py-2 text-sm text-wait">
        Draft for development. Replace with terms and a Business Associate Agreement reviewed by healthcare counsel before launch.
      </p>
      <div className="mt-6 space-y-4 text-ink-soft">
        <p>ClinicFlow provides appointment scheduling software to clinics and medical practices. The clinic that registers is the account holder and is responsible for the people it invites.</p>
        <p>When a clinic stores patient information in ClinicFlow, the operator acts as that clinic&rsquo;s Business Associate under HIPAA. Registering includes accepting the Business Associate Agreement.</p>
        <p>Registration is free during the initial release. Paid plans, if introduced, will be announced in advance and will never be charged without the clinic&rsquo;s agreement.</p>
      </div>
    </article>
  );
}
