"""Gentle light animations, run on the Pi (the Govee LAN API has no scenes of its own).

Each animation is a generator of (r, g, b, hold_seconds, fade_seconds) keyframes. The runner fades between keyframes in
small steps. Safety: no animation changes faster than every ~0.6 s (nothing near the 3 Hz flash range), and every run
stops by itself after MAX_SECONDS.
"""
from __future__ import annotations

import colorsys
import itertools
import random
import threading
import time
from typing import Callable, Dict, Iterator, Optional, Tuple

Key = Tuple[int, int, int, float, float]   # r, g, b, hold, fade
MAX_SECONDS = 2 * 3600
STEP = 0.45                                  # seconds between UDP updates while fading


def hsv(h: float, s: float = 1.0, v: float = 1.0) -> Tuple[int, int, int]:
    r, g, b = colorsys.hsv_to_rgb(h % 1.0, s, v)
    return int(r * 255), int(g * 255), int(b * 255)


def rainbow() -> Iterator[Key]:
    for i in itertools.count():
        yield (*hsv(i / 12.0), 0.0, 1.6)


def mystic() -> Iterator[Key]:            # the poster's plum / burgundy / antique gold, slow and calm
    palette = [(94, 24, 120), (122, 31, 61), (201, 162, 75), (122, 31, 61)]
    for c in itertools.cycle(palette):
        yield (*c, 1.0, 3.0)


def disco() -> Iterator[Key]:             # random saturated colours every ~1.2 s
    last = random.random()
    while True:
        last = (last + random.uniform(0.18, 0.5)) % 1.0
        yield (*hsv(last), 0.5, 0.7)


def fire() -> Iterator[Key]:
    while True:
        yield (255, random.randint(40, 120), random.randint(0, 20), 0.15, 0.55)


def pulse() -> Iterator[Key]:             # slow breathing magenta
    while True:
        yield (255, 43, 214, 0.2, 1.6)
        yield (70, 12, 60, 0.2, 1.6)


ANIMATIONS: Dict[str, Callable[[], Iterator[Key]]] = {
    "rainbow": rainbow, "mystic": mystic, "disco": disco, "fire": fire, "pulse": pulse,
}


def lerp(a: Tuple[int, int, int], b: Tuple[int, int, int], t: float) -> Tuple[int, int, int]:
    return tuple(int(round(x + (y - x) * t)) for x, y in zip(a, b))  # type: ignore[return-value]


class Animator:
    def __init__(self, set_color: Callable[[int, int, int], None], sleep: Callable[[float], None] = time.sleep):
        self._set, self._sleep = set_color, sleep
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self.name: Optional[str] = None
        self._lock = threading.Lock()

    def start(self, name: str) -> None:
        if name not in ANIMATIONS:
            raise ValueError(f"unknown animation {name!r}")
        self.stop()
        with self._lock:
            self._stop = threading.Event()
            self.name = name
            self._thread = threading.Thread(target=self._run, args=(name, self._stop), daemon=True)
            self._thread.start()

    def stop(self) -> None:
        with self._lock:
            self._stop.set()
            self.name = None
            t, self._thread = self._thread, None
        if t and t is not threading.current_thread():
            t.join(timeout=2)

    def _run(self, name: str, stop: threading.Event) -> None:
        deadline = time.time() + MAX_SECONDS
        cur = (0, 0, 0)
        first = True
        for r, g, b, hold, fade in ANIMATIONS[name]():
            target = (r, g, b)
            steps = max(1, int(fade / STEP)) if (fade > 0 and not first) else 1
            start = cur
            for i in range(1, steps + 1):
                if stop.is_set() or time.time() > deadline:
                    return
                cur = lerp(start, target, i / steps)
                self._set(*cur)
                self._sleep(max(STEP, fade / steps) if steps > 1 else min(STEP, max(hold, 0.1)))
            first = False
            waited = 0.0
            while waited < hold:
                if stop.is_set() or time.time() > deadline:
                    return
                self._sleep(min(STEP, hold - waited)); waited += STEP
            if stop.is_set():
                return
