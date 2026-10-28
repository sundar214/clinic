import { describeAction } from "@/lib/actions";

export type AuditRow = { id: string; action: string; at: string; actor: string; ip?: string | null; clinic?: string | null; metadata?: Record<string, unknown> };

function detail(m?: Record<string, unknown>) {
  if (!m) return "";
  const parts: string[] = [];
  if (Array.isArray(m.fields) && m.fields.length) parts.push(`fields: ${(m.fields as string[]).join(", ").replaceAll("_", " ")}`);
  if (typeof m.category === "string") parts.push(m.category);
  if (typeof m.reason === "string") parts.push(`reason: ${m.reason}`);
  if (typeof m.role === "string") parts.push(`role: ${m.role}`);
  if (Array.isArray(m.added) || Array.isArray(m.removed)) parts.push(`${(m.added as unknown[] ?? []).length} added, ${(m.removed as unknown[] ?? []).length} removed`);
  if (typeof m.clinicName === "string") parts.push(m.clinicName);
  if (typeof m.from === "string" && typeof m.to === "string" && m.from !== m.to) parts.push(`${m.from.replaceAll("_", " ")} → ${m.to.replaceAll("_", " ")}`);
  if (m.override === true) parts.push("double-booked");
  if (m.outsideHours === true) parts.push("outside hours");
  return parts.join(" · ");
}

export function AuditTable({ rows, timeZone, showClinic }: { rows: AuditRow[]; timeZone?: string; showClinic?: boolean }) {
  if (rows.length === 0) return <p className="text-ink-soft">No activity recorded yet.</p>;
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-white">
      <table className="table">
        <thead><tr><th>When</th><th>Who</th>{showClinic && <th>Clinic</th>}<th>What</th><th className="hidden md:table-cell">Detail</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="whitespace-nowrap"><time dateTime={r.at}>{new Date(r.at).toLocaleString("en-US", { timeZone, dateStyle: "medium", timeStyle: "short" })}</time></td>
              <td>{r.actor}</td>
              {showClinic && <td>{r.clinic ?? <span className="text-muted">Platform</span>}</td>}
              <td>{describeAction(r.action)}</td>
              <td className="hidden text-sm text-muted md:table-cell">{detail(r.metadata)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
