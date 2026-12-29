import { Hono } from "hono";
import type { Context } from "hono";
import type { AppEnv } from "./env";
import { HttpError } from "./util";

// Volunteer PIN login. The PIN lives in the EVENT_PIN secret, the cookie-signing key in SESSION_SECRET.
// Neither is in the code or the frontend. Cookie = "<expiry-ms>.<hmac>", stateless. Rotating SESSION_SECRET logs everyone out.
const COOKIE = "mm_auth";
const MAX_AGE_S = 3 * 24 * 3600;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_FAILS = 5;

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

async function sign(secret: string, msg: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
}
/** Constant-time string compare (hash both first so lengths do not leak). */
async function same(a: string, b: string) {
  const [x, y] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const xa = new Uint8Array(x), ya = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < xa.length; i++) d |= xa[i] ^ ya[i];
  return d === 0;
}
const cookieOf = (c: Context<AppEnv>) => c.req.header("Cookie")?.split(/;\s*/).find((p) => p.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1) ?? "";

export async function isAuthed(c: Context<AppEnv>): Promise<boolean> {
  const secret = c.env.SESSION_SECRET;
  if (!secret || !c.env.EVENT_PIN) return false; // fail closed: never open if the secrets are missing
  const [exp, mac] = cookieOf(c).split(".");
  if (!exp || !mac || !(Number(exp) > Date.now())) return false;
  return same(mac, await sign(secret, exp));
}

export const requireVolunteer = async (c: Context<AppEnv>, next: () => Promise<void>) => {
  if (!(await isAuthed(c))) throw new HttpError(401, "Enter the event PIN.");
  await next();
};

export const auth = new Hono<AppEnv>();

auth.get("/me", async (c) => c.json({ authed: await isAuthed(c), configured: !!(c.env.EVENT_PIN && c.env.SESSION_SECRET) }));

auth.post("/login", async (c) => {
  if (!c.env.EVENT_PIN || !c.env.SESSION_SECRET) throw new HttpError(503, "The event PIN is not configured on the server.");
  const origin = c.req.header("Origin");
  if (origin && new URL(origin).host !== new URL(c.req.url).host) throw new HttpError(403, "Cross-origin request refused");
  const ip = c.req.header("CF-Connecting-IP") ?? "local";
  const since = Date.now() - WINDOW_MS;
  const fails = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip=? AND at>?").bind(ip, since).first<{ n: number }>();
  if ((fails?.n ?? 0) >= MAX_FAILS) throw new HttpError(429, "Too many wrong PINs. Wait ten minutes and try again.");
  const { pin } = await c.req.json<{ pin?: string }>().catch(() => ({ pin: "" }));
  if (!pin || !(await same(String(pin), c.env.EVENT_PIN))) {
    await c.env.DB.batch([
      c.env.DB.prepare("INSERT INTO login_attempts (ip,at) VALUES (?,?)").bind(ip, Date.now()),
      c.env.DB.prepare("DELETE FROM login_attempts WHERE at<?").bind(since),
    ]);
    throw new HttpError(401, "Wrong PIN.");
  }
  const exp = String(Date.now() + MAX_AGE_S * 1000);
  const secure = new URL(c.req.url).protocol === "https:" ? "; Secure" : "";
  c.header("Set-Cookie", `${COOKIE}=${exp}.${await sign(c.env.SESSION_SECRET, exp)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE_S}${secure}`);
  return c.json({ ok: true });
});

auth.post("/logout", (c) => {
  c.header("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  return c.json({ ok: true });
});
