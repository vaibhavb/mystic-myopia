import { useState } from "react";
import type { Experience } from "../../shared/types";
import { useApp } from "../App";
import { api } from "../lib/api";
import { Brush, Confirm, icon } from "../components/ui";

export default function Manage() {
  const { experiences, reloadExperiences, go, toast } = useApp();
  const [confirm, setConfirm] = useState<Experience | null>(null);
  const [busy, setBusy] = useState(false);
  const list = experiences ?? [];
  const live = list.filter((e) => e.status !== "archived");
  const archived = list.filter((e) => e.status === "archived");

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); await reloadExperiences(); toast(msg); } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const move = (i: number, d: -1 | 1) => {
    const ids = live.map((e) => e.id);
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    act(() => api.reorder(ids), "Order saved");
  };

  return (
    <main>
      <h1>Manage Experiences</h1>
      <Brush />
      <div className="btn-row"><button className="btn primary" onClick={() => go("edit/new")}>＋ Add Experience</button></div>
      {live.map((e, i) => (
        <div className="card" key={e.id}>
          <h3>{icon(e.icon)} {e.heading} <span className={`chip ${e.status === "active" ? "ok" : "warn"}`}>{e.status}</span></h3>
          <p className="muted small">{e.description}</p>
          <p className="small">{e.roles.filter((r) => r.enabled).length} enabled roles · rev {e.revision}</p>
          <div className="btn-row">
            <button className="btn small" onClick={() => go(`edit/${e.id}`)}>✎ Edit</button>
            <button className="btn small ghost" disabled={busy} onClick={() => act(async () => { const d = await api.duplicate(e.id); go(`edit/${d.id}`); }, "Duplicated as a draft")}>Duplicate</button>
            <button className="btn small ghost" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${e.name} up`}>↑ Move Up</button>
            <button className="btn small ghost" disabled={busy || i === live.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${e.name} down`}>↓ Move Down</button>
            <button className="btn small danger" disabled={busy} onClick={() => setConfirm(e)}>Archive</button>
          </div>
        </div>
      ))}
      {archived.length > 0 && (
        <>
          <h2>Archived</h2>
          {archived.map((e) => (
            <div className="card" key={e.id}>
              <h3>{icon(e.icon)} {e.heading} <span className="chip">archived</span></h3>
              <p className="muted small">Old sessions keep their receipts. Restoring brings it back as a draft; activate it again when ready.</p>
              <button className="btn small" disabled={busy} onClick={() => act(() => api.restore(e.id), "Restored as a draft")}>Restore</button>
            </div>
          ))}
        </>
      )}
      <div className="btn-row"><button className="btn ghost" onClick={() => go("")}>← Back</button></div>
      {confirm && (
        <Confirm title={`Archive ${confirm.heading}?`} danger confirmLabel="Archive" onCancel={() => setConfirm(null)}
          onConfirm={() => { const e = confirm; setConfirm(null); act(() => api.archive(e.id), "Archived"); }}>
          <p>It disappears from the selection screen. Past sessions and their receipts are untouched, and you can restore it any time.</p>
        </Confirm>
      )}
    </main>
  );
}
