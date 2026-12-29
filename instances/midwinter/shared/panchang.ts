// Mystic Oracle: a light-hearted panchang reading from a birth date (and optional time).
// Sun and Moon longitudes use the low-precision Meeus series (Moon about 0.2 degrees), converted to
// sidereal with the Lahiri ayanamsa. Good enough to name the right tithi and nakshatra almost always;
// near a boundary it can be one step off. It is entertainment, not astrology advice.

export interface BirthInput {
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM, optional. Without it the reading uses sunrise (6:00 am) of that date. */
  time?: string;
  /** Minutes east of UTC at the birthplace. Defaults to US Pacific (-480). */
  tzMin?: number;
}

export interface Panchang {
  vara: string; varaPlanet: string;
  tithiNo: number; tithi: string; paksha: "Shukla" | "Krishna";
  nakshatraNo: number; nakshatra: string; pada: number;
  rashi: string; yoga: string; karana: string;
  moonSid: number; sunSid: number;
}

const rad = (d: number) => (d * Math.PI) / 180;
const norm = (d: number) => ((d % 360) + 360) % 360;

export function julianDay(utcMs: number): number { return utcMs / 86400000 + 2440587.5; }

export function sunLongitude(jd: number): number {
  const T = (jd - 2451545) / 36525;
  const L0 = 280.46646 + 36000.76983 * T;
  const M = rad(357.52911 + 35999.05029 * T);
  const C = (1.914602 - 0.004817 * T) * Math.sin(M) + 0.019993 * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  return norm(L0 + C);
}

export function moonLongitude(jd: number): number {
  const T = (jd - 2451545) / 36525;
  const L = 218.3164477 + 481267.88123421 * T;
  const D = rad(297.8501921 + 445267.1114034 * T);
  const M = rad(357.5291092 + 35999.0502909 * T);
  const Mp = rad(134.9633964 + 477198.8675055 * T);
  const F = rad(93.272095 + 483202.0175233 * T);
  const s =
    6.288774 * Math.sin(Mp) + 1.274027 * Math.sin(2 * D - Mp) + 0.658314 * Math.sin(2 * D) + 0.213618 * Math.sin(2 * Mp) -
    0.185116 * Math.sin(M) - 0.114332 * Math.sin(2 * F) + 0.058793 * Math.sin(2 * D - 2 * Mp) + 0.057066 * Math.sin(2 * D - M - Mp) +
    0.053322 * Math.sin(2 * D + Mp) + 0.045758 * Math.sin(2 * D - M) - 0.040923 * Math.sin(M - Mp) - 0.03472 * Math.sin(D) - 0.030383 * Math.sin(M + Mp);
  return norm(L + s);
}

export const lahiri = (jd: number) => 23.853 + 0.013969 * ((jd - 2451545) / 365.25);

export const NAKSHATRAS: { name: string; deity: string; trait: string }[] = [
  { name: "Ashwini", deity: "the Ashwini Kumaras", trait: "quick to start and quicker to heal" },
  { name: "Bharani", deity: "Yama", trait: "carries heavy things without complaint" },
  { name: "Krittika", deity: "Agni", trait: "sharp, bright and impossible to ignore" },
  { name: "Rohini", deity: "Brahma", trait: "grows things, beauty and gardens included" },
  { name: "Mrigashira", deity: "Soma", trait: "a gentle seeker who is always almost there" },
  { name: "Ardra", deity: "Rudra", trait: "storms first, then clears the whole sky" },
  { name: "Punarvasu", deity: "Aditi", trait: "always comes back, and better each time" },
  { name: "Pushya", deity: "Brihaspati", trait: "nourishes everyone nearby" },
  { name: "Ashlesha", deity: "the Nagas", trait: "knows what you are about to say" },
  { name: "Magha", deity: "the Pitris", trait: "carries a quiet crown" },
  { name: "Purva Phalguni", deity: "Bhaga", trait: "was made for rest, joy and a good party" },
  { name: "Uttara Phalguni", deity: "Aryaman", trait: "keeps promises, even the small ones" },
  { name: "Hasta", deity: "Savitar", trait: "clever hands that fix things nobody asked about" },
  { name: "Chitra", deity: "Tvashtar", trait: "makes everything look better by just being near it" },
  { name: "Swati", deity: "Vayu", trait: "bends in the wind and never breaks" },
  { name: "Vishakha", deity: "Indra and Agni", trait: "stubborn about goals in a way that works" },
  { name: "Anuradha", deity: "Mitra", trait: "collects friends across every border" },
  { name: "Jyeshtha", deity: "Indra", trait: "the eldest in any room, whatever the age" },
  { name: "Mula", deity: "Nirriti", trait: "gets to the root of things, often by digging up the garden" },
  { name: "Purva Ashadha", deity: "Apas", trait: "cannot be talked out of a good idea" },
  { name: "Uttara Ashadha", deity: "the Vishvadevas", trait: "wins slowly and fairly" },
  { name: "Shravana", deity: "Vishnu", trait: "listens, and so learns everything" },
  { name: "Dhanishta", deity: "the Vasus", trait: "keeps a beat in everything they do" },
  { name: "Shatabhisha", deity: "Varuna", trait: "has a hundred remedies and a few secrets" },
  { name: "Purva Bhadrapada", deity: "Aja Ekapada", trait: "burns a little brighter than is practical" },
  { name: "Uttara Bhadrapada", deity: "Ahir Budhnya", trait: "deep, calm and mostly unreadable" },
  { name: "Revati", deity: "Pushan", trait: "the last stop and the safest guide home" },
];

export const RASHIS = ["Mesha", "Vrishabha", "Mithuna", "Karka", "Simha", "Kanya", "Tula", "Vrishchika", "Dhanu", "Makara", "Kumbha", "Meena"];

export const YOGAS = ["Vishkambha", "Priti", "Ayushman", "Saubhagya", "Shobhana", "Atiganda", "Sukarma", "Dhriti", "Shula", "Ganda", "Vriddhi", "Dhruva", "Vyaghata", "Harshana", "Vajra", "Siddhi", "Vyatipata", "Variyan", "Parigha", "Shiva", "Siddha", "Sadhya", "Shubha", "Shukla", "Brahma", "Indra", "Vaidhriti"];

const TITHI_NAMES = ["Pratipada", "Dwitiya", "Tritiya", "Chaturthi", "Panchami", "Shashthi", "Saptami", "Ashtami", "Navami", "Dashami", "Ekadashi", "Dwadashi", "Trayodashi", "Chaturdashi"];
const MOVABLE_KARANAS = ["Bava", "Balava", "Kaulava", "Taitila", "Gara", "Vanija", "Vishti"];

export const VARAS: { name: string; planet: string; quirk: string }[] = [
  { name: "Sunday", planet: "the Sun", quirk: "a day for being seen" },
  { name: "Monday", planet: "the Moon", quirk: "a day for feeling things, and then a snack" },
  { name: "Tuesday", planet: "Mars", quirk: "a day for acting before the doubts arrive" },
  { name: "Wednesday", planet: "Mercury", quirk: "a day for talking your way into good luck" },
  { name: "Thursday", planet: "Jupiter", quirk: "a day for teachers, blessings and large plans" },
  { name: "Friday", planet: "Venus", quirk: "a day for beauty, sweets and small luxuries" },
  { name: "Saturday", planet: "Saturn", quirk: "a day for patience, and the long game" },
];

const TITHI_LINE: Record<number, string> = {
  1: "Begin the thing, then tell no one for a week.", 2: "Two is a number for pairs. Ask someone to help.",
  3: "Treat yourself, kindly, once.", 4: "Remove one obstacle. Even a small one counts.",
  5: "Learn something just because it sounds fun.", 6: "Make something, however small, and finish it.",
  7: "Travel somewhere new. A new street counts.", 8: "Be brave in one small way tonight.",
  9: "Finish what is almost finished.", 10: "Say yes to one good invitation.",
  11: "Rest, fast from one worry, and eat something lovely tomorrow.", 12: "Give something away that you no longer need.",
  13: "Do the thing you have been delaying, for three minutes only.", 14: "Let go of a grudge you do not need.",
  15: "You glow. Let people see it.", 30: "Rest well. The new Moon is a clean page.",
};

export function toUtcMs(b: BirthInput): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(b.date);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  let hh = 6, mm = 0;
  if (b.time) {
    const t = /^(\d{2}):(\d{2})$/.exec(b.time);
    if (!t || Number(t[1]) > 23 || Number(t[2]) > 59) return null;
    hh = Number(t[1]); mm = Number(t[2]);
  }
  const tz = b.tzMin ?? -480;
  const ms = Date.UTC(y, mo - 1, d, hh, mm) - tz * 60000;
  const back = new Date(Date.UTC(y, mo - 1, d));
  if (back.getUTCMonth() !== mo - 1) return null; // e.g. 31 February
  return ms;
}

export function panchangAt(utcMs: number, localWeekday: number): Panchang {
  const jd = julianDay(utcMs);
  const ay = lahiri(jd);
  const sunSid = norm(sunLongitude(jd) - ay);
  const moonSid = norm(moonLongitude(jd) - ay);
  const elong = norm(moonSid - sunSid);
  const tithiNo = Math.floor(elong / 12) + 1; // 1..30
  const paksha = tithiNo <= 15 ? "Shukla" : "Krishna";
  const inPaksha = ((tithiNo - 1) % 15) + 1;
  const tithi = tithiNo === 15 ? "Purnima" : tithiNo === 30 ? "Amavasya" : TITHI_NAMES[inPaksha - 1];
  const nk = Math.floor(moonSid / (360 / 27));
  const pada = Math.floor((moonSid % (360 / 27)) / (360 / 108)) + 1;
  const yoga = YOGAS[Math.floor(norm(sunSid + moonSid) / (360 / 27))];
  const k = Math.floor(elong / 6);
  const karana = k === 0 ? "Kimstughna" : k >= 57 ? ["Shakuni", "Chatushpada", "Naga"][k - 57] : MOVABLE_KARANAS[(k - 1) % 7];
  const v = VARAS[localWeekday];
  return {
    vara: v.name, varaPlanet: v.planet, tithiNo, tithi, paksha, nakshatraNo: nk, nakshatra: NAKSHATRAS[nk].name, pada,
    rashi: RASHIS[Math.floor(moonSid / 30)], yoga, karana, moonSid, sunSid,
  };
}

export function panchangFor(b: BirthInput): Panchang | null {
  const ms = toUtcMs(b);
  if (ms == null) return null;
  const [y, mo, d] = b.date.split("-").map(Number);
  return panchangAt(ms, new Date(Date.UTC(y, mo - 1, d)).getUTCDay());
}

// ---- the reading ---------------------------------------------------------------

export const VOICES: Record<string, string> = {
  "The Gentle Sage": "Walk softly tonight. The longest night is on your side.",
  "The Dramatic Seer": "The heavens have SPOKEN. Act accordingly. Gasp if you like.",
  "The Cosmic Auntie": "Eat something warm, wear a scarf, and call your mother.",
  "The Deadpan Pandit": "This reading is not binding. Probably. Please do not sue the Moon.",
  "The Sleepy Mystic": "The Moon recommends a nap. The Moon is rarely wrong.",
  "The Midwinter Oracle": "The night is long so that there is time for you. The light returns.",
};

export interface Reading { name: string; description: string; mission: string; instruction: string; art: string[]; }

const W = 32;
const pad = (t: string, n: number) => (t.length >= n ? t.slice(0, n) : t + " ".repeat(n - t.length));
const center = (t: string) => pad(" ".repeat(Math.max(0, Math.floor((W - t.length) / 2))) + t, W);

// South Indian chart: the twelve signs sit in fixed boxes around a square. Index 0 = Mesha (Aries).
const SIGN_CELL = ["Mesha", "Vrisha", "Mithun", "Karka", "Simha", "Kanya", "Tula", "Vrisch", "Dhanu", "Makara", "Kumbha", "Meena"];
// grid[row][col] = sign index, or -1 for the centre 2x2.
const GRID = [[11, 0, 1, 2], [10, -1, -1, 3], [9, -1, -1, 4], [8, 7, 6, 5]];

/** The traditional South Indian panchang chart plus the five limbs and the Moon's month. 32 columns, ASCII. */
export function panchangArt(p: Panchang): string[] {
  const sun = Math.floor(p.sunSid / 30), moon = Math.floor(p.moonSid / 30);
  const cell = (sign: number): string[] => [
    pad(SIGN_CELL[sign], 6),
    pad(sign === sun ? "Su" : "", 6),
    pad(sign === moon ? "Mo" : "", 6),
  ];
  const mid = [
    "PANCHANG", p.vara, p.paksha, p.tithi, "", "Su = Sun", "Mo = Moon",
  ].map((t) => pad(" ".repeat(Math.floor((13 - t.length) / 2)) + t, 13));
  const full = "+" + "------+".repeat(4);
  const chart: string[] = [full];
  for (let k = 0; k < 3; k++) chart.push("|" + GRID[0].map((sg) => cell(sg)[k]).join("|") + "|");
  chart.push(full);
  for (let k = 0; k < 3; k++) chart.push("|" + cell(GRID[1][0])[k] + "|" + mid[k] + "|" + cell(GRID[1][3])[k] + "|");
  chart.push("+------+" + mid[3] + "+------+");   // the centre is one open box, so no rule runs through it
  for (let k = 0; k < 3; k++) chart.push("|" + cell(GRID[2][0])[k] + "|" + mid[4 + k] + "|" + cell(GRID[2][3])[k] + "|");
  chart.push(full);
  for (let k = 0; k < 3; k++) chart.push("|" + GRID[3].map((sg) => cell(sg)[k]).join("|") + "|");
  chart.push(full);
  const month = Array.from({ length: 30 }, (_, i) => (i < p.tithiNo - 1 ? "#" : i === p.tithiNo - 1 ? "@" : "."));
  const monthStrip = pad("[" + month.join("") + "]", W);
  const monthLabels = (() => { const a = Array(W).fill(" "); const put = (t: string, at: number) => [...t].forEach((c, k) => (a[at + k] = c)); put("NEW", 1); put("FULL", 14); put("NEW", 28); return a.join(""); })();
  const limbs = [
    `Vara  : ${p.vara}`,
    `Tithi : ${p.paksha} ${p.tithi}`,
    `Star  : ${p.nakshatra} pada ${p.pada}`,
    `Yoga  : ${p.yoga}`,
    `Karana: ${p.karana}`,
  ];
  return ([
    center("~ YOUR PANCHANG ~"), ...chart.map((l) => center(l)), "",
    ...limbs, "",
    center("THE MOON'S MONTH"), monthStrip, monthLabels,
  ]).map((l) => pad(l, W));
}

export function readingFor(p: Panchang, voice: string): Reading {
  const nk = NAKSHATRAS[p.nakshatraNo];
  const tl = TITHI_LINE[p.tithiNo] ?? TITHI_LINE[((p.tithiNo - 1) % 15) + 1];
  const mission = [
    `Moon star: ${nk.name} is watched over by ${nk.deity}. Born here: ${nk.trait}.`,
    `Day: ${p.vara} belongs to ${p.varaPlanet}, ${VARAS.find((v) => v.name === p.vara)?.quirk}.`,
    `Tithi: the ${p.paksha === "Shukla" ? "waxing" : "waning"} Moon on ${p.tithi}. ${tl}`,
    `Yoga ${p.yoga} and karana ${p.karana} add a small, private flavor to the whole.`,
  ].join("\n");
  return {
    name: nk.name,
    description: `${p.vara}, ${p.paksha} ${p.tithi}`,
    mission,
    instruction: `${VOICES[voice] ?? ""} For fun only. Not real astrology advice, and the exact day depends on birth time and place.`.trim(),
    art: panchangArt(p),
  };
}

export const ORACLE_ID = "exp-oracle";

/** The reading for one guest, or null when the birth details are not valid. */
export function oracleReading(b: BirthInput, voice: string): Reading | null {
  const p = panchangFor(b);
  return p ? readingFor(p, voice) : null;
}
