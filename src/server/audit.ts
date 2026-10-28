import type { Ctx, Tx } from "./db";

type AuditEntry = {
  action: string;
  entityType?: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  /** defaults to 'clinic' when the context has a clinic, else 'platform' */
  scope?: "clinic" | "platform";
  clinicId?: string | null;
  actorUserId?: string | null;
};

/** Append-only. Never put passwords, tokens or patient details in metadata. */
export async function audit(tx: Tx, ctx: Ctx, e: AuditEntry) {
  const scope = e.scope ?? (ctx.clinicId ? "clinic" : "platform");
  const clinicId = e.clinicId !== undefined ? e.clinicId : ctx.clinicId;
  await tx.query(
    `insert into audit_logs (clinic_id, scope, actor_user_id, action, entity_type, entity_id, ip, user_agent, metadata)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [clinicId, scope, e.actorUserId !== undefined ? e.actorUserId : ctx.userId, e.action,
     e.entityType ?? null, e.entityId ?? null, ctx.ip ?? null, ctx.userAgent?.slice(0, 300) ?? null,
     JSON.stringify(e.metadata ?? {})],
  );
}
