#!/usr/bin/env node
// make cf-prod: create Cloudflare resources if missing, build, migrate the remote D1, deploy.
// Safe to re-run: every step is idempotent.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const CFG = "wrangler.jsonc";
// Resource names come from this instance's wrangler.jsonc, so one script serves every instance.
const wr = readFileSync(CFG, "utf8");
const DB_NAME = /"database_name"\s*:\s*"([^"]+)"/.exec(wr)?.[1];
const BUCKET = /"bucket_name"\s*:\s*"([^"]+)"/.exec(wr)?.[1];
if (!DB_NAME || !BUCKET) { console.error(`Could not read database_name / bucket_name from ${CFG}.`); process.exit(1); }

const run = (args, { capture = false, allowFail = false } = {}) => {
  const r = spawnSync("npx", ["wrangler", ...args], { encoding: "utf8", stdio: capture ? ["inherit", "pipe", "pipe"] : "inherit" });
  if (r.status !== 0 && !allowFail) { console.error(`\n✖ wrangler ${args.join(" ")} failed`); process.exit(r.status ?? 1); }
  return r;
};
const step = (m) => console.log(`\n▶ ${m}`);

step("Checking Cloudflare login");
const who = run(["whoami"], { capture: true, allowFail: true });
if (who.status !== 0 || /not authenticated|not logged in/i.test(who.stdout + who.stderr)) {
  console.error("Not logged in to Cloudflare. Run:  npx wrangler login   (or set CLOUDFLARE_API_TOKEN), then re-run make cf-prod.");
  process.exit(1);
}

step(`D1 database "${DB_NAME}"`);
let cfg = readFileSync(CFG, "utf8");
const listD1 = () => {
  const r = run(["d1", "list", "--json"], { capture: true, allowFail: true });
  try { return JSON.parse(r.stdout); } catch { return []; }
};
let db = listD1().find((d) => d.name === DB_NAME);
if (!db) { console.log("  not found, creating…"); run(["d1", "create", DB_NAME]); db = listD1().find((d) => d.name === DB_NAME); }
if (!db) { console.error("Could not find or create the D1 database."); process.exit(1); }
const dbId = db.uuid ?? db.id ?? db.database_id;
if (!cfg.includes(dbId)) {
  cfg = cfg.replace(/("database_id"\s*:\s*")[^"]*(")/, `$1${dbId}$2`);
  writeFileSync(CFG, cfg);
  console.log(`  wrote database_id ${dbId} into ${CFG}`);
} else console.log(`  database_id already ${dbId}`);

step(`R2 bucket "${BUCKET}"`);
const buckets = run(["r2", "bucket", "list"], { capture: true, allowFail: true });
if (!(buckets.stdout ?? "").includes(BUCKET)) run(["r2", "bucket", "create", BUCKET]);
else console.log("  exists");

step("Building the app");
if (spawnSync("npx", ["vite", "build"], { stdio: "inherit" }).status !== 0) process.exit(1);

step("Applying D1 migrations (remote)");
run(["d1", "migrations", "apply", "DB", "--remote"]);

step("Deploying the Worker");
const dep = run(["deploy"], { capture: true });
process.stdout.write(dep.stdout ?? ""); process.stderr.write(dep.stderr ?? "");
const url = /https:\/\/[^\s]+\.workers\.dev/.exec((dep.stdout ?? "") + (dep.stderr ?? ""))?.[0];

console.log(`
✔ Deployed${url ? `: ${url}` : ""}

NEXT
  1. Open the URL once on the tablet. The first request seeds the six experiences.
  2. Create the Pi's device token:   make provision-prod
  3. Follow agent/README.md to install the agent on the Pi.

Instances with a volunteer PIN (see README.md): set the secrets before sharing the URL:
  npx wrangler secret put EVENT_PIN   and   npx wrangler secret put SESSION_SECRET
`);
