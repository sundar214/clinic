-- 002_column_grants.sql
-- The app role may never grant Super Admin or change a login email, even
-- through a bug: those columns are simply not writable by clinicflow_app.
revoke insert, update on users from clinicflow_app;
grant insert (id, email, password_hash, first_name, last_name, phone, address, status, email_verified_at)
  on users to clinicflow_app;
grant update (password_hash, first_name, last_name, phone, address, email_verified_at, status,
              mfa_secret, mfa_enabled_at, failed_login_count, locked_until)
  on users to clinicflow_app;

-- memberships: clinic and user are fixed once created
revoke update on clinic_memberships from clinicflow_app;
grant update (category, job_title, status, joined_at, deactivated_at) on clinic_memberships to clinicflow_app;

-- clinics: id, email and registration date are fixed
revoke update on clinics from clinicflow_app;
grant update (name, address, phone, time_zone, status, status_reason, activated_at) on clinics to clinicflow_app;
