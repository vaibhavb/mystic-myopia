"""Tiny local HTTP server that cloudflared exposes (rprint.vitraag.com -> http://127.0.0.1:8099).

It cannot print anything. It only lets the cloud say "wake up, there is work" so a tap on Print is instant
instead of waiting for the next poll, and answer a live status question. Printing still goes through the
normal claim -> journal -> send path, so the no-duplicate guarantees are unchanged.

  GET  /health   no auth, reveals nothing
  POST /wake     Bearer secret -> poll now
  GET  /status   Bearer secret -> adapter status + journal backlog + lights found
  POST /scene    Bearer secret -> set the Govee lights {color:'#rrggbb', brightness:1-100, on:bool}
"""
from __future__ import annotations

import hmac
import json
import logging
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import __version__

log = logging.getLogger("mystic.push")


def make_server(agent, secret: str, port: int) -> ThreadingHTTPServer:
    cache = {"at": 0.0, "val": None}

    class H(BaseHTTPRequestHandler):
        server_version = "mystic"

        def log_message(self, *a):  # never log request lines (no tokens in logs)
            pass

        def _send(self, code: int, obj: dict):
            body = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _authed(self) -> bool:
            h = self.headers.get("Authorization", "")
            got = h[7:] if h.startswith("Bearer ") else ""
            return bool(secret) and hmac.compare_digest(got.encode(), secret.encode())

        def do_GET(self):
            if self.path == "/health":
                return self._send(200, {"ok": True, "agent": "mystic", "version": __version__})
            if self.path == "/status":
                if not self._authed():
                    return self._send(401, {"error": "unauthorized"})
                now = time.time()
                if cache["val"] is None or now - cache["at"] > 2:   # don't hammer the USB status query
                    cache["val"], cache["at"] = agent.heartbeat_payload(), now
                return self._send(200, cache["val"])
            self._send(404, {"error": "not found"})

        def do_POST(self):
            if self.path == "/wake":
                if not self._authed():
                    return self._send(401, {"error": "unauthorized"})
                agent.wake.set()
                return self._send(200, {"ok": True})
            if self.path == "/scene":
                if not self._authed():
                    return self._send(401, {"error": "unauthorized"})
                if not agent.lights:
                    return self._send(200, {"ok": True, "lights": 0, "note": "lights disabled"})
                try:
                    n = int(self.headers.get("Content-Length", "0") or 0)
                    body = json.loads(self.rfile.read(min(n, 2048)) or b"{}")
                except ValueError:
                    return self._send(400, {"error": "bad json"})
                from .lights import parse_hex
                from .animations import ANIMATIONS
                anim = body.get("animation")
                if anim:
                    if anim not in ANIMATIONS:
                        return self._send(400, {"error": "unknown animation", "known": sorted(ANIMATIONS)})
                    threading.Thread(target=agent.lights.animate, args=(anim, int(body.get("brightness", 80))), daemon=True).start()
                    return self._send(200, {"ok": True, "animation": anim})
                color = body.get("color") or None
                if color and not parse_hex(color):
                    return self._send(400, {"error": "color must be #rrggbb"})
                # fire and forget: a slow or missing light must never hold up the HTTP reply
                threading.Thread(target=agent.lights.apply, args=(color, int(body.get("brightness", 80)), bool(body.get("on", True))), daemon=True).start()
                return self._send(200, {"ok": True})
            self._send(404, {"error": "not found"})

    srv = ThreadingHTTPServer(("127.0.0.1", port), H)
    srv.daemon_threads = True
    return srv


def start(agent, secret: str, port: int) -> None:
    if not secret:
        log.info("push server disabled (MYSTIC_PUSH_SECRET not set)")
        return
    srv = make_server(agent, secret, port)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    log.info("push server listening on 127.0.0.1:%d (expose with cloudflared)", port)
