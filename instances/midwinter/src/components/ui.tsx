import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Job, PrinterStatus, ReceiptDoc } from "../../shared/types";
import { renderReceipt } from "../lib/preview";

export const ICONS: Record<string, string> = {
  music: "🎧", grid: "🔢", spiral: "🌀", paw: "🐾", stamp: "📜", hat: "🎩", star: "✨", eye: "👁️", mask: "🎭", key: "🗝️", moon: "🌙", fairy: "🧚", orb: "🔮", cards: "🃏",
};
export const icon = (k: string) => ICONS[k] ?? ICONS.star;

export function Brush() {
  return (
    <svg className="brush" viewBox="0 0 420 14" preserveAspectRatio="none" aria-hidden="true">
      <path d="M2 6 Q120 2 300 4 T418 3 L416 9 Q300 11 120 10 T4 11 Z" fill="#c9a24b" />
      <path d="M60 13 Q180 11 300 12" stroke="#c9a24b" strokeWidth="1.5" fill="none" opacity=".7" />
    </svg>
  );
}

export function ago(ms: number | null, now = Date.now()) {
  if (ms == null) return "never";
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 5) return "just now";
  if (s < 90) return `${s}s ago`;
  const m = Math.round(s / 60);
  return m < 90 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}

/** Two honest lines: is the AGENT reachable, and is the PRINTER physically ready? */
export function PrinterBadge({ st, online, onClick, now }: { st: PrinterStatus | null; online: boolean; onClick: () => void; now: number }) {
  let a: [string, string], p: [string, string];
  if (!online) { a = ["bad", "Tablet offline"]; p = ["warn", "Printer status unknown"]; }
  else if (!st) { a = ["warn", "Checking printer…"]; p = ["warn", "…"]; }
  else if (st.mode === "mock") { a = ["mock", "MOCK printer (no paper)"]; p = ["mock", "Preview only"]; }
  else {
    a = st.agentOnline ? ["ok", `Pi online · seen ${ago(st.lastSeenAt, now)}`] : ["bad", st.lastSeenAt ? `Pi OFFLINE · seen ${ago(st.lastSeenAt, now)}` : "Pi OFFLINE · never seen"];
    p = !st.agentOnline ? ["warn", "Printer status unknown"]
      : st.printerState === "ready" ? ["ok", "Printer ready"]
      : st.printerState === "no_paper" ? ["bad", "Printer out of paper"]
      : st.printerState === "unknown" && st.adapter === "file" ? ["ok", "Printer connected · paper not monitored"] // the raw device node cannot report paper, so unknown is its normal state
      : st.printerState === "unknown" ? ["warn", "Printer status unknown"]
      : ["bad", `Printer ${st.printerState}`];
  }
  const P = st?.projector;
  const l: [string, string] = !online || !st || !P || P.state === "unknown" ? ["warn", "Projector status unknown"]
    : P.state === "ready" ? ["ok", "Projector ready"]
    : P.state === "no_display" ? ["warn", "Projector page not open"]
    : P.state === "down" ? ["bad", "Projector NOT responding"]
    : ["mock", "Projector not set up"];
  return (
    <button className="badge" onClick={onClick} aria-label={`Status. ${a[1]}. ${p[1]}. ${l[1]}. Open printer screen.`}>
      <span className="row"><span className={`dot ${a[0]}`} />{a[1]}</span>
      <span className="row"><span className={`dot ${p[0]}`} />{p[1]}</span>
      <span className="row"><span className={`dot ${l[0]}`} />{l[1]}</span>
    </button>
  );
}

export function Banner({ kind, children }: { kind?: "bad" | "mock"; children: ReactNode }) {
  return <div className={`banner ${kind ?? ""}`} role={kind === "bad" ? "alert" : "status"}>{children}</div>;
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ title, children, confirmLabel, danger, onConfirm, onCancel }:
  { title: string; children: ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => void; onCancel: () => void }) {
  return (
    <Sheet title={title} onClose={onCancel}>
      <div>{children}</div>
      <div className="btn-row">
        <button className="btn ghost" onClick={onCancel}>Cancel</button>
        <button className={`btn ${danger ? "danger" : "primary"}`} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Sheet>
  );
}

export function ReceiptCanvas({ doc, mock, label }: { doc: ReceiptDoc; mock?: boolean; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [err, setErr] = useState(false);
  const key = JSON.stringify(doc);
  useEffect(() => {
    let live = true;
    if (ref.current) renderReceipt(doc, ref.current).catch(() => live && setErr(true));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <div className={`receipt-wrap ${doc.profile.paperMm >= 80 ? "w80" : ""}`}>
      {mock && <span className="mockmark">MOCK</span>}
      <canvas ref={ref} role="img" aria-label={label} />
      {err && <p style={{ color: "#000" }}>Preview failed to draw.</p>}
    </div>
  );
}

export function jobWords(j: Job): { text: string; tone: "ok" | "warn" | "bad" | "mock" | "" } {
  switch (j.state) {
    case "queued": return { text: "Waiting in queue", tone: "" };
    case "claimed": return { text: "Pi has it", tone: "" };
    case "sending": return { text: "Sending to printer…", tone: "warn" };
    case "sent": return j.mock ? { text: "MOCK sent (no paper)", tone: "mock" }
      : j.resolution === "host_marked_received" ? { text: "Marked received by host", tone: "ok" }
      : { text: "Sent to printer", tone: "ok" };
    case "confirmed": return { text: "Printer confirmed", tone: "ok" };
    case "failed": return { text: "Failed before printing", tone: "bad" };
    case "uncertain": return j.resolution === "host_reprinted" ? { text: "Uncertain → reprinted", tone: "warn" } : { text: "UNCERTAIN: check the paper", tone: "bad" };
    case "cancelled": return { text: "Cancelled", tone: "" };
  }
}

export function StateChip({ j }: { j: Job }) {
  const w = jobWords(j);
  return <span className={`chip ${w.tone}`}>{w.text}</span>;
}

export function Field({ label, error, hint, children, id }: { label: string; error?: string; hint?: ReactNode; children: ReactNode; id: string }) {
  return (
    <div className="field">
      <label className="lbl" htmlFor={id}>{label}</label>
      {children}
      {hint && <div className="hint">{hint}</div>}
      {error && <div className="err" id={`${id}-err`} role="alert">⚠ {error}</div>}
    </div>
  );
}
