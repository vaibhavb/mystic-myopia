#!/usr/bin/env node
// Build a static thank-you site into build/thanks-<id>/ (index.html, fonts, favicon, wrangler.jsonc).
//   node scripts/thanks.mjs <midwinter|truck>          build
//   node scripts/thanks.mjs <id> --deploy              build, then `wrangler deploy` (REPLACES the live Worker of that name)
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [id, flag] = process.argv.slice(2);
const cfgPath = join(root, "thanks", "sites", `${id}.json`);
if (!id || !existsSync(cfgPath)) { console.error("usage: thanks.mjs <midwinter|truck> [--deploy]"); process.exit(2); }
const s = JSON.parse(readFileSync(cfgPath, "utf8"));
const esc = (x) => String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const facts = s.facts.length ? `<div class="facts">${s.facts.map(([n, l]) => `<div><b>${esc(n)}</b><span>${esc(l)}</span></div>`).join("")}</div>` : "";
let html = readFileSync(join(root, "thanks", "template.html"), "utf8");
for (const [k, v] of Object.entries({ title: esc(s.title), kicker: esc(s.kicker), headline: esc(s.headline), lead: esc(s.lead), thanks: esc(s.thanks), story: esc(s.story) }))
  html = html.replaceAll(`{{${k}}}`, v);
html = html.replace("{{facts}}", facts);

const out = join(root, "build", `thanks-${id}`), pub = join(out, "public");
mkdirSync(pub, { recursive: true });
writeFileSync(join(pub, "index.html"), html);
for (const f of ["Rye-Regular.ttf", "SpecialElite-Regular.ttf", "favicon.svg"]) copyFileSync(join(root, "thanks", f), join(pub, f));
writeFileSync(join(out, "wrangler.jsonc"), JSON.stringify({
  name: s.worker, compatibility_date: "2026-09-01", workers_dev: true,
  routes: [{ pattern: s.domain, custom_domain: true }],
  assets: { directory: "./public", not_found_handling: "single-page-application" },
}, null, 2) + "\n");
console.log(`built ${out}`);
if (flag === "--deploy") process.exit(spawnSync("npx", ["wrangler", "deploy"], { cwd: out, stdio: "inherit" }).status ?? 1);
