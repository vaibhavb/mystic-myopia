import io

from PIL import Image

from mystic_agent.render import GS, ESC, raster_bands, render_receipt, to_mono
from .conftest import SVG, doc


def test_text_uses_native_escpos_and_double_size():
    out = render_receipt(doc(), {})
    assert out.startswith(ESC + b"@")
    assert GS + b"!\x11" in out and b"MYSTIC TEST" in out
    assert b"|  7 | 12 |" in out


def test_cut_only_when_supported():
    assert GS + b"VB" not in render_receipt(doc(cut=False), {})
    assert GS + b"VB" in render_receipt(doc(cut=True), {})


def test_svg_graphic_becomes_raster_at_profile_dot_width():
    out = render_receipt(doc(image=True), {"av1": (SVG, "image/svg+xml")})
    i = out.index(GS + b"v0")
    xl, xh = out[i + 4], out[i + 5]
    assert xl + xh * 256 == 48            # 384 dots / 8 bytes
    # 576-dot profile gives 72 bytes per row
    d = doc(w=576, cols=48, image=True)
    d["blocks"][2]["widthDots"] = 576
    out2 = render_receipt(d, {"av1": (SVG, "image/svg+xml")})
    j = out2.index(GS + b"v0")
    assert out2[j + 4] + out2[j + 5] * 256 == 72


def test_black_is_one_bit_and_blank_area_is_zero():
    black = Image.new("L", (16, 2), 0)
    white = Image.new("L", (16, 2), 255)
    assert raster_bands(black)[8:] == b"\xff" * 4
    assert raster_bands(white)[8:] == b"\x00" * 4


def test_threshold_matches_browser_rule():
    im = Image.new("L", (2, 1)); im.putpixel((0, 0), 139); im.putpixel((1, 0), 140)
    m = to_mono(im, "threshold", 140)
    assert (m.getpixel((0, 0)), m.getpixel((1, 0))) == (0, 255)   # lum < threshold -> black


def test_transparent_svg_background_prints_white_not_black():
    svg = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" width="10" height="10"></svg>'
    d = doc(image=True); out = render_receipt(d, {"av1": (svg, "image/svg+xml")})
    i = out.index(GS + b"v0")
    assert set(out[i + 8:i + 8 + 48 * 8]) == {0}


def test_non_ascii_lines_are_rasterised():
    d = doc()
    d["blocks"].insert(1, {"t": "rtext", "lines": ["Café ☃"], "size": 1, "align": "left"})
    assert GS + b"v0" in render_receipt(d, {})
