import { useState } from "react";
import type { ReceiptDoc } from "../../shared/types";
import { useApp } from "../App";
import { api, newKey } from "../lib/api";
import { Banner, Brush, Field, ReceiptCanvas, Sheet, ago } from "../components/ui";
import { useNow } from "../lib/hooks";
import type { PrinterStatus } from "../../shared/types";

export default function PrinterScreen() {
  const { printer, profiles, refreshPrinter, go, experiences, toast, online } = useApp();
  const now = useNow(1000);
  const [roleId, setRoleId] = useState("");
  const [busy, setBusy] = useState(false);
  const [mockDoc, setMockDoc] = useState<ReceiptDoc | null>(null);
  const [tunnel, setTunnel] = useState<PrinterStatus["tunnel"] | null>(null);
  const [checking, setChecking] = useState(false);
  const checkTunnel = async () => {
    if (!printer) return;
    setChecking(true);
    try { setTunnel((await api.printerStatus(printer.printerId, true)).tunnel); } catch { toast("Could not check the tunnel"); } finally { setChecking(false); }
  };
  if (!printer) return <main><h1>Printer</h1><p>Loading…</p></main>;
  const hw = printer.mode === "hardware";

  const set = async (b: { mode?: "mock" | "hardware"; profileId?: string }) => {
    try { await api.updatePrinter(printer.printerId, b); await refreshPrinter(); toast("Saved"); } catch (e) { toast((e as Error).message); }
  };
  const test = async (rid?: string) => {
    setBusy(true);
    try {
      const r = await api.testPrint(printer.printerId, { roleId: rid, idempotencyKey: newKey() });
      toast(r.mock ? "MOCK test: nothing was printed" : "Test queued for the real printer");
      if (r.mock && r.doc) setMockDoc(r.doc);
      refreshPrinter();
    } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const roles = (experiences ?? []).flatMap((e) => e.roles.filter((r) => r.enabled).map((r) => ({ id: r.id, label: `${e.name}: ${r.name}${r.artKind !== "none" ? " (graphic)" : ""}` })));

  return (
    <main>
      <h1>Printer</h1>
      <Brush />
      <div className="card">
        <h2>Status</h2>
        <p><span className={`dot ${hw ? (printer.agentOnline ? "ok" : "bad") : "mock"}`} style={{ display: "inline-block", verticalAlign: "middle" }} />{" "}
          <b>Pi agent:</b> {hw ? (printer.agentOnline ? "online" : "OFFLINE") : "not used in mock mode"}
          {hw && ` · last seen ${ago(printer.lastSeenAt, now)}`}</p>
        <p><b>Physical printer:</b> {hw ? ({ ready: "ready", no_paper: "OUT OF PAPER", unknown: "status unknown (the agent cannot check)", offline: "not connected to the Pi", error: "error", mock: "-" }[printer.printerState])
          : "simulated"}{printer.printerDetail ? ` (${printer.printerDetail})` : ""}</p>
        <p className="muted small">Adapter: {printer.adapter ?? "-"} · Agent {printer.agentVersion ?? "-"} · Queue: {printer.queueDepth} waiting</p>
        <p><b>Projector:</b> {{ ready: "ready", no_display: "server running, projector page NOT open", down: "NOT responding", none: "not set up", unknown: "unknown (Pi offline)" }[printer.projector.state]}{printer.projector.detail ? ` (${printer.projector.detail})` : ""}
          {printer.projector.state !== "unknown" && printer.projector.state !== "none" && <> · <a href="http://raspberrypi.local:8000/control" target="_blank" rel="noreferrer">Open projector controls</a></>}</p>
        <p><b>Instant push (tunnel):</b>{" "}
          {!tunnel ? <span className="muted">not checked</span>
            : !tunnel.configured ? "not set up. The Pi still prints, picking up work every 2 seconds."
            : tunnel.reachable ? `connected (${tunnel.ms} ms). ${tunnel.detail ?? ""}` : `NOT reachable (${tunnel.detail}). Printing still works by polling.`}
        </p>
        <button className="btn small ghost" disabled={checking} onClick={checkTunnel}>{checking ? "Checking…" : "Check tunnel to the Pi"}</button>
        {printer.uncertainCount > 0 && <Banner kind="bad">{printer.uncertainCount} receipt(s) need a decision (check the paper). Open <a href="#/history">Sessions</a>.</Banner>}
        {hw && !printer.agentOnline && <Banner>No heartbeat from the Pi. Check that it has power and Wi-Fi or the phone hotspot is on. Queued receipts are safe in the cloud and will print when it reconnects.</Banner>}
      </div>

      <div className="card">
        <h2>Mode</h2>
        <div className="souls" style={{ gridTemplateColumns: "1fr 1fr" }} role="group" aria-label="Printer mode">
          <button className="soul" style={{ fontSize: 20 }} aria-pressed={!hw} onClick={() => set({ mode: "mock" })}>MOCK<small>no paper</small></button>
          <button className="soul" style={{ fontSize: 20 }} aria-pressed={hw} onClick={() => set({ mode: "hardware" })}>REAL PRINTER<small>via the Pi</small></button>
        </div>
        <Field id="profile" label="Paper / printer profile" hint={`Prints ${printer.profile.dotsWidth} dots wide, ${printer.profile.cols} text columns, ${printer.profile.cutSupported ? "auto-cut" : "tear divider"}. Dots come from the profile, not the paper width.`}>
          <select id="profile" value={printer.profile.id} onChange={(e) => set({ profileId: e.target.value })}>
            {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}, {p.cols} cols{p.cutSupported ? ", cutter" : ""}</option>)}
          </select>
        </Field>
        <p className="hint">Changing the profile affects NEW receipts only. Receipts already created keep the layout they were made with.</p>
      </div>

      <div className="card">
        <h2>Test print</h2>
        <p className="muted">{hw ? "This goes to the REAL printer." : "MOCK: this only shows a preview. No paper."} No guest session is created.</p>
        <div className="btn-row">
          <button className="btn" disabled={busy || !online} onClick={() => test()}>Test text receipt</button>
        </div>
        <Field id="trole" label="Test one role (use a graphic role to test graphics)">
          <select id="trole" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
            <option value="">Choose a role…</option>
            {roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </Field>
        <button className="btn" disabled={busy || !roleId || !online} onClick={() => test(roleId)}>Test this role</button>
      </div>

      <div className="btn-row"><button className="btn" onClick={() => go("")}>← Experiences</button></div>
      {mockDoc && (
        <Sheet title="MOCK test: not printed" onClose={() => setMockDoc(null)}>
          <ReceiptCanvas doc={mockDoc} mock label="Mock test receipt" />
          <button className="btn" style={{ width: "100%" }} onClick={() => setMockDoc(null)}>Close</button>
        </Sheet>
      )}
    </main>
  );
}
