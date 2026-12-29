import { Hono } from "hono";
import type { AppEnv, Env } from "./env";
import { LAYOUT_VERSION, type HostGuide, type PrinterProfile, type ReceiptDoc, type ReceiptView, type SessionView } from "../shared/types";
import { buildReceiptDoc, canonicalJson, sha256Hex } from "../shared/receipt";
import { ORACLE_ID, oracleReading, type BirthInput } from "../shared/panchang";
import { loadExperiences } from "./experiences";
import { wakePi } from "./push";
import { HttpError, audit, auditStmt, isUniqueError, jobFromRow, now, profileFromRow, uid } from "./util";

export const sessions = new Hono<AppEnv>();
export const jobsApi = new Hono<AppEnv>();
export const receiptsApi = new Hono<AppEnv>();

// ---- queue housekeeping ----------------------------------------------------

/** Expire leases: a job lost while "sending" is UNCERTAIN (never auto-resent); a merely "claimed" one goes back to the queue. */
export async function settleLeases(env: Env, printerId: string) {
  const t = now();
  await env.DB.batch([
    env.DB.prepare(`UPDATE print_jobs SET state='uncertain', error='Agent lease expired while sending. Paper may or may not have printed.', finished_at=?
      WHERE printer_id=? AND state='sending' AND lease_expires_at < ?`).bind(t, printerId, t),
    env.DB.prepare(`UPDATE print_jobs SET state='queued' WHERE printer_id=? AND state='claimed' AND lease_expires_at < ?`).bind(printerId, t),
  ]);
}

/** Mock printers complete jobs in order, a moment apart, flagged mock=1. */
export async function settleMock(env: Env, printerId: string) {
  const p = await env.DB.prepare("SELECT mode FROM printers WHERE id=?").bind(printerId).first<{ mode: string }>();
  if (p?.mode !== "mock") return;
  const t = now();
  const q = (await env.DB.prepare("SELECT id, created_at FROM print_jobs WHERE printer_id=? AND state='queued' ORDER BY created_at, sequence").bind(printerId).all()).results as { id: string; created_at: number }[];
  const stmts = q
    .map((j, i) => ({ j, due: j.created_at + 700 * (i + 1) }))
    .filter(({ due }) => t >= due)
    .map(({ j }) => env.DB.prepare("UPDATE print_jobs SET state='sent', mock=1, started_at=?, finished_at=? WHERE id=? AND state='queued'").bind(t, t, j.id));
  if (stmts.length) await env.DB.batch(stmts);
}

async function printerProfile(env: Env, printerId: string): Promise<{ profile: PrinterProfile; mode: string }> {
  const row = await env.DB.prepare(`SELECT pp.*, p.mode FROM printers p JOIN printer_profiles pp ON pp.id = p.profile_id WHERE p.id=?`).bind(printerId).first();
  if (!row) throw new HttpError(404, "Printer not found");
  return { profile: profileFromRow(row), mode: row.mode as string };
}

// ---- views -----------------------------------------------------------------

export async function sessionView(env: Env, id: string): Promise<SessionView | null> {
  const s = await env.DB.prepare("SELECT * FROM sessions WHERE id=?").bind(id).first();
  if (!s) return null;
  await settleLeases(env, s.printer_id as string);
  await settleMock(env, s.printer_id as string);
  const rrows = (await env.DB.prepare("SELECT * FROM receipts WHERE session_id=? ORDER BY position").bind(id).all()).results;
  const jrows = (await env.DB.prepare("SELECT * FROM print_jobs WHERE session_id=? ORDER BY created_at, sequence").bind(id).all()).results;
  const receipts: ReceiptView[] = rrows.map((r) => ({
    id: r.id as string, sessionId: id, position: r.position as number, total: r.total as number,
    roleId: (r.role_id as string) ?? null, roleName: r.role_name as string, heading: r.heading as string,
    contentHash: r.content_hash as string, layoutVersion: r.layout_version as number,
    assetVersionId: (r.asset_version_id as string) ?? null, doc: JSON.parse(r.doc_json as string) as ReceiptDoc,
    jobs: jrows.filter((j) => j.receipt_id === r.id).map(jobFromRow),
  }));
  return {
    id, number: s.number as number, experienceId: s.experience_id as string, experienceName: s.experience_name as string,
    heading: s.heading as string, participantCount: s.participant_count as number, printerId: s.printer_id as string,
    durationSeconds: s.duration_seconds as number, timerState: s.timer_state as SessionView["timerState"],
    timerStartedAt: (s.timer_started_at as number) ?? null, timerElapsedMs: s.timer_elapsed_ms as number,
    finishedAt: (s.finished_at as number) ?? null, createdAt: s.created_at as number,
    guide: JSON.parse(s.guide_json as string) as HostGuide, receipts, serverNow: now(),
  };
}

sessions.get("/", async (c) => {
  const rows = (await c.env.DB.prepare(`SELECT s.*,
      (SELECT COUNT(*) FROM print_jobs j WHERE j.session_id=s.id AND j.kind='original' AND j.state IN ('sent','confirmed')) AS sent,
      (SELECT COUNT(*) FROM print_jobs j WHERE j.session_id=s.id AND j.state='uncertain' AND j.resolution IS NULL) AS uncertain
      FROM sessions s ORDER BY s.created_at DESC LIMIT 100`).all()).results;
  return c.json({
    sessions: rows.map((s) => ({
      id: s.id, number: s.number, experienceName: s.experience_name, heading: s.heading,
      participantCount: s.participant_count, createdAt: s.created_at, timerState: s.timer_state,
      sent: s.sent, uncertain: s.uncertain,
    })),
  });
});

sessions.get("/:id", async (c) => {
  const v = await sessionView(c.env, c.req.param("id"));
  if (!v) throw new HttpError(404, "Session not found");
  return c.json({ session: v });
});

// Emergency fallback bundle: everything the Pi agent needs to print this batch with no cloud.
sessions.get("/:id/export", async (c) => {
  const v = await sessionView(c.env, c.req.param("id"));
  if (!v) throw new HttpError(404, "Session not found");
  const versionIds = [...new Set(v.receipts.map((r) => r.assetVersionId).filter(Boolean))] as string[];
  const assets = [];
  for (const vid of versionIds) {
    const av = await c.env.DB.prepare("SELECT * FROM asset_versions WHERE id=?").bind(vid).first();
    const obj = av && (await c.env.BUCKET.get(av.r2_key as string));
    if (!obj) continue;
    const buf = new Uint8Array(await obj.arrayBuffer());
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    assets.push({ versionId: vid, mime: av!.mime, sha256: av!.sha256, base64: btoa(bin) });
  }
  return c.json({
    format: "mystic-batch-1", exportedAt: now(),
    session: { id: v.id, number: v.number, heading: v.heading, participantCount: v.participantCount },
    receipts: v.receipts.map((r) => ({ receiptId: r.id, position: r.position, roleName: r.roleName, doc: r.doc })),
    assets,
  }, 200, { "Content-Disposition": `attachment; filename="mystic-session-${v.number}.json"` });
});

// ---- create ---------------------------------------------------------------

const picked0 = (chosen: ({ name: string } | undefined)[]) => chosen.map((r) => r!.name);
function picked_readings(births: BirthInput[] | undefined, voices: string[], count: number) {
  if (!Array.isArray(births) || births.length !== count) throw new HttpError(422, `The Oracle needs a birth date for each of the ${count} guests.`);
  return births.map((b, i) => {
    const r = oracleReading(b, voices[i]);
    if (!r) throw new HttpError(422, `Guest ${i + 1}: that birth date or time is not valid.`);
    return r;
  });
}

sessions.post("/", async (c) => {
  const env = c.env;
  const body = await c.req.json<{ experienceId: string; count: number; roleIds?: string[]; births?: BirthInput[]; idempotencyKey: string; printerId?: string }>();
  if (!body.idempotencyKey || body.idempotencyKey.length < 8) throw new HttpError(400, "idempotencyKey is required");

  const existing = await env.DB.prepare("SELECT id FROM sessions WHERE idempotency_key=?").bind(body.idempotencyKey).first<{ id: string }>();
  if (existing) return c.json({ session: await sessionView(env, existing.id), replayed: true });

  const count = Number(body.count);
  if (!Number.isInteger(count) || count < 1 || count > 6) throw new HttpError(422, "Groups must be 1 to 6 people.");
  const [exp] = await loadExperiences(env, { id: body.experienceId });
  if (!exp || exp.status !== "active") throw new HttpError(422, "That experience is not active.");
  if (count < exp.minParticipants || count > exp.maxParticipants) throw new HttpError(422, `${exp.name} allows ${exp.minParticipants} to ${exp.maxParticipants} people.`);

  const enabled = exp.roles.filter((r) => r.enabled && r.minGroup <= count && count <= r.maxGroup);
  if (enabled.length < count)
    throw new HttpError(422, `${exp.name} has only ${enabled.length} enabled roles, but this group needs ${count}. Enable more roles in Edit.`);
  const roleIds = body.roleIds?.length ? body.roleIds : enabled.slice(0, count).map((r) => r.id);
  if (roleIds.length !== count) throw new HttpError(422, `Pick exactly ${count} roles.`);
  if (new Set(roleIds).size !== roleIds.length) throw new HttpError(422, "Each guest needs a different role.");
  const chosen = roleIds.map((id) => enabled.find((r) => r.id === id));
  if (chosen.some((r) => !r)) throw new HttpError(422, "One of the chosen roles is disabled or no longer exists.");

  // The Oracle reads each guest's panchang from their birth details. They are used for this request only: never stored.
  const readings = exp.id === ORACLE_ID ? picked_readings(body.births, picked0(chosen), count) : null;
  const printerId = body.printerId ?? "truck";
  const { profile } = await printerProfile(env, printerId);
  const sessionId = uid();
  const t = now();
  const guide: HostGuide = { setup: exp.setup, props: exp.props, music: exp.music, opening: exp.opening, closing: exp.closing, sequence: exp.sequence, notes: exp.notes };
  const picked = chosen as NonNullable<(typeof chosen)[number]>[];

  // Pin each role's graphic to its LATEST version now; later uploads never change these receipts.
  const assetFor = new Map<string, { versionId: string; mime: string } | null>();
  for (const role of picked) {
    let asset: { versionId: string; mime: string } | null = null;
    if (role.artKind === "asset" && role.assetId) {
      const av = await env.DB.prepare("SELECT id, mime FROM asset_versions WHERE asset_id=? ORDER BY version DESC LIMIT 1").bind(role.assetId).first<{ id: string; mime: string }>();
      if (av) asset = { versionId: av.id, mime: av.mime };
    }
    assetFor.set(role.id, asset);
  }

  // Session + receipts + original jobs go in ONE batch (a single D1 transaction).
  // The session number is reserved up front; a concurrent collision is retried.
  for (let attempt = 0; attempt < 4; attempt++) {
    const number = ((await env.DB.prepare("SELECT COALESCE(MAX(number),0) AS m FROM sessions").first<{ m: number }>())?.m ?? 0) + 1;
    const stmts: D1PreparedStatement[] = [
      env.DB.prepare(`INSERT INTO sessions (id,number,experience_id,experience_name,heading,participant_count,role_ids_json,printer_id,idempotency_key,guide_json,duration_seconds,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(sessionId, number, exp.id, exp.name, exp.heading, count, JSON.stringify(roleIds), printerId, body.idempotencyKey, JSON.stringify(guide), exp.durationSeconds, t),
    ];
    for (let i = 0; i < picked.length; i++) {
      const role = picked[i];
      const asset = assetFor.get(role.id) ?? null;
      const doc = buildReceiptDoc({
        heading: exp.heading, sessionNumber: number, position: i + 1, total: count, roleName: readings?.[i].name ?? role.name,
        description: readings?.[i].description ?? role.description, mission: readings?.[i].mission ?? role.mission, instruction: readings?.[i].instruction ?? role.instruction, artKind: role.artKind,
        asset, drawHeightMm: role.drawHeightMm, stampArea: role.stampArea, fieldLabel: role.fieldLabel, artLines: readings?.[i].art, profile,
      });
      const receiptId = uid();
      stmts.push(env.DB.prepare(`INSERT INTO receipts (id,session_id,position,total,role_id,role_name,heading,doc_json,content_hash,layout_version,asset_version_id,profile_json,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(receiptId, sessionId, i + 1, count, role.id, readings?.[i].name ?? role.name, exp.heading, JSON.stringify(doc), await sha256Hex(canonicalJson(doc)),
          LAYOUT_VERSION, asset?.versionId ?? null, JSON.stringify(profile), t));
      stmts.push(env.DB.prepare(`INSERT INTO print_jobs (id,receipt_id,session_id,printer_id,sequence,kind,state,idempotency_key,created_at)
        VALUES (?,?,?,?,?,'original','queued',?,?)`)
        .bind(uid(), receiptId, sessionId, printerId, i + 1, `${body.idempotencyKey}:orig:${i + 1}`, t));
    }
    stmts.push(auditStmt(env, "volunteer", "session.create", sessionId, { experience: exp.id, count, roleIds, number }));
    try {
      await env.DB.batch(stmts);
      c.executionCtx.waitUntil(wakePi(env));   // instant push; polling is the fallback
      return c.json({ session: await sessionView(env, sessionId), replayed: false }, 201);
    } catch (e) {
      if (isUniqueError(e, "idempotency_key")) {
        const again = await env.DB.prepare("SELECT id FROM sessions WHERE idempotency_key=?").bind(body.idempotencyKey).first<{ id: string }>();
        if (again) return c.json({ session: await sessionView(env, again.id), replayed: true });
      }
      if (isUniqueError(e, "sessions.number") && attempt < 3) continue;
      throw e;
    }
  }
  throw new HttpError(503, "Could not allocate a session number. Please tap Print again.");
});

// ---- timer ------------------------------------------------------------------

sessions.post("/:id/timer", async (c) => {
  const id = c.req.param("id");
  const { action } = await c.req.json<{ action: "start" | "pause" | "resume" | "finish" }>();
  const t = now();
  const db = c.env.DB;
  const stmt = {
    start: db.prepare("UPDATE sessions SET timer_state='running', timer_started_at=?, timer_elapsed_ms=0 WHERE id=? AND timer_state='idle'").bind(t, id),
    pause: db.prepare("UPDATE sessions SET timer_state='paused', timer_elapsed_ms=timer_elapsed_ms+(?-timer_started_at), timer_started_at=NULL WHERE id=? AND timer_state='running'").bind(t, id),
    resume: db.prepare("UPDATE sessions SET timer_state='running', timer_started_at=? WHERE id=? AND timer_state='paused'").bind(t, id),
    finish: db.prepare(`UPDATE sessions SET timer_state='finished', finished_at=?,
        timer_elapsed_ms=timer_elapsed_ms+CASE WHEN timer_state='running' THEN (?-timer_started_at) ELSE 0 END, timer_started_at=NULL
        WHERE id=? AND timer_state IN ('running','paused','idle')`).bind(t, t, id),
  }[action];
  if (!stmt) throw new HttpError(400, "Unknown timer action");
  await stmt.run();
  // a no-op (e.g. double-tap Start) is fine: the view below shows the true state
  return c.json({ session: await sessionView(c.env, id) });
});

// ---- reprint / retry / cancel / resolve ------------------------------------------

async function nextSequence(env: Env, sessionId: string | null) {
  const r = await env.DB.prepare("SELECT COALESCE(MAX(sequence),0) AS m FROM print_jobs WHERE session_id IS ?").bind(sessionId).first<{ m: number }>();
  return (r?.m ?? 0) + 1;
}

async function createReprint(env: Env, receiptId: string, key: string, seq: number, kind: "reprint" = "reprint") {
  const r = await env.DB.prepare("SELECT session_id FROM receipts WHERE id=?").bind(receiptId).first<{ session_id: string | null }>();
  if (!r) throw new HttpError(404, "Receipt not found");
  const printer = r.session_id
    ? (await env.DB.prepare("SELECT printer_id FROM sessions WHERE id=?").bind(r.session_id).first<{ printer_id: string }>())?.printer_id
    : (await env.DB.prepare("SELECT printer_id FROM print_jobs WHERE receipt_id=? LIMIT 1").bind(receiptId).first<{ printer_id: string }>())?.printer_id;
  return env.DB.prepare(`INSERT OR IGNORE INTO print_jobs (id,receipt_id,session_id,printer_id,sequence,kind,state,idempotency_key,created_at)
    VALUES (?,?,?,?,?,?,'queued',?,?)`).bind(uid(), receiptId, r.session_id, printer ?? "truck", seq, kind, key, now());
}

receiptsApi.post("/:id/reprint", async (c) => {
  const { idempotencyKey } = await c.req.json<{ idempotencyKey: string }>();
  if (!idempotencyKey || idempotencyKey.length < 8) throw new HttpError(400, "idempotencyKey is required");
  const rid = c.req.param("id");
  const rec = await c.env.DB.prepare("SELECT session_id FROM receipts WHERE id=?").bind(rid).first<{ session_id: string | null }>();
  if (!rec) throw new HttpError(404, "Receipt not found");
  const seq = await nextSequence(c.env, rec.session_id);
  await c.env.DB.batch([await createReprint(c.env, rid, idempotencyKey, seq), auditStmt(c.env, "volunteer", "receipt.reprint", rid, { key: idempotencyKey })]);
  c.executionCtx.waitUntil(wakePi(c.env));
  return c.json(rec.session_id ? { session: await sessionView(c.env, rec.session_id) } : { ok: true });
});

sessions.post("/:id/reprint-batch", async (c) => {
  const { idempotencyKey } = await c.req.json<{ idempotencyKey: string }>();
  if (!idempotencyKey || idempotencyKey.length < 8) throw new HttpError(400, "idempotencyKey is required");
  const sid = c.req.param("id");
  const recs = (await c.env.DB.prepare("SELECT id FROM receipts WHERE session_id=? ORDER BY position").bind(sid).all()).results as { id: string }[];
  if (!recs.length) throw new HttpError(404, "Session not found");
  let seq = await nextSequence(c.env, sid);
  const stmts: D1PreparedStatement[] = [];
  for (const r of recs) stmts.push(await createReprint(c.env, r.id, `${idempotencyKey}:${r.id}`, seq++));
  stmts.push(auditStmt(c.env, "volunteer", "session.reprint_batch", sid, { key: idempotencyKey }));
  await c.env.DB.batch(stmts);
  c.executionCtx.waitUntil(wakePi(c.env));
  return c.json({ session: await sessionView(c.env, sid) });
});

/** Only failures known to have happened BEFORE any printer bytes were sent go back in the queue. */
sessions.post("/:id/retry-safe-failures", async (c) => {
  const sid = c.req.param("id");
  const r = await c.env.DB.prepare("UPDATE print_jobs SET state='queued', attempts=0, error=NULL, finished_at=NULL WHERE session_id=? AND state='failed'").bind(sid).run();
  await audit(c.env, "volunteer", "session.retry_safe_failures", sid, { count: r.meta.changes });
  c.executionCtx.waitUntil(wakePi(c.env));
  return c.json({ retried: r.meta.changes, session: await sessionView(c.env, sid) });
});

jobsApi.post("/:id/cancel", async (c) => {
  const id = c.req.param("id");
  const r = await c.env.DB.prepare("UPDATE print_jobs SET state='cancelled', finished_at=? WHERE id=? AND state='queued'").bind(now(), id).run();
  if (!r.meta.changes) throw new HttpError(409, "This job already left the queue, so it cannot be cancelled. If paper is coming out, let it finish.");
  await audit(c.env, "volunteer", "job.cancel", id);
  const j = await c.env.DB.prepare("SELECT session_id FROM print_jobs WHERE id=?").bind(id).first<{ session_id: string | null }>();
  return c.json(j?.session_id ? { session: await sessionView(c.env, j.session_id) } : { ok: true });
});

jobsApi.post("/:id/resolve", async (c) => {
  const id = c.req.param("id");
  const { action, idempotencyKey } = await c.req.json<{ action: "mark_received" | "reprint"; idempotencyKey?: string }>();
  const job = await c.env.DB.prepare("SELECT * FROM print_jobs WHERE id=?").bind(id).first();
  if (!job) throw new HttpError(404, "Job not found");
  if (job.state !== "uncertain" || job.resolution) throw new HttpError(409, "This job is not waiting for a decision.");
  const t = now();
  if (action === "mark_received") {
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE print_jobs SET state='sent', resolution='host_marked_received', finished_at=? WHERE id=? AND state='uncertain' AND resolution IS NULL").bind(t, id),
      auditStmt(c.env, "volunteer", "job.mark_received", id),
    ]);
  } else if (action === "reprint") {
    const seq = await nextSequence(c.env, (job.session_id as string) ?? null);
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE print_jobs SET resolution='host_reprinted' WHERE id=? AND state='uncertain' AND resolution IS NULL").bind(id),
      await createReprint(c.env, job.receipt_id as string, idempotencyKey ?? `${id}:resolve-reprint`, seq),
      auditStmt(c.env, "volunteer", "job.reprint_after_uncertain", id),
    ]);
    c.executionCtx.waitUntil(wakePi(c.env));
  } else throw new HttpError(400, "action must be mark_received or reprint");
  return c.json(job.session_id ? { session: await sessionView(c.env, job.session_id as string) } : { ok: true });
});

