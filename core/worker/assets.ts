import { Hono } from "hono";
import type { AppEnv } from "./env";
import { HttpError, audit, now, sha256Bytes, uid } from "./util";

export const assets = new Hono<AppEnv>();

const MAX_BYTES = 2 * 1024 * 1024;

/** Reject (rather than try to repair) SVGs that could script or fetch anything. */
export function checkSvg(text: string): string | null {
  if (!/<svg[\s>]/i.test(text)) return "That file is not an SVG.";
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) return "SVGs with DOCTYPE or entities are not allowed.";
  if (/<\s*(script|foreignObject|iframe|object|embed|audio|video|animate|set)\b/i.test(text)) return "SVGs with scripts, embedded content or animation are not allowed.";
  if (/\son\w+\s*=/i.test(text)) return "SVGs with event handlers are not allowed.";
  if (/javascript:/i.test(text)) return "SVGs with javascript: links are not allowed.";
  for (const m of text.matchAll(/(?:xlink:)?href\s*=\s*["']([^"']*)["']/gi)) {
    const v = m[1].trim();
    if (!(v.startsWith("#") || /^data:image\/(png|jpeg);base64,/i.test(v))) return "SVGs may not reference external resources.";
  }
  if (/url\(\s*["']?\s*(https?:|\/\/|file:)/i.test(text) || /@import/i.test(text)) return "SVGs may not load external resources.";
  return null;
}

function sniff(b: Uint8Array): "image/png" | "image/jpeg" | "image/svg+xml" | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  const head = new TextDecoder().decode(b.subarray(0, 512)).toLowerCase();
  if (head.includes("<svg") || head.includes("<?xml")) return "image/svg+xml";
  return null;
}

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/svg+xml": "svg" };

assets.get("/", async (c) => {
  const rows = (await c.env.DB.prepare(`SELECT a.*, v.id AS vid, v.version AS vnum, v.mime AS vmime FROM assets a
    LEFT JOIN asset_versions v ON v.asset_id=a.id AND v.version=(SELECT MAX(version) FROM asset_versions WHERE asset_id=a.id)
    ORDER BY a.created_at DESC`).all()).results;
  return c.json({
    assets: rows.map((a) => ({
      id: a.id, name: a.name, source: a.source, attribution: a.attribution, licenseNote: a.license_note,
      original: !!a.original, latestVersionId: a.vid ?? null, latestVersion: a.vnum ?? null, mime: a.vmime ?? null,
    })),
  });
});

assets.post("/", async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Choose an image file to upload.");
  if (file.size > MAX_BYTES) throw new HttpError(413, "Images must be under 2 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniff(bytes);
  if (!mime) throw new HttpError(415, "Only PNG, JPEG or SVG images are supported.");
  if (mime === "image/svg+xml") {
    const problem = checkSvg(new TextDecoder().decode(bytes));
    if (problem) throw new HttpError(422, problem);
  }
  const str = (k: string) => String(form.get(k) ?? "").trim();
  const licenseNote = str("licenseNote");
  const attribution = str("attribution");
  const name = str("name") || file.name.replace(/\.[^.]+$/, "") || "Untitled artwork";
  if (!licenseNote && !attribution && form.get("original") !== "1")
    throw new HttpError(422, "Record where this artwork came from: add attribution or a licence/permission note (or mark it as your own original).");

  let assetId = str("assetId");
  const t = now();
  let version = 1;
  if (assetId) {
    const m = await c.env.DB.prepare("SELECT MAX(version) AS m FROM asset_versions WHERE asset_id=?").bind(assetId).first<{ m: number | null }>();
    if (m?.m == null) throw new HttpError(404, "Asset not found");
    version = m.m + 1;
  } else assetId = "asset-" + uid().slice(0, 8);

  const versionId = "av-" + uid().slice(0, 12);
  const key = `assets/${assetId}/v${version}.${EXT[mime]}`;
  await c.env.BUCKET.put(key, bytes, { httpMetadata: { contentType: mime } });
  const stmts = [];
  if (version === 1)
    stmts.push(c.env.DB.prepare("INSERT INTO assets (id,name,source,attribution,license_note,original,created_at) VALUES (?,?,?,?,?,?,?)")
      .bind(assetId, name, str("source"), attribution, licenseNote, form.get("original") === "1" ? 1 : 0, t));
  else
    stmts.push(c.env.DB.prepare("UPDATE assets SET name=?, source=?, attribution=?, license_note=? WHERE id=?").bind(name, str("source"), attribution, licenseNote, assetId));
  stmts.push(c.env.DB.prepare("INSERT INTO asset_versions (id,asset_id,version,r2_key,mime,sha256,bytes,created_at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(versionId, assetId, version, key, mime, await sha256Bytes(bytes.buffer as ArrayBuffer), bytes.byteLength, t));
  await c.env.DB.batch(stmts);
  await audit(c.env, "volunteer", "asset.upload", assetId, { version, mime });
  return c.json({ assetId, versionId, version }, 201);
});

/** Serves asset bytes to the volunteer app (previews). SVG is sandboxed so it can never run script. */
assets.get("/versions/:id", async (c) => {
  const av = await c.env.DB.prepare("SELECT * FROM asset_versions WHERE id=?").bind(c.req.param("id")).first();
  if (!av) throw new HttpError(404, "Asset version not found");
  const obj = await c.env.BUCKET.get(av.r2_key as string);
  if (!obj) throw new HttpError(404, "Asset bytes missing");
  return new Response(obj.body, {
    headers: {
      "Content-Type": av.mime as string,
      "Cache-Control": "private, max-age=31536000, immutable", // versions are immutable
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    },
  });
});
