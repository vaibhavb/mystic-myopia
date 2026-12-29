import {
  LAYOUT_VERSION,
  type ArtKind,
  type Block,
  type PrinterProfile,
  type ReceiptDoc,
} from "./types";

export const PRINTER_PROFILES: PrinterProfile[] = [
  {
    id: "58mm",
    name: "58 mm paper (384 dots)",
    paperMm: 58,
    dotsWidth: 384,
    cols: 32,
    imageMaxHeight: 420,
    feedLines: 4,
    cutSupported: false,
    dotsPerMm: 8,
  },
  {
    id: "80mm",
    name: "80 mm paper (576 dots)",
    paperMm: 80,
    dotsWidth: 576,
    cols: 48,
    imageMaxHeight: 560,
    feedLines: 4,
    cutSupported: true,
    dotsPerMm: 8,
  },
];

/** The Chautisa Yantra: every row, column, diagonal, corner set, centre block sums to 34. */
export const MAGIC_SQUARE: number[][] = [
  [7, 12, 1, 14],
  [2, 13, 8, 11],
  [16, 3, 10, 5],
  [9, 6, 15, 4],
];

const FOLD: Record<string, string> = {
  "‘": "'", "’": "'", "“": '"', "”": '"',
  "–": "-", "—": "-", "…": "...", "×": "x",
  " ": " ", "•": "*", "·": ".",
};

/** Fold typographic punctuation to plain ASCII; leave other glyphs for raster. */
export function foldText(s: string): string {
  return s.replace(/[‘’“”–—…× •·]/g, (c) => FOLD[c] ?? c);
}

export function isPrintableAscii(s: string): boolean {
  return /^[\x20-\x7E]*$/.test(s);
}

/** Word-wrap without clipping; over-long words are hard-broken. */
export function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of foldText(text).split(/\r?\n/)) {
    if (para.trim() === "") { out.push(""); continue; }
    let line = "";
    for (const word of para.trim().split(/\s+/)) {
      let w = word;
      while (w.length > width) {
        if (line) { out.push(line); line = ""; }
        out.push(w.slice(0, width));
        w = w.slice(width);
      }
      if (!line) line = w;
      else if (line.length + 1 + w.length <= width) line += " " + w;
      else { out.push(line); line = w; }
    }
    if (line) out.push(line);
  }
  return out;
}

function textBlocks(
  text: string, cols: number, opts: { size?: 1 | 2; bold?: boolean; align?: "left" | "center" } = {},
): Block[] {
  const size = opts.size ?? 1;
  const lines = wrap(text, Math.floor(cols / size));
  const align = opts.align ?? "left";
  const ascii = lines.filter(isPrintableAscii).length === lines.length;
  return [{ t: ascii ? "lines" : "rtext", lines, size, bold: opts.bold, align }];
}

export function magicSquareLines(cols: number): string[] {
  // Equal-width cells: every cell is 4 characters wide, so two-digit numbers never clip.
  const rule = "+" + "----+".repeat(4);
  const lines = [rule];
  for (const row of MAGIC_SQUARE) {
    lines.push("|" + row.map((n) => String(n).padStart(3, " ") + " ").join("|") + "|");
    lines.push(rule);
  }
  if (rule.length > cols) throw new Error(`profile too narrow for magic square (${cols} cols)`);
  return lines;
}

const QUIPS = [
  "SAVE THIS RECEIPT. IT MAY BECOME A RELIC.",
  "TELL A STRANGER WHAT IT SAYS.",
  "THIS RECEIPT IS VALID FOR ONE LONGEST NIGHT.",
  "WARNING: MAY CAUSE MILD WONDER.",
  "NO REFUNDS ON DESTINY.",
  "ASK YOUR FRIENDS WHAT THEIRS SAYS.",
  "KEEP IT IN YOUR POCKET FOR LUCK.",
  "THE CASHIER HAS SEEN THINGS.",
];
/** Per-experience wording for the two section labels, so a form says "YOUR FORM" and not "YOUR ROLE". */
const LABELS: Record<string, { role: string; mission: string }> = {
  "MYSTIC ORACLE": { role: "YOUR MOON STAR:", mission: "WHAT IT MEANS:" },
  "MYSTIC BUREAUCRACY": { role: "YOUR FORM:", mission: "REQUEST:" },
  "MYSTIC GREENFAIRY": { role: "YOUR PART:", mission: "READ ALOUD:" },
  "MYSTIC MAGIC SQUARES": { role: "YOUR PATH:", mission: "MISSION:" },
  "MYSTIC PASSPORT": { role: "YOUR STOP:", mission: "MISSION:" },
  "MYSTIC SOLSTICE": { role: "YOUR POWER:", mission: "WHEN CALLED:" },
};

/** Item name on the left, price on the right, padded with dots to the column width. */
export function dotted(left: string, right: string, cols: number): string {
  const l = foldText(left).toUpperCase(), r = foldText(right).toUpperCase();
  if (l.length + r.length + 2 > cols) return (l + " " + r).slice(0, cols);
  return l + " " + ".".repeat(cols - l.length - r.length - 2) + " " + r;
}

/** A stable, receipt-looking barcode strip derived from the numbers on the ticket. */
export function barcode(seed: number, cols: number): string {
  let x = (seed * 2654435761) >>> 0, out = "";
  while (out.length < cols) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    out += "|".repeat(1 + ((x >>> 8) % 3)) + " ".repeat(1 + ((x >>> 16) % 2));
  }
  return out.slice(0, cols).trimEnd();
}

export interface ReceiptInput {
  heading: string;                 // e.g. "MYSTIC DJ"
  sessionNumber: number | null;    // null for test prints
  position: number;
  total: number;
  roleName: string;
  description: string;
  mission: string;
  instruction: string;
  artKind: ArtKind;
  asset: { versionId: string; mime: string } | null;
  drawHeightMm: number;
  stampArea: boolean;
  fieldLabel: string;
  /** Extra ASCII drawing printed under the role, 32 columns wide (the Oracle's panchang). */
  artLines?: string[];
  profile: PrinterProfile;
  testLabel?: string;
}

export function buildReceiptDoc(inp: ReceiptInput): ReceiptDoc {
  const p = inp.profile;
  const c = p.cols;
  const b: Block[] = [];
  const rule = (ch: string) => b.push({ t: "lines", lines: [ch.repeat(c)], size: 1, align: "left" });

  if (inp.testLabel) {
    b.push(...textBlocks(inp.testLabel, c, { bold: true, align: "center" }));
    rule("=");
  }
  b.push(...textBlocks(inp.heading.toUpperCase(), c, { size: 2, bold: true, align: "center" }));
  b.push(...textBlocks("~ MYSTIC MYOPIA ~", c, { align: "center" }));
  b.push(...textBlocks("* MIDWINTER MAGICK 2026 *", c, { bold: true, align: "center" }));
  b.push(...textBlocks("BUENA VISTA PARK PLAYGROUND", c, { align: "center" }));
  rule("=");
  const sess = inp.sessionNumber == null ? "TEST" : `SESSION ${String(inp.sessionNumber).padStart(4, "0")}`;
  const pos = `${String(inp.position).padStart(2, "0")}/${String(inp.total).padStart(2, "0")}`;
  const gap = Math.max(1, c - sess.length - `RECEIPT ${pos}`.length);
  b.push({ t: "lines", lines: [sess + " ".repeat(gap) + `RECEIPT ${pos}`], size: 1, align: "left" });
  rule("-");
  const lab = LABELS[inp.heading.toUpperCase()] ?? { role: "YOUR ROLE:", mission: "MISSION:" };
  b.push(...textBlocks(lab.role, c, { align: "center" }));
  b.push(...textBlocks(inp.roleName.toUpperCase(), c, { size: 2, bold: true, align: "center" }));
  if (inp.description.trim()) b.push(...textBlocks(inp.description, c, { align: "center" }));
  rule("-");
  if (inp.artLines?.length) {
    b.push({ t: "lines", lines: inp.artLines, size: 1, align: "center" });
    rule("-");
  }
  if (inp.mission.trim()) {
    b.push(...textBlocks(lab.mission, c, { bold: true }));
    b.push(...textBlocks(inp.mission, c));
  }
  if (inp.instruction.trim()) {
    b.push({ t: "feed", lines: 1 });
    b.push(...textBlocks("NOTE: " + inp.instruction, c));
  }

  if (inp.artKind === "magic_square") {
    b.push({ t: "feed", lines: 1 });
    b.push({ t: "lines", lines: magicSquareLines(c), size: 1, align: "center" });
  } else if (inp.artKind === "asset" && inp.asset) {
    b.push({ t: "feed", lines: 1 });
    b.push({
      t: "image",
      assetVersionId: inp.asset.versionId,
      mime: inp.asset.mime,
      widthDots: p.dotsWidth,
      maxHeightDots: p.imageMaxHeight,
      mode: "threshold",
      threshold: 140,
    });
  }
  if (inp.fieldLabel.trim()) {
    b.push({ t: "feed", lines: 1 });
    const label = foldText(inp.fieldLabel.trim().toUpperCase()) + ": ";
    b.push({ t: "lines", lines: [label + "_".repeat(Math.max(4, c - label.length))], size: 1, align: "left" });
  }
  if (inp.drawHeightMm > 0) {
    b.push({ t: "feed", lines: 1 });
    b.push({ t: "box", heightDots: Math.round(inp.drawHeightMm * p.dotsPerMm), label: "DRAW HERE" });
  }
  if (inp.stampArea) {
    b.push({ t: "feed", lines: 1 });
    b.push({ t: "box", heightDots: Math.round(25 * p.dotsPerMm), label: "STAMP HERE" });
  }

  const num = (inp.sessionNumber ?? 0) * 7 + inp.position * 13 + inp.roleName.length * 3;
  const lucky = (num % 99) + 1;
  b.push({ t: "feed", lines: 1 });
  rule("-");
  b.push({ t: "lines", lines: [dotted("ITEM", "PRICE", c)], size: 1, align: "left" });
  b.push({ t: "lines", lines: [
    dotted(`1 ${inp.heading.replace("MYSTIC ", "")}`, "PRICELESS", c),
    dotted("1 FATE (NON-REFUNDABLE)", "FREE", c).slice(0, c),
    dotted("TAX", "0 MOONS", c),
    dotted("TOTAL", "AWE", c),
  ], size: 1, align: "left" });
  rule("-");
  b.push(...textBlocks(`LUCKY NUMBER: ${lucky}`, c, { size: 2, bold: true, align: "center" }));
  b.push({ t: "feed", lines: 1 });
  b.push({ t: "lines", lines: [barcode(num + lucky * 101, c)], size: 1, align: "left" });
  b.push({ t: "lines", lines: [String(1000 + (num * 37) % 9000) + " " + String(1000 + (lucky * 531) % 9000) + " " + String(inp.position).padStart(2, "0")], size: 1, align: "center" });
  b.push({ t: "feed", lines: 1 });
  rule("=");
  b.push(...textBlocks(QUIPS[num % QUIPS.length], c, { bold: true, align: "center" }));
  b.push(...textBlocks("ALL EXPERIENCES ARE FINAL.", c, { align: "center" }));
  b.push(...textBlocks("NO REFUNDS. NO EXPLANATIONS.", c, { align: "center" }));
  b.push({ t: "feed", lines: p.feedLines });
  if (p.cutSupported) b.push({ t: "cut", supported: true });
  else {
    b.push({ t: "lines", lines: [("- ".repeat(c)).slice(0, c)], size: 1, align: "left" });
    b.push({ t: "lines", lines: ["TEAR HERE"], size: 1, align: "center" });
    b.push({ t: "feed", lines: 2 });
    b.push({ t: "cut", supported: false });
  }
  return { layoutVersion: LAYOUT_VERSION, profile: p, blocks: b };
}

/** Stable JSON + FNV-1a-style hash; used for the content hash on each receipt. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(canonicalJson).join(",") + "]";
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return "{" + Object.keys(o).sort().map((k) => JSON.stringify(k) + ":" + canonicalJson(o[k])).join(",") + "}";
  }
  return JSON.stringify(v);
}

export async function sha256Hex(data: string | ArrayBuffer): Promise<string> {
  const buf = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const d = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

// ---- Naming ---------------------------------------------------------------

export function normalizeName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

export function headingFor(name: string): string {
  return "MYSTIC " + foldText(normalizeName(name)).toUpperCase();
}

const TWO_WORD_ALLOWED = new Set(["magic squares"]);

/** Returns a recommendation (not an error) when a name is not one word. */
export function nameAdvice(name: string): string | null {
  const n = normalizeName(name);
  if (!n) return null;
  if (n.split(" ").length > 1 && !TWO_WORD_ALLOWED.has(n.toLowerCase())) {
    return "One word works best on a receipt heading. Put longer titles in the description.";
  }
  return null;
}
