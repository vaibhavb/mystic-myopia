import type { HostGuide } from "../../shared/types";

export default function HostGuideView({ g }: { g: HostGuide }) {
  const sec = (title: string, body?: string) => body?.trim() ? (<><h3>{title}</h3><p style={{ whiteSpace: "pre-wrap" }}>{body}</p></>) : null;
  return (
    <div>
      {g.opening && (<><h3>Say to open</h3><p><em>“{g.opening}”</em></p></>)}
      {sec("Setup", g.setup)}
      {sec("Props", g.props)}
      {sec("Music", g.music)}
      {g.sequence.length > 0 && (
        <>
          <h3>Sequence</h3>
          <ol style={{ paddingLeft: 24 }}>
            {g.sequence.map((s, i) => <li key={i} style={{ marginBottom: 8 }}><b>{s.at}</b> {s.text}</li>)}
          </ol>
        </>
      )}
      {g.closing && (<><h3>Say to close</h3><p><em>“{g.closing}”</em></p></>)}
      {sec("Notes", g.notes)}
    </div>
  );
}
