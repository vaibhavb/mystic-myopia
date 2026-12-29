import type { BirthInput } from "../../shared/panchang";

export interface Birth { m: string; d: string; y: string; timeKnown: boolean; hh: string; mi: string; ap: "AM" | "PM"; tz: string }
export const blankBirth = (): Birth => ({ m: "", d: "", y: "", timeKnown: false, hh: "12", mi: "00", ap: "AM", tz: "-480" });

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n: number | string) => String(n).padStart(2, "0");

/** Turn the friendly fields into what the server wants. Returns a deliberately invalid date until month, day and a 4-digit year are filled. */
export function toBirthInput(b: Birth): BirthInput {
  const date = b.m && b.d && /^\d{4}$/.test(b.y) ? `${b.y}-${two(b.m)}-${two(b.d)}` : "";
  let time: string | undefined;
  if (b.timeKnown) {
    const h12 = Number(b.hh) % 12;
    time = `${two(b.ap === "PM" ? h12 + 12 : h12)}:${two(b.mi)}`;
  }
  return { date, time, tzMin: Number(b.tz) };
}

export default function BirthEntry({ guest, value, onChange, summary }: { guest: number; value: Birth; onChange: (b: Birth) => void; summary?: string }) {
  const set = (patch: Partial<Birth>) => onChange({ ...value, ...patch });
  return (
    <fieldset className="birth">
      <legend>Guest {guest}</legend>
      <div className="birth-row">
        <select aria-label={`Birth month, guest ${guest}`} value={value.m} onChange={(e) => set({ m: e.target.value })}>
          <option value="">Month</option>
          {MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
        </select>
        <select aria-label={`Birth day, guest ${guest}`} value={value.d} onChange={(e) => set({ d: e.target.value })}>
          <option value="">Day</option>
          {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
        </select>
        <input aria-label={`Birth year, guest ${guest}`} inputMode="numeric" autoComplete="off" maxLength={4} placeholder="Year" value={value.y}
          onChange={(e) => set({ y: e.target.value.replace(/\D/g, "").slice(0, 4) })} />
      </div>
      <div className="chips" role="group" aria-label={`Birth time, guest ${guest}`}>
        <button type="button" className="chip" aria-pressed={!value.timeKnown} onClick={() => set({ timeKnown: false })}>Time: don't know</button>
        <button type="button" className="chip" aria-pressed={value.timeKnown} onClick={() => set({ timeKnown: true })}>I know the time</button>
      </div>
      {value.timeKnown && (
        <>
          <div className="birth-row">
            <select aria-label="Hour" value={value.hh} onChange={(e) => set({ hh: e.target.value })}>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
            </select>
            <select aria-label="Minute" value={value.mi} onChange={(e) => set({ mi: e.target.value })}>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={two(i * 5)}>{two(i * 5)}</option>)}
            </select>
            <div className="chips tight" role="group" aria-label="AM or PM">
              {(["AM", "PM"] as const).map((a) => <button key={a} type="button" className="chip" aria-pressed={value.ap === a} onClick={() => set({ ap: a })}>{a}</button>)}
            </div>
          </div>
          <div className="chips" role="group" aria-label="Where born">
            {[["-480", "US Pacific"], ["-420", "Mountain"], ["-360", "Central"], ["-300", "US Eastern"], ["330", "India"], ["0", "UK"]].map(([v, n]) => (
              <button key={v} type="button" className="chip" aria-pressed={value.tz === v} onClick={() => set({ tz: v })}>{n}</button>
            ))}
          </div>
        </>
      )}
      <p className="birth-sum" aria-live="polite">{summary ?? "Pick the month, day and year."}</p>
    </fieldset>
  );
}
