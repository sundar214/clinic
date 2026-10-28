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
