// Plain-language labels for audit log actions.
const ACTION_TEXT: Record<string, string> = {
  "user.login": "Signed in", "user.invite_accepted": "Activated account", "user.password_changed": "Changed password",
  "user.password_reset": "Reset password", "user.profile_updated": "Updated own profile", "user.mfa_enabled": "Turned on two-step verification",
  "user.mfa_verified": "Passed two-step verification", "staff.invited": "Invited an employee", "staff.updated": "Edited an employee",
  "staff.deactivated": "Deactivated an employee", "staff.reactivated": "Reactivated an employee",
  "staff.assignments_changed": "Changed scheduler assignments", "staff.invite_resent": "Resent an invitation",
  "staff.password_reset_sent": "Sent a password reset", "staff.role_granted": "Granted a role",
  "clinic.profile_updated": "Edited clinic profile", "clinic.settings_updated": "Changed clinic settings",
  "clinic.registered": "Registered the clinic", "user.email_verified": "Confirmed email",
  "user.password_reset_requested": "Asked for a password reset",
  "clinic.activated": "Clinic activated", "clinic.suspended": "Clinic suspended", "clinic.inactive": "Clinic deactivated",
  "clinic.reactivated": "Clinic reactivated", "platform.admin_access_link_sent": "Sent an admin access link",
  "platform.super_admin_created": "Super Admin created",
};
export const describeAction = (a: string) => ACTION_TEXT[a] ?? a;
