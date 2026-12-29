import { Hono } from "hono";
import type { AppEnv } from "./env";
import { ensureSeeded } from "./seed";
import { experiences } from "./experiences";
import { sessions, jobsApi, receiptsApi } from "./sessions";
import { printers } from "./printers";
import { assets } from "./assets";
import { device } from "./device";
import { HttpError } from "./util";

const app = new Hono<AppEnv>();

// ---- Volunteer auth seam ------------------------------------------------------
// Auth is intentionally NOT implemented yet (see docs/AUTH.md). When the shared event
// password lands, enforce the session cookie here: every /api/* route below except
// /api/health, /api/login and /api/device/* (which has its own device-token auth) goes
// through this one middleware.
const requireVolunteer = async (_c: unknown, next: () => Promise<void>) => { await next(); };

// Cheap CSRF defence that does not depend on auth: a browser cross-site write is refused.
const sameOrigin = async (c: import("hono").Context<AppEnv>, next: () => Promise<void>) => {
  if (["POST", "PATCH", "PUT", "DELETE"].includes(c.req.method)) {
    const origin = c.req.header("Origin");
    if (origin && new URL(origin).host !== new URL(c.req.url).host) throw new HttpError(403, "Cross-origin request refused");
  }
  await next();
};

app.get("/api/health", (c) => c.json({ ok: true, time: Date.now() }));

app.use("/api/*", async (c, next) => {
  if (c.req.path !== "/api/health") await ensureSeeded(c.env);
  await next();
});

for (const prefix of ["/api/experiences", "/api/sessions", "/api/receipts", "/api/jobs", "/api/printers", "/api/assets"]) {
  app.use(prefix + "/*", sameOrigin as never);
  app.use(prefix, sameOrigin as never);
  app.use(prefix + "/*", requireVolunteer as never);
  app.use(prefix, requireVolunteer as never);
}

app.route("/api/experiences", experiences);
app.route("/api/sessions", sessions);
app.route("/api/receipts", receiptsApi);
app.route("/api/jobs", jobsApi);
app.route("/api/printers", printers);
app.route("/api/assets", assets);
app.route("/api/device", device);

app.notFound((c) => (c.req.path.startsWith("/api/") ? c.json({ error: "Not found" }, 404) : c.env.STATIC.fetch(c.req.raw)));

app.onError((e, c) => {
  if (e instanceof HttpError) return c.json({ error: e.message, ...e.extra }, e.status as 400);
  console.error("unhandled", e instanceof Error ? e.stack : e);
  return c.json({ error: "Something went wrong on the server. Nothing was sent to the printer. Please try again." }, 500);
});

export default app;
