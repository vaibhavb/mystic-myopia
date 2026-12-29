import { useEffect, useMemo, useRef, useState } from "react";
import type { Role } from "../../shared/types";
import { PRINTER_PROFILES, buildReceiptDoc } from "../../shared/receipt";
import { ORACLE_ID, oracleReading, type BirthInput } from "../../shared/panchang";
import BirthEntry, { blankBirth, toBirthInput, type Birth } from "../components/BirthEntry";
import { useApp } from "../App";
import { api, ApiError, newKey } from "../lib/api";
import { Banner, Brush, ReceiptCanvas, Sheet, icon } from "../components/ui";
import HostGuideView from "../components/HostGuide";

const shuffled = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const fill = (chosen: string[], count: number, enabled: Role[]) => {
  const out = chosen.slice(0, count);
  for (const r of enabled) if (out.length < count && !out.includes(r.id)) out.push(r.id);
  return out;
};

export default function Group({ expId }: { expId: string }) {
  const { experiences, go, printer, assets, online, toast } = useApp();
  const exp = experiences?.find((e) => e.id === expId);
  const enabled = useMemo(() => shuffled((exp?.roles ?? []).filter((r) => r.enabled)), [exp]); // random order, so every group gets different receipts
  const [count, setCount] = useState(2);
  const minCount = exp?.minParticipants ?? 1;
  const pool = useMemo(() => enabled.filter((r) => r.minGroup <= count && count <= r.maxGroup), [enabled, count]); // roles suited to this group size
  const [chosen, setChosen] = useState<string[]>([]);
  const [births, setBirths] = useState<Birth[]>(() => Array.from({ length: 6 }, blankBirth));
  const [picking, setPicking] = useState<number | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [guide, setGuide] = useState(false);
  const [phase, setPhase] = useState<"idle" | "sending" | "failed">("idle");
  const [error, setError] = useState<string | null>(null);
  const key = useRef<{ sig: string; key: string } | null>(null);

  useEffect(() => { if (exp) setChosen((c) => fill(c.filter((id) => pool.some((r) => r.id === id)), 6, pool)); }, [exp, pool]);
  const guests = fill(chosen.filter((id) => pool.some((r) => r.id === id)), count, pool).slice(0, count);
  const roles = guests.map((id) => pool.find((r) => r.id === id)).filter(Boolean) as Role[];
  const short = pool.length < count;
  const profile = printer?.profile ?? PRINTER_PROFILES[0];
  const isOracle = expId === ORACLE_ID;
  const birthInputs: BirthInput[] = births.slice(0, count).map(toBirthInput);
  const readings = isOracle ? roles.map((r, i) => oracleReading(birthInputs[i], r.name)) : [];
  const missingBirth = isOracle && readings.some((r) => !r);
  const setBirth = (i: number, b: Birth) => { setBirths((all) => all.map((x, j) => (j === i ? b : x))); setPhase("idle"); setError(null); };

  if (!experiences) return <p>Loading…</p>;
  if (!exp) return <main><h1>Not found</h1><button className="btn" onClick={() => go("")}>Back</button></main>;

  const swap = (guestIdx: number, roleId: string) => {
    const next = [...fill(chosen.filter((id) => pool.some((r) => r.id === id)), 6, pool)];
    const j = next.indexOf(roleId);
    const old = next[guestIdx];
    if (j >= 0) next[j] = old;
    next[guestIdx] = roleId;
    setChosen(next); setPicking(null);
  };

  const docs = roles.map((r, i) => {
    const a = r.assetId ? assets.find((x) => x.id === r.assetId) : null;
    return buildReceiptDoc({
      heading: exp.heading, sessionNumber: null, position: i + 1, total: count, roleName: readings[i]?.name ?? r.name, description: readings[i]?.description ?? r.description,
      mission: readings[i]?.mission ?? r.mission, instruction: readings[i]?.instruction ?? r.instruction, artKind: r.artKind,
      asset: a?.latestVersionId ? { versionId: a.latestVersionId, mime: a.mime ?? "image/svg+xml" } : null,
      drawHeightMm: r.drawHeightMm, stampArea: r.stampArea, fieldLabel: r.fieldLabel, artLines: readings[i]?.art, profile,
      testLabel: "** PREVIEW **",
    });
  });

  const print = async () => {
    if (phase === "sending") return;
    if (!online) { setError("You are offline. Nothing was sent. Reconnect and tap Try Again."); setPhase("failed"); return; }
    const sig = `${exp.id}|${exp.revision}|${count}|${guests.join(",")}|${isOracle ? JSON.stringify(birthInputs) : ""}`;
    // Same content → same key, so a retry after a dropped connection can never create a second session.
    if (key.current?.sig !== sig) key.current = { sig, key: newKey() };
    setPhase("sending"); setError(null);
    try {
      const r = await api.createSession({ experienceId: exp.id, count, roleIds: guests, births: isOracle ? birthInputs : undefined, idempotencyKey: key.current.key, printerId: printer?.printerId });
      go(`session/${r.session.id}`);
    } catch (e) {
      setPhase("failed");
      setError(e instanceof ApiError ? e.message : "Something went wrong. Nothing was confirmed. Tap Try Again.");
    }
  };

  return (
    <main>
      <h1>{icon(exp.icon)} {exp.heading}</h1>
      <p className="muted">{exp.description}</p>
      <Brush />
      <h2>HOW MANY SOULS?</h2>
      <div className="souls" role="group" aria-label="Number of guests">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <button key={n} className="soul" aria-pressed={count === n} disabled={n < minCount} onClick={() => { setCount(n); setPhase("idle"); setError(null); }}>
            {n}<small>{n === 1 ? "PERSON" : "PEOPLE"}</small>
          </button>
        ))}
      </div>

      {short && (
        <Banner kind="bad">
          <strong>Not enough roles.</strong> {exp.name} has {pool.length} role{pool.length === 1 ? "" : "s"} for a group of {count}, but needs {count}.
          Choose a smaller group, or <a href={`#/edit/${exp.id}`}>enable more roles</a>.
        </Banner>
      )}

      <div className="card">
        <h3>Who gets what</h3>
        {roles.map((r, i) => (
          <div className="role-row" key={r.id}>
            <span className="num">{i + 1}</span>
            <span className="who"><b>{r.name}</b><span className="muted small">{r.description}</span></span>
            <button className="btn small ghost" onClick={() => setPicking(i)} aria-label={`Change role for guest ${i + 1}, currently ${r.name}`}>Change</button>
          </div>
        ))}
        <p className="hint">Guests get a random draw by default; tap Change to pick. Host/DJ/artist/official volunteers are separate and get no receipt.</p>
      </div>

      {isOracle && (
        <div className="card">
          <h3>When was each guest born?</h3>
          {roles.map((r, i) => (
            <BirthEntry key={r.id} guest={i + 1} value={births[i]} onChange={(v) => setBirth(i, v)}
              summary={readings[i] ? `${readings[i]!.name}: ${readings[i]!.description}` : undefined} />
          ))}
          <p className="hint">Birth details are used to print the reading and are never saved.</p>
        </div>
      )}

      <div className="btn-row">
        <button className="btn" onClick={() => setShowPreview((s) => !s)} aria-expanded={showPreview}>{showPreview ? "Hide Receipts" : "Preview Receipts"}</button>
        <button className="btn" onClick={() => setGuide(true)}>📖 Host Guide</button>
        <button className="btn ghost" onClick={() => go("")}>← Back</button>
      </div>

      {showPreview && (
        <div className="grid">
          {docs.map((d, i) => (
            <div key={roles[i].id}><ReceiptCanvas doc={d} label={`Receipt ${i + 1} of ${count}: ${roles[i].name}`} /></div>
          ))}
        </div>
      )}

      {picking != null && (
        <Sheet title={`Guest ${picking + 1}: pick a role`} onClose={() => setPicking(null)}>
          {pool.map((r) => {
            const usedBy = guests.indexOf(r.id);
            return (
              <button key={r.id} className="btn ghost" style={{ width: "100%", justifyContent: "flex-start", textAlign: "left", marginBottom: 10, textTransform: "none" }}
                onClick={() => swap(picking, r.id)} aria-pressed={usedBy === picking}>
                <span><b>{r.name}</b>{usedBy >= 0 && usedBy !== picking ? ` (swap with guest ${usedBy + 1})` : usedBy === picking ? " ✓" : ""}<br /><span className="muted small">{r.description}</span></span>
              </button>
            );
          })}
          <button className="btn ghost" style={{ width: "100%" }} onClick={() => setPicking(null)}>Close</button>
        </Sheet>
      )}
      {guide && (
        <Sheet title={`Host guide · ${exp.heading}`} onClose={() => setGuide(false)}>
          <HostGuideView g={exp} />
          <button className="btn" style={{ width: "100%" }} onClick={() => setGuide(false)}>Close</button>
        </Sheet>
      )}

      <div className="sticky">
        <div className="inner">
          {error && <div className="err" style={{ flexBasis: "100%" }} role="alert">⚠ {error}</div>}
          <button className="btn primary" disabled={short || missingBirth || phase === "sending"} aria-disabled={short || missingBirth || phase === "sending"} onClick={print}>
            {phase === "sending" ? "Sending…" : phase === "failed" ? `Try Again: Print ${count} Receipts` : `Print ${count} Receipts`}
          </button>
        </div>
      </div>
    </main>
  );
}
