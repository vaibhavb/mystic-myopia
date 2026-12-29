import json, threading, urllib.request
from mystic_agent import push
from mystic_agent.lights import Govee, parse_hex, payloads
from .test_agent import mk


def test_parse_and_payloads():
    assert parse_hex("#ff2bd6") == (255, 43, 214) and parse_hex("zzz") is None
    p = payloads("#1fd1c6", 80)
    assert [c["msg"]["cmd"] for c in p] == ["turn", "brightness", "colorwc"]
    assert p[2]["msg"]["data"]["color"] == {"r": 31, "g": 209, "b": 198}
    assert payloads("#fff", 500)[1]["msg"]["data"]["value"] == 100            # clamped
    assert [c["msg"]["cmd"] for c in payloads(None, 0, on=False)] == ["turn"]


def test_apply_sends_to_every_light_twice_and_never_raises():
    sent = []
    g = Govee(["10.0.0.5", "10.0.0.6"], send=lambda ip, obj: sent.append((ip, obj["msg"]["cmd"])))
    assert g.apply("#e01b1b", 70) == 2
    assert sent.count(("10.0.0.5", "colorwc")) == 2 and ("10.0.0.6", "turn") in sent
    def boom(ip, obj): raise OSError("network down")
    assert Govee(["10.0.0.9"], send=boom).apply("#fff", 50) == 1                # swallowed, logged


def test_scene_endpoint_needs_secret_and_valid_color(env):
    a, *_ = mk(env)
    sent = []
    a.lights = Govee(["10.0.0.5"], send=lambda ip, o: sent.append(o["msg"]["cmd"]))
    srv = push.make_server(a, "k" * 20, 0); port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    def post(body, tok=None):
        r = urllib.request.Request(f"http://127.0.0.1:{port}/scene", method="POST", data=json.dumps(body).encode(),
                                   headers={"Authorization": f"Bearer {tok}"} if tok else {})
        try:
            with urllib.request.urlopen(r, timeout=3) as x: return x.status
        except urllib.error.HTTPError as e: return e.code
    try:
        assert post({"color": "#ff0000"}) == 401
        assert post({"color": "red"}, "k" * 20) == 400
        assert post({"color": "#ff0000", "brightness": 60}, "k" * 20) == 200
        import time; time.sleep(1.2)
        assert "colorwc" in sent
    finally:
        srv.shutdown()


def test_health_reports_reachable_and_unreachable_lights_and_caches():
    calls = []
    def probe(ip):
        calls.append(ip)
        return {"onOff": 1, "brightness": 80, "color": {"r": 255, "g": 0, "b": 0}} if ip == "10.0.0.5" else None
    g = Govee(["10.0.0.5", "10.0.0.6"], send=lambda *a: None, probe=probe)
    h = g.health()
    assert (h["configured"], h["reachable"]) == (2, 1)
    assert h["devices"][0]["color"] == "#ff0000" and h["devices"][1]["online"] is False
    g.health(); assert len(calls) == 2                      # cached: no extra UDP chatter
    g.apply("#00ff00", 50); g.health(); assert len(calls) == 4   # a change invalidates the cache


def test_heartbeat_includes_lights_and_survives_a_broken_light(env):
    a, *_ = mk(env)
    a.lights = Govee(["10.0.0.5"], send=lambda *x: None, probe=lambda ip: None)
    assert a.heartbeat_payload()["lights"]["reachable"] == 0
    a.lights = type("Bad", (), {"health": lambda self: (_ for _ in ()).throw(RuntimeError("x"))})()
    assert a.heartbeat_payload()["lights"]["error"]
    a.lights = None
    assert "lights" not in a.heartbeat_payload()   # lights are off by default now
