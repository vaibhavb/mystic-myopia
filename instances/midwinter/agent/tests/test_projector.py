import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

from mystic_agent import projector


def _serve(body: dict):
    class H(BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802
            self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers()
            self.wfile.write(json.dumps(body).encode())
        def log_message(self, *a):  # noqa: D401
            pass
    srv = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def test_reports_display_and_controller_counts():
    srv = _serve({"urls": [], "displays": 1, "controllers": 2})
    try:
        h = projector.health(f"http://127.0.0.1:{srv.server_port}")
    finally:
        srv.shutdown()
    assert h["configured"] and h["reachable"] and h["displays"] == 1 and h["controllers"] == 2


def test_unreachable_and_disabled_never_raise():
    assert projector.health("http://127.0.0.1:9")["reachable"] is False
    assert projector.health("") == {"configured": False}
