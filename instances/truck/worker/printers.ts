import { Hono } from "hono";
import type { AppEnv, Env } from "./env";
import { num } from "./env";
import type { PrinterStatus } from "../shared/types";
import { LAYOUT_VERSION } from "../shared/types";
import { buildReceiptDoc, canonicalJson, sha256Hex } from "../shared/receipt";
import { loadExperiences } from "./experiences";
import { settleLeases, settleMock } from "./sessions";
import { HttpError, audit, auditStmt, now, profileFromRow, uid } from "./util";
import { ANIMATIONS, IDLE_SCENE, checkTunnel, sendScene, wakePi } from "./push";

export const printers = new Hono<AppEnv>();

export async function printerStatus(env: Env, id: string): Promise<PrinterStatus> {
  const p = await env.DB.prepare(`SELECT p.*, pp.name AS pp_name, pp.paper_mm, pp.dots_width, pp.cols, pp.image_max_height, pp.feed_lines, pp.cut_supported, pp.dots_per_mm, pp.id AS pp_id
    FROM printers p JOIN printer_profiles pp ON pp.id=p.profile_id WHERE p.id=?`).bind(id).first();
  if (!p) throw new HttpError(404, "Printer not found");
  await settleLeases(env, id);
  await settleMock(env, id);
  const dev = await env.DB.prepare("SELECT * FROM devices WHERE printer_id=? AND revoked_at IS NULL ORDER BY last_seen_at DESC LIMIT 1").bind(id).first();
  const t = now();
  const offlineMs = num(env.HEARTBEAT_OFFLINE_SECONDS, 45) * 1000;
  const lastSeen = (dev?.last_seen_at as number) ?? null;
  const agentOnline = lastSeen != null && t - lastSeen < offlineMs;
  let hb: { printer?: { state?: string; detail?: string }; adapter?: string; agentVersion?: string; lights?: { configured?: number; reachable?: number; disabled?: boolean; devices?: { online?: boolean; on?: boolean; color?: string; sku?: string }[] } } = {};
  try { hb = dev?.heartbeat_json ? JSON.parse(dev.heartbeat_json as string) : {}; } catch { /* ignore */ }
  const mode = p.mode as "mock" | "hardware";
  let printerState: PrinterStatus["printerState"];
  if (mode === "mock") printerState = "mock";
  else if (!agentOnline) printerState = "unknown";
  else {
    const s = hb.printer?.state;
    // An online agent that cannot check the printer must NOT be shown as ready.
    printerState = s === "ready" || s === "no_paper" || s === "offline" || s === "error" ? s : "unknown";
  }
  const counts = await env.DB.prepare(`SELECT
      SUM(CASE WHEN state IN ('queued','claimed','sending') THEN 1 ELSE 0 END) AS depth,
      SUM(CASE WHEN state='uncertain' AND resolution IS NULL THEN 1 ELSE 0 END) AS unc
      FROM print_jobs WHERE printer_id=?`).bind(id).first<{ depth: number | null; unc: number | null }>();
  const L = hb.lights;
  const lights: PrinterStatus["lights"] = !agentOnline || !L ? { state: "unknown", configured: 0, reachable: 0, detail: agentOnline ? "Pi has not reported lights yet" : "Pi offline" }
    : !L.configured ? { state: "none", configured: 0, reachable: 0, detail: L.disabled ? "lights disabled on the Pi" : "no lights found" }
    : L.reachable === L.configured ? { state: "ready", configured: L.configured, reachable: L.reachable ?? 0, detail: L.devices?.map((d) => `${d.sku ?? "light"} ${d.on ? d.color : "off"}`).join(", ") ?? null }
    : { state: "unreachable", configured: L.configured, reachable: L.reachable ?? 0, detail: `${L.reachable ?? 0} of ${L.configured} answering. Is LAN Control on and the light powered?` };
  return {
    printerId: id, name: p.name as string, mode,
    profile: profileFromRow({ ...p, id: p.pp_id, name: p.pp_name }),
    agentOnline, lastSeenAt: lastSeen, printerState, printerDetail: hb.printer?.detail ?? null,
    adapter: hb.adapter ?? null, agentVersion: hb.agentVersion ?? null,
    queueDepth: counts?.depth ?? 0, uncertainCount: counts?.unc ?? 0,
    lights,
    tunnel: { configured: !!(env.PI_PUSH_URL && env.PI_PUSH_SECRET), reachable: null, ms: null, detail: null },
    serverNow: t,
  };
}

printers.get("/", async (c) => {
  const ids = (await c.env.DB.prepare("SELECT id FROM printers ORDER BY created_at").all()).results as { id: string }[];
  const profiles = (await c.env.DB.prepare("SELECT * FROM printer_profiles ORDER BY paper_mm").all()).results.map(profileFromRow);
  return c.json({ printers: await Promise.all(ids.map((i) => printerStatus(c.env, i.id))), profiles });
});

printers.get("/:id/status", async (c) => {
  const st = await printerStatus(c.env, c.req.param("id"));
  if (c.req.query("live") === "1") st.tunnel = await checkTunnel(c.env); // asks the Pi through the tunnel
  return c.json({ status: st });
});

printers.patch("/:id", async (c) => {
  const id = c.req.param("id");
  const b = await c.req.json<{ mode?: "mock" | "hardware"; profileId?: string; name?: string }>();
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (b.mode) {
    if (b.mode !== "mock" && b.mode !== "hardware") throw new HttpError(400, "mode must be mock or hardware");
    sets.push("mode=?"); vals.push(b.mode);
  }
  if (b.profileId) {
    const ok = await c.env.DB.prepare("SELECT 1 AS x FROM printer_profiles WHERE id=?").bind(b.profileId).first();
    if (!ok) throw new HttpError(400, "Unknown paper profile");
    sets.push("profile_id=?"); vals.push(b.profileId);
  }
  if (b.name?.trim()) { sets.push("name=?"); vals.push(b.name.trim().slice(0, 40)); }
  if (!sets.length) throw new HttpError(400, "Nothing to change");
  const r = await c.env.DB.prepare(`UPDATE printers SET ${sets.join(", ")} WHERE id=?`).bind(...vals, id).run();
  if (!r.meta.changes) throw new HttpError(404, "Printer not found");
  await audit(c.env, "volunteer", "printer.update", id, b);
  return c.json({ status: await printerStatus(c.env, id) });
});

// Test print: one role (or plain text) on the chosen printer, no guest session.
printers.post("/:id/test", async (c) => {
  const id = c.req.param("id");
  const { roleId, idempotencyKey } = await c.req.json<{ roleId?: string; idempotencyKey: string }>();
  if (!idempotencyKey || idempotencyKey.length < 8) throw new HttpError(400, "idempotencyKey is required");
  const dup = await c.env.DB.prepare("SELECT receipt_id FROM print_jobs WHERE idempotency_key=?").bind(idempotencyKey).first();
  if (dup) return c.json({ ok: true, replayed: true });
  const st = await printerStatus(c.env, id);
  const label = st.mode === "mock" ? "*** MOCK TEST - NOT PRINTED ***" : "*** HARDWARE TEST PRINT ***";
  let doc;
  let assetVersionId: string | null = null;
  if (roleId) {
    const exps = await loadExperiences(c.env, { includeArchived: true });
    const exp = exps.find((e) => e.roles.some((r) => r.id === roleId));
    const role = exp?.roles.find((r) => r.id === roleId);
    if (!exp || !role) throw new HttpError(404, "Role not found");
    let asset = null;
    if (role.artKind === "asset" && role.assetId) {
      const av = await c.env.DB.prepare("SELECT id, mime FROM asset_versions WHERE asset_id=? ORDER BY version DESC LIMIT 1").bind(role.assetId).first<{ id: string; mime: string }>();
      if (av) { asset = { versionId: av.id, mime: av.mime }; assetVersionId = av.id; }
    }
    doc = buildReceiptDoc({
      heading: exp.heading, sessionNumber: null, position: 1, total: 1, roleName: role.name, description: role.description,
      mission: role.mission, instruction: role.instruction, artKind: role.artKind, asset, drawHeightMm: role.drawHeightMm,
      stampArea: role.stampArea, fieldLabel: role.fieldLabel, profile: st.profile, testLabel: label,
    });
  } else {
    doc = buildReceiptDoc({
      heading: "MYSTIC MYOPIA", sessionNumber: null, position: 1, total: 1, roleName: "Test", description: "Printer check",
      mission: "If you can read this, the printer, the Pi and the cloud are all talking. The quick brown fox jumps over the lazy dog 0123456789.",
      instruction: "", artKind: "none", asset: null, drawHeightMm: 0, stampArea: false, fieldLabel: "", profile: st.profile, testLabel: label,
    });
  }
  const receiptId = uid();
  const t = now();
  await c.env.DB.batch([
    c.env.DB.prepare(`INSERT INTO receipts (id,session_id,position,total,role_id,role_name,heading,doc_json,content_hash,layout_version,asset_version_id,profile_json,created_at)
      VALUES (?,NULL,1,1,?,?,?,?,?,?,?,?,?)`)
      .bind(receiptId, roleId ?? null, roleId ? "Test" : "Test", "TEST", JSON.stringify(doc), await sha256Hex(canonicalJson(doc)), LAYOUT_VERSION, assetVersionId, JSON.stringify(st.profile), t),
    c.env.DB.prepare(`INSERT INTO print_jobs (id,receipt_id,session_id,printer_id,sequence,kind,state,idempotency_key,created_at)
      VALUES (?,?,NULL,?,1,'test','queued',?,?)`).bind(uid(), receiptId, id, idempotencyKey, t),
    auditStmt(c.env, "volunteer", "printer.test", id, { roleId: roleId ?? null }),
  ]);
  c.executionCtx.waitUntil(wakePi(c.env));
  return c.json({ ok: true, receiptId, mock: st.mode === "mock", doc }, 201);
});

// Try the lights without a session: { experienceId } for that scene, { idle: true } for the idle glow.
printers.post("/:id/lights", async (c) => {
  const b = await c.req.json<{ experienceId?: string; idle?: boolean; on?: boolean; color?: string; brightness?: number; animation?: string }>();
  let scene;
  if (b.on === false) scene = { on: false };
  else if (b.animation) {
    if (!(ANIMATIONS as readonly string[]).includes(b.animation)) throw new HttpError(400, `Unknown animation. Try: ${ANIMATIONS.join(", ")}`);
    scene = { animation: b.animation as (typeof ANIMATIONS)[number], brightness: Math.max(1, Math.min(100, Math.round(b.brightness ?? 80))) };
  }
  else if (b.color) {
    if (!/^#[0-9a-fA-F]{6}$/.test(b.color)) throw new HttpError(400, "color must be #rrggbb");
    scene = { color: b.color, brightness: Math.max(1, Math.min(100, Math.round(b.brightness ?? 80))) };
  }
  else if (b.idle) scene = IDLE_SCENE;
  else {
    const [e] = await loadExperiences(c.env, { id: b.experienceId ?? "" });
    if (!e) throw new HttpError(404, "Experience not found");
    if (!e.lightColor) throw new HttpError(422, `${e.name} has no light color yet. Set one in Edit.`);
    scene = { color: e.lightColor, brightness: e.lightBrightness };
  }
  const ok = await sendScene(c.env, scene);
  if (!ok) throw new HttpError(502, "Could not reach the Pi through the tunnel, so the lights did not change.");
  return c.json({ ok: true });
});
