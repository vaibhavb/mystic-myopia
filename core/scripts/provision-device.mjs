#!/usr/bin/env node
// Provision (or rotate) the device token for a Raspberry Pi.
//   node scripts/provision-device.mjs [--remote] [--printer truck] [--name "Truck Pi"]
// Prints the token ONCE. Only its SHA-256 hash is stored in D1. Any previous device for the
// same printer is revoked, so re-running this is also how you rotate or revoke a token.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const remote = flag("--remote");
const printer = opt("--printer", "truck");
const name = opt("--name", "Truck Pi").replace(/'/g, "");
const revokeOnly = flag("--revoke");

const token = "mm_" + randomBytes(32).toString("base64url");
const hash = createHash("sha256").update(token).digest("hex");
const id = "dev-" + randomUUID().slice(0, 8);
const now = Date.now();

const sql = [
  `UPDATE devices SET revoked_at=${now} WHERE printer_id='${printer}' AND revoked_at IS NULL;`,
  revokeOnly ? "" :
    `INSERT INTO devices (id,printer_id,name,token_hash,created_at) SELECT '${id}','${printer}','${name}','${hash}',${now} WHERE EXISTS (SELECT 1 FROM printers WHERE id='${printer}');`,
].join(" ");

const out = execFileSync("npx", ["wrangler", "d1", "execute", "DB", remote ? "--remote" : "--local", "--json", "--command", sql], { encoding: "utf8" });
if (revokeOnly) { console.log(`Revoked all device tokens for printer "${printer}" (${remote ? "remote" : "local"}).`); process.exit(0); }
const check = execFileSync("npx", ["wrangler", "d1", "execute", "DB", remote ? "--remote" : "--local", "--json", "--command", `SELECT COUNT(*) AS n FROM devices WHERE id='${id}'`], { encoding: "utf8" });
let inserted = 0;
try { inserted = JSON.parse(check)[0].results[0].n; } catch { /* fall through */ }
if (!inserted) {
  console.error(`No printer "${printer}" yet. Open the app once (it seeds the database), then run this again.`);
  process.exit(1);
}
console.log(`
Device provisioned for printer "${printer}" (${remote ? "REMOTE / production" : "local"}).
Device id:    ${id}

DEVICE TOKEN (shown once, copy it now):
${token}

On the Pi, put it in /etc/mystic-agent/agent.env as:
MYSTIC_DEVICE_TOKEN=${token}
(Do not paste it into chat, tickets or git. To rotate: run this command again.)
`);
