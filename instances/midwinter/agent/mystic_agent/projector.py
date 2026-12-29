"""Projector health: is the projmap server on this Pi up, and is the projector page open on a display?

projmap (the projection-mapping app) serves GET /info with how many display pages and phone controllers are
connected. A display count of 0 means the server runs but nothing is showing on the projector (kiosk not started).
Never raises: a projector problem must not touch printing.
"""
from __future__ import annotations

import json
import time
import urllib.request
from typing import Dict


def health(base_url: str, timeout: float = 1.5) -> Dict:
    if not base_url:
        return {"configured": False}
    t = time.monotonic()
    try:
        with urllib.request.urlopen(base_url.rstrip("/") + "/info", timeout=timeout) as r:
            info = json.loads(r.read(65536).decode("utf-8", "replace"))
        return {
            "configured": True, "reachable": True, "ms": int((time.monotonic() - t) * 1000),
            "displays": int(info.get("displays", 0)), "controllers": int(info.get("controllers", 0)),
        }
    except Exception as ex:  # noqa: BLE001 - any failure just means "not reachable"
        return {"configured": True, "reachable": False, "error": str(ex)[:80]}
