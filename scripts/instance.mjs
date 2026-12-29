#!/usr/bin/env node
// Build one instance into build/<id>/ = core/ overlaid with instances/<id>/.
// Usage: node scripts/instance.mjs <truck|midwinter>
import { spawnSync } from "node:child_process";
import { existsSync, copyFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const id = process.argv[2];
const known = readdirSync(join(root, "instances"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
if (!known.includes(id)) { console.error(`usage: instance.mjs <${known.join("|")}>`); process.exit(2); }

const out = join(root, "build", id);
// Local-only state survives a rebuild: dependencies, wrangler's local D1/R2, secrets, the Pi device token, the agent venv.
const keep = ["node_modules", ".wrangler", ".dev.vars", "dist", "agent/.venv", "agent/prod-device.env"].flatMap((p) => ["--exclude", p]);
const sync = (from) => {
  const r = spawnSync("rsync", ["-a", ...keep, "--exclude", "dev.vars.example", from + "/", out + "/"], { stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
spawnSync("mkdir", ["-p", out]);
// Core first, with --delete so files removed from core or an overlay do not linger; then the overlay on top.
const r = spawnSync("rsync", ["-a", "--delete", ...keep, join(root, "core") + "/", out + "/"], { stdio: "inherit" });
if (r.status !== 0) process.exit(r.status ?? 1);
sync(join(root, "instances", id));
const local = join(root, "instances", id, ".dev.vars");
if (existsSync(local)) copyFileSync(local, join(out, ".dev.vars"));
console.log(`built ${out}`);
