import { Hono } from "hono";
import type { AppEnv, Env } from "./env";
import { headingFor, nameAdvice, normalizeName } from "../shared/receipt";
import type { Experience, Role } from "../shared/types";
import { HttpError, audit, experienceFromRow, now, roleFromRow, uid } from "./util";

export const experiences = new Hono<AppEnv>();

const MIN_ACTIVE_ROLES = 6;
const EVENT_MIN = 4;
const EVENT_MAX = 6;

export async function loadExperiences(env: Env, opts: { id?: string; includeArchived?: boolean } = {}): Promise<Experience[]> {
  const where = opts.id ? "WHERE id = ?" : opts.includeArchived ? "" : "WHERE status != 'archived'";
  const q = env.DB.prepare(`SELECT * FROM experiences ${where} ORDER BY display_order, created_at`);
  const rows = (opts.id ? await q.bind(opts.id).all() : await q.all()).results;
  if (!rows.length) return [];
  const roleRows = (await env.DB.prepare("SELECT * FROM roles ORDER BY experience_id, position").all()).results;
  const byExp = new Map<string, Role[]>();
  for (const r of roleRows) {
    const role = roleFromRow(r);
    (byExp.get(role.experienceId) ?? byExp.set(role.experienceId, []).get(role.experienceId)!).push(role);
  }
  return rows.map((r) => experienceFromRow(r, byExp.get(r.id as string) ?? []));
}

export interface FieldError { field: string; message: string }

export function validateExperience(e: Partial<Experience> & { roles?: Partial<Role>[] }, forStatus: string): FieldError[] {
  const errs: FieldError[] = [];
  const name = normalizeName(e.name ?? "");
  if (!name) errs.push({ field: "name", message: "Give the experience a short name." });
  else if (name.length > 32) errs.push({ field: "name", message: "Keep the name under 32 characters; use the description for longer titles." });
  if ((e.durationSeconds ?? 300) < 30 || (e.durationSeconds ?? 300) > 3600)
    errs.push({ field: "durationSeconds", message: "Duration must be between 30 and 3600 seconds." });
  if ((e.minParticipants ?? EVENT_MIN) < EVENT_MIN || (e.maxParticipants ?? EVENT_MAX) > EVENT_MAX || (e.minParticipants ?? EVENT_MIN) > (e.maxParticipants ?? EVENT_MAX))
    errs.push({ field: "participants", message: "This event only allows groups of 4 to 6." });
  if (e.lightColor && !/^#[0-9a-fA-F]{6}$/.test(e.lightColor)) errs.push({ field: "lightColor", message: "Pick a light color." });
  if (e.lightBrightness != null && (e.lightBrightness < 1 || e.lightBrightness > 100)) errs.push({ field: "lightBrightness", message: "Brightness is 1 to 100." });
  const roles = e.roles ?? [];
  roles.forEach((r, i) => {
    if (!r.name?.trim()) errs.push({ field: `roles.${i}.name`, message: "Every role needs a name." });
    if (r.drawHeightMm != null && (r.drawHeightMm < 0 || r.drawHeightMm > 200))
      errs.push({ field: `roles.${i}.drawHeightMm`, message: "Drawing space must be 0 to 200 mm." });
  });
  if (forStatus === "active") {
    const enabled = roles.filter((r) => r.enabled !== false);
    if (enabled.length < MIN_ACTIVE_ROLES)
      errs.push({ field: "roles", message: `An active experience needs at least ${MIN_ACTIVE_ROLES} enabled roles so every group size works (it has ${enabled.length}).` });
    enabled.forEach((r) => {
      if (!r.mission?.trim()) {
        const i = roles.indexOf(r);
        errs.push({ field: `roles.${i}.mission`, message: `"${r.name}" needs a mission before this can be published.` });
      }
    });
  }
  return errs;
}

experiences.get("/", async (c) => {
  const includeArchived = c.req.query("archived") === "1";
  const list = await loadExperiences(c.env, { includeArchived });
  return c.json({ experiences: list, advice: undefined });
});

experiences.get("/:id", async (c) => {
  const [e] = await loadExperiences(c.env, { id: c.req.param("id") });
  if (!e) throw new HttpError(404, "Experience not found");
  return c.json({ experience: e });
});

function roleStatements(env: Env, expId: string, roles: Partial<Role>[]) {
  const stmts: D1PreparedStatement[] = [];
  const keep: string[] = [];
  roles.forEach((r, i) => {
    const id = r.id && !r.id.startsWith("new-") ? r.id : uid();
    keep.push(id);
    stmts.push(env.DB.prepare(`INSERT INTO roles
      (id,experience_id,name,description,mission,instruction,enabled,position,art_kind,asset_id,draw_height_mm,stamp_area,field_label)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description, mission=excluded.mission,
        instruction=excluded.instruction, enabled=excluded.enabled, position=excluded.position, art_kind=excluded.art_kind,
        asset_id=excluded.asset_id, draw_height_mm=excluded.draw_height_mm, stamp_area=excluded.stamp_area, field_label=excluded.field_label
      WHERE roles.experience_id = excluded.experience_id`)
      .bind(id, expId, (r.name ?? "").trim(), r.description ?? "", r.mission ?? "", r.instruction ?? "",
        r.enabled === false ? 0 : 1, i, r.artKind ?? "none", r.artKind === "asset" ? r.assetId ?? null : null,
        Math.max(0, Math.round(r.drawHeightMm ?? 0)), r.stampArea ? 1 : 0, r.fieldLabel ?? ""));
  });
  const placeholders = keep.map(() => "?").join(",");
  stmts.unshift(env.DB.prepare(`DELETE FROM roles WHERE experience_id = ? ${keep.length ? `AND id NOT IN (${placeholders})` : ""}`).bind(expId, ...keep));
  return stmts;
}

experiences.post("/", async (c) => {
  const body = await c.req.json<Partial<Experience> & { roles?: Partial<Role>[] }>();
  const status = "draft"; // new experiences always start as drafts; Activate is explicit
  const errs = validateExperience(body, status);
  if (errs.length) return c.json({ error: "Please fix the highlighted fields.", errors: errs }, 422);
  const id = "exp-" + uid().slice(0, 8);
  const name = normalizeName(body.name!);
  const t = now();
  const order = ((await c.env.DB.prepare("SELECT COALESCE(MAX(display_order),-1)+1 AS n FROM experiences").first<{ n: number }>())?.n) ?? 0;
  await c.env.DB.batch([
    c.env.DB.prepare(`INSERT INTO experiences
      (id,name,heading,description,icon,status,display_order,duration_seconds,min_participants,max_participants,setup,props,music,opening,closing,sequence_json,notes,light_color,light_brightness,revision,created_at,updated_at)
      VALUES (?,?,?,?,?,'draft',?,?,4,6,?,?,?,?,?,?,?,?,?,1,?,?)`)
      .bind(id, name, headingFor(name), body.description ?? "", body.icon ?? "star", order, body.durationSeconds ?? 300,
        body.setup ?? "", body.props ?? "", body.music ?? "", body.opening ?? "", body.closing ?? "",
        JSON.stringify(body.sequence ?? []), body.notes ?? "", body.lightColor ?? "", body.lightBrightness ?? 80, t, t),
    ...roleStatements(c.env, id, body.roles ?? []),
  ]);
  await audit(c.env, "volunteer", "experience.create", id);
  const [e] = await loadExperiences(c.env, { id });
  return c.json({ experience: e, advice: nameAdvice(name) }, 201);
});

experiences.patch("/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json<Partial<Experience> & { roles?: Partial<Role>[]; revision: number }>();
  const [cur] = await loadExperiences(c.env, { id });
  if (!cur) throw new HttpError(404, "Experience not found");
  if (typeof body.revision !== "number") throw new HttpError(400, "revision is required");
  if (body.revision !== cur.revision)
    return c.json({ error: "Someone else saved changes to this experience first.", code: "revision_conflict", current: cur }, 409);

  const merged = { ...cur, ...body, roles: body.roles ?? cur.roles } as Experience;
  const status = body.status ?? cur.status;
  const errs = validateExperience(merged, status);
  if (errs.length) return c.json({ error: "Please fix the highlighted fields.", errors: errs }, 422);

  const name = normalizeName(merged.name);
  const t = now();
  // Compare-and-set on revision: only one of two concurrent writers can win.
  const res = await c.env.DB.prepare(`UPDATE experiences SET name=?, heading=?, description=?, icon=?, status=?, display_order=?,
      duration_seconds=?, setup=?, props=?, music=?, opening=?, closing=?, sequence_json=?, notes=?, light_color=?, light_brightness=?, revision=revision+1, updated_at=?
      WHERE id=? AND revision=?`)
    .bind(name, headingFor(name), merged.description ?? "", merged.icon ?? "star", status, merged.displayOrder,
      merged.durationSeconds, merged.setup ?? "", merged.props ?? "", merged.music ?? "", merged.opening ?? "",
      merged.closing ?? "", JSON.stringify(merged.sequence ?? []), merged.notes ?? "", merged.lightColor ?? "", merged.lightBrightness ?? 80, t, id, body.revision).run();
  if (!res.meta.changes) {
    const [latest] = await loadExperiences(c.env, { id });
    return c.json({ error: "Someone else saved changes to this experience first.", code: "revision_conflict", current: latest }, 409);
  }
  if (body.roles) await c.env.DB.batch(roleStatements(c.env, id, body.roles));
  const [e] = await loadExperiences(c.env, { id });
  await c.env.DB.prepare("INSERT INTO experience_revisions (experience_id,revision,snapshot_json,created_at) VALUES (?,?,?,?)")
    .bind(id, e.revision, JSON.stringify(e), t).run();
  await audit(c.env, "volunteer", "experience.update", id, { revision: e.revision, status });
  return c.json({ experience: e, advice: nameAdvice(name) });
});

experiences.post("/:id/duplicate", async (c) => {
  const [src] = await loadExperiences(c.env, { id: c.req.param("id") });
  if (!src) throw new HttpError(404, "Experience not found");
  const id = "exp-" + uid().slice(0, 8);
  const name = `${src.name} Copy`.slice(0, 32);
  const t = now();
  const order = ((await c.env.DB.prepare("SELECT COALESCE(MAX(display_order),-1)+1 AS n FROM experiences").first<{ n: number }>())?.n) ?? 0;
  await c.env.DB.batch([
    c.env.DB.prepare(`INSERT INTO experiences
      (id,name,heading,description,icon,status,display_order,duration_seconds,min_participants,max_participants,setup,props,music,opening,closing,sequence_json,notes,light_color,light_brightness,revision,created_at,updated_at)
      VALUES (?,?,?,?,?,'draft',?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`)
      .bind(id, name, headingFor(name), src.description, src.icon, order, src.durationSeconds, src.minParticipants, src.maxParticipants,
        src.setup, src.props, src.music, src.opening, src.closing, JSON.stringify(src.sequence), src.notes, src.lightColor, src.lightBrightness, t, t),
    ...roleStatements(c.env, id, src.roles.map((r) => ({ ...r, id: undefined }))),
  ]);
  await audit(c.env, "volunteer", "experience.duplicate", id, { from: src.id });
  const [e] = await loadExperiences(c.env, { id });
  return c.json({ experience: e }, 201);
});

experiences.post("/:id/archive", async (c) => {
  const id = c.req.param("id");
  const r = await c.env.DB.prepare("UPDATE experiences SET status='archived', revision=revision+1, updated_at=? WHERE id=? AND status!='archived'").bind(now(), id).run();
  if (!r.meta.changes) throw new HttpError(404, "Experience not found or already archived");
  await audit(c.env, "volunteer", "experience.archive", id);
  const [e] = await loadExperiences(c.env, { id });
  return c.json({ experience: e });
});

experiences.post("/:id/restore", async (c) => {
  const id = c.req.param("id");
  const [cur] = await loadExperiences(c.env, { id });
  if (!cur || cur.status !== "archived") throw new HttpError(404, "Archived experience not found");
  // Restore as a draft: activating again is an explicit, validated step.
  await c.env.DB.prepare("UPDATE experiences SET status='draft', revision=revision+1, updated_at=? WHERE id=?").bind(now(), id).run();
  await audit(c.env, "volunteer", "experience.restore", id);
  const [e] = await loadExperiences(c.env, { id });
  return c.json({ experience: e });
});

experiences.post("/reorder", async (c) => {
  const { ids } = await c.req.json<{ ids: string[] }>();
  if (!Array.isArray(ids)) throw new HttpError(400, "ids required");
  await c.env.DB.batch(ids.map((id, i) => c.env.DB.prepare("UPDATE experiences SET display_order=? WHERE id=?").bind(i, id)));
  return c.json({ ok: true });
});
