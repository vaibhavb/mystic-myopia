import { useCallback, useEffect, useRef, useState } from "react";

export function useRoute(): [string[], (to: string) => void] {
  const parse = () => (location.hash.replace(/^#\/?/, "") || "").split("/").filter(Boolean);
  const [parts, setParts] = useState(parse);
  useEffect(() => {
    const on = () => { setParts(parse()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return [parts, (to) => { location.hash = "#/" + to.replace(/^\/+/, ""); }];
}

export function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false);
    window.addEventListener("online", a); window.addEventListener("offline", b);
    return () => { window.removeEventListener("online", a); window.removeEventListener("offline", b); };
  }, []);
  return on;
}

/** Calls fn immediately and then every `ms`, until unmounted. Stops while the tab is hidden. */
export function usePolling(fn: () => Promise<void> | void, ms: number, deps: unknown[] = []) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    let stop = false;
    let timer: number;
    let first = true;
    const tick = async () => {
      if (stop) return;
      // The first fetch always runs; later ones pause while the tab is hidden to save battery and requests.
      if (first || !document.hidden) { first = false; try { await ref.current(); } catch { /* keep polling */ } }
      if (!stop) timer = window.setTimeout(tick, ms);
    };
    tick();
    const vis = () => { if (!document.hidden) { clearTimeout(timer); tick(); } };
    document.addEventListener("visibilitychange", vis);
    return () => { stop = true; clearTimeout(timer); document.removeEventListener("visibilitychange", vis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms, ...deps]);
}

export function useNow(ms = 250) {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return n;
}

/** Remember a UI draft in localStorage. Wrapped: storage can throw in private windows. */
export const draftStore = {
  get<T>(key: string): T | null { try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; } },
  set(key: string, v: unknown) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* ignore */ } },
  del(key: string) { try { localStorage.removeItem(key); } catch { /* ignore */ } },
};

export function useToast(): [string | null, (m: string) => void] {
  const [msg, setMsg] = useState<string | null>(null);
  const show = useCallback((m: string) => { setMsg(m); setTimeout(() => setMsg(null), 3500); }, []);
  return [msg, show];
}
