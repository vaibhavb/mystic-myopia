import type { Context } from "hono";

export interface Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  STATIC: Fetcher;
  HEARTBEAT_OFFLINE_SECONDS: string;
  LEASE_SECONDS: string;
  MAX_AUTO_RETRIES: string;
  /** https://rprint.vitraag.com : the Cloudflare Tunnel to the Pi (optional). */
  PI_PUSH_URL?: string;
  /** Shared secret with the Pi agent (wrangler secret). Without it the tunnel is never called. */
  PI_PUSH_SECRET?: string;
  /** Volunteer PIN (wrangler secret EVENT_PIN). */
  EVENT_PIN?: string;
  /** Random cookie-signing key (wrangler secret SESSION_SECRET). */
  SESSION_SECRET?: string;
}

export interface DeviceCtx {
  id: string;
  printerId: string;
  name: string;
}

export type AppEnv = { Bindings: Env; Variables: { device?: DeviceCtx } };
export type Ctx = Context<AppEnv>;

export const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : d;
};
