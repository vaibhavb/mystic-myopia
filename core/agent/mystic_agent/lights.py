"""Govee LAN control (UDP). Enable "LAN Control" for each light in the Govee Home app first.

  discovery: multicast 239.255.255.250:4001, devices answer to our port 4002
  control:   unicast JSON to <light-ip>:4003 (turn, brightness, colorwc). No acknowledgement exists
             for control commands, so each is sent twice a moment apart (UDP can drop a packet).

Lights are a nice-to-have: every failure here is logged and swallowed. They can never delay or fail a print.
"""
from __future__ import annotations

import json
import logging
import re
import socket
import subprocess
import threading
import time
from typing import Dict, List, Optional

log = logging.getLogger("mystic.lights")

HEX = re.compile(r"^#?([0-9a-fA-F]{6})$")


def parse_hex(c: str) -> Optional[tuple]:
    m = HEX.match((c or "").strip())
    if not m:
        return None
    v = m.group(1)
    return int(v[0:2], 16), int(v[2:4], 16), int(v[4:6], 16)


def payloads(color: Optional[str], brightness: int, on: bool = True) -> List[dict]:
    """The commands (in order) for one scene. Pure function so it can be tested without a light."""
    out = [{"msg": {"cmd": "turn", "data": {"value": 1 if on else 0}}}]
    if not on:
        return out
    rgb = parse_hex(color) if color else None
    out.append({"msg": {"cmd": "brightness", "data": {"value": max(1, min(100, int(brightness)))}}})
    if rgb:
        r, g, b = rgb
        out.append({"msg": {"cmd": "colorwc", "data": {"color": {"r": r, "g": g, "b": b}, "colorTemInKelvin": 0}}})
    return out


def local_ipv4s() -> List[str]:
    try:
        txt = subprocess.run(["ip", "-4", "-o", "addr"], capture_output=True, text=True, timeout=3).stdout
        return [m.group(1) for m in re.finditer(r"inet (\d+\.\d+\.\d+\.\d+)/", txt) if not m.group(1).startswith("127.")]
    except Exception:
        return []


class Govee:
    def __init__(self, ips: Optional[List[str]] = None, send=None, probe=None):
        self.fixed = [i for i in (ips or []) if i]
        self._probe = probe or self._udp_probe
        self._health = {"at": 0.0, "val": None}
        from .animations import Animator
        self.animator = Animator(self._frame)
        self.found: Dict[str, dict] = {}
        self._send = send or self._udp_send
        self._lock = threading.Lock()
        self._last_scan = 0.0

    @staticmethod
    def _udp_send(ip: str, obj: dict) -> None:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.sendto(json.dumps(obj).encode(), (ip, 4003))
        finally:
            s.close()

    @staticmethod
    def _udp_probe(ip: str) -> Optional[dict]:
        """Ask the light for its state. None = no answer (off the network, powered off, LAN control disabled)."""
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            s.bind(("", 4002))
            s.settimeout(1.5)
            s.sendto(json.dumps({"msg": {"cmd": "devStatus", "data": {}}}).encode(), (ip, 4003))
            data, _ = s.recvfrom(4096)
            return json.loads(data)["msg"]["data"]
        except (OSError, ValueError, KeyError):
            return None
        finally:
            s.close()

    def health(self, max_age: float = 10.0) -> dict:
        """{configured, reachable, devices:[{ip, sku, online, on, color, brightness}]}; cached so polling is cheap."""
        with self._lock:
            if self._health["val"] is not None and time.time() - self._health["at"] < max_age:
                return self._health["val"]
            devices = []
            for ip, info in self.discover().items():
                st = self._probe(ip)
                dev = {"ip": ip, "sku": info.get("sku"), "online": st is not None}
                if st:
                    c = st.get("color") or {}
                    dev.update(on=bool(st.get("onOff")), brightness=st.get("brightness"), color="#%02x%02x%02x" % (c.get("r", 0), c.get("g", 0), c.get("b", 0)))
                devices.append(dev)
            val = {"configured": len(devices), "reachable": sum(1 for d in devices if d["online"]), "devices": devices, "animation": self.animator.name}
            self._health = {"at": time.time(), "val": val}
            return val

    def discover(self, force: bool = False) -> Dict[str, dict]:
        if self.fixed:
            return {ip: {"ip": ip} for ip in self.fixed}
        if not force and time.time() - self._last_scan < 300 and self.found:
            return self.found
        found: Dict[str, dict] = {}
        for my_ip in local_ipv4s():
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
            try:
                s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
                s.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_IF, socket.inet_aton(my_ip))
                s.bind((my_ip, 4002))
                s.settimeout(1.0)
                for _ in range(2):
                    s.sendto(json.dumps({"msg": {"cmd": "scan", "data": {"account_topic": "reserve"}}}).encode(), ("239.255.255.250", 4001))
                    t = time.time()
                    while time.time() - t < 1.5:
                        try:
                            data, _ = s.recvfrom(4096)
                            d = json.loads(data)["msg"]["data"]
                            found[d["ip"]] = d
                        except (socket.timeout, KeyError, ValueError):
                            break
            except OSError:
                pass
            finally:
                s.close()
        with self._lock:
            self.found, self._last_scan = found, time.time()
        return found

    def _frame(self, r: int, g: int, b: int) -> None:
        """One animation frame: colour only, sent once (the next frame is a fraction of a second away)."""
        for ip in list(self.discover().keys()):
            try:
                self._send(ip, {"msg": {"cmd": "colorwc", "data": {"color": {"r": r, "g": g, "b": b}, "colorTemInKelvin": 0}}})
            except OSError as e:
                log.debug("govee %s: %s", ip, e)

    def animate(self, name: str, brightness: int = 80) -> int:
        """Start a named animation on every light (turns them on and sets brightness first)."""
        self.animator.stop()
        ips = list(self.discover().keys())
        for ip in ips:
            for c in payloads(None, brightness, True):
                try:
                    self._send(ip, c)
                except OSError:
                    pass
        self._health["at"] = 0.0
        self.animator.start(name)
        log.info("lights animation %s at %s%% on %d light(s)", name, brightness, len(ips))
        return len(ips)

    def apply(self, color: Optional[str], brightness: int = 80, on: bool = True) -> int:
        """Set every known light (stops any animation). Returns how many lights were addressed."""
        self.animator.stop()
        ips = list(self.discover().keys())
        self._health["at"] = 0.0          # state changed: next health check must really ask the light
        if not ips:
            self.discover(force=True)
            ips = list(self.found.keys())
        cmds = payloads(color, brightness, on)
        for ip in ips:
            for attempt in range(2):
                try:
                    for c in cmds:
                        self._send(ip, c)
                        time.sleep(0.05)
                except OSError as e:
                    log.warning("govee %s: %s", ip, e)
                time.sleep(0.15)
        log.info("lights -> %s %s%% on %d light(s)", color or "(unchanged)", brightness, len(ips))
        return len(ips)

    def summary(self) -> dict:
        d = self.discover()
        return {"count": len(d), "devices": [{"ip": ip, "sku": v.get("sku")} for ip, v in d.items()]}
