import { useEffect, useMemo, useRef, useState } from "react";
import type { Experience, Role, SequenceStep } from "../../shared/types";
import { PRINTER_PROFILES, buildReceiptDoc, headingFor, nameAdvice } from "../../shared/receipt";
import { useApp } from "../App";
import { api, ApiError } from "../lib/api";
import { draftStore } from "../lib/hooks";
import { Banner, Brush, Confirm, Field, ICONS, ReceiptCanvas, Sheet } from "../components/ui";
import { newKey as newKeyFn } from "../lib/api";

type Draft = Omit<Experience, "id" | "heading" | "createdAt" | "updatedAt" | "displayOrder" | "minParticipants" | "maxParticipants"> & { id: string };
type SaveState = "saved" | "unsaved" | "saving" | "failed";

const blank = (): Draft => ({
  id: "new", name: "", description: "", icon: "star", status: "draft", durationSeconds: 300, setup: "", props: "", music: "",
  opening: "", closing: "", sequence: [], notes: "", lightColor: "", lightBrightness: 80, revision: 0, roles: [],
});
const newRole = (n: number): Role => ({
  id: "new-" + Math.random().toString(36).slice(2, 8), experienceId: "", name: "", description: "", mission: "", instruction: "",
  enabled: true, position: n, artKind: "none", assetId: null, drawHeightMm: 0, stampArea: false, fieldLabel: "",
});
const toDraft = (e: Experience): Draft => ({
  id: e.id, name: e.name, description: e.description, icon: e.icon, status: e.status, durationSeconds: e.durationSeconds, setup: e.setup,
  props: e.props, music: e.music, opening: e.opening, closing: e.closing, sequence: e.sequence, notes: e.notes, lightColor: e.lightColor, lightBrightness: e.lightBrightness, revision: e.revision, roles: e.roles,
});

export default function Editor({ id }: { id: string }) {
  const { experiences, reloadExperiences, go, assets, reloadAssets, printer, toast, online } = useApp();
  const isNew = id === "new";
  const source = experiences?.find((e) => e.id === id) ?? null;
  const draftKey = `mm:draft:${id}`;
  const [d, setD] = useState<Draft | null>(null);
  const [base, setBase] = useState<string>("");
  const [state, setState] = useState<SaveState>("saved");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [topError, setTopError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<Experience | null>(null);
  const [confirm, setConfirm] = useState<null | { kind: "role"; i: number } | { kind: "cancel" }>(null);
  const [preview, setPreview] = useState<Role | null>(null);
  const [upload, setUpload] = useState<number | null>(null);
  const inited = useRef(false);

  // initialise once the experience list is here; restore an unsaved draft if there is one
  useEffect(() => {
    if (inited.current) return;
    if (isNew) { inited.current = true; const saved = draftStore.get<Draft>(draftKey); setD(saved ?? blank()); setBase(JSON.stringify(blank())); if (saved) setState("unsaved"); return; }
    if (!experiences) return;
    if (!source) return;
    inited.current = true;
    const fresh = toDraft(source);
    const saved = draftStore.get<Draft>(draftKey);
    setBase(JSON.stringify(fresh));
    if (saved && saved.revision === fresh.revision && JSON.stringify(saved) !== JSON.stringify(fresh)) { setD(saved); setState("unsaved"); }
    else setD(fresh);
  }, [experiences, source, isNew, draftKey]);

  const dirty = d != null && JSON.stringify(d) !== base;
  useEffect(() => { if (d && dirty) { draftStore.set(draftKey, d); if (state === "saved") setState("unsaved"); } }, [d]); // eslint-disable-line
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  if (!d) return <main><h1>Edit</h1><p>{experiences ? "That experience was not found." : "Loading…"}</p><button className="btn" onClick={() => go("manage")}>Back</button></main>;

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => x && { ...x, [k]: v });
  const setRole = (i: number, p: Partial<Role>) => setD((x) => x && { ...x, roles: x.roles.map((r, j) => (j === i ? { ...r, ...p } : r)) });
  const moveRole = (i: number, dir: -1 | 1) => setD((x) => {
    if (!x) return x;
    const j = i + dir; if (j < 0 || j >= x.roles.length) return x;
    const roles = [...x.roles]; [roles[i], roles[j]] = [roles[j], roles[i]];
    return { ...x, roles };
  });
  const setStep = (i: number, p: Partial<SequenceStep>) => set("sequence", d.sequence.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const moveStep = (i: number, dir: -1 | 1) => { const j = i + dir; if (j < 0 || j >= d.sequence.length) return; const s = [...d.sequence]; [s[i], s[j]] = [s[j], s[i]]; set("sequence", s); };

  const advice = nameAdvice(d.name);
  const enabledCount = d.roles.filter((r) => r.enabled).length;

  const save = async (activate = false) => {
    if (state === "saving") return;
    setState("saving"); setErrors({}); setTopError(null);
    const body = { ...d, status: activate ? "active" : d.status };
    try {
      const saved = isNew ? await api.createExperience(body as never) : await api.saveExperience(d.id, body as never);
      draftStore.del(draftKey);
      await reloadExperiences();
      if (isNew) { go(`edit/${saved.id}`); return; }
      const fresh = toDraft(saved);
      setD(fresh); setBase(JSON.stringify(fresh)); setState("saved");
      toast(activate ? "Published. It is now active." : "Saved");
    } catch (e) {
      setState("failed");
      if (e instanceof ApiError) {
        if (e.status === 409 && e.body.current) { setConflict(e.body.current as Experience); setTopError(e.message); }
        else {
          const map: Record<string, string> = {};
          for (const f of e.errors) map[f.field] = f.message;
          setErrors(map);
          setTopError(e.errors.length ? "Please fix the highlighted fields. Your changes are kept." : `${e.message} Your changes are kept as a draft.`);
        }
      } else setTopError("Could not save. Your changes are kept as a draft on this device.");
    }
  };

  const err = (f: string) => errors[f];
  const inv = (f: string) => (err(f) ? { "aria-invalid": true as const, "aria-describedby": `${f}-err` } : {});

  const previewDoc = (r: Role) => {
    const a = r.assetId ? assets.find((x) => x.id === r.assetId) : null;
    return buildReceiptDoc({
      heading: headingFor(d.name || "Name"), sessionNumber: null, position: 1, total: 6, roleName: r.name || "Role", description: r.description,
      mission: r.mission, instruction: r.instruction, artKind: r.artKind,
      asset: a?.latestVersionId ? { versionId: a.latestVersionId, mime: a.mime ?? "image/svg+xml" } : null,
      drawHeightMm: r.drawHeightMm, stampArea: r.stampArea, fieldLabel: r.fieldLabel, profile: printer?.profile ?? PRINTER_PROFILES[0], testLabel: "** PREVIEW **",
    });
  };

  return (
    <main>
      <h1>{isNew ? "Add Experience" : `Edit ${d.name || "experience"}`}</h1>
      <Brush />
      <div className="savebar" aria-live="polite">
        <span className={`savestate ${state}`}>{{ saved: "✔ All changes saved", unsaved: "● Unsaved changes", saving: "Saving…", failed: "✖ Not saved (draft kept on this device)" }[state]}</span>
        <span className={`chip ${d.status === "active" ? "ok" : "warn"}`}>{d.status}</span>
      </div>
      {topError && <Banner kind="bad">{topError}</Banner>}
      {conflict && (
        <Banner kind="bad">
          <strong>Someone else changed this experience.</strong> Your version is kept below. You can load theirs (your edits are discarded) or copy what you need first.
          <div className="btn-row">
            <button className="btn small" onClick={() => { const f = toDraft(conflict); setD(f); setBase(JSON.stringify(f)); setConflict(null); setTopError(null); draftStore.del(draftKey); setState("saved"); reloadExperiences(); }}>Load their version</button>
            <button className="btn small ghost" onClick={() => { setD({ ...d, revision: conflict.revision }); setConflict(null); setTopError(null); }}>Keep mine and overwrite theirs</button>
          </div>
        </Banner>
      )}

      <details className="sect" open>
        <summary>The basics</summary>
        <div className="body">
          <Field id="name" label="Short name" error={err("name")} hint={advice ?? <>Receipt heading will read <b>{headingFor(d.name || "…")}</b>.</>}>
            <input id="name" type="text" value={d.name} onChange={(e) => set("name", e.target.value)} {...inv("name")} autoCapitalize="words" />
          </Field>
          <Field id="desc" label="Description (longer title goes here)">
            <textarea id="desc" value={d.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <div className="field">
            <span className="lbl" id="icon-l">Icon</span>
            <div className="icons" role="group" aria-labelledby="icon-l">
              {Object.entries(ICONS).map(([k, v]) => (
                <button key={k} type="button" aria-pressed={d.icon === k} aria-label={k} onClick={() => set("icon", k)}>{v}</button>
              ))}
            </div>
          </div>
          <Field id="dur" label="Duration (seconds)" error={err("durationSeconds")} hint={`${Math.floor(d.durationSeconds / 60)}:${String(d.durationSeconds % 60).padStart(2, "0")}. Default is 300 (five minutes).`}>
            <input id="dur" type="number" inputMode="numeric" min={30} max={3600} value={d.durationSeconds} onChange={(e) => set("durationSeconds", Number(e.target.value))} {...inv("durationSeconds")} />
          </Field>
          <div className="field">
            <label className="lbl" htmlFor="lcolor">Scene light color (Govee)</label>
            <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <input id="lcolor" type="color" value={d.lightColor || "#ffb347"} onChange={(e) => set("lightColor", e.target.value)}
                style={{ width: 88, height: 60, padding: 2, border: "2px solid var(--gold)", background: "var(--cream)", borderRadius: 4 }} />
              <button type="button" className="btn small ghost" onClick={() => set("lightColor", "")}>{d.lightColor ? "No lights for this one" : "✔ Lights off for this one"}</button>
            </div>
            {err("lightColor") && <div className="err" role="alert">⚠ {err("lightColor")}</div>}
            <div className="hint">The truck lights switch to this color when a session starts, and back to a dim warm glow when the timer finishes.</div>
          </div>
          <Field id="lbright" label="Light brightness (1 to 100)" error={err("lightBrightness")}>
            <input id="lbright" type="number" inputMode="numeric" min={1} max={100} value={d.lightBrightness} onChange={(e) => set("lightBrightness", Number(e.target.value))} {...inv("lightBrightness")} />
          </Field>
          <p className="hint">Group size is fixed at 4 to 6 guests for this event.</p>
        </div>
      </details>

      <details className="sect">
        <summary>Host guide</summary>
        <div className="body">
          <Field id="setup" label="Setup"><textarea id="setup" value={d.setup} onChange={(e) => set("setup", e.target.value)} /></Field>
          <Field id="props" label="Props"><input id="props" type="text" value={d.props} onChange={(e) => set("props", e.target.value)} /></Field>
          <Field id="music" label="Music suggestions"><input id="music" type="text" value={d.music} onChange={(e) => set("music", e.target.value)} /></Field>
          <Field id="opening" label="Opening script"><textarea id="opening" value={d.opening} onChange={(e) => set("opening", e.target.value)} /></Field>
          <h3>Timed sequence</h3>
          {d.sequence.map((s, i) => (
            <div className="role-edit" key={i}>
              <Field id={`st-at-${i}`} label="Time (e.g. 1:00)"><input id={`st-at-${i}`} type="text" value={s.at} onChange={(e) => setStep(i, { at: e.target.value })} /></Field>
              <Field id={`st-tx-${i}`} label="What happens"><textarea id={`st-tx-${i}`} value={s.text} onChange={(e) => setStep(i, { text: e.target.value })} /></Field>
              <div className="btn-row">
                <button className="btn small ghost" disabled={i === 0} onClick={() => moveStep(i, -1)}>↑ Move Up</button>
                <button className="btn small ghost" disabled={i === d.sequence.length - 1} onClick={() => moveStep(i, 1)}>↓ Move Down</button>
                <button className="btn small danger" onClick={() => set("sequence", d.sequence.filter((_, j) => j !== i))}>Remove step</button>
              </div>
            </div>
          ))}
          <button className="btn" onClick={() => set("sequence", [...d.sequence, { at: "", text: "" }])}>＋ Add step</button>
          <Field id="closing" label="Closing script"><textarea id="closing" value={d.closing} onChange={(e) => set("closing", e.target.value)} /></Field>
          <Field id="notes" label="Host notes"><textarea id="notes" value={d.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
        </div>
      </details>

      <details className="sect" open>
        <summary>Roles ({enabledCount} enabled)</summary>
        <div className="body">
          {err("roles") && <div className="err" role="alert">⚠ {err("roles")}</div>}
          <p className="hint">An active experience needs at least 6 enabled roles. The first 4, 5 or 6 are used for a group of that size.</p>
          {d.roles.map((r, i) => (
            <div className={`role-edit ${r.enabled ? "" : "disabled"}`} key={r.id}>
              <header><b>{i + 1}. {r.name || "New role"}</b><span className={`chip ${r.enabled ? "ok" : ""}`}>{r.enabled ? "enabled" : "disabled"}</span></header>
              <Field id={`r-name-${i}`} label="Role name" error={err(`roles.${i}.name`)}><input id={`r-name-${i}`} type="text" value={r.name} onChange={(e) => setRole(i, { name: e.target.value })} {...inv(`roles.${i}.name`)} /></Field>
              <Field id={`r-desc-${i}`} label="Short character description"><input id={`r-desc-${i}`} type="text" value={r.description} onChange={(e) => setRole(i, { description: e.target.value })} /></Field>
              <Field id={`r-mis-${i}`} label="Mission" error={err(`roles.${i}.mission`)}><textarea id={`r-mis-${i}`} value={r.mission} onChange={(e) => setRole(i, { mission: e.target.value })} {...inv(`roles.${i}.mission`)} /></Field>
              <Field id={`r-ins-${i}`} label="Optional instruction"><input id={`r-ins-${i}`} type="text" value={r.instruction} onChange={(e) => setRole(i, { instruction: e.target.value })} /></Field>
              <Field id={`r-art-${i}`} label="Printed graphic">
                <select id={`r-art-${i}`} value={r.artKind === "asset" ? `asset:${r.assetId ?? ""}` : r.artKind}
                  onChange={(e) => { const v = e.target.value; if (v.startsWith("asset:")) setRole(i, { artKind: "asset", assetId: v.slice(6) || null }); else setRole(i, { artKind: v as Role["artKind"], assetId: null }); }}>
                  <option value="none">No graphic</option>
                  <option value="magic_square">Magic square (34)</option>
                  {assets.map((a) => <option key={a.id} value={`asset:${a.id}`}>{a.name}{a.original ? " ★ original" : ""}</option>)}
                </select>
              </Field>
              {r.artKind === "asset" && r.assetId && (() => { const a = assets.find((x) => x.id === r.assetId); return a ? (
                <p className="hint">Source: {a.source || "-"} · Attribution: {a.attribution || "-"} · Licence/permission: {a.licenseNote || "-"} · v{a.latestVersion}</p>) : null; })()}
              <button className="btn small ghost" onClick={() => setUpload(i)}>⬆ Upload artwork…</button>
              <Field id={`r-draw-${i}`} label="Blank drawing space (mm, 0 = none)" error={err(`roles.${i}.drawHeightMm`)}>
                <input id={`r-draw-${i}`} type="number" inputMode="numeric" min={0} max={200} value={r.drawHeightMm} onChange={(e) => setRole(i, { drawHeightMm: Number(e.target.value) })} {...inv(`roles.${i}.drawHeightMm`)} />
              </Field>
              <Field id={`r-fld-${i}`} label="Blank field label (e.g. MY FIRST ORDER)"><input id={`r-fld-${i}`} type="text" value={r.fieldLabel} onChange={(e) => setRole(i, { fieldLabel: e.target.value })} /></Field>
              <label className="check"><input type="checkbox" checked={r.stampArea} onChange={(e) => setRole(i, { stampArea: e.target.checked })} /> Include a stamp area</label>
              <label className="check"><input type="checkbox" checked={r.enabled} onChange={(e) => setRole(i, { enabled: e.target.checked })} /> Enabled</label>
              <div className="btn-row">
                <button className="btn small" onClick={() => setPreview(r)}>Receipt preview</button>
                <button className="btn small ghost" disabled={r.id.startsWith("new-") || !online || dirty} title={dirty ? "Save first" : ""} onClick={async () => { try { await api.testPrint(printer?.printerId ?? "truck", { roleId: r.id, idempotencyKey: newKeyFn() }); toast(printer?.mode === "mock" ? "MOCK test queued (no paper)" : "Test sent to the real printer"); } catch (e) { toast((e as Error).message); } }}>
                  Test Print{printer?.mode === "mock" ? " (mock)" : ""}
                </button>
                <button className="btn small ghost" disabled={i === 0} onClick={() => moveRole(i, -1)}>↑ Move Up</button>
                <button className="btn small ghost" disabled={i === d.roles.length - 1} onClick={() => moveRole(i, 1)}>↓ Move Down</button>
                <button className="btn small ghost" onClick={() => set("roles", [...d.roles.slice(0, i + 1), { ...r, id: "new-" + Math.random().toString(36).slice(2, 8), name: `${r.name} copy` }, ...d.roles.slice(i + 1)])}>Duplicate</button>
                <button className="btn small danger" onClick={() => setConfirm({ kind: "role", i })}>Remove</button>
              </div>
            </div>
          ))}
          <button className="btn" onClick={() => set("roles", [...d.roles, newRole(d.roles.length)])}>＋ Add role</button>
        </div>
      </details>

      <div className="sticky">
        <div className="inner">
          <button className="btn ghost" onClick={() => (dirty ? setConfirm({ kind: "cancel" }) : go("manage"))}>Cancel</button>
          <button className="btn" disabled={state === "saving" || !online} onClick={() => save(false)}>{state === "saving" ? "Saving…" : "Save"}</button>
          {d.status !== "active" && <button className="btn primary" disabled={state === "saving" || !online} onClick={() => save(true)}>Publish / Activate</button>}
          {d.status === "active" && !isNew && <button className="btn primary" disabled={state === "saving" || !online || !dirty} onClick={() => save(false)}>Save changes</button>}
        </div>
      </div>

      {confirm?.kind === "role" && (
        <Confirm title="Remove this role?" danger confirmLabel="Remove role" onCancel={() => setConfirm(null)}
          onConfirm={() => { set("roles", d.roles.filter((_, j) => j !== (confirm as { i: number }).i)); setConfirm(null); }}>
          <p>Receipts already printed keep their text. This only affects future sessions, and only once you Save.</p>
        </Confirm>
      )}
      {confirm?.kind === "cancel" && (
        <Confirm title="Discard changes?" danger confirmLabel="Discard" onCancel={() => setConfirm(null)}
          onConfirm={() => { draftStore.del(draftKey); go("manage"); }}>
          <p>You have unsaved changes. They will be thrown away.</p>
        </Confirm>
      )}
      {preview && (
        <Sheet title={`Preview: ${preview.name || "role"}`} onClose={() => setPreview(null)}>
          <p className="muted small">Black and white, exactly what the printer receives. Profile: {(printer?.profile ?? PRINTER_PROFILES[0]).name}.</p>
          <ReceiptCanvas doc={previewDoc(preview)} label="Receipt preview" />
          <button className="btn" style={{ width: "100%" }} onClick={() => setPreview(null)}>Close</button>
        </Sheet>
      )}
      {upload != null && (
        <UploadSheet onClose={() => setUpload(null)} onDone={async (assetId) => { await reloadAssets(); setRole(upload, { artKind: "asset", assetId }); setUpload(null); toast("Artwork added to this role"); }} />
      )}
    </main>
  );
}

function UploadSheet({ onClose, onDone }: { onClose: () => void; onDone: (assetId: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [f, setF] = useState({ name: "", source: "", attribution: "", licenseNote: "", original: false });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!file) { setErr("Choose a PNG, JPEG or SVG file."); return; }
    setBusy(true); setErr(null);
    const fd = new FormData();
    fd.set("file", file);
    for (const [k, v] of Object.entries(f)) fd.set(k, typeof v === "boolean" ? (v ? "1" : "0") : v);
    try { const r = await api.uploadAsset(fd); onDone(r.assetId); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Sheet title="Upload artwork" onClose={onClose}>
      <Banner>Only upload art you own or have permission to print. Do not assume a museum website allows reproduction. Label originals as “Escher-inspired”, never as authentic Escher.</Banner>
      <Field id="up-file" label="Image file (PNG, JPEG or SVG, under 2 MB)">
        <input id="up-file" type="file" accept="image/png,image/jpeg,image/svg+xml" onChange={(e) => setFile(e.target.files?.[0] ?? null)} style={{ fontSize: 18 }} />
      </Field>
      <Field id="up-name" label="Name"><input id="up-name" type="text" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field id="up-src" label="Source (URL or where it came from)"><input id="up-src" type="text" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} /></Field>
      <Field id="up-attr" label="Attribution / credit"><input id="up-attr" type="text" value={f.attribution} onChange={(e) => setF({ ...f, attribution: e.target.value })} /></Field>
      <Field id="up-lic" label="Licence or permission note"><textarea id="up-lic" value={f.licenseNote} onChange={(e) => setF({ ...f, licenseNote: e.target.value })} /></Field>
      <label className="check"><input type="checkbox" checked={f.original} onChange={(e) => setF({ ...f, original: e.target.checked })} /> This is my own original artwork</label>
      {err && <div className="err" role="alert">⚠ {err}</div>}
      <div className="btn-row">
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={busy} onClick={submit}>{busy ? "Uploading…" : "Upload"}</button>
      </div>
    </Sheet>
  );
}
