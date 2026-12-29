import type { Block, ReceiptDoc } from "../../shared/types";
import { api } from "./api";

// Browser preview of the canonical receipt document. Text uses a fixed-pitch grid exactly like a
// thermal printer's Font A (12x24 dots per character at 384 dots = 32 columns). Graphics are
// thresholded to pure black/white, so what you see is the monochrome result the printer gets.

const imgCache = new Map<string, Promise<HTMLImageElement>>();
function loadImage(versionId: string): Promise<HTMLImageElement> {
  let p = imgCache.get(versionId);
  if (!p) {
    p = new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error("image failed"));
      im.src = api.assetUrl(versionId);
    });
    imgCache.set(versionId, p);
  }
  return p;
}

const LINE_H = 28;

function blockHeight(b: Block, doc: ReceiptDoc, imgH: Map<Block, number>): number {
  switch (b.t) {
    case "lines": case "rtext": return b.lines.length * LINE_H * b.size;
    case "image": return (imgH.get(b) ?? 0) + 8;
    case "box": return b.heightDots + 8;
    case "feed": return b.lines * LINE_H;
    case "cut": return b.supported ? 12 : 0;
  }
}

function monochrome(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, mode: "threshold" | "dither", threshold: number) {
  const d = ctx.getImageData(x, y, w, h);
  const px = d.data;
  if (mode === "threshold") {
    for (let i = 0; i < px.length; i += 4) {
      const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const v = lum < threshold ? 0 : 255;
      px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255;
    }
  } else {
    const g = new Float32Array(w * h);
    for (let i = 0; i < g.length; i++) g[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const i = yy * w + xx, old = g[i], nv = old < 128 ? 0 : 255, err = old - nv;
      px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = nv; px[i * 4 + 3] = 255;
      if (xx + 1 < w) g[i + 1] += (err * 7) / 16;
      if (yy + 1 < h) { if (xx > 0) g[i + w - 1] += (err * 3) / 16; g[i + w] += (err * 5) / 16; if (xx + 1 < w) g[i + w + 1] += err / 16; }
    }
  }
  ctx.putImageData(d, x, y);
}

/** Render a receipt document to a canvas, 1 canvas pixel = 1 printer dot. */
export async function renderReceipt(doc: ReceiptDoc, canvas: HTMLCanvasElement): Promise<void> {
  const W = doc.profile.dotsWidth;
  const charW = W / doc.profile.cols;
  const imgs = new Map<Block, HTMLImageElement | null>();
  const imgH = new Map<Block, number>();
  for (const b of doc.blocks) if (b.t === "image") {
    try {
      const im = await loadImage(b.assetVersionId);
      imgs.set(b, im);
      const scale = Math.min(b.widthDots / im.naturalWidth, b.maxHeightDots / im.naturalHeight);
      imgH.set(b, Math.round(im.naturalHeight * scale));
    } catch { imgs.set(b, null); imgH.set(b, 60); }
  }
  const H = doc.blocks.reduce((s, b) => s + blockHeight(b, doc, imgH), 16);
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#000"; ctx.textBaseline = "top";
  let y = 8;
  for (const b of doc.blocks) {
    if (b.t === "lines" || b.t === "rtext") {
      const cw = charW * b.size;
      // Courier-style glyphs are 0.6em wide, so this size makes each character exactly one printer cell.
      const px = b.t === "rtext" ? Math.round(22 * b.size) : Math.round(cw / 0.6);
      ctx.font = `${b.bold ? "bold " : ""}${px}px ${b.t === "rtext" ? "system-ui, sans-serif" : '"Courier New", Courier, monospace'}`;
      for (const line of b.lines) {
        const w = line.length * cw;
        const x = b.align === "center" ? Math.max(0, (W - w) / 2) : 0;
        ctx.fillText(line, x, y + 2 * b.size);
        y += LINE_H * b.size;
      }
    } else if (b.t === "image") {
      const im = imgs.get(b);
      const h = imgH.get(b) ?? 60;
      if (im) {
        const scale = Math.min(b.widthDots / im.naturalWidth, b.maxHeightDots / im.naturalHeight);
        const w = Math.round(im.naturalWidth * scale);
        const x = Math.round((W - w) / 2);
        ctx.fillStyle = "#fff"; ctx.fillRect(x, y, w, h);
        ctx.drawImage(im, x, y, w, h);
        monochrome(ctx, x, y, w, h, b.mode, b.threshold);
        ctx.fillStyle = "#000";
      } else { ctx.font = "20px monospace"; ctx.fillText("[graphic unavailable]", 8, y + 8); }
      y += h + 8;
    } else if (b.t === "box") {
      ctx.lineWidth = 2; ctx.setLineDash([10, 8]);
      ctx.strokeRect(2, y + 1, W - 4, b.heightDots - 2); ctx.setLineDash([]);
      if (b.label) { ctx.font = "18px monospace"; ctx.fillStyle = "#000"; ctx.fillText(b.label, 12, y + 8); }
      y += b.heightDots + 8;
    } else if (b.t === "feed") y += b.lines * LINE_H;
    else if (b.t === "cut" && b.supported) {
      ctx.setLineDash([4, 6]); ctx.beginPath(); ctx.moveTo(0, y + 4); ctx.lineTo(W, y + 4); ctx.stroke(); ctx.setLineDash([]); y += 12;
    }
  }
}
