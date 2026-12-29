import { useState } from "react";
import { useApp } from "../App";
import { api } from "../lib/api";
import { useAutoLights } from "../lib/lights";

const SWATCHES: [string, string][] = [["Red", "#e01b1b"], ["Amber", "#ffb347"], ["Gold", "#ffc233"], ["Green", "#7bd34a"], ["Teal", "#1fd1c6"], ["Blue", "#2a62ff"], ["Violet", "#8a2be2"], ["Magenta", "#ff2bd6"], ["White", "#ffffff"]];
const FUN: [string, string, string][] = [["rainbow", "🌈", "Rainbow"], ["mystic", "🔮", "Mystic shimmer"], ["disco", "🪩", "Disco"], ["fire", "🔥", "Fire"], ["pulse", "💗", "Pulse"]];
const dotStyle = (c: string) => ({ width: 18, height: 18, borderRadius: 9, background: c, border: "2px solid var(--cream)", display: "inline-block", flex: "none" } as const);

/** Host lighting controls. `current` highlights the running experience's scene first. */
export default function LightsPanel({ current }: { current?: string }) {
  const { experiences, printer, online, toast } = useApp();
  const [auto, setAuto] = useAutoLights();
  const [bright, setBright] = useState(80);
  const pid = printer?.printerId ?? "truck";
  const light = async (b: Parameters<typeof api.testLights>[1], msg: string) => {
    try { await api.testLights(pid, b); toast(msg); } catch (x) { toast((x as Error).message); }
  };
  const scenes = (experiences ?? []).filter((e) => e.status === "active" && e.lightColor)
    .sort((a, b) => (a.id === current ? -1 : b.id === current ? 1 : 0));
  return (
    <div>
      <h3>{current ? "This scene" : "Scenes"}</h3>
      <div className="btn-row">
        {scenes.map((e) => (
          <button key={e.id} className={`btn ${e.id === current ? "" : "ghost"}`} disabled={!online} onClick={() => light({ experienceId: e.id }, `Lights: ${e.name}`)}>
            <span aria-hidden="true" style={dotStyle(e.lightColor)} /> {e.name}
          </button>
        ))}
      </div>
      <div className="btn-row">
        <button className="btn ghost" disabled={!online} onClick={() => light({ idle: true }, "Lights: idle glow")}>Idle glow</button>
        <button className="btn ghost" disabled={!online} onClick={() => light({ on: false }, "Lights off")}>Lights off</button>
      </div>
      <h3>Fun lights (animated)</h3>
      <div className="btn-row" role="group" aria-label="Animated light shows">
        {FUN.map(([key, emoji, name]) => (
          <button key={key} className="btn small" style={{ flex: "1 1 150px" }} disabled={!online} onClick={() => light({ animation: key, brightness: bright }, `${emoji} ${name}`)}>
            <span aria-hidden="true">{emoji}</span> {name}
          </button>
        ))}
      </div>
      <p className="hint">Animations fade gently and never flash fast. Tap any scene, color, Idle glow or Lights off to stop one.</p>
      <h3>Any color</h3>
      <div className="btn-row" role="group" aria-label="Pick a color">
        {SWATCHES.map(([name, hex]) => (
          <button key={hex} className="btn small ghost" style={{ flex: "1 1 120px" }} disabled={!online} onClick={() => light({ color: hex, brightness: bright }, `Lights: ${name}`)}>
            <span aria-hidden="true" style={dotStyle(hex)} /> {name}
          </button>
        ))}
      </div>
      <div className="btn-row" style={{ alignItems: "center" }}>
        <button className="btn small" onClick={() => setBright((b) => Math.max(5, b - 15))}>− Dimmer</button>
        <span style={{ flex: "0 0 auto", minWidth: 80, textAlign: "center" }} aria-live="polite">{bright}%</span>
        <button className="btn small" onClick={() => setBright((b) => Math.min(100, b + 15))}>＋ Brighter</button>
      </div>
      <label className="check"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
        Lights follow the session automatically (scene color at Print, idle glow at Finish). Turn off to run them by hand.</label>
      <p className="hint">Brightness applies to the next color you tap. If the lights do not respond, printing is not affected.</p>
    </div>
  );
}
