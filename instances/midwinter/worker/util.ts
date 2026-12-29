import type { Env } from "./env";
import type { Experience, Job, PrinterProfile, Role, SequenceStep } from "../shared/types";

export const now = () => Date.now();
export const uid = () => crypto.randomUUID();

export class HttpError extends Error {
  constructor(public status: number, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}

type Row = Record<string, unknown>;

export function roleFromRow(r: Row): Role {
  return {
    id: r.id as string,
    experienceId: r.experience_id as string,
    name: r.name as string,
    description: r.description as string,
    mission: r.mission as string,
    instruction: r.instruction as string,
    enabled: !!r.enabled,
    position: r.position as number,
    artKind: r.art_kind as Role["artKind"],
    assetId: (r.asset_id as string) ?? null,
    drawHeightMm: r.draw_height_mm as number,
    stampArea: !!r.stamp_area,
    fieldLabel: r.field_label as string,
    minGroup: (r.min_group as number) ?? 1,
    maxGroup: (r.max_group as number) ?? 6,
  };
}

export function experienceFromRow(r: Row, roles: Role[]): Experience {
  let sequence: SequenceStep[] = [];
  try { sequence = JSON.parse(r.sequence_json as string); } catch { /* keep empty */ }
  return {
    id: r.id as string,
    name: r.name as string,
    heading: r.heading as string,
    description: r.description as string,
    icon: r.icon as string,
    status: r.status as Experience["status"],
    displayOrder: r.display_order as number,
    durationSeconds: r.duration_seconds as number,
    minParticipants: r.min_participants as number,
    maxParticipants: r.max_participants as number,
    setup: r.setup as string,
    props: r.props as string,
    music: r.music as string,
    opening: r.opening as string,
    closing: r.closing as string,
    sequence,
    notes: r.notes as string,
    lightColor: (r.light_color as string) ?? "",
    lightBrightness: (r.light_brightness as number) ?? 80,
    revision: r.revision as number,
    roles,
    createdAt: r.created_at as number,
    updatedAt: r.updated_at as number,
  };
}

export function jobFromRow(r: Row): Job {
  return {
    id: r.id as string,
    receiptId: r.receipt_id as string,
    sessionId: (r.session_id as string) ?? null,
    printerId: r.printer_id as string,
    sequence: r.sequence as number,
    kind: r.kind as Job["kind"],
    state: r.state as Job["state"],
    resolution: (r.resolution as string) ?? null,
    attempts: r.attempts as number,
    mock: !!r.mock,
    error: (r.error as string) ?? null,
    createdAt: r.created_at as number,
    claimedAt: (r.claimed_at as number) ?? null,
    startedAt: (r.started_at as number) ?? null,
    finishedAt: (r.finished_at as number) ?? null,
  };
}

export function profileFromRow(r: Row): PrinterProfile {
  return {
    id: r.id as string,
    name: r.name as string,
    paperMm: r.paper_mm as number,
    dotsWidth: r.dots_width as number,
    cols: r.cols as number,
    imageMaxHeight: r.image_max_height as number,
    feedLines: r.feed_lines as number,
    cutSupported: !!r.cut_supported,
    dotsPerMm: r.dots_per_mm as number,
  };
}

export async function audit(env: Env, actor: string, action: string, subject: string | null, detail?: unknown) {
  await env.DB.prepare("INSERT INTO audit_log (at, actor, action, subject, detail) VALUES (?,?,?,?,?)")
    .bind(now(), actor, action, subject, detail === undefined ? null : JSON.stringify(detail))
    .run();
}

export const auditStmt = (env: Env, actor: string, action: string, subject: string | null, detail?: unknown) =>
  env.DB.prepare("INSERT INTO audit_log (at, actor, action, subject, detail) VALUES (?,?,?,?,?)")
    .bind(now(), actor, action, subject, detail === undefined ? null : JSON.stringify(detail));

export async function sha256Bytes(buf: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export const isUniqueError = (e: unknown, col?: string) => {
  const m = String((e as Error)?.message ?? e);
  return m.includes("UNIQUE") && (!col || m.includes(col));
};
