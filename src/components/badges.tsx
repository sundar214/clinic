const STYLES: Record<string, string> = {
  active: "bg-ok-bg text-ok",
  invited: "bg-wait-bg text-wait",
  pending: "bg-wait-bg text-wait",
  deactivated: "bg-mist text-muted",
  inactive: "bg-mist text-muted",
  suspended: "bg-danger-bg text-danger",
};
const LABELS: Record<string, string> = {
  active: "Active", invited: "Invite sent", pending: "Awaiting email check",
  deactivated: "Deactivated", inactive: "Inactive", suspended: "Suspended",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${STYLES[status] ?? "bg-mist text-muted"}`}>
      {LABELS[status] ?? status}
    </span>
  );
}

const ROLE_LABEL: Record<string, string> = {
  clinic_admin: "Clinic Admin", doctor: "Doctor", scheduler: "Scheduler", other: "Staff", super_admin: "Super Admin",
};
export const roleLabel = (r: string) => ROLE_LABEL[r] ?? r;

const APPT_STYLES: Record<string, string> = {
  scheduled: "bg-white text-ink border border-line",
  confirmed: "bg-action/10 text-action-strong border border-action/30",
  checked_in: "bg-action text-white",
  in_progress: "bg-ink text-white",
  completed: "bg-ok-bg text-ok",
  cancelled: "bg-mist text-muted line-through",
  no_show: "bg-danger-bg text-danger",
  rescheduled: "bg-mist text-muted",
};
const APPT_LABELS: Record<string, string> = {
  scheduled: "Scheduled", confirmed: "Confirmed", checked_in: "Checked in", in_progress: "In progress",
  completed: "Completed", cancelled: "Cancelled", no_show: "No show", rescheduled: "Rescheduled",
};
export function ApptBadge({ status }: { status: string }) {
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold no-underline ${APPT_STYLES[status] ?? ""}`}>{APPT_LABELS[status] ?? status}</span>;
}
