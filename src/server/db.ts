import pg from "pg";
import type { Actor } from "@/lib/permissions";

export type Ctx = {
  userId: string | null;
  clinicId: string | null;
  membershipId: string | null;
  isSuperAdmin: boolean;
  actors: Actor[];
  ip?: string | null;
  userAgent?: string | null;
  /** narrow system steps that the DB checks, e.g. 'verify_email' */
  systemAction?: string;
};

export const anonymous = (meta: { ip?: string | null; userAgent?: string | null } = {}): Ctx => ({
  userId: null, clinicId: null, membershipId: null, isSuperAdmin: false, actors: [], ...meta,
});

const g = globalThis as unknown as { __cfPool?: pg.Pool };

export function pool(): pg.Pool {
  if (!g.__cfPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    g.__cfPool = new pg.Pool({ connectionString: url, max: 10 });
  }
  return g.__cfPool;
}

/** Tests point the app at their own database. */
export function setPool(p: pg.Pool) {
  g.__cfPool = p;
}

export type Tx = pg.PoolClient & { afterCommit: Array<() => Promise<void>> };

/**
 * Run fn in a transaction with the tenant context set. RLS policies read
 * app.user_id / app.clinic_id / app.is_super_admin, so every statement inside
 * is scoped to this clinic even if a query forgets its WHERE clause.
 */
export async function withTx<T>(ctx: Ctx, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const client = (await pool().connect()) as Tx;
  client.afterCommit = [];
  try {
    await client.query("begin");
    await client.query(
      `select set_config('app.user_id', $1, true),
              set_config('app.clinic_id', $2, true),
              set_config('app.is_super_admin', $3, true),
              set_config('app.system_action', $4, true)`,
      [ctx.userId ?? "", ctx.clinicId ?? "", ctx.isSuperAdmin ? "on" : "", ctx.systemAction ?? ""],
    );
    const out = await fn(client);
    await client.query("commit");
    for (const job of client.afterCommit) {
      try { await job(); } catch (e) { console.error("after-commit job failed", e); }
    }
    return out;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** Change the tenant context mid-transaction (registration, token flows). */
export async function setTxContext(tx: Tx, ctx: Partial<Ctx>) {
  if (ctx.userId !== undefined) await tx.query("select set_config('app.user_id', $1, true)", [ctx.userId ?? ""]);
  if (ctx.clinicId !== undefined) await tx.query("select set_config('app.clinic_id', $1, true)", [ctx.clinicId ?? ""]);
  if (ctx.systemAction !== undefined) await tx.query("select set_config('app.system_action', $1, true)", [ctx.systemAction ?? ""]);
}
