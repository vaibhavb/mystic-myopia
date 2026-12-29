import { useRef, useState } from "react";
import type { Job, ReceiptView, SessionView } from "../../shared/types";
import { useApp } from "../App";
import { api, ApiError, newKey } from "../lib/api";
import { usePolling, useNow } from "../lib/hooks";
import { Banner, Confirm, ReceiptCanvas, StateChip, ago, jobWords } from "../components/ui";
import HostGuideView from "../components/HostGuide";
import { useAutoLights } from "../lib/lights";
import LightsPanel from "../components/Lights";

const mmss = (ms: number) => {
  const neg = ms < 0;
  const s = Math.ceil(Math.abs(ms) / 1000);
  return `${neg ? "+" : ""}${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const isSent = (j: Job) => j.state === "sent" || j.state === "confirmed";

export default function SessionScreen({ id }: { id: string }) {
  const { go, printer, online, toast } = useApp();
  const [auto, setAuto] = useAutoLights();
  const [s, setS] = useState<SessionView | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | "batch">(null);
  const fetchedAt = useRef(Date.now());
  const offset = useRef(0);
  const now = useNow(250);

  const accept = (v: SessionView) => { offset.current = v.serverNow - Date.now(); fetchedAt.current = Date.now(); setS(v); setErr(null); };
  usePolling(async () => {
    try { accept(await api.session(id)); }
    catch (e) { setErr(e instanceof ApiError && e.status === 404 ? "Session not found." : "Lost connection. Showing the last known status."); }
  }, 2000, [id]);

  const run = async (name: string, fn: () => Promise<SessionView | undefined | void>) => {
    if (busy) return;
    setBusy(name);
    try { const v = await fn(); if (v) accept(v); }
    catch (e) { toast(e instanceof Error ? e.message : "That did not work."); }
    finally { setBusy(null); }
  };

  if (!s) return <main><h1>Session</h1><p>{err ?? "Loading…"}</p></main>;

  const mock = printer?.mode === "mock";
  const originals = s.receipts.map((r) => r.jobs.filter((j) => j.kind === "original" || j.kind === "reprint"));
  const sentCount = originals.filter((js) => js.some(isSent)).length;
  const live = originals.flat().filter((j) => ["queued", "claimed", "sending"].includes(j.state)).length;
  const uncertain = s.receipts.flatMap((r) => r.jobs.filter((j) => j.state === "uncertain" && !j.resolution).map((j) => ({ r, j })));
  const failed = s.receipts.flatMap((r) => r.jobs.filter((j) => j.state === "failed"));

  // timer
  const elapsed = s.timerElapsedMs + (s.timerState === "running" && s.timerStartedAt ? Date.now() + offset.current - s.timerStartedAt : 0);
  void now;
  const total = s.durationSeconds * 1000;
  const remaining = s.timerState === "idle" ? total : total - elapsed;
  const pct = Math.min(100, Math.max(0, (elapsed / total) * 100));

  const reprintOne = (r: ReceiptView) => run(`rp-${r.id}`, async () => { const x = await api.reprint(r.id, newKey()); return x.session; });
  const resolve = (j: Job, action: "mark_received" | "reprint") => run(`rs-${j.id}`, async () => (await api.resolveJob(j.id, action, newKey())).session);

  return (
    <main>
      <h1>Session {String(s.number).padStart(4, "0")}</h1>
      <p><b>{s.heading}</b> · {s.participantCount} guests · opened {ago(s.createdAt, Date.now())} ({new Date(s.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })})</p>
      {err && <Banner>{err}</Banner>}
      {!online && <Banner kind="bad">Offline: print status will update when the connection returns.</Banner>}

      <div className="card">
        <h2 aria-live="polite">{sentCount} of {s.receipts.length} {mock ? "sent to MOCK printer" : "sent to printer"}</h2>
        <div className="progress" aria-hidden="true"><i style={{ width: `${(sentCount / s.receipts.length) * 100}%` }} /></div>
        <p className="muted small" style={{ marginTop: 8 }}>
          {live ? `${live} still in the queue. ` : ""}
          {mock ? "Mock mode: nothing prints on paper." : "“Sent” means the Pi delivered the receipt to the printer. Most printers cannot confirm that paper came out; check the paper."}
          {!mock && printer && !printer.agentOnline ? " The Pi is OFFLINE; receipts will print when it reconnects." : ""}
        </p>
        {uncertain.map(({ r, j }) => (
          <Banner kind="bad" key={j.id}>
            <strong>Check receipt {r.position} of {s.receipts.length} ({r.roleName}).</strong> The printer was interrupted, so it may or may not have printed. Look at the paper, then choose:
            <div className="btn-row">
              <button className="btn small" disabled={!!busy} onClick={() => resolve(j, "mark_received")}>✔ Mark Received</button>
              <button className="btn small" disabled={!!busy} onClick={() => resolve(j, "reprint")}>🖨 Reprint</button>
            </div>
          </Banner>
        ))}
        <div className="btn-row">
          <button className="btn" disabled={!!busy || !online} onClick={() => setConfirm("batch")}>Reprint Batch</button>
          <button className="btn" disabled={!!busy || !failed.length} onClick={() => run("retry", async () => (await api.retrySafe(s.id)).session)}>
            Retry Safe Failures{failed.length ? ` (${failed.length})` : ""}
          </button>
          <a className="btn ghost" href={api.exportUrl(s.id)} download>⬇ Export Batch</a>
        </div>
      </div>

      <div className="card" aria-label="Timer">
        <h2>Five-minute experience</h2>
        <div className={`timer ${remaining < 0 ? "over" : remaining < 30000 && s.timerState === "running" ? "low" : ""}`} role="timer" aria-live="off">{mmss(remaining)}</div>
        <div className="progress" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
        <p className="muted small" style={{ textAlign: "center" }}>
          {s.timerState === "idle" && "Not started. The clock begins only when you tap Start."}
          {s.timerState === "running" && "Running"}{s.timerState === "paused" && "Paused"}{s.timerState === "finished" && "Finished"}
        </p>
        <div className="btn-row">
          {s.timerState === "idle" && <button className="btn primary" disabled={!!busy} onClick={() => run("t", () => api.timer(s.id, "start"))}>▶ Start</button>}
          {s.timerState === "running" && <button className="btn primary" disabled={!!busy} onClick={() => run("t", () => api.timer(s.id, "pause"))}>⏸ Pause</button>}
          {s.timerState === "paused" && <button className="btn primary" disabled={!!busy} onClick={() => run("t", () => api.timer(s.id, "resume"))}>▶ Resume</button>}
          {s.timerState !== "finished" && <button className="btn" disabled={!!busy} onClick={() => run("t", () => api.timer(s.id, "finish", auto))}>■ Finish</button>}
        </div>
      </div>

      <div className="card" aria-label="Lights">
        <h2>💡 Lights</h2>
        <LightsPanel current={s.experienceId} />
      </div>

      <details className="sect" open>
        <summary>Host guide</summary>
        <div className="body"><HostGuideView g={s.guide} /></div>
      </details>

      <h2>Receipts</h2>
      <div className="grid">
        {s.receipts.map((r) => {
          const orig = r.jobs.filter((j) => j.kind === "original");
          const extra = r.jobs.filter((j) => j.kind !== "original");
          const queued = r.jobs.find((j) => j.state === "queued");
          return (
            <div className="card receipt-card" key={r.id}>
              <div className="receipt-head">
                <b>{String(r.position).padStart(2, "0")}/{String(r.total).padStart(2, "0")} · {r.roleName}</b>
              </div>
              {orig.map((j) => <div key={j.id}><StateChip j={j} />{j.attempts > 1 && <span className="job-line"> attempt {j.attempts}</span>}{j.error && j.state !== "sent" && <div className="job-line">{j.error}</div>}</div>)}
              {extra.map((j) => <div className="job-line" key={j.id}>↻ {j.kind === "test" ? "Test" : "Reprint"}: {jobWords(j).text}</div>)}
              <ReceiptCanvas doc={r.doc} mock={mock} label={`Receipt ${r.position} of ${r.total}, ${r.roleName}`} />
              <div className="btn-row">
                <button className="btn small" disabled={!!busy || !online} onClick={() => reprintOne(r)}>Reprint One</button>
                {queued && <button className="btn small danger" disabled={!!busy} onClick={() => run(`c-${queued.id}`, async () => (await api.cancelJob(queued.id)).session)}>Cancel queued</button>}
              </div>
            </div>
          );
        })}
      </div>

      <div className="btn-row">
        <button className="btn" onClick={() => go("")}>← Experiences</button>
        <button className="btn ghost" onClick={() => go("history")}>Session history</button>
      </div>

      {confirm === "batch" && (
        <Confirm title="Reprint the whole batch?" confirmLabel={`Reprint ${s.receipts.length} receipts`} onCancel={() => setConfirm(null)}
          onConfirm={() => { setConfirm(null); run("batch", () => api.reprintBatch(s.id, newKey())); }}>
          <p>This queues {s.receipts.length} new copies of the exact same receipts. The originals stay in the history.</p>
        </Confirm>
      )}
    </main>
  );
}
