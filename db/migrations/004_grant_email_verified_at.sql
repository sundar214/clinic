-- 004_grant_email_verified_at.sql
-- Allow clinicflow_app to insert email_verified_at during instant registration and employee creation.
grant insert (email_verified_at) on users to clinicflow_app;
