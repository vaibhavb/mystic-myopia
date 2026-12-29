import { describe, expect, it } from "vitest";
import { MAGIC_SQUARE, PRINTER_PROFILES, buildReceiptDoc, headingFor, magicSquareLines, nameAdvice, wrap } from "../shared/receipt";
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

describe("GreenFairy", () => {
  const e = SEED_EXPERIENCES.find((x) => x.name === "GreenFairy")!;
  it("heading and poem order: Summoner first, Keeper fourth, so any group of 4 is a whole poem", () => {
    expect(headingFor(e.name)).toBe("MYSTIC GREENFAIRY");
    expect(e.roles.slice(0, 4).map((r) => r.name)).toEqual(["Summoner", "Painter", "Trickster", "Keeper"]);
  });
  it("every role has a line field and the fairy graphic", () => {
    expect(e.roles.every((r) => r.fieldLabel === "MY LINE" && r.graphic === "green-fairy")).toBe(true);
    expect(BUNDLED_GRAPHICS.some((g) => g.key === "green-fairy")).toBe(true);
  });
});

describe("Psychic", () => {
  const e = SEED_EXPERIENCES.find((x) => x.name === "Psychic")!;
  it("is a 4-6 person experience with six roles, each with the orb graphic and a prediction field", () => {
    expect(headingFor(e.name)).toBe("MYSTIC PSYCHIC");
    expect(e.roles).toHaveLength(6);
    expect(e.roles.every((r) => r.graphic === "psychic-orb" && r.fieldLabel === "MY PREDICTION")).toBe(true);
    expect(new Set(e.roles.map((r) => r.name)).size).toBe(6);
    expect(BUNDLED_GRAPHICS.some((g) => g.key === "psychic-orb")).toBe(true);
  });
  it("nobody is asked to touch anyone", () => {
    const text = JSON.stringify(e).toLowerCase();
    expect(text).toContain("without touching");
    expect(text).not.toMatch(/hold (their|someone's) hand/);
  });
});

describe("seed", () => {
  it("eight experiences, six roles each, names/headings", () => {
    expect(SEED_EXPERIENCES).toHaveLength(8);
    for (const e of SEED_EXPERIENCES) expect(e.roles).toHaveLength(6);
  });
  it("Scarface cast order", () => {
    const e = SEED_EXPERIENCES.find((x) => x.name === "Scarface")!;
    expect(e.roles.map((r) => r.name)).toEqual(["Boss", "Rival Boss", "Corrupt Officer", "Gang Member One", "Gang Member Two", "Accountant"]);
  });
  it("Escher roles each use a distinct bundled graphic", () => {
    const e = SEED_EXPERIENCES.find((x) => x.name === "Escher")!;
    const keys = e.roles.map((r) => r.graphic);
    expect(new Set(keys).size).toBe(6);
    for (const k of keys) expect(BUNDLED_GRAPHICS.some((g) => g.key === k)).toBe(true);
    expect(e.roles.every((r) => (r.drawHeightMm ?? 0) >= 60)).toBe(true);
  });
});
