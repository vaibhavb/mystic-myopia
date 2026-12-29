import { Hono } from "hono";
import type { AppEnv } from "./env";
import { num } from "./env";
import { settleLeases } from "./sessions";
import { HttpError, audit, now, sha256Bytes, uid } from "./util";

/**
 * Raspberry Pi agent API. Authenticated by a per-device bearer token (only its hash is stored).
 * A device can only see and update jobs for the printer it is assigned to.
 */
export const device = new Hono<AppEnv>();

device.use("*", async (c, next) => {
  const h = c.req.header("Authorization") ?? "";
  const m = /^Bearer\s+(\S{20,})$/.exec(h);
  if (!m) throw new HttpError(401, "Missing device token");
  const hash = await sha256Bytes(new TextEncoder().encode(m[1]).buffer as ArrayBuffer);
  const d = await c.env.DB.prepare("SELECT id, printer_id, name FROM devices WHERE token_hash=? AND revoked_at IS NULL").bind(hash).first<{ id: string; printer_id: string; name: string }>();
  if (!d) throw new HttpError(401, "Invalid or revoked device token");
  c.set("device", { id: d.id, printerId: d.printer_id, name: d.name });
  await next();
});

device.post("/heartbeat", async (c) => {
  const d = c.get("device")!;
  const body = await c.req.json().catch(() => ({}));
  const t = now();
  await c.env.DB.prepare("UPDATE devices SET last_seen_at=?, heartbeat_json=? WHERE id=?").bind(t, JSON.stringify(body).slice(0, 4000), d.id).run();
  const p = await c.env.DB.prepare("SELECT mode FROM printers WHERE id=?").bind(d.printerId).first<{ mode: string }>();
  return c.json({ ok: true, serverNow: t, printerId: d.printerId, mode: p?.mode ?? "mock" });
});

device.post("/jobs/claim", async (c) => {
  const d = c.get("device")!;
  const env = c.env;
  const p = await env.DB.prepare("SELECT mode FROM printers WHERE id=?").bind(d.printerId).first<{ mode: string }>();
  // A printer in mock mode is not served by hardware: the volunteer chose to simulate.
  if (p?.mode !== "hardware") return c.json({ job: null, reason: "printer_in_mock_mode" });
  await settleLeases(env, d.printerId);
  const t = now();
  const lease = t + num(env.LEASE_SECONDS, 60) * 1000;
  const token = uid() + uid();
  // One atomic statement: pick the oldest queued job, but only if nothing else is actively held.
  const row = await env.DB.prepare(`UPDATE print_jobs SET state='claimed', claim_token=?1, lease_expires_at=?2, attempts=attempts+1, claimed_at=?3, error=NULL
    WHERE id = (SELECT id FROM print_jobs WHERE printer_id=?4 AND state='queued' ORDER BY created_at, sequence LIMIT 1)
      AND state='queued'
      AND NOT EXISTS (SELECT 1 FROM print_jobs WHERE printer_id=?4 AND state IN ('claimed','sending') AND lease_expires_at > ?3)
    RETURNING id, receipt_id, kind, sequence, attempts`).bind(token, lease, t, d.printerId).first<{ id: string; receipt_id: string; kind: string; sequence: number; attempts: number }>();
  if (!row) return c.json({ job: null });
  const rec = await env.DB.prepare("SELECT doc_json, asset_version_id, role_name, position, total, content_hash FROM receipts WHERE id=?").bind(row.receipt_id).first();
  const doc = JSON.parse(rec!.doc_json as string);
  const versionIds: string[] = doc.blocks.filter((b: { t: string }) => b.t === "image").map((b: { assetVersionId: string }) => b.assetVersionId);
  const assets = [];
  for (const vid of new Set(versionIds)) {
    const av = await env.DB.prepare("SELECT id, mime, sha256, bytes FROM asset_versions WHERE id=?").bind(vid).first();
    if (av) assets.push({ versionId: av.id, mime: av.mime, sha256: av.sha256, bytes: av.bytes, url: `/api/device/assets/${av.id}` });
  }
  return c.json({
    job: {
      id: row.id, receiptId: row.receipt_id, kind: row.kind, sequence: row.sequence, attempts: row.attempts,
      claimToken: token, leaseExpiresAt: lease, roleName: rec!.role_name, position: rec!.position, total: rec!.total,
      contentHash: rec!.content_hash, doc, assets,
    },
  });
});

async function ownedJob(c: import("hono").Context<AppEnv>) {
  const d = c.get("device")!;
  const job = await c.env.DB.prepare("SELECT * FROM print_jobs WHERE id=? AND printer_id=?").bind(c.req.param("id"), d.printerId).first();
  if (!job) throw new HttpError(404, "Job not found for this device"); // same answer for other printers' jobs
  const { claimToken } = await c.req.json<{ claimToken?: string }>().catch(() => ({ claimToken: undefined }));
  return { d, job, claimToken };
}

device.post("/jobs/:id/started", async (c) => {
  const { job, claimToken } = await ownedJob(c);
  const t = now();
  const r = await c.env.DB.prepare("UPDATE print_jobs SET state='sending', started_at=?, lease_expires_at=? WHERE id=? AND claim_token=? AND state='claimed'")
    .bind(t, t + num(c.env.LEASE_SECONDS, 60) * 1000, job.id, claimToken ?? "").run();
  if (!r.meta.changes) throw new HttpError(409, `Job is ${job.state}; cannot start`, { state: job.state });
  return c.json({ ok: true });
});

device.post("/jobs/:id/renew", async (c) => {
  const { job, claimToken } = await ownedJob(c);
  const lease = now() + num(c.env.LEASE_SECONDS, 60) * 1000;
  const r = await c.env.DB.prepare("UPDATE print_jobs SET lease_expires_at=? WHERE id=? AND claim_token=? AND state IN ('claimed','sending')").bind(lease, job.id, claimToken ?? "").run();
  if (!r.meta.changes) throw new HttpError(409, `Job is ${job.state}; cannot renew`, { state: job.state });
  return c.json({ ok: true, leaseExpiresAt: lease });
});

type Outcome = "sent" | "confirmed" | "failed_before_send" | "uncertain";

device.post("/jobs/:id/result", async (c) => {
  const d = c.get("device")!;
  const body = await c.req.json<{ claimToken: string; outcome: Outcome; error?: string }>();
  const job = await c.env.DB.prepare("SELECT * FROM print_jobs WHERE id=? AND printer_id=?").bind(c.req.param("id"), d.printerId).first();
  if (!job) throw new HttpError(404, "Job not found for this device");
  if (!["sent", "confirmed", "failed_before_send", "uncertain"].includes(body.outcome)) throw new HttpError(400, "Unknown outcome");
  if (job.claim_token !== body.claimToken) throw new HttpError(409, "Claim token does not match; this job was re-claimed.", { state: job.state });
  const t = now();
  const state = job.state as string;
  const max = num(c.env.MAX_AUTO_RETRIES, 3);
  const err = (body.error ?? "").slice(0, 500) || null;

  if (body.outcome === "sent" || body.outcome === "confirmed") {
    // Idempotent: a re-delivered acknowledgement for a finished job is accepted. Reconciles uncertain/lease-expired jobs too.
    if (state === "sent" || state === "confirmed") return c.json({ ok: true, state, duplicate: true });
    await c.env.DB.prepare("UPDATE print_jobs SET state=?, finished_at=?, error=NULL, resolution=CASE WHEN state='uncertain' THEN 'agent_reconciled' ELSE resolution END WHERE id=?")
      .bind(body.outcome, t, job.id).run();
    return c.json({ ok: true, state: body.outcome });
  }
  if (body.outcome === "failed_before_send") {
    if (state === "sent" || state === "confirmed") return c.json({ ok: true, state, duplicate: true });
    const attempts = job.attempts as number;
    const next = attempts >= max ? "failed" : "queued"; // known pre-send failures are safe to retry
    await c.env.DB.prepare("UPDATE print_jobs SET state=?, error=?, finished_at=? WHERE id=?").bind(next, err, next === "failed" ? t : null, job.id).run();
    return c.json({ ok: true, state: next });
  }
  // uncertain: never auto-resent
  if (state === "sent" || state === "confirmed") return c.json({ ok: true, state, duplicate: true });
  await c.env.DB.prepare("UPDATE print_jobs SET state='uncertain', error=?, finished_at=? WHERE id=?").bind(err ?? "Agent reported an uncertain outcome", t, job.id).run();
  await audit(c.env, `device:${d.id}`, "job.uncertain", job.id as string, { error: err });
  return c.json({ ok: true, state: "uncertain" });
});

// Asset bytes: only for graphics used by a receipt that has a job on THIS device's printer.
device.get("/assets/:versionId", async (c) => {
  const d = c.get("device")!;
  const vid = c.req.param("versionId");
  const ok = await c.env.DB.prepare(`SELECT 1 AS x FROM print_jobs j JOIN receipts r ON r.id=j.receipt_id
    WHERE j.printer_id=? AND r.asset_version_id=? LIMIT 1`).bind(d.printerId, vid).first();
  if (!ok) throw new HttpError(404, "Asset not available to this device");
  const av = await c.env.DB.prepare("SELECT * FROM asset_versions WHERE id=?").bind(vid).first();
  const obj = av && (await c.env.BUCKET.get(av.r2_key as string));
  if (!obj) throw new HttpError(404, "Asset bytes missing");
  return new Response(obj.body, { headers: { "Content-Type": av!.mime as string, "X-Content-SHA256": av!.sha256 as string, "Cache-Control": "private, max-age=31536000, immutable" } });
});
