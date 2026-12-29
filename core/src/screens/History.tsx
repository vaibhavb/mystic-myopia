import { useState } from "react";
import { api, type SessionSummary } from "../lib/api";
import { useApp } from "../App";
import { Brush, Banner } from "../components/ui";
import { usePolling } from "../lib/hooks";

export default function History() {
  const { go } = useApp();
  const [list, setList] = useState<SessionSummary[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  usePolling(async () => { try { setList(await api.sessions()); setErr(null); } catch (e) { setErr((e as Error).message); } }, 5000);
  return (
    <main>
      <h1>Sessions</h1>
      <Brush />
      {err && <Banner kind="bad">{err}</Banner>}
      {list && !list.length && <p>No sessions yet. They show up here after the first print.</p>}
      <div className="grid">
        {(list ?? []).map((s) => (
          <button key={s.id} className="card select" style={{ minHeight: 0 }} onClick={() => go(`session/${s.id}`)}>
            <span className="title">#{String(s.number).padStart(4, "0")} · {s.heading}</span>
            <span>{s.participantCount} guests · {new Date(s.createdAt).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}</span>
            <span className="meta">{s.sent} of {s.participantCount} sent · timer {s.timerState}{s.uncertain ? ` · ⚠ ${s.uncertain} to check` : ""}</span>
          </button>
        ))}
      </div>
      <div className="btn-row"><button className="btn" onClick={() => go("")}>← Experiences</button></div>
    </main>
  );
}
