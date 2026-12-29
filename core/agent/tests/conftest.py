import hashlib

import pytest

from mystic_agent.adapters import Adapter, NotSentError, UncertainError
from mystic_agent.cloud import CloudRejected, CloudUnavailable
from mystic_agent.config import Config
from mystic_agent.journal import Journal

SVG = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 384 100" width="384" height="100"><rect width="384" height="100" fill="#fff"/><circle cx="50" cy="50" r="40" fill="none" stroke="#000" stroke-width="4"/></svg>'


def profile(w=384, cols=32, cut=False):
    return {"id": "t", "name": "t", "paperMm": 58, "dotsWidth": w, "cols": cols, "imageMaxHeight": 420, "feedLines": 4, "cutSupported": cut, "dotsPerMm": 8}


def doc(w=384, cols=32, cut=False, image=False):
    blocks = [
        {"t": "lines", "lines": ["MYSTIC TEST"], "size": 2, "bold": True, "align": "center"},
        {"t": "lines", "lines": ["+----+----+", "|  7 | 12 |"], "size": 1, "align": "center"},
    ]
    if image:
        blocks.append({"t": "image", "assetVersionId": "av1", "mime": "image/svg+xml", "widthDots": w, "maxHeightDots": 420, "mode": "threshold", "threshold": 140})
    blocks += [{"t": "box", "heightDots": 60, "label": "DRAW HERE"}, {"t": "feed", "lines": 3}, {"t": "cut", "supported": cut}]
    return {"layoutVersion": 1, "profile": profile(w, cols, cut), "blocks": blocks}


def job(jid="job1", token="tok1", image=False):
    assets = [{"versionId": "av1", "mime": "image/svg+xml", "sha256": hashlib.sha256(SVG).hexdigest(), "bytes": len(SVG), "url": "/api/device/assets/av1"}] if image else []
    return {"id": jid, "claimToken": token, "doc": doc(image=image), "assets": assets}


class FakeAdapter(Adapter):
    name = "fake"

    def __init__(self):
        self.sent = []
        self.mode = "ok"  # ok | not_sent | partial

    def send(self, data):
        if self.mode == "not_sent":
            raise NotSentError("usb unplugged")
        if self.mode == "partial":
            raise UncertainError("write failed part-way")
        self.sent.append(data)

    def status(self):
        return {"state": "ready", "detail": "fake"}


class FakeCloud:
    def __init__(self):
        self.queue = []
        self.results = []      # (job_id, token, outcome)
        self.offline = False
        self.reject_started = False
        self.asset_fetches = 0

    def _guard(self):
        if self.offline:
            raise CloudUnavailable("offline")

    def heartbeat(self, p):
        self._guard(); return {}

    def claim(self):
        self._guard()
        return self.queue.pop(0) if self.queue else None

    def started(self, jid, tok):
        self._guard()
        if self.reject_started:
            raise CloudRejected(409, "lease lost")

    def renew(self, jid, tok):
        self._guard()

    def result(self, jid, tok, outcome, error=None):
        self._guard()
        self.results.append((jid, tok, outcome))
        return {"ok": True}

    def fetch_asset(self, url):
        self._guard(); self.asset_fetches += 1
        return SVG


@pytest.fixture
def env(tmp_path):
    cfg = Config(base_url="https://x.example", device_token="t" * 30, journal_path=str(tmp_path / "j.sqlite3"), cache_dir=str(tmp_path / "cache"))
    return cfg, FakeCloud(), FakeAdapter(), Journal(cfg.journal_path)
