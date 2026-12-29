"""Turn the canonical receipt document (see shared/types.ts, layout version 1) into ESC/POS bytes.

Text is already wrapped by the cloud, so this module never re-wraps: it prints the lines it is given.
Graphics are rasterised to the profile's DOT width and sent with GS v 0. The thresholding rule
(luminance < threshold -> black) matches the browser preview.
"""
from __future__ import annotations

import io
import os
from typing import Callable, Dict, List, Tuple

from PIL import Image, ImageDraw, ImageFont

ESC, GS = b"\x1b", b"\x1d"
Assets = Dict[str, Tuple[bytes, str]]  # versionId -> (bytes, mime)

_FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/dejavu/DejaVuSans.ttf",
    "/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
    "/Library/Fonts/Arial Unicode.ttf",
]


def _font(size: int):
    for p in _FONT_CANDIDATES:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except OSError:
                pass
    try:
        return ImageFont.load_default(size)  # Pillow >= 10.1
    except TypeError:
        return ImageFont.load_default()


def _pack(img_l: Image.Image) -> Tuple[bytes, int, int]:
    """1-bit pack with 1 = black, width padded to a byte multiple."""
    w = (img_l.width + 7) // 8 * 8
    if w != img_l.width:
        canvas = Image.new("L", (w, img_l.height), 255)
        canvas.paste(img_l, (0, 0))
        img_l = canvas
    bw = img_l.convert("1")  # PIL '1': 0 = black. tobytes packs 1 = white.
    data = bytes(b ^ 0xFF for b in bw.tobytes())
    return data, w // 8, img_l.height


def raster_bands(img_l: Image.Image, band_rows: int = 128) -> bytes:
    out = bytearray()
    for top in range(0, img_l.height, band_rows):
        band = img_l.crop((0, top, img_l.width, min(img_l.height, top + band_rows)))
        data, wb, h = _pack(band)
        out += GS + b"v0" + b"\x00" + bytes([wb & 0xFF, wb >> 8, h & 0xFF, h >> 8]) + data
    return bytes(out)


def to_mono(img: Image.Image, mode: str, threshold: int) -> Image.Image:
    """Flatten transparency onto white, then black/white by threshold or Floyd-Steinberg dither."""
    if img.mode in ("RGBA", "LA", "P"):
        img = img.convert("RGBA")
        bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
        bg.alpha_composite(img)
        img = bg
    l = img.convert("L")
    if mode == "dither":
        return l.convert("1").convert("L")
    return l.point(lambda p: 0 if p < threshold else 255)


def load_graphic(data: bytes, mime: str, width: int, max_h: int) -> Image.Image:
    if mime == "image/svg+xml":
        import cairosvg  # imported lazily: only needed for SVG graphics

        png = cairosvg.svg2png(bytestring=data, output_width=width, unsafe=False, background_color="white")
        im = Image.open(io.BytesIO(png))
        if im.height > max_h:
            png = cairosvg.svg2png(bytestring=data, output_height=max_h, unsafe=False, background_color="white")
            im = Image.open(io.BytesIO(png))
        im.load()
        return im
    im = Image.open(io.BytesIO(data))
    im.load()
    scale = min(width / im.width, max_h / im.height)
    return im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)


def _fit_centered(im: Image.Image, width: int, max_h: int, mode: str, threshold: int) -> Image.Image:
    scale = min(width / im.width, max_h / im.height, 1.0 if im.width >= width else width / im.width)
    scale = min(scale, max_h / im.height)
    if abs(scale - 1) > 1e-6:
        im = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.LANCZOS)
    mono = to_mono(im, mode, threshold)
    canvas = Image.new("L", (width, mono.height + 8), 255)
    canvas.paste(mono, ((width - mono.width) // 2, 0))
    return canvas


def _text_raster(lines: List[str], size: int, bold: bool, align: str, profile: dict) -> Image.Image:
    width = profile["dotsWidth"]
    px = 22 * size
    font = _font(px)
    line_h = int(px * 1.3)
    img = Image.new("L", (width, line_h * len(lines) + 4), 255)
    d = ImageDraw.Draw(img)
    for i, line in enumerate(lines):
        w = d.textlength(line, font=font)
        x = max(0, (width - w) / 2) if align == "center" else 0
        d.text((x, i * line_h + 2), line, font=font, fill=0, stroke_width=1 if bold else 0)
    return img


def _box_raster(height: int, label: str, profile: dict) -> Image.Image:
    w = profile["dotsWidth"]
    img = Image.new("L", (w, height + 8), 255)
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = 2, 2, w - 3, height + 2
    for x in range(x0, x1, 18):  # dashed rectangle, 2px lines
        d.line([(x, y0), (min(x + 10, x1), y0)], fill=0, width=2)
        d.line([(x, y1), (min(x + 10, x1), y1)], fill=0, width=2)
    for y in range(y0, y1, 18):
        d.line([(x0, y), (x0, min(y + 10, y1))], fill=0, width=2)
        d.line([(x1, y), (x1, min(y + 10, y1))], fill=0, width=2)
    if label:
        d.text((12, 10), label, font=_font(20), fill=0)
    return img


def _ascii(line: str) -> bytes:
    return line.encode("ascii", "replace")


def render_receipt(doc: dict, assets: Assets) -> bytes:
    """Return the full ESC/POS byte stream for one receipt."""
    profile = doc["profile"]
    out = bytearray(ESC + b"@")  # initialise
    for b in doc["blocks"]:
        t = b["t"]
        if t == "lines":
            size = 2 if b["size"] == 2 else 1
            out += ESC + b"a" + (b"\x01" if b["align"] == "center" else b"\x00")
            out += ESC + b"E" + (b"\x01" if b.get("bold") else b"\x00")
            out += GS + b"!" + (b"\x11" if size == 2 else b"\x00")
            for line in b["lines"]:
                out += _ascii(line) + b"\n"
            out += GS + b"!\x00" + ESC + b"E\x00" + ESC + b"a\x00"
        elif t == "rtext":
            out += ESC + b"a\x00" + raster_bands(_text_raster(b["lines"], b["size"], bool(b.get("bold")), b["align"], profile))
        elif t == "image":
            data, mime = assets[b["assetVersionId"]]
            im = load_graphic(data, mime, b["widthDots"], b["maxHeightDots"])
            out += ESC + b"a\x00" + raster_bands(_fit_centered(im, b["widthDots"], b["maxHeightDots"], b["mode"], b["threshold"]))
        elif t == "box":
            out += ESC + b"a\x00" + raster_bands(_box_raster(b["heightDots"], b.get("label", ""), profile))
        elif t == "feed":
            n = int(b["lines"])
            while n > 0:
                step = min(n, 255)
                out += ESC + b"d" + bytes([step])
                n -= step
        elif t == "cut":
            if b.get("supported"):
                out += GS + b"VB\x00"  # feed to cut position then partial cut
        else:
            raise ValueError(f"unknown block type {t!r}")
    return bytes(out)
