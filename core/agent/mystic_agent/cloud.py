from __future__ import annotations

from typing import Optional

import requests

from .config import Config


class CloudUnavailable(Exception):
    """Network error, timeout or 5xx: try again later."""


class CloudRejected(Exception):
    """The server answered and said no (4xx). Retrying the same request will not help."""

    def __init__(self, status: int, message: str):
        super().__init__(f"{status}: {message}")
        self.status = status


class HttpCloud:
    def __init__(self, cfg: Config):
        self.cfg = cfg
        self.s = requests.Session()
        # The token only ever goes in this header, and is never logged.
        self.s.headers.update({"Authorization": f"Bearer {cfg.device_token}", "User-Agent": "mystic-agent"})

    def _req(self, method: str, path: str, **kw):
        try:
            r = self.s.request(method, self.cfg.base_url + path, timeout=self.cfg.request_timeout, **kw)
        except requests.RequestException as e:
            raise CloudUnavailable(type(e).__name__)
        if r.status_code >= 500:
            raise CloudUnavailable(f"server error {r.status_code}")
        if r.status_code >= 400:
            try:
                msg = r.json().get("error", r.text[:200])
            except ValueError:
                msg = r.text[:200]
            raise CloudRejected(r.status_code, msg)
        return r

    def heartbeat(self, payload: dict) -> dict:
        return self._req("POST", "/api/device/heartbeat", json=payload).json()

    def claim(self) -> Optional[dict]:
        return self._req("POST", "/api/device/jobs/claim", json={}).json().get("job")

    def started(self, job_id: str, token: str) -> None:
        self._req("POST", f"/api/device/jobs/{job_id}/started", json={"claimToken": token})

    def renew(self, job_id: str, token: str) -> None:
        self._req("POST", f"/api/device/jobs/{job_id}/renew", json={"claimToken": token})

    def result(self, job_id: str, token: str, outcome: str, error: Optional[str] = None) -> dict:
        return self._req("POST", f"/api/device/jobs/{job_id}/result", json={"claimToken": token, "outcome": outcome, "error": error}).json()

    def fetch_asset(self, url: str) -> bytes:
        return self._req("GET", url).content
