// Usage: npm run create-super-admin -- admin@example.com "First" "Last"
// Creates a Super Admin and prints a one-time activation link.
import "./env";
import pg from "pg";
import { createHash, randomBytes, randomUUID } from "node:crypto";

async function main() {
  const [email, first = "Platform", last = "Admin"] = process.argv.slice(2);
  if (!email || !email.includes("@")) throw new Error("Usage: create-super-admin <email> [first] [last]");
  const db = new pg.Client({ connectionString: process.env.DATABASE_OWNER_URL });
  await db.connect();
  const id = randomUUID();
  const token = randomBytes(32).toString("base64url");
  await db.query("begin");
  await db.query(
    "insert into users (id, email, first_name, last_name, status, is_super_admin) values ($1,$2,$3,$4,'invited',true)",
    [id, email.toLowerCase(), first, last]);
  await db.query(
    "insert into auth_tokens (user_id, purpose, token_hash, expires_at) values ($1,'invite',$2, now() + interval '72 hours')",
    [id, createHash("sha256").update(token).digest("hex")]);
  await db.query(
    "insert into audit_logs (scope, action, entity_type, entity_id, metadata) values ('platform','platform.super_admin_created','user',$1,$2)",
    [id, JSON.stringify({ via: "cli" })]);
  await db.query("commit");
  await db.end();
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  console.log(`Super Admin created. Activation link (valid 72 hours, single use):\n${base}/accept-invite?token=${token}`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
