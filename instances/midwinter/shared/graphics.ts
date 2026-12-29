// Original, Escher-INSPIRED line art for thermal printing. Not works by M.C. Escher.
// Pure black strokes on white, stroke width >= 2.5 so they survive 1-bit thresholding.

const W = 384;
const wrapSvg = (h: number, body: string, defs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h}" width="${W}" height="${h}">` +
  `<rect width="${W}" height="${h}" fill="#fff"/>${defs ? `<defs>${defs}</defs>` : ""}${body}</svg>`;
const SW = (w: number) => `fill="none" stroke="#000" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
const S = SW(3);
const f1 = (n: number) => Math.round(n * 10) / 10;

/** Tiler: a repeating interlocking tile and an empty tessellated grid. */
export function tilerSvg(): string {
  const tile = "M0 0 L16 0 L24 -10 L32 0 L48 0 Q56 24 48 48 L32 48 L24 38 L16 48 L0 48 Q8 24 0 0 Z";
  let uses = "";
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 7; c++) uses += `<use href="#t" x="${24 + c * 48}" y="${24 + r * 48}"/>`;
  // example face on the first tile only
  const face = `<circle cx="40" cy="40" r="3.5" fill="#000"/><circle cx="56" cy="40" r="3.5" fill="#000"/>` +
    `<path d="M38 58 Q48 68 58 58" ${S}/>`;
  return wrapSvg(184, `<g ${S}>${uses}</g>${face}`, `<path id="t" d="${tile}"/>`);
}

/** Stairwalker: an impossible stair loop as a stepped ring with arrows. */
export function stairsSvg(): string {
  const x0 = 24, y0 = 24, x1 = 360, y1 = 216, t = 56;
  let g = `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" ${S}/>`;
  g += `<rect x="${x0 + t}" y="${y0 + t}" width="${x1 - x0 - 2 * t}" height="${y1 - y0 - 2 * t}" ${S}/>`;
  // treads on each side (progressively longer risers suggest endless climbing)
  const n = 10;
  for (let i = 1; i < n; i++) {
    const x = x0 + t + ((x1 - x0 - 2 * t) * i) / n;
    g += `<path d="M${f1(x)} ${y0} L${f1(x)} ${y0 + t} M${f1(x)} ${y1 - t} L${f1(x)} ${y1}" ${SW(2.5)}/>`;
  }
  for (let i = 1; i < 4; i++) {
    const y = y0 + t + ((y1 - y0 - 2 * t) * i) / 4;
    g += `<path d="M${x0} ${f1(y)} L${x0 + t} ${f1(y)} M${x1 - t} ${f1(y)} L${x1} ${f1(y)}" ${SW(2.5)}/>`;
  }
  // corner posts
  for (const [cx, cy] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]])
    g += `<path d="M${cx - 8} ${cy - 8} L${cx + 8} ${cy + 8} M${cx + 8} ${cy - 8} L${cx - 8} ${cy + 8}" ${S}/>`;
  // clockwise arrows
  const arrow = (x: number, y: number, dx: number, dy: number) =>
    `<path d="M${x - dx * 14} ${y - dy * 14} L${x + dx * 14} ${y + dy * 14} M${x + dx * 14 - (dx ? dx * 8 : 8)} ${y + dy * 14 - (dy ? dy * 8 : 8)} L${x + dx * 14} ${y + dy * 14} L${x + dx * 14 - (dx ? dx * 8 : -8)} ${y + dy * 14 - (dy ? dy * 8 : -8)}" ${S}/>`;
  g += arrow(192, y0 + t / 2, 1, 0) + arrow(x1 - t / 2, 120, 0, 1) + arrow(192, y1 - t / 2, -1, 0) + arrow(x0 + t / 2, 120, 0, -1);
  return wrapSvg(240, g);
}

/** Mirror: a half-finished symmetrical creature with a dashed centre line. */
export function mirrorSvg(): string {
  const cx = 192;
  let g = `<path d="M${cx} 8 L${cx} 222" ${S} stroke-dasharray="10 8"/>`;
  g += `<path d="M${cx} 52 a22 22 0 0 0 0 44" ${S}/>`; // head (left half)
  g += `<path d="M${cx} 100 C150 20 70 14 56 78 C52 120 120 132 ${cx} 118" ${S}/>`; // upper wing
  g += `<path d="M${cx} 124 C140 136 92 152 108 196 C130 218 182 200 ${cx} 168" ${S}/>`; // lower wing
  g += `<path d="M184 56 Q158 20 132 26" ${S}/><circle cx="130" cy="26" r="4" fill="#000"/>`; // antenna
  g += `<circle cx="178" cy="68" r="4" fill="#000"/>`; // eye
  g += `<path d="M${cx} 100 L${cx} 168" ${SW(6)}/>`; // body
  g += `<circle cx="104" cy="76" r="14" ${S}/><circle cx="130" cy="170" r="10" ${S}/>`; // wing spots
  g += `<path d="M150 90 Q120 100 96 110 M160 140 Q130 150 112 168" ${SW(2.5)}/>`;
  return wrapSvg(230, g);
}

/** Shapeshifter: a shape morphing across three panels, then two blank panels. */
export function shapeshifterSvg(): string {
  const square = [[0,0],[.33,0],[.66,0],[1,0],[1,.33],[1,.66],[1,1],[.66,1],[.33,1],[0,1],[0,.66],[0,.33]];
  const fish = [[.0,.5],[.2,.25],[.45,.12],[.7,.2],[.88,.42],[1,.2],[1,.8],[.88,.58],[.7,.8],[.45,.88],[.2,.75],[.08,.62]];
  const size = 68, gap = 8;
  let g = "";
  for (let i = 0; i < 5; i++) {
    const x = i * (size + gap) + 6, y = 14;
    if (i < 3) {
      const t = i / 3.2;
      const pts = square.map(([sx, sy], k) => {
        const px = sx + (fish[k][0] - sx) * t, py = sy + (fish[k][1] - sy) * t;
        return `${f1(x + 6 + px * (size - 12))},${f1(y + 6 + py * (size - 12))}`;
      }).join(" ");
      g += `<rect x="${x}" y="${y}" width="${size}" height="${size}" ${SW(2.5)}/>`;
      g += `<polygon points="${pts}" ${S}/>`;
    } else {
      g += `<rect x="${x}" y="${y}" width="${size}" height="${size}" ${SW(2.5)} stroke-dasharray="6 6"/>`;
    }
    if (i < 4) g += `<path d="M${x + size + 1} ${y + size / 2} h${gap - 2}" ${SW(2.5)}/>`;
  }
  return wrapSvg(96, g);
}

/** Architect: an impossible three-beam triangle built from isometric cuboids. */
export function architectSvg(): string {
  const u = 22, c = Math.cos(Math.PI / 6), L = 8;
  const raw = (x: number, y: number, z: number): [number, number] => [(x - y) * c * u, ((x + y) / 2 - z) * u];
  // bounding box of all beams, so the figure is centred whatever L and u are
  const corners: [number, number][] = [];
  const boxes = [[L, L + 1, 1, L, 0, 1], [L, L + 1, L, L + 1, 0, L + 1], [0, L + 1, 0, 1, 0, 1]];
  for (const [x0, x1, y0, y1, z0, z1] of boxes)
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) corners.push(raw(x, y, z));
  const minX = Math.min(...corners.map((p) => p[0])), maxX = Math.max(...corners.map((p) => p[0]));
  const minY = Math.min(...corners.map((p) => p[1])), maxY = Math.max(...corners.map((p) => p[1]));
  const ox = (W - (maxX - minX)) / 2 - minX, oy = 10 - minY;
  const height = Math.ceil(maxY - minY + 20);
  const P = (x: number, y: number, z: number) => { const [a, b] = raw(x, y, z); return [f1(ox + a), f1(oy + b)]; };
  const poly = (pts: number[][], fill: string) =>
    `<polygon points="${pts.map((p) => p.join(",")).join(" ")}" fill="${fill}" stroke="#000" stroke-width="3" stroke-linejoin="round"/>`;
  const cuboid = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
    poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], "#fff") +
    poly([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], "url(#h)") +
    poly([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], "#fff");
  const body =
    cuboid(L, L + 1, 1, L, 0, 1) +
    cuboid(L, L + 1, L, L + 1, 0, L + 1) +
    cuboid(0, L + 1, 0, 1, 0, 1);
  const hatch = `<pattern id="h" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#fff"/><path d="M0 0 V6" stroke="#000" stroke-width="2.5"/></pattern>`;
  return wrapSvg(height, body, hatch);
}

/** Loopkeeper: a looping ribbon that passes over and under itself. */
export function loopSvg(): string {
  const pt = (t: number) => {
    const d = 1 + Math.sin(t) ** 2;
    return [192 + (150 * Math.cos(t)) / d, 92 + (110 * Math.sin(t) * Math.cos(t)) / d + 8 * Math.sin(3 * t)];
  };
  const seg = (a: number, b: number) => {
    const n = 90;
    let d = "";
    for (let i = 0; i <= n; i++) { const [x, y] = pt(a + ((b - a) * i) / n); d += `${i ? "L" : "M"}${f1(x)} ${f1(y)} `; }
    return d;
  };
  const band = (a: number, b: number) =>
    `<path d="${seg(a, b)}" fill="none" stroke="#000" stroke-width="26" stroke-linecap="butt" stroke-linejoin="round"/>` +
    `<path d="${seg(a, b)}" fill="none" stroke="#fff" stroke-width="18" stroke-linecap="butt" stroke-linejoin="round"/>`;
  const g = band(0, Math.PI * 2) + band(Math.PI / 2 - 0.7, Math.PI / 2 + 0.7) +
    `<circle cx="40" cy="160" r="3" fill="#000"/><circle cx="344" cy="22" r="3" fill="#000"/>`;
  return wrapSvg(184, g);
}

/** GreenFairy: a fairy with wings among stars. Original line art for the poetry experience. */
export function fairySvg(): string {
  const star = (x: number, y: number, r: number) =>
    `<path d="M${x} ${y - r} L${x + r * 0.28} ${y - r * 0.28} L${x + r} ${y} L${x + r * 0.28} ${y + r * 0.28} L${x} ${y + r} L${x - r * 0.28} ${y + r * 0.28} L${x - r} ${y} L${x - r * 0.28} ${y - r * 0.28} Z" fill="#000"/>`;
  const wing = `<path d="M192 96 C160 40 90 14 40 36 C20 70 70 112 192 112" ${S}/>` +
    `<path d="M192 114 C150 120 84 140 74 188 C112 212 168 176 192 132" ${S}/>` +
    `<path d="M186 100 C150 74 110 52 74 48 M186 108 C140 100 100 100 62 82 M186 122 C150 140 116 160 96 184" ${SW(2.5)}/>`;
  const g = `<g>${wing}</g><g transform="translate(384,0) scale(-1,1)">${wing}</g>` +
    `<path d="M192 78 L192 150" ${SW(6)}/><circle cx="192" cy="66" r="14" ${S}/>` + // body and head
    `<path d="M186 64 q3 -3 6 0 M192 64 q3 -3 6 0" ${SW(2.5)}/><path d="M184 72 q8 8 16 0" ${SW(2.5)}/>` +
    `<path d="M192 150 L180 176 M192 150 L204 176" ${SW(3)}/>` +
    star(30, 22, 12) + star(354, 24, 14) + star(48, 176, 9) + star(340, 168, 11) + star(192, 14, 8);
  return wrapSvg(210, g);
}

/** Psychic: a crystal ball with an eye inside, on a stand, ringed by stars and rays. Original line art. */
export function orbSvg(): string {
  const star = (x: number, y: number, r: number) =>
    `<path d="M${x} ${y - r} L${x + r * 0.28} ${y - r * 0.28} L${x + r} ${y} L${x + r * 0.28} ${y + r * 0.28} L${x} ${y + r} L${x - r * 0.28} ${y + r * 0.28} L${x - r} ${y} L${x - r * 0.28} ${y - r * 0.28} Z" fill="#000"/>`;
  let rays = "";
  for (let i = 0; i < 14; i++) {
    const a = Math.PI + (Math.PI * (i + 0.5)) / 14, cx = 192, cy = 112;
    rays += `<path d="M${f1(cx + Math.cos(a) * 82)} ${f1(cy + Math.sin(a) * 82)} L${f1(cx + Math.cos(a) * 104)} ${f1(cy + Math.sin(a) * 104)}" ${SW(3)}/>`;
  }
  const g = rays +
    `<circle cx="192" cy="112" r="68" ${S}/>` +
    `<path d="M150 98 C150 78 168 64 186 62" ${SW(3)}/>` +                                  // glass highlight
    `<path d="M146 112 C166 88 218 88 238 112 C218 136 166 136 146 112 Z" ${S}/>` +         // eye
    `<circle cx="192" cy="112" r="13" ${S}/><circle cx="192" cy="112" r="5" fill="#000"/>` +
    `<path d="M150 170 L132 196 L252 196 L234 170" ${S}/><path d="M122 196 L262 196 L262 206 L122 206 Z" ${S}/>` + // stand
    star(40, 40, 13) + star(344, 36, 11) + star(56, 150, 9) + star(332, 150, 10);
  return wrapSvg(214, g);
}

/** Return of the Light: a low winter sun breaking over a horizon, with long rays. Original line art. */
export function sunSvg(): string {
  let rays = "";
  for (let i = 0; i < 17; i++) {
    const a = Math.PI + (Math.PI * (i + 0.5)) / 17, cx = 192, cy = 150;
    const r0 = 74, r1 = i % 2 ? 100 : 118;
    rays += `<path d="M${f1(cx + Math.cos(a) * r0)} ${f1(cy + Math.sin(a) * r0)} L${f1(cx + Math.cos(a) * r1)} ${f1(cy + Math.sin(a) * r1)}" ${SW(3)}/>`;
  }
  const g = rays +
    `<path d="M120 150 A72 72 0 0 1 264 150" ${S}/>` +
    `<path d="M20 150 L364 150" ${S}/>` +
    `<path d="M60 168 L132 168 M168 168 L216 168 M250 168 L330 168 M96 184 L152 184 M200 184 L292 184" ${SW(3)}/>`;
  return wrapSvg(200, g);
}

export interface BundledGraphic {
  key: string;
  name: string;
  svg: () => string;
}

export const BUNDLED_GRAPHICS: BundledGraphic[] = [
  { key: "escher-tiler", name: "Escher-inspired: Tiler", svg: tilerSvg },
  { key: "escher-stairs", name: "Escher-inspired: Stairwalker", svg: stairsSvg },
  { key: "escher-mirror", name: "Escher-inspired: Mirror", svg: mirrorSvg },
  { key: "escher-shapeshifter", name: "Escher-inspired: Shapeshifter", svg: shapeshifterSvg },
  { key: "escher-architect", name: "Escher-inspired: Architect", svg: architectSvg },
  { key: "escher-loop", name: "Escher-inspired: Loopkeeper", svg: loopSvg },
  { key: "green-fairy", name: "GreenFairy: wings and stars", svg: fairySvg },
  { key: "psychic-orb", name: "Psychic: crystal ball", svg: orbSvg },
  { key: "winter-sun", name: "Return of Light: winter sun", svg: sunSvg },
];
