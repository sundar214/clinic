// Appointment status rules (design doc § Appointment status rules). Shared by
// the server, which enforces them, and the UI, which shows only allowed actions.

export type Status = "scheduled" | "confirmed" | "checked_in" | "in_progress" | "completed" | "cancelled" | "no_show" | "rescheduled";
export type Relation = "admin" | "doctor" | "scheduler";

export const ACTIVE: Status[] = ["scheduled", "confirmed", "checked_in", "in_progress", "completed"];
export const OPEN: Status[] = ["scheduled", "confirmed"];
export const FINAL: Status[] = ["completed", "cancelled", "no_show", "rescheduled"];

export const STATUS_LABEL: Record<Status, string> = {
  scheduled: "Scheduled", confirmed: "Confirmed", checked_in: "Checked in", in_progress: "In progress",
  completed: "Completed", cancelled: "Cancelled", no_show: "No show", rescheduled: "Rescheduled",
};

type Rule = { from: Status[]; to: Status; who: Relation[]; needsReason?: boolean; afterStart?: boolean; label: string };

export const TRANSITIONS: Rule[] = [
  { from: ["scheduled"], to: "confirmed", who: ["admin", "doctor", "scheduler"], label: "Confirm" },
  { from: ["scheduled", "confirmed"], to: "checked_in", who: ["admin", "doctor", "scheduler"], label: "Check in" },
  { from: ["checked_in"], to: "in_progress", who: ["admin", "doctor"], label: "Start visit" },
  { from: ["in_progress"], to: "completed", who: ["admin", "doctor"], label: "Complete" },
  { from: ["scheduled", "confirmed"], to: "cancelled", who: ["admin", "doctor", "scheduler"], needsReason: true, label: "Cancel" },
  { from: ["scheduled", "confirmed"], to: "no_show", who: ["admin", "doctor", "scheduler"], afterStart: true, label: "Mark no-show" },
];

/** Admin-only correction of a final status (e.g. no-show set by mistake). Always needs a reason. */
export const CORRECTABLE: Status[] = ["completed", "cancelled", "no_show"];

export function allowedTransitions(from: Status, rel: Relation, startsAt: Date, now = new Date()) {
  const out = TRANSITIONS.filter((t) => t.from.includes(from) && t.who.includes(rel) && (!t.afterStart || now >= startsAt));
  return out;
}

export function checkTransition(from: Status, to: Status, rel: Relation, startsAt: Date, reason?: string, now = new Date()):
  { ok: true; correction: boolean } | { ok: false; message: string } {
  if (from === to) return { ok: false, message: `Already ${STATUS_LABEL[to].toLowerCase()}` };
  const rule = TRANSITIONS.find((t) => t.from.includes(from) && t.to === to);
  if (rule) {
    if (!rule.who.includes(rel)) return { ok: false, message: `Your role can't mark appointments ${STATUS_LABEL[to].toLowerCase()}` };
    if (rule.afterStart && now < startsAt) return { ok: false, message: "You can mark a no-show only after the start time" };
    if (rule.needsReason && !(reason && reason.trim().length >= 3)) return { ok: false, message: "Give a reason" };
    return { ok: true, correction: false };
  }
  if (CORRECTABLE.includes(from) && to !== "rescheduled" && rel === "admin") {
    if (!(reason && reason.trim().length >= 3)) return { ok: false, message: "Give a reason for the correction" };
    return { ok: true, correction: true };
  }
  return { ok: false, message: `Can't change ${STATUS_LABEL[from].toLowerCase()} to ${STATUS_LABEL[to].toLowerCase()}` };
}
