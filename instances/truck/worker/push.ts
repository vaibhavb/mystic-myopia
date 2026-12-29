import type { Env } from "./env";

// The Pi exposes a tiny authenticated HTTP server through a Cloudflare Tunnel (cloudflared) at PI_PUSH_URL.
// It can only wake the agent and report status; it cannot print. Printing always goes through the
// claim/journal path, so a failed or duplicated push can never produce a duplicate receipt.
// The browser never calls this URL: only the Worker does, with a secret the browser never sees.

const configured = (env: Env) => !!(env.PI_PUSH_URL && env.PI_PUSH_SECRET);

/** Best effort and silent: if the tunnel is down, the Pi's 2-second poll picks the work up anyway. */
export async function wakePi(env: Env): Promise<void> {
  if (!configured(env)) return;
  try {
    await fetch(`${env.PI_PUSH_URL}/wake`, {
      method: "POST", headers: { Authorization: `Bearer ${env.PI_PUSH_SECRET}` }, signal: AbortSignal.timeout(3000),
    });
  } catch { /* polling is the fallback */ }
}

export async function checkTunnel(env: Env) {
  if (!configured(env)) return { configured: false, reachable: null, ms: null, detail: "tunnel not configured (polling only)" };
  const t0 = Date.now();
  try {
    const r = await fetch(`${env.PI_PUSH_URL}/status`, { headers: { Authorization: `Bearer ${env.PI_PUSH_SECRET}` }, signal: AbortSignal.timeout(4000) });
    if (!r.ok) return { configured: true, reachable: false, ms: Date.now() - t0, detail: `Pi answered ${r.status}` };
    const j = (await r.json()) as { printer?: { state?: string; detail?: string } };
    return { configured: true, reachable: true, ms: Date.now() - t0, detail: j.printer ? `printer ${j.printer.state}: ${j.printer.detail ?? ""}` : null };
  } catch (e) {
    return { configured: true, reachable: false, ms: Date.now() - t0, detail: e instanceof Error && e.name === "TimeoutError" ? "timed out" : "unreachable" };
  }
}

export const ANIMATIONS = ["rainbow", "mystic", "disco", "fire", "pulse"] as const;
export interface Scene { color?: string; brightness?: number; on?: boolean; animation?: (typeof ANIMATIONS)[number] }
export const IDLE_SCENE: Scene = { color: "#ffb347", brightness: 35 };  // warm dim glow between groups

/** Tell the Pi to set the Govee lights. Best effort and silent: lights never block printing or the app. */
export async function sendScene(env: Env, scene: Scene): Promise<boolean> {
  if (!configured(env)) return false;
  try {
    const r = await fetch(`${env.PI_PUSH_URL}/scene`, {
      method: "POST", headers: { Authorization: `Bearer ${env.PI_PUSH_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify(scene), signal: AbortSignal.timeout(4000),
    });
    return r.ok;
  } catch { return false; }
}
