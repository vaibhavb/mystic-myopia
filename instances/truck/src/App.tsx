import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { AssetInfo, Experience, PrinterProfile, PrinterStatus } from "../shared/types";
import { api } from "./lib/api";
import { useNow, useOnline, usePolling, useRoute, useToast } from "./lib/hooks";
import { Banner, PrinterBadge, Sheet } from "./components/ui";
import LightsPanel from "./components/Lights";
import Home from "./screens/Home";
import Group from "./screens/Group";
import SessionScreen from "./screens/Session";
import Manage from "./screens/Manage";
import Editor from "./screens/Editor";
import PrinterScreen from "./screens/Printer";
import History from "./screens/History";

interface AppCtx {
  go: (to: string) => void;
  online: boolean;
  printer: PrinterStatus | null;
  profiles: PrinterProfile[];
  refreshPrinter: () => Promise<void>;
  experiences: Experience[] | null;
  loadError: string | null;
  reloadExperiences: () => Promise<void>;
  assets: AssetInfo[];
  reloadAssets: () => Promise<void>;
  toast: (m: string) => void;
}
const Ctx = createContext<AppCtx>(null as never);
export const useApp = () => useContext(Ctx);

export default function App() {
  const [route, go] = useRoute();
  const online = useOnline();
  const now = useNow(1000);
  const [printer, setPrinter] = useState<PrinterStatus | null>(null);
  const [profiles, setProfiles] = useState<PrinterProfile[]>([]);
  const [experiences, setExperiences] = useState<Experience[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [assets, setAssets] = useState<AssetInfo[]>([]);
  const [toastMsg, toast] = useToast();
  const [lightsOpen, setLightsOpen] = useState(false);

  const refreshPrinter = useCallback(async () => {
    try { const r = await api.printers(); setPrinter(r.printers[0] ?? null); setProfiles(r.profiles); } catch { /* badge shows stale/unknown */ }
  }, []);
  const reloadExperiences = useCallback(async () => {
    try { setExperiences(await api.experiences(true)); setLoadError(null); }
    catch (e) { setLoadError((e as Error).message); }
  }, []);
  const reloadAssets = useCallback(async () => { try { setAssets(await api.assets()); } catch { /* keep */ } }, []);

  usePolling(refreshPrinter, 4000);
  useEffect(() => { reloadExperiences(); reloadAssets(); }, [reloadExperiences, reloadAssets]);

  const [screen, a, b] = route;
  let view;
  if (!screen) view = <Home />;
  else if (screen === "group" && a) view = <Group expId={a} />;
  else if (screen === "session" && a) view = <SessionScreen id={a} />;
  else if (screen === "manage") view = <Manage />;
  else if (screen === "edit" && a) view = <Editor id={a} />;
  else if (screen === "printer") view = <PrinterScreen />;
  else if (screen === "history") view = <History />;
  else view = <Home />;
  void b;

  return (
    <Ctx.Provider value={{ go, online, printer, profiles, refreshPrinter, experiences, loadError, reloadExperiences, assets, reloadAssets, toast }}>
      <div className="shell">
        <header className="topbar">
          <a className="brand" href="#/" aria-label="Mystic Myopia home">
            <span className="mono" aria-hidden="true">M</span>
            <span className="wordmark">MYSTIC MYOPIA<span className="tag">ALL EXPERIENCES ARE FINAL.</span></span>
          </a>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button className="btn" style={{ minHeight: 56 }} onClick={() => setLightsOpen(true)} aria-label="Open light controls">💡 Lights</button>
            <PrinterBadge st={printer} online={online} now={now} onClick={() => go("printer")} />
          </div>
        </header>
        {!online && (
          <Banner kind="bad"><strong>You are offline.</strong> You can read what is already on screen, but new sessions and prints cannot be sent until the internet is back. Your edits are kept as drafts.</Banner>
        )}
        {printer?.mode === "mock" && (
          <Banner kind="mock"><strong>MOCK PRINTER MODE.</strong> Receipts are only simulated, so no paper will come out. Switch to the real printer on the Printer screen.</Banner>
        )}
        {view}
        <p className="stampline">Reality subject to availability · No refunds. No explanations.</p>
      </div>
      {lightsOpen && (
        <Sheet title="💡 Lights" onClose={() => setLightsOpen(false)}>
          <LightsPanel />
          <button className="btn" style={{ width: "100%" }} onClick={() => setLightsOpen(false)}>Close</button>
        </Sheet>
      )}
      {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
    </Ctx.Provider>
  );
}
