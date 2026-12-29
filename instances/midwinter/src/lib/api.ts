import type { AssetInfo, Experience, PrinterProfile, PrinterStatus, SessionView } from "../../shared/types";

export class ApiError extends Error {
  constructor(public status: number, message: string, public body: Record<string, any> = {}) { super(message); }
  get errors(): { field: string; message: string }[] { return this.body.errors ?? []; }
}

async function call<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch("/api" + path, {
      ...init,
      headers: { ...(init.json !== undefined ? { "content-type": "application/json" } : {}), ...init.headers },
      body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
    });
  } catch {
    throw new ApiError(0, "No connection. Nothing was sent. Check the internet and try again.");
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (res.status === 401 && !path.startsWith("/auth/")) window.dispatchEvent(new Event("mm-unauth"));
  if (!res.ok) throw new ApiError(res.status, body.error ?? `Request failed (${res.status})`, body);
  return body as T;
}

export const api = {
  me: () => call<{ authed: boolean; configured: boolean }>("/auth/me"),
  login: (pin: string) => call<{ ok: true }>("/auth/login", { method: "POST", json: { pin } }),
  logout: () => call<{ ok: true }>("/auth/logout", { method: "POST" }),
  experiences: (archived = false) => call<{ experiences: Experience[] }>(`/experiences${archived ? "?archived=1" : ""}`).then((r) => r.experiences),
  createExperience: (e: Partial<Experience>) => call<{ experience: Experience }>("/experiences", { method: "POST", json: e }).then((r) => r.experience),
  saveExperience: (id: string, e: Partial<Experience> & { revision: number }) =>
    call<{ experience: Experience }>(`/experiences/${id}`, { method: "PATCH", json: e }).then((r) => r.experience),
  duplicate: (id: string) => call<{ experience: Experience }>(`/experiences/${id}/duplicate`, { method: "POST" }).then((r) => r.experience),
  archive: (id: string) => call<{ experience: Experience }>(`/experiences/${id}/archive`, { method: "POST" }).then((r) => r.experience),
  restore: (id: string) => call<{ experience: Experience }>(`/experiences/${id}/restore`, { method: "POST" }).then((r) => r.experience),
  reorder: (ids: string[]) => call<{ ok: true }>("/experiences/reorder", { method: "POST", json: { ids } }),

  createSession: (b: { experienceId: string; count: number; roleIds: string[]; births?: { date: string; time?: string; tzMin?: number }[]; idempotencyKey: string; printerId?: string }) =>
    call<{ session: SessionView; replayed: boolean }>("/sessions", { method: "POST", json: b }),
  session: (id: string) => call<{ session: SessionView }>(`/sessions/${id}`).then((r) => r.session),
  sessions: () => call<{ sessions: SessionSummary[] }>("/sessions").then((r) => r.sessions),
  timer: (id: string, action: "start" | "pause" | "resume" | "finish") =>
    call<{ session: SessionView }>(`/sessions/${id}/timer`, { method: "POST", json: { action } }).then((r) => r.session),
  reprint: (receiptId: string, idempotencyKey: string) =>
    call<{ session?: SessionView }>(`/receipts/${receiptId}/reprint`, { method: "POST", json: { idempotencyKey } }),
  reprintBatch: (sid: string, idempotencyKey: string) =>
    call<{ session: SessionView }>(`/sessions/${sid}/reprint-batch`, { method: "POST", json: { idempotencyKey } }).then((r) => r.session),
  retrySafe: (sid: string) => call<{ retried: number; session: SessionView }>(`/sessions/${sid}/retry-safe-failures`, { method: "POST" }),
  cancelJob: (id: string) => call<{ session?: SessionView }>(`/jobs/${id}/cancel`, { method: "POST" }),
  resolveJob: (id: string, action: "mark_received" | "reprint", idempotencyKey: string) =>
    call<{ session?: SessionView }>(`/jobs/${id}/resolve`, { method: "POST", json: { action, idempotencyKey } }),
  exportUrl: (sid: string) => `/api/sessions/${sid}/export`,

  printers: () => call<{ printers: PrinterStatus[]; profiles: PrinterProfile[] }>("/printers"),
  printerStatus: (id: string, live = false) => call<{ status: PrinterStatus }>(`/printers/${id}/status${live ? "?live=1" : ""}`).then((r) => r.status),
  updatePrinter: (id: string, b: { mode?: "mock" | "hardware"; profileId?: string; name?: string }) =>
    call<{ status: PrinterStatus }>(`/printers/${id}`, { method: "PATCH", json: b }).then((r) => r.status),
  testPrint: (id: string, b: { roleId?: string; idempotencyKey: string }) =>
    call<{ ok: boolean; mock?: boolean; doc?: import("../../shared/types").ReceiptDoc }>(`/printers/${id}/test`, { method: "POST", json: b }),


  assets: () => call<{ assets: AssetInfo[] }>("/assets").then((r) => r.assets),
  uploadAsset: (form: FormData) => call<{ assetId: string; versionId: string; version: number }>("/assets", { method: "POST", body: form }),
  assetUrl: (versionId: string) => `/api/assets/versions/${versionId}`,
};

export interface SessionSummary {
  id: string; number: number; experienceName: string; heading: string; participantCount: number;
  createdAt: number; timerState: string; sent: number; uncertain: number;
}

export const newKey = () => (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));
