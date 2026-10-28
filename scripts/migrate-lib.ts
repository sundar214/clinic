import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { PERMISSIONS, ROLES } from "../src/lib/permissions";

/** Apply pending SQL migrations, then sync the permission matrix. */
export async function migrate(ownerUrl: string, log = console.log) {
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    await client.query(`create table if not exists schema_migrations (
      name text primary key, applied_at timestamptz not null default now())`);
    const dir = path.join(__dirname, "..", "db", "migrations");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    const done = new Set((await client.query("select name from schema_migrations")).rows.map((r) => r.name));
    for (const f of files) {
      if (done.has(f)) continue;
      log(`applying ${f}`);
      await client.query("begin");
      try {
        await client.query(fs.readFileSync(path.join(dir, f), "utf8"));
        await client.query("insert into schema_migrations(name) values ($1)", [f]);
        await client.query("commit");
      } catch (e) {
        await client.query("rollback");
        throw e;
      }
    }
    // sync roles/permissions from src/lib/permissions.ts
    await client.query("begin");
    for (const [key, name] of Object.entries(ROLES)) {
      await client.query(
        "insert into roles(key,name) values ($1,$2) on conflict (key) do update set name = excluded.name", [key, name]);
    }
    await client.query("delete from role_permissions");
    for (const [key, def] of Object.entries(PERMISSIONS)) {
      await client.query(
        `insert into permissions(key,description) values ($1,$2)
         on conflict (key) do update set description = excluded.description`, [key, def.description]);
      for (const actor of def.actors) {
        if (actor === "super_admin") continue; // a user flag, not a clinic role
        await client.query("insert into role_permissions(role_key, permission_key) values ($1,$2)", [actor, key]);
      }
    }
    await client.query("delete from permissions where key <> all($1::text[])", [Object.keys(PERMISSIONS)]);
    await client.query("commit");
  } finally {
    await client.end();
  }
}
