#!/usr/bin/env node
// Push one seeded experience's current text (shared/seed.ts) to a running site through the normal,
// revision-checked edit API. Past sessions and receipts are NOT touched.
//   node scripts/apply-seed-experience.mjs exp-scarface <https://your-instance.example>
import { SEED_EXPERIENCES } from "../shared/seed.ts";

const [id, base] = process.argv.slice(2);
if (!id || !base) { console.error("usage: node scripts/apply-seed-experience.mjs <experience-id> <base-url>"); process.exit(2); }
const seed = SEED_EXPERIENCES.find((e) => e.id === id);
if (!seed) { console.error("unknown seeded experience", id); process.exit(2); }
const api = async (path, init) => {
  const r = await fetch(base + "/api" + path, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error(r.status, JSON.stringify(j).slice(0, 400)); process.exit(1); }
  return j;
};
const { experience: cur } = await api(`/experiences/${id}`);
const roles = seed.roles.map((r, i) => {
  const existing = cur.roles[i];
  return {
    id: existing?.id, name: r.name, description: r.description, mission: r.mission, instruction: r.instruction ?? "",
    enabled: true, artKind: r.artKind ?? "none", assetId: existing?.assetId ?? null,
    drawHeightMm: r.drawHeightMm ?? 0, stampArea: !!r.stampArea, fieldLabel: r.fieldLabel ?? "",
  };
});
const { experience: out } = await api(`/experiences/${id}`, {
  method: "PATCH",
  body: JSON.stringify({
    revision: cur.revision, description: seed.description, setup: seed.setup, props: seed.props, music: seed.music,
    opening: seed.opening, closing: seed.closing, sequence: seed.sequence, notes: seed.notes, roles,
  }),
});
console.log(`updated ${out.heading}: revision ${cur.revision} -> ${out.revision}, ${out.roles.length} roles`);
