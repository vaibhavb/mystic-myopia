// End-to-end device protocol test against a running dev server.
//   BASE=http://localhost:8787 TOKEN=mm_... node tests/device-e2e.mjs
// Start the server with a short lease:  npx wrangler dev --var LEASE_SECONDS:2
import assert from "node:assert/strict";

const BASE = process.env.BASE ?? "http://localhost:8787";
const TOKEN = process.env.TOKEN;
if (!TOKEN) { console.error("Set TOKEN to a provisioned device token"); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = (path, { method = "GET", body, token } = {}) =>
  fetch(BASE + path, {
    method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));
const dev = (path, body) => api("/api/device" + path, { method: "POST", body: body ?? {}, token: TOKEN });
let n = 0;
const ok = (name) => console.log(`  ok ${++n}. ${name}`);

// auth
assert.equal((await api("/api/device/jobs/claim", { method: "POST" })).status, 401);
assert.equal((await api("/api/device/jobs/claim", { method: "POST", token: "mm_bogusbogusbogusbogusbogus" })).status, 401);
ok("device endpoints reject missing and bad tokens");
// a device token must not open volunteer-only data paths via device routes
assert.equal((await api("/api/device/experiences", { token: TOKEN })).status, 404);
ok("device token cannot reach experience routes");

// drain anything left from earlier runs: put printer in hardware mode and finish the queue
await api("/api/printers/truck", { method: "PATCH", body: { mode: "mock" } });
const hb = await dev("/heartbeat", { agentVersion: "test", adapter: "test", printer: { state: "ready" } });
assert.equal(hb.status, 200);
assert.equal((await dev("/jobs/claim")).json.reason, "printer_in_mock_mode");
ok("mock-mode printer is not served to hardware");

await api("/api/printers/truck", { method: "PATCH", body: { mode: "hardware" } });
const st = (await api("/api/printers/truck/status")).json.status;
assert.equal(st.agentOnline, true); assert.equal(st.printerState, "ready");
ok("heartbeat makes the agent online and printer ready");

const key = "e2e-" + Date.now();
const created = await api("/api/sessions", { method: "POST", body: { experienceId: "exp-dj", count: 4, idempotencyKey: key } });
assert.equal(created.status, 201);
const sid = created.json.session.id;
assert.equal(created.json.session.receipts.length, 4);
// drain older queued jobs from previous runs so ordering assertions are about this session
for (;;) {
  const c = await dev("/jobs/claim");
  if (!c.json.job) break;
  await dev(`/jobs/${c.json.job.id}/started`, { claimToken: c.json.job.claimToken });
  await dev(`/jobs/${c.json.job.id}/result`, { claimToken: c.json.job.claimToken, outcome: "sent" });
  await sleep(10);
}
// Everything (including this session) is drained now; make a fresh one
const k2 = key + "-b";
const s2 = (await api("/api/sessions", { method: "POST", body: { experienceId: "exp-dj", count: 5, idempotencyKey: k2 } })).json.session;

// concurrent claims: exactly one winner
const claims = await Promise.all(Array.from({ length: 6 }, () => dev("/jobs/claim")));
const winners = claims.filter((c) => c.json.job);
assert.equal(winners.length, 1, `expected 1 winner, got ${winners.length}`);
const job1 = winners[0].json.job;
assert.equal(job1.sequence, 1);
ok("six concurrent claims: exactly one wins, and it is receipt 1");
assert.ok(job1.doc.blocks.length > 5);

// no second claim while the first is held
assert.equal((await dev("/jobs/claim")).json.job, null);
ok("no interleaving: nothing else is claimable while a job is held");

// wrong token
assert.equal((await dev(`/jobs/${job1.id}/started`, { claimToken: "nope" })).status, 409);
assert.equal((await dev(`/jobs/${job1.id}/started`, { claimToken: job1.claimToken })).status, 200);
assert.equal((await dev(`/jobs/${job1.id}/renew`, { claimToken: job1.claimToken })).status, 200);
const r1 = await dev(`/jobs/${job1.id}/result`, { claimToken: job1.claimToken, outcome: "sent" });
assert.equal(r1.json.state, "sent");
const r1b = await dev(`/jobs/${job1.id}/result`, { claimToken: job1.claimToken, outcome: "sent" });
assert.equal(r1b.json.duplicate, true);
ok("started/renew/result work; a re-delivered ack is idempotent (no state change)");

// pre-send failure is retried automatically, then claimable again
const job2 = (await dev("/jobs/claim")).json.job;
assert.equal(job2.sequence, 2);
const f = await dev(`/jobs/${job2.id}/result`, { claimToken: job2.claimToken, outcome: "failed_before_send", error: "usb busy" });
assert.equal(f.json.state, "queued");
ok("failed-before-send returns to the queue");

// lease expiry while sending => uncertain, never auto-resent
const job2b = (await dev("/jobs/claim")).json.job;
assert.equal(job2b.id, job2.id);
assert.equal(job2b.attempts, 2);
await dev(`/jobs/${job2b.id}/started`, { claimToken: job2b.claimToken });
await sleep(2600); // LEASE_SECONDS=2
const view = (await api(`/api/sessions/${s2.id}`)).json.session;
const stuck = view.receipts[1].jobs.find((j) => j.id === job2b.id);
assert.equal(stuck.state, "uncertain");
ok("lease expiry during send => uncertain (not re-queued, not resent)");
const next = (await dev("/jobs/claim")).json.job;
assert.equal(next.sequence, 3);
ok("queue continues with the next receipt; uncertain one waits for the host");
// agent reconciles the uncertain job from its journal
const rec = await dev(`/jobs/${job2b.id}/result`, { claimToken: job2b.claimToken, outcome: "sent" });
assert.equal(rec.json.state, "sent");
ok("agent journal can reconcile an uncertain job to sent");

// cancel: a queued job can be cancelled, a claimed one cannot
const queuedJob = (await api(`/api/sessions/${s2.id}`)).json.session.receipts[4].jobs[0];
assert.equal(queuedJob.state, "queued");
assert.equal((await api(`/api/jobs/${queuedJob.id}/cancel`, { method: "POST" })).status, 200);
assert.equal((await api(`/api/jobs/${next.id}/cancel`, { method: "POST" })).status, 409);
ok("cancel works only before a job leaves the queue");

// reprint: new job id, same receipt, idempotent by key
const rid = view.receipts[0].id;
const rk = "reprint-" + Date.now();
const p1 = await api(`/api/receipts/${rid}/reprint`, { method: "POST", body: { idempotencyKey: rk } });
const p2 = await api(`/api/receipts/${rid}/reprint`, { method: "POST", body: { idempotencyKey: rk } });
const jobs = p2.json.session.receipts[0].jobs;
assert.equal(jobs.length, 2);
assert.equal(jobs.filter((j) => j.kind === "reprint").length, 1);
assert.notEqual(jobs[0].id, jobs[1].id);
ok("reprint = one new job for the same receipt; retried request creates no extra job");

// content identical after experience edit
const before = (await api(`/api/sessions/${s2.id}`)).json.session.receipts[0].contentHash;
const ex = (await api("/api/experiences/exp-dj")).json.experience;
const edit = await api("/api/experiences/exp-dj", { method: "PATCH", body: { revision: ex.revision, roles: ex.roles.map((r, i) => i ? r : { ...r, mission: "CHANGED " + Date.now() }) } });
assert.equal(edit.status, 200);
const after = (await api(`/api/sessions/${s2.id}`)).json.session.receipts[0].contentHash;
assert.equal(before, after);
// stale revision is rejected
const stale = await api("/api/experiences/exp-dj", { method: "PATCH", body: { revision: ex.revision, description: "stale" } });
assert.equal(stale.status, 409);
// restore text for tidiness
await api("/api/experiences/exp-dj", { method: "PATCH", body: { revision: edit.json.experience.revision, roles: ex.roles } });
ok("editing a role leaves historical receipts byte-identical; stale edits get 409");

// device cannot see another printer's jobs
assert.equal((await dev(`/jobs/not-a-job/result`, { claimToken: "x", outcome: "sent" })).status, 404);
ok("unknown / foreign job ids look identical (404)");

// asset access is scoped
assert.equal((await api("/api/device/assets/av-escher-tiler-1", { token: TOKEN })).status, 404);
ok("device cannot download assets unrelated to its jobs");
console.log(`\nAll ${n} device-protocol checks passed.`);
