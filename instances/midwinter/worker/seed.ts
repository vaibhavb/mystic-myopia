import type { Env } from "./env";
import { BUNDLED_GRAPHICS } from "../shared/graphics";
import { PRINTER_PROFILES, headingFor, sha256Hex } from "../shared/receipt";
import { SEED_EXPERIENCES, SEED_LIGHTS, SEED_REWRITE } from "../shared/seed";
import { now } from "./util";

export const bundledAssetId = (key: string) => `asset-${key}`;
export const bundledVersionId = (key: string) => `av-${key}-1`;

let seeding: Promise<void> | null = null;

/** Idempotent. Runs once per empty database; later calls are a single cheap read. */
export function ensureSeeded(env: Env): Promise<void> {
  seeding ??= doSeed(env).catch((e) => { seeding = null; throw e; });
  return seeding;
}

/** Bump when you add a seeded experience. Only experiences that do not exist yet are inserted, so edits,
 *  archived items and roles a volunteer deleted are never overwritten or resurrected. */
const SEED_VERSION = 7;

async function doSeed(env: Env) {
  const row = await env.DB.prepare("SELECT value FROM meta WHERE key='seed_version'").first<{ value: string }>();
  const legacy = await env.DB.prepare("SELECT value FROM meta WHERE key='seeded'").first();
  const have = row ? Number(row.value) : legacy ? 1 : 0;
  if (have >= SEED_VERSION) return;
  const existing = new Set(((await env.DB.prepare("SELECT id FROM experiences").all()).results as { id: string }[]).map((r) => r.id));
  const t = now();
  const stmts: D1PreparedStatement[] = [];
  const db = env.DB;

  // Version 2 reworked some experiences: replace those (roles first) so the new text is seeded. Sessions keep their own frozen receipts.
  for (const [v, ids] of Object.entries(SEED_REWRITE))
    if (have < Number(v)) for (const id of ids) {
      stmts.push(db.prepare("DELETE FROM roles WHERE experience_id=?").bind(id), db.prepare("DELETE FROM experiences WHERE id=?").bind(id));
      existing.delete(id);
    }

  for (const p of PRINTER_PROFILES)
    stmts.push(db.prepare("INSERT OR IGNORE INTO printer_profiles (id,name,paper_mm,dots_width,cols,image_max_height,feed_lines,cut_supported,dots_per_mm) VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(p.id, p.name, p.paperMm, p.dotsWidth, p.cols, p.imageMaxHeight, p.feedLines, p.cutSupported ? 1 : 0, p.dotsPerMm));
  stmts.push(db.prepare("INSERT OR IGNORE INTO printers (id,name,mode,profile_id,created_at) VALUES ('truck','Table printer','mock','58mm',?)").bind(t));

  for (const g of BUNDLED_GRAPHICS) {
    const svg = g.svg();
    const bytes = new TextEncoder().encode(svg);
    const key = `assets/${bundledAssetId(g.key)}/v1`;
    await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: "image/svg+xml" } });
    stmts.push(db.prepare("INSERT OR IGNORE INTO assets (id,name,source,attribution,license_note,original,created_at) VALUES (?,?,?,?,?,1,?)")
      .bind(bundledAssetId(g.key), g.name, "Original installation artwork", "Mystic Myopia", "Original work; Escher-inspired, not by M.C. Escher.", t));
    stmts.push(db.prepare("INSERT OR IGNORE INTO asset_versions (id,asset_id,version,r2_key,mime,sha256,bytes,created_at) VALUES (?,?,?,?,?,?,?,?)")
      .bind(bundledVersionId(g.key), bundledAssetId(g.key), 1, key, "image/svg+xml", await sha256Hex(bytes.buffer as ArrayBuffer), bytes.byteLength, t));
  }

  SEED_EXPERIENCES.forEach((e, i) => {
    if (existing.has(e.id)) return;
    stmts.push(db.prepare(`INSERT OR IGNORE INTO experiences
      (id,name,heading,description,icon,status,display_order,duration_seconds,min_participants,max_participants,setup,props,music,opening,closing,sequence_json,notes,light_color,revision,created_at,updated_at)
      VALUES (?,?,?,?,?,'active',?,?,?,6,?,?,?,?,?,?,?,?,1,?,?)`)
      .bind(e.id, e.name, headingFor(e.name), e.description, e.icon, i, e.durationSeconds ?? 180, e.minParticipants ?? 1, e.setup, e.props, e.music, e.opening, e.closing, JSON.stringify(e.sequence), e.notes, SEED_LIGHTS[e.id] ?? "", t, t));
    e.roles.forEach((r, j) => {
      stmts.push(db.prepare(`INSERT OR IGNORE INTO roles
        (id,experience_id,name,description,mission,instruction,enabled,position,art_kind,asset_id,draw_height_mm,stamp_area,field_label,min_group,max_group)
        VALUES (?,?,?,?,?,?,1,?,?,?,?,?,?,?,?)`)
        .bind(`${e.id}-r${j + 1}`, e.id, r.name, r.description, r.mission, r.instruction ?? "", j,
          r.artKind ?? "none", r.graphic ? bundledAssetId(r.graphic) : null, r.drawHeightMm ?? 0, r.stampArea ? 1 : 0, r.fieldLabel ?? "", r.minGroup ?? 1, r.maxGroup ?? 6));
    });
  });
  SEED_EXPERIENCES.forEach((e, i) => stmts.push(db.prepare("UPDATE experiences SET display_order=? WHERE id=?").bind(i, e.id)));
  stmts.push(db.prepare("INSERT OR IGNORE INTO meta (key,value) VALUES ('seeded',?)").bind(String(t)));
  stmts.push(db.prepare("INSERT INTO meta (key,value) VALUES ('seed_version',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(String(SEED_VERSION)));
  await db.batch(stmts);
}
