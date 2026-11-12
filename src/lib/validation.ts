import { z } from "zod";

const trimmed = (max: number, min = 1) => z.string().trim().min(min, "Required").max(max, `At most ${max} characters`);
const optionalText = (max: number) =>
  z.string().trim().max(max, `At most ${max} characters`).optional().transform((v) => (v ? v : null));

export const email = z.string().trim().toLowerCase().email("Enter a valid email address").max(254);
export const phone = z.string().trim().regex(/^[+()0-9 .\-]{7,25}$/, "Enter a valid phone number");

export const password = z
  .string()
  .min(12, "Use at least 12 characters")
  .max(128, "At most 128 characters")
  .refine((p) => [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length >= 3,
    "Use at least three of: lowercase, uppercase, number, symbol");

export function isValidTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
export const timeZone = z.string().refine(isValidTimeZone, "Unknown time zone");

export const registerSchema = z.object({
  firstName: trimmed(100),
  lastName: trimmed(100),
  clinicName: trimmed(200),
  clinicAddress: trimmed(500),
  phone,
  email,
  password,
  timeZone: timeZone.optional(),
  acceptTerms: z.literal(true, { message: "Please accept the terms and the Business Associate Agreement" }),
});

export const loginSchema = z.object({ email, password: z.string().min(1).max(128) });
export const tokenSchema = z.object({ token: z.string().min(20).max(200) });
export const resetSchema = z.object({ token: z.string().min(20).max(200), password });
export const acceptInviteSchema = z.object({
  token: z.string().min(20).max(200),
  password,
  acceptTerms: z.literal(true, { message: "Please accept the terms of use" }),
});
export const mfaCodeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code") });

const employeeBase = {
  firstName: trimmed(100),
  lastName: trimmed(100),
  email,
  phone,
  address: trimmed(500),
  jobTitle: optionalText(120),
  password: password.optional(),
};

export const inviteEmployeeSchema = z.discriminatedUnion("category", [
  z.object({
    category: z.literal("doctor"),
    ...employeeBase,
    specialty: trimmed(120),
    licenseNumber: optionalText(60),
  }),
  z.object({
    category: z.literal("scheduler"),
    ...employeeBase,
    jobTitle: trimmed(120),
    assignedDoctorIds: z.array(z.string().uuid()).min(1, "Assign at least one doctor").max(200),
  }),
  z.object({
    category: z.literal("other"),
    ...employeeBase,
    jobTitle: trimmed(120),
  }),
]);
export type InviteEmployeeInput = z.infer<typeof inviteEmployeeSchema>;

export const updateEmployeeSchema = z.object({
  firstName: trimmed(100).optional(),
  lastName: trimmed(100).optional(),
  phone: phone.optional(),
  address: trimmed(500).optional(),
  jobTitle: optionalText(120),
  specialty: trimmed(120).optional(),
  licenseNumber: optionalText(60),
});

export const statusSchema = z.object({ status: z.enum(["active", "deactivated"]) });
export const assignmentsSchema = z.object({ doctorIds: z.array(z.string().uuid()).max(200) });
export const doctorRoleSchema = z.object({ specialty: trimmed(120), licenseNumber: optionalText(60) });

export const clinicProfileSchema = z.object({
  name: trimmed(200).optional(),
  address: trimmed(500).optional(),
  phone: phone.optional(),
  timeZone: timeZone.optional(),
});

export const clinicSettingsSchema = z.object({
  doctorsCanBook: z.boolean().optional(),
  allowHardDelete: z.boolean().optional(),
  allowOverride: z.boolean().optional(),
  retentionDays: z.number().int().min(2190, "At least 6 years (2190 days)").max(36500).optional(),
});

export const profileSchema = z.object({
  firstName: trimmed(100).optional(),
  lastName: trimmed(100).optional(),
  phone: phone.optional(),
  address: optionalText(500),
});
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password });

export const clinicStatusSchema = z.object({
  status: z.enum(["active", "inactive", "suspended"]),
  reason: z.string().trim().max(500).optional(),
}).refine((v) => v.status === "active" || (v.reason && v.reason.length >= 3),
  { message: "Give a reason when suspending or deactivating", path: ["reason"] });

// ------------------------------------------------------------- Phase 3
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24-hour)");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)), "Not a real date");
const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/, "Use YYYY-MM-DDTHH:MM");
const longText = (max: number) => z.string().trim().max(max, `At most ${max} characters`).optional().transform((v) => (v ? v : null));
export const uuid = z.string().uuid();

export const weeklyHoursSchema = z.object({
  hours: z.array(z.object({ weekday: z.number().int().min(0).max(6), start: hhmm, end: hhmm }))
    .max(50)
    .refine((rows) => rows.every((r) => r.end > r.start), "Each shift must end after it starts"),
});

export const blockSchema = z.object({
  kind: z.enum(["leave", "block"]),
  startsAt: localDateTime,
  endsAt: localDateTime,
  note: longText(200),
}).refine((v) => v.endsAt > v.startsAt, { message: "Must end after it starts", path: ["endsAt"] });

export const holidaySchema = z.object({ date: isoDate, name: trimmed(80) });

export const appointmentTypeSchema = z.object({
  name: trimmed(80),
  defaultMinutes: z.number().int().min(5).max(480),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});
export const appointmentTypeUpdateSchema = appointmentTypeSchema.partial().extend({ archived: z.boolean().optional() });

export const patientSchema = z.object({
  firstName: trimmed(100),
  lastName: trimmed(100),
  phone,
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254).optional().or(z.literal("")).transform((v) => (v ? v : null)),
  dateOfBirth: isoDate.optional().or(z.literal("")).transform((v) => (v ? v : null))
    .refine((v) => !v || v <= new Date().toISOString().slice(0, 10), "Can't be in the future"),
  confirmDuplicate: z.boolean().optional(),
});
export const patientUpdateSchema = patientSchema.omit({ confirmDuplicate: true }).partial();

export const slotQuerySchema = z.object({ doctorId: uuid, date: isoDate, minutes: z.coerce.number().int().min(5).max(480).optional() });

export const createAppointmentSchema = z.object({
  doctorId: uuid,
  patientId: uuid,
  typeId: uuid.optional(),
  date: isoDate,
  startTime: hhmm,
  durationMinutes: z.number().int().min(5).max(480).optional(),
  reason: longText(500),
  internalNotes: longText(2000),
  acknowledgeOutsideHours: z.boolean().optional(),
  overrideReason: z.string().trim().min(3, "Give a reason for double-booking").max(500).optional(),
});

export const updateAppointmentSchema = z.object({
  version: z.number().int().min(1),
  typeId: uuid.nullable().optional(),
  reason: longText(500),
  internalNotes: longText(2000),
});

export const statusChangeSchema = z.object({
  version: z.number().int().min(1),
  status: z.enum(["scheduled", "confirmed", "checked_in", "in_progress", "completed", "cancelled", "no_show"]),
  reason: z.string().trim().max(500).optional(),
});

export const rescheduleSchema = z.object({
  version: z.number().int().min(1),
  date: isoDate,
  startTime: hhmm,
  durationMinutes: z.number().int().min(5).max(480).optional(),
  doctorId: uuid.optional(),
  acknowledgeOutsideHours: z.boolean().optional(),
  overrideReason: z.string().trim().min(3).max(500).optional(),
});

export const appointmentQuerySchema = z.object({
  from: isoDate,
  to: isoDate,
  doctorId: uuid.optional(),
  status: z.string().optional(),
  patientId: uuid.optional(),
}).refine((v) => v.to >= v.from, { message: "End date must be on or after start date", path: ["to"] })
  .refine((v) => (Date.parse(v.to) - Date.parse(v.from)) / 864e5 <= 92, { message: "Pick at most 3 months", path: ["to"] });
