import { icon, Brush, Banner } from "../components/ui";
import { useApp } from "../App";
import { setSceneLights } from "../lib/sceneLights";
import { api } from "../lib/api";

export default function Home() {
  const { experiences, loadError, go, reloadExperiences, printer, toast, online } = useApp();
  const active = (experiences ?? []).filter((e) => e.status === "active");
  return (
    <main>
      <h1>Choose an experience</h1>
      <Brush />
      {loadError && (
        <Banner kind="bad">
          Could not load experiences: {loadError}{" "}
          <button className="btn small" onClick={reloadExperiences}>Try again</button>
        </Banner>
      )}
      {!experiences && !loadError && <p className="muted">Opening the office…</p>}
      <div className="btn-row">
        <button className="btn" onClick={() => go("edit/new")}>＋ Add Experience</button>
        <button className="btn" onClick={() => go("manage")}>⚙ Manage Experiences</button>
        <button className="btn" onClick={() => go("printer")}>🖨 Printer</button>
        <button className="btn" onClick={() => go("history")}>📋 Sessions</button>
        <button className="btn" disabled={!online} onClick={async () => {
          try { await api.testLights(printer?.printerId ?? "truck", { animation: "rainbow", brightness: 80 }); toast("🌈 Party lights on. Tap Lights to change or stop."); } catch (x) { toast((x as Error).message); }
        }}>🎉 Party lights</button>
      </div>
      <div className="grid three" style={{ marginTop: 18 }}>
        {active.map((e) => (
          <div key={e.id}>
            <button className="card select" onClick={() => go(`group/${e.id}`)} aria-label={`Select ${e.name}. ${e.description}`}>
              <span className="icon" aria-hidden="true">{icon(e.icon)}</span>
              <span className="title">{e.heading}</span>
              <span>{e.description.split(". ")[0].replace(/\.$/, "")}.</span>
              <span className="meta">⏱ {Math.round(e.durationSeconds / 60)} min · 👥 {e.minParticipants}–{e.maxParticipants} guests</span>
            </button>
            <div className="card-actions">
              <button className="btn small" disabled={!online} onClick={async () => toast(await setSceneLights(printer?.printerId, e))}
                aria-label={`Turn on the ${e.name} scene lights`}>
                <span aria-hidden="true" style={{ width: 18, height: 18, borderRadius: 9, background: e.lightColor || "transparent", border: "2px solid var(--cream)", display: "inline-block" }} /> 💡 Lights on
              </button>
              <button className="btn small ghost" onClick={() => go(`edit/${e.id}`)} aria-label={`Edit ${e.name}`}>✎ Edit</button>
            </div>
          </div>
        ))}
      </div>
      {experiences && !active.length && <p>No active experiences yet. Add one, or activate a draft in Manage.</p>}
    </main>
  );
}
