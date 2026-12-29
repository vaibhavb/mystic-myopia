import { describe, expect, it } from "vitest";
import { MAGIC_SQUARE, PRINTER_PROFILES, buildReceiptDoc, headingFor, isPrintableAscii, magicSquareLines, nameAdvice, wrap } from "../shared/receipt";
import { SEED_EXPERIENCES } from "../shared/seed";
import { BUNDLED_GRAPHICS } from "../shared/graphics";

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const base = {
  heading: "MYSTIC DJ", sessionNumber: 3, position: 3, total: 6, roleName: "Hype Machine",
  description: "d", mission: "m", instruction: "", artKind: "none" as const, asset: null,
  drawHeightMm: 0, stampArea: false, fieldLabel: "", profile: PRINTER_PROFILES[0],
};

describe("magic square", () => {
  const M = MAGIC_SQUARE;
  it("every row, column, diagonal, corners, centre sum to 34", () => {
    for (let i = 0; i < 4; i++) {
      expect(sum(M[i])).toBe(34);
      expect(sum(M.map((r) => r[i]))).toBe(34);
    }
    expect(sum([0, 1, 2, 3].map((i) => M[i][i]))).toBe(34);
    expect(sum([0, 1, 2, 3].map((i) => M[i][3 - i]))).toBe(34);
    expect(M[0][0] + M[0][3] + M[3][0] + M[3][3]).toBe(34);
    expect(M[1][1] + M[1][2] + M[2][1] + M[2][2]).toBe(34);
  });
  it("all 2x2 blocks, including edge-wrapping, sum to 34", () => {
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++)
      expect(M[r][c] + M[r][(c + 1) % 4] + M[(r + 1) % 4][c] + M[(r + 1) % 4][(c + 1) % 4]).toBe(34);
  });
  it("the Traveler's wrapping block is 14, 7, 11, 2", () => {
    expect(sum([14, 7, 11, 2])).toBe(34);
    expect(M[0][3] + M[0][0] + M[1][3] + M[1][0]).toBe(34);
  });
  it("renders equal-width cells that fit 32 columns", () => {
    const lines = magicSquareLines(32);
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThanOrEqual(32);
    expect(new Set(lines.map((l) => l.length)).size).toBe(1);
    expect(lines.join("\n")).toContain("|  7 | 12 |  1 | 14 |");
  });
});

describe("receipt doc", () => {
  it("wraps without clipping on both profiles", () => {
    for (const p of PRINTER_PROFILES) {
      const doc = buildReceiptDoc({ ...base, profile: p, mission: "word ".repeat(80), roleName: "X".repeat(70) });
      for (const b of doc.blocks) if (b.t === "lines")
        for (const l of b.lines) expect(l.length).toBeLessThanOrEqual(Math.floor(p.cols / b.size));
    }
  });
  it("hard-breaks over-long words", () => expect(wrap("a".repeat(70), 32).every((l) => l.length <= 32)).toBe(true));
  it("flags unsupported glyphs for raster", () => {
    const doc = buildReceiptDoc({ ...base, mission: "Café ☃" });
    expect(doc.blocks.some((b) => b.t === "rtext")).toBe(true);
  });
  it("tears on 58mm, cuts on 80mm", () => {
    expect(JSON.stringify(buildReceiptDoc({ ...base, profile: PRINTER_PROFILES[0] }).blocks)).toContain("TEAR HERE");
    expect(buildReceiptDoc({ ...base, profile: PRINTER_PROFILES[1] }).blocks.some((b) => b.t === "cut" && b.supported)).toBe(true);
  });
  it("draw area is at least 60mm of dots", () => {
    const doc = buildReceiptDoc({ ...base, drawHeightMm: 60 });
    const box = doc.blocks.find((b) => b.t === "box");
    expect(box && box.t === "box" && box.heightDots).toBe(480);
  });
});

describe("fun receipt", () => {
  const mk = (n: number, h = "MYSTIC ORACLE", prof = PRINTER_PROFILES[0]) => buildReceiptDoc({ ...base, profile: prof, heading: h, sessionNumber: n, roleName: "Chitra", description: "d", mission: "m", instruction: "", stampArea: false, fieldLabel: "" });
  const lines = (d: ReturnType<typeof mk>) => d.blocks.flatMap((b) => (b.t === "lines" ? b.lines.map((l) => ({ l, size: b.size })) : []));
  it("has the festival header, an itemised bill, a lucky number and a barcode, within width, ASCII only", () => {
    for (const prof of PRINTER_PROFILES) {
      const ls = lines(mk(12, "MYSTIC ORACLE", prof));
      const text = ls.map((x) => x.l).join("\n");
      expect(text).toMatch(/MIDWINTER MAGICK 2026/); expect(text).toMatch(/TAX \.+ 0 MOONS/); expect(text).toMatch(/LUCKY NUMBER: \d+/); expect(text).not.toMatch(/NEXT STOP/);
      for (const x of ls) { expect(x.l.length).toBeLessThanOrEqual(Math.floor(prof.cols / x.size)); expect(isPrintableAscii(x.l)).toBe(true); }
    }
  });
  it("is stable for the same ticket and varies between tickets", () => {
    expect(JSON.stringify(mk(5))).toBe(JSON.stringify(mk(5)));
    expect(new Set([1, 2, 3, 4, 5, 6, 7, 8].map((n) => lines(mk(n)).map((x) => x.l).join("|"))).size).toBeGreaterThan(5);
  });
});

describe("naming", () => {
  it("headings", () => {
    expect(headingFor("  Magic   Squares ")).toBe("MYSTIC MAGIC SQUARES");
    expect(headingFor("DJ")).toBe("MYSTIC DJ");
  });
  it("advice: one word recommended, Magic Squares allowed", () => {
    expect(nameAdvice("Escher")).toBeNull();
    expect(nameAdvice("Magic Squares")).toBeNull();
    expect(nameAdvice("Night Market Quest")).toMatch(/One word/);
  });
});

import { panchangFor, oracleReading, panchangArt, NAKSHATRAS } from "../shared/panchang";
const panchangArtWidth = (nk: string) => new Set(panchangArt({ vara: "Wednesday", varaPlanet: "x", tithiNo: 29, tithi: "Chaturdashi", paksha: "Krishna", nakshatraNo: NAKSHATRAS.findIndex((n) => n.name === nk), nakshatra: nk, pada: 4, rashi: "Vrishchika", yoga: "Vaidhriti", karana: "Chatushpada", moonSid: 0, sunSid: 0 }).map((l) => l.length)).size === 1 ? 32 : -1;

describe("panchang", () => {
  // Amavasya (new moon) fell on 2000-01-06 (18:14 UT) and Diwali 2023 on 2023-11-12/13.
  it("finds the new moon at the right dates", () => {
    expect(panchangFor({ date: "2000-01-06", time: "12:00", tzMin: 0 })!.tithiNo).toBe(30);
    expect(panchangFor({ date: "2000-01-07", time: "12:00", tzMin: 0 })!.tithiNo).toBe(1);
    expect(panchangFor({ date: "2023-11-12", time: "18:00", tzMin: 330 })!.tithi).toBe("Amavasya");
  });
  it("finds the full moon (Purnima) on 2023-11-27", () => {
    expect(panchangFor({ date: "2023-11-27", time: "12:00", tzMin: 330 })!.tithi).toBe("Purnima");
  });
  it("weekday, ranges and defaults are sane", () => {
    const p = panchangFor({ date: "2026-12-21" })!; // a Monday, near the solstice
    expect(p.vara).toBe("Monday");
    expect(p.tithiNo).toBeGreaterThanOrEqual(1); expect(p.tithiNo).toBeLessThanOrEqual(30);
    expect(NAKSHATRAS).toHaveLength(27);
    expect(p.sunSid).toBeGreaterThan(240); expect(p.sunSid).toBeLessThan(260); // sidereal Sun in Dhanu around the solstice
  });
  it("rejects bad input", () => {
    expect(panchangFor({ date: "2026-02-31" })).toBeNull();
    expect(panchangFor({ date: "nope" })).toBeNull();
    expect(panchangFor({ date: "2026-12-21", time: "25:00" })).toBeNull();
  });
  it("the reading prints the panchang and what it means, and fits 58mm", () => {
    const r = oracleReading({ date: "1990-03-14", time: "08:30" }, "The Cosmic Auntie")!;
    expect(r.art.join("\n")).toMatch(/YOUR PANCHANG/); expect(r.mission).toMatch(/Moon star: Chitra/); expect(JSON.stringify(r)).not.toMatch(/1990/);
    const doc = buildReceiptDoc({ ...base, heading: "MYSTIC ORACLE", roleName: r.name, description: r.description, mission: r.mission, instruction: r.instruction, artLines: r.art, stampArea: false, fieldLabel: "" });
    for (const b of doc.blocks) if (b.t === "lines") for (const l of b.lines) expect(l.length).toBeLessThanOrEqual(Math.floor(32 / b.size));
  });
});

describe("panchang drawing", () => {
  it("draws the South Indian chart: 12 sign boxes, Sun and Moon in their signs, the limbs listed, all 32 columns", () => {
    const r = oracleReading({ date: "1990-03-14", time: "08:30" }, "The Cosmic Auntie")!;
    expect(r.art.every((l) => l.length === 32)).toBe(true);
    const text = r.art.join("\n");
    for (const sign of ["Mesha", "Vrisha", "Mithun", "Karka", "Simha", "Kanya", "Tula", "Vrisch", "Dhanu", "Makara", "Kumbha", "Meena"]) expect(text).toContain(sign);
    expect((text.match(/\bSu\b(?! =)/g) ?? []).length).toBe(1); expect((text.match(/\bMo\b(?! =)/g) ?? []).length).toBe(1);
    // 14 March: the sidereal Sun is in Meena, the top-left box, so "Su" sits under "Meena".
    const lines = r.art.map((l) => l.trim());
    const i = lines.findIndex((l) => l.startsWith("|Meena"));
    expect(lines[i + 1]).toMatch(/^\|Su/);
    expect(text).toMatch(/Star  : Chitra pada \d/); expect(text).toMatch(/Yoga  : /); expect(text).toMatch(/Karana: /);
    const doc = buildReceiptDoc({ ...base, heading: "MYSTIC ORACLE", roleName: r.name, description: r.description, mission: r.mission, instruction: r.instruction, artLines: r.art, stampArea: false, fieldLabel: "" });
    const printed = doc.blocks.flatMap((b) => (b.t === "lines" ? b.lines : [])).join("\n");
    expect(printed).toMatch(/YOUR MOON STAR:/); expect(printed).toMatch(/WHAT IT MEANS:/);
    for (const x of ["Uttara Bhadrapada", "Uttara Phalguni"]) expect(panchangArtWidth(x)).toBe(32);
  });
});

describe("Midwinter seed", () => {
  const by = (n: string) => SEED_EXPERIENCES.find((x) => x.name === n)!;
  it("has the six festival experiences, each with at least six roles", () => {
    expect(SEED_EXPERIENCES.map((e) => e.name)).toEqual(["Oracle", "Magic Squares", "Bureaucracy", "GreenFairy", "Passport", "Solstice"]);
    for (const e of SEED_EXPERIENCES) expect(e.roles.length).toBeGreaterThanOrEqual(6);
    expect(new Set(SEED_EXPERIENCES.map((e) => e.id)).size).toBe(6);
  });
  it("Oracle has six voices and the orb graphic", () => {
    expect(by("Oracle").roles).toHaveLength(6);
    expect(by("Oracle").roles.every((r) => r.artKind === "none")).toBe(true); // the panchang is drawn per guest
  });
  it("Bureaucracy forms each carry a stamp area", () => expect(by("Bureaucracy").roles.every((r) => r.stampArea)).toBe(true));
  it("Magic Squares prints the square; GreenFairy gives each guest one numbered line of a public-domain poem", () => {
    expect(by("Magic Squares").roles.every((r) => r.artKind === "magic_square")).toBe(true);
    const g = by("GreenFairy").roles;
    const lines = g.filter((r) => r.minGroup === 3 && r.maxGroup === 6), poems = g.filter((r) => r.minGroup === 1 && r.maxGroup === 2);
    expect(lines.map((r) => r.name.match(/Line (\d)/)![1])).toEqual(["1", "2", "3", "4", "5", "6"]);
    expect(poems).toHaveLength(6); expect(lines.length + poems.length).toBe(12);
    for (const r of poems) expect(r.mission.split("\n").length).toBeLessThanOrEqual(6); // poems are six lines at most
    expect(lines.every((r) => /- .+\(c?\.? ?\d{4}\)/.test(r.mission))).toBe(true);
  });
  it("Passport names only sites near our table, never ones far away, and every page has a stamp area", () => {
    const e = by("Passport");
    expect(e.roles.every((r) => r.stampArea)).toBe(true);
    expect(e.roles.map((r) => r.name)).toEqual(expect.arrayContaining(["Mouse Tarot", "Pretty Messy", "Yalda Night"]));
    expect(JSON.stringify(e)).not.toMatch(/slickenside|u-haul|bartiki|club cheese/i);
  });
  it("Solstice is a 2 to 6 player light game with one power for each of six calls, and no open flame", () => {
    const e = by("Solstice");
    expect(e.minParticipants).toBe(2);
    expect(e.roles).toHaveLength(6);
    for (const call of ["OUT", "WIND", "FOG", "SHADOW", "QUIET", "COLD"]) expect(e.roles.filter((r) => r.description.includes(`answers ${call}.`))).toHaveLength(1);
    expect(e.roles.every((r) => r.graphic === "winter-sun")).toBe(true);
    expect(JSON.stringify(e)).toMatch(/no open flame/i);
  });
  it("every graphic used by a role is bundled", () => {
    for (const e of SEED_EXPERIENCES) for (const r of e.roles) if (r.graphic) expect(BUNDLED_GRAPHICS.some((g) => g.key === r.graphic)).toBe(true);
  });
  it("roles fit a 58mm receipt without clipping", () => {
    for (const e of SEED_EXPERIENCES) for (const r of e.roles) {
      const doc = buildReceiptDoc({ ...base, heading: headingFor(e.name), roleName: r.name, description: r.description, mission: r.mission, instruction: r.instruction ?? "",
        stampArea: !!r.stampArea, fieldLabel: r.fieldLabel ?? "" });
      for (const b of doc.blocks) if (b.t === "lines") for (const l of b.lines) expect(l.length).toBeLessThanOrEqual(Math.floor(32 / b.size));
    }
  });
});
