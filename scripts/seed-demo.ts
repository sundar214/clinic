// Development only: a demo clinic with obviously fictional people.
// Refuses to run when NODE_ENV=production.
import "./env";
import pg from "pg";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { setPool, anonymous, type Ctx } from "../src/server/db";
import { registerClinic, verifyEmail, acceptInvite, getSession, login } from "../src/server/auth";
import { inviteEmployee } from "../src/server/staff";

if (process.env.NODE_ENV === "production") throw new Error("seed-demo never runs in production");
const PASSWORD = "Demo-Password-1";

async function tokenFor(db: pg.Pool, email: string) {
  const m = (await db.query("select body_text from mail_outbox where to_address = $1 order by id desc limit 1", [email])).rows[0];
  return /token=([A-Za-z0-9_-]+)/.exec(m.body_text)![1];
}

async function main() {
  const owner = new pg.Pool({ connectionString: process.env.DATABASE_OWNER_URL });
  setPool(new pg.Pool({ connectionString: process.env.DATABASE_URL }));
  const meta = { ip: "127.0.0.1", userAgent: "seed" };
  const admin = "admin@demo-sunrise.test";
  if ((await owner.query("select 1 from users where email = $1", [admin])).rowCount) {
    console.log("Demo data already present."); process.exit(0);
  }
  await registerClinic({ firstName: "Maya", lastName: "Okafor", clinicName: "Sunrise Family Clinic (demo)",
    clinicAddress: "100 Demo Way, Sacramento, CA", phone: "+1 916 555 0100", email: admin, password: PASSWORD,
    timeZone: "America/Los_Angeles", acceptTerms: true }, meta);
  await verifyEmail(await tokenFor(owner, admin), meta);
  const s = await getSession((await login(admin, PASSWORD, meta)).sessionToken, meta);
  const ctx: Ctx = s!.ctx;
  const people: any[] = [
    { category: "doctor", firstName: "Arun", lastName: "Rao", email: "rao@demo-sunrise.test", specialty: "Family Medicine" },
    { category: "doctor", firstName: "Elena", lastName: "Brooks", email: "brooks@demo-sunrise.test", specialty: "Pediatrics" },
    { category: "doctor", firstName: "Samuel", lastName: "Mensah", email: "mensah@demo-sunrise.test", specialty: "Cardiology" },
  ];
  const ids: string[] = [];
  for (const p of people) {
    const e = await inviteEmployee(ctx, { ...p, phone: "+1 916 555 0111", address: "100 Demo Way" });
    ids.push(e.id);
    await acceptInvite(await tokenFor(owner, p.email), PASSWORD, meta);
  }
  await inviteEmployee(ctx, { category: "scheduler", firstName: "Priya", lastName: "Nair", email: "nair@demo-sunrise.test",
    phone: "+1 916 555 0112", address: "100 Demo Way", jobTitle: "Front Desk Lead", assignedDoctorIds: [ids[0], ids[1]] });
  await acceptInvite(await tokenFor(owner, "nair@demo-sunrise.test"), PASSWORD, meta);
  await inviteEmployee(ctx, { category: "scheduler", firstName: "Tom", lastName: "Fischer", email: "fischer@demo-sunrise.test",
    phone: "+1 916 555 0113", address: "100 Demo Way", jobTitle: "Scheduling Coordinator", assignedDoctorIds: [ids[2]] });
  await inviteEmployee(ctx, { category: "other", firstName: "Grace", lastName: "Liu", email: "liu@demo-sunrise.test",
    phone: "+1 916 555 0114", address: "100 Demo Way", jobTitle: "Billing Specialist" });

  // a Super Admin, activated with the same demo password
  const sa = "root@demo-platform.test";
  const id = randomUUID(); const token = randomBytes(32).toString("base64url");
  await owner.query("insert into users (id, email, first_name, last_name, status, is_super_admin) values ($1,$2,'Platform','Owner','invited',true)", [id, sa]);
  await owner.query("insert into auth_tokens (user_id, purpose, token_hash, expires_at) values ($1,'invite',$2, now() + interval '1 hour')",
    [id, createHash("sha256").update(token).digest("hex")]);
  await acceptInvite(token, PASSWORD, meta);
  void anonymous;
  console.log(`Demo ready. Password for every demo account: ${PASSWORD}
  Clinic Admin   ${admin}
  Doctor         rao@demo-sunrise.test
  Scheduler      nair@demo-sunrise.test
  Super Admin    ${sa}
  (fischer@ is left as a pending invite; see /dev/mail)`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
