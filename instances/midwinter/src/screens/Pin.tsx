import { useState } from "react";
import { api, ApiError } from "../lib/api";

export default function PinScreen({ onDone, configured }: { onDone: () => void; configured: boolean }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin || busy) return;
    setBusy(true); setErr(null);
    try { await api.login(pin); onDone(); }
    catch (x) { setErr(x instanceof ApiError ? x.message : "Could not reach the office. Check the connection."); setPin(""); }
    finally { setBusy(false); }
  };
  return (
    <div className="shell">
      <main>
        <h1>🔮 Mystic Myopia</h1>
        <p className="muted">Receipts of the Longest Night. Volunteers only: enter the event PIN.</p>
        {!configured && <p className="err" role="alert">⚠ The PIN is not set up on the server yet.</p>}
        <form onSubmit={submit} className="card" style={{ maxWidth: 420 }}>
          <label htmlFor="pin"><h3>Event PIN</h3></label>
          <input id="pin" type="password" inputMode="numeric" autoComplete="off" autoFocus value={pin}
            onChange={(e) => setPin(e.target.value)} style={{ width: "100%", fontSize: 28, letterSpacing: ".3em", textAlign: "center" }} aria-describedby={err ? "pin-err" : undefined} />
          {err && <div id="pin-err" className="err" role="alert" style={{ marginTop: 10 }}>⚠ {err}</div>}
          <button className="btn primary" type="submit" disabled={!pin || busy} style={{ width: "100%", marginTop: 14 }}>{busy ? "Checking…" : "Enter"}</button>
        </form>
      </main>
    </div>
  );
}
