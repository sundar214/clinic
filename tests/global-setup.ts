import pg from "pg";
import { migrate } from "../scripts/migrate-lib";

export const OWNER_URL = process.env.TEST_DATABASE_OWNER_URL ?? "postgres://clinicflow_owner:ownerpw@localhost:5432/clinicflow_test";

export default async function setup() {
  const c = new pg.Client({ connectionString: OWNER_URL });
  await c.connect();
  await c.query("drop schema if exists public cascade");
  await c.query("create schema public");
  await c.query("grant usage on schema public to clinicflow_app");
  await c.end();
  await migrate(OWNER_URL, () => {});
}
