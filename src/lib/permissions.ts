// Single source of truth for the role-permission matrix in the design doc.
// scripts/migrate.ts copies this into the roles / permissions / role_permissions
// tables, and tests/permissions.test.ts checks every implemented row.

export type RoleKey = "clinic_admin" | "doctor" | "scheduler" | "other";
export type Actor = RoleKey | "super_admin";

export const ROLES: Record<RoleKey, string> = {
  clinic_admin: "Clinic Admin",
  doctor: "Doctor",
  scheduler: "Appointment Scheduler",
  other: "Other Clinic Employee",
};

type PermissionDef = {
  description: string;
  phase: 1 | 2 | 3 | 4 | 5;
  // Which actors hold it. Scope (own / assigned) for Phase 3 rows is enforced
  // in the service layer, not here.
  actors: Actor[];
};

export const PERMISSIONS = {
  // platform (Super Admin)
  "platform.dashboard.view": { description: "View platform dashboard and clinic directory", phase: 2, actors: ["super_admin"] },
  "platform.clinics.manage": { description: "Activate, suspend, reactivate clinics", phase: 2, actors: ["super_admin"] },
  "platform.settings.manage": { description: "Manage platform settings and plans", phase: 5, actors: ["super_admin"] },
  "platform.audit.view": { description: "View platform audit log", phase: 2, actors: ["super_admin"] },
  "platform.admins.reset": { description: "Resend invite or reset password for clinic admins", phase: 2, actors: ["super_admin"] },

  // clinic administration
  "clinic.audit.view": { description: "View clinic audit log", phase: 2, actors: ["clinic_admin"] },
  "clinic.profile.manage": { description: "Edit clinic profile", phase: 2, actors: ["clinic_admin"] },
  "clinic.settings.manage": { description: "Edit clinic settings", phase: 2, actors: ["clinic_admin"] },
  "staff.view": { description: "View employee list and details", phase: 2, actors: ["clinic_admin"] },
  "staff.manage": { description: "Add, edit, deactivate employees", phase: 2, actors: ["clinic_admin"] },
  "staff.invite_reset": { description: "Resend invite, trigger password reset", phase: 2, actors: ["clinic_admin"] },
  "staff.assign": { description: "Assign schedulers to doctors", phase: 2, actors: ["clinic_admin"] },

  // availability and appointments (Phase 3)
  "availability.manage": { description: "Set doctor working hours, breaks, leave", phase: 3, actors: ["clinic_admin", "doctor"] },
  "calendar.view": { description: "View calendar", phase: 3, actors: ["clinic_admin", "doctor", "scheduler"] },
  "appointment.create": { description: "Create appointment", phase: 3, actors: ["clinic_admin", "doctor", "scheduler"] },
  "appointment.edit": { description: "Edit or reschedule appointment", phase: 3, actors: ["clinic_admin", "doctor", "scheduler"] },
  "appointment.cancel": { description: "Cancel appointment", phase: 3, actors: ["clinic_admin", "doctor", "scheduler"] },
  "appointment.delete": { description: "Hard-delete appointment (if clinic allows)", phase: 3, actors: ["clinic_admin"] },
  "appointment.override": { description: "Override double-booking", phase: 3, actors: ["clinic_admin", "doctor"] },
  "appointment.status": { description: "Change appointment status", phase: 3, actors: ["clinic_admin", "doctor", "scheduler"] },
  "patient.view": { description: "View patient contact details", phase: 3, actors: ["clinic_admin", "doctor", "scheduler"] },
  "patient.manage": { description: "Search and create patients", phase: 3, actors: ["clinic_admin", "doctor", "scheduler"] },
  "appointment.notes.view": { description: "View internal scheduling notes", phase: 3, actors: ["clinic_admin", "doctor", "scheduler"] },
  "reports.view": { description: "View reports and export", phase: 5, actors: ["super_admin", "clinic_admin", "doctor", "scheduler"] },

  // everyone
  "profile.self.manage": { description: "Edit own profile, change password", phase: 2, actors: ["super_admin", "clinic_admin", "doctor", "scheduler", "other"] },
} satisfies Record<string, PermissionDef>;

export type Permission = keyof typeof PERMISSIONS;

export function actorsFor(perm: Permission): Actor[] {
  return PERMISSIONS[perm].actors;
}

export function can(actors: readonly Actor[], perm: Permission): boolean {
  const allowed = PERMISSIONS[perm].actors as readonly Actor[];
  return actors.some((a) => allowed.includes(a));
}

/** Job titles never grant permissions (spec §7); only roles do. */
export function rolesForCategory(category: "admin" | "doctor" | "scheduler" | "other"): RoleKey[] {
  switch (category) {
    case "admin": return ["clinic_admin"];
    case "doctor": return ["doctor"];
    case "scheduler": return ["scheduler"];
    case "other": return ["other"];
  }
}
