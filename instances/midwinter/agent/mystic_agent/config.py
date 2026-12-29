from __future__ import annotations

import os
from dataclasses import dataclass


def _int(name: str, default: int) -> int:
    v = os.environ.get(name, "").strip()
    return int(v, 0) if v else default


def _float(name: str, default: float) -> float:
    v = os.environ.get(name, "").strip()
    return float(v) if v else default


@dataclass
class Config:
    base_url: str
    device_token: str
    poll_seconds: float = 2.0
    heartbeat_seconds: float = 15.0
    request_timeout: float = 10.0
    backoff_max_seconds: float = 15.0
    adapter: str = "dummy"            # usb | file | network | dummy
    usb_vendor_id: int = 0
    usb_product_id: int = 0
    usb_out_endpoint: int = 0         # 0 = auto-detect
    usb_in_endpoint: int = 0
    device_path: str = "/dev/usb/lp0"
    net_host: str = ""
    net_port: int = 9100
    dummy_output: str = "/tmp/mystic-dummy-printer.bin"
    journal_path: str = "/var/lib/mystic-agent/journal.sqlite3"
    cache_dir: str = "/var/lib/mystic-agent/assets"
    max_pending_acks_log: int = 50
    push_secret: str = ""
    push_port: int = 8099
    govee_enabled: bool = False
    govee_ips: str = ""
    projector_url: str = "http://127.0.0.1:8000"   # projmap on this Pi; empty disables the projector health check

    @staticmethod
    def from_env() -> "Config":
        base = os.environ.get("MYSTIC_BASE_URL", "").rstrip("/")
        return Config(
            base_url=base,
            device_token=os.environ.get("MYSTIC_DEVICE_TOKEN", ""),
            poll_seconds=_float("MYSTIC_POLL_SECONDS", 2.0),
            heartbeat_seconds=_float("MYSTIC_HEARTBEAT_SECONDS", 15.0),
            request_timeout=_float("MYSTIC_REQUEST_TIMEOUT", 10.0),
            backoff_max_seconds=_float("MYSTIC_BACKOFF_MAX_SECONDS", 15.0),
            adapter=os.environ.get("MYSTIC_ADAPTER", "dummy").lower(),
            usb_vendor_id=_int("MYSTIC_USB_VENDOR_ID", 0),
            usb_product_id=_int("MYSTIC_USB_PRODUCT_ID", 0),
            usb_out_endpoint=_int("MYSTIC_USB_OUT_ENDPOINT", 0),
            usb_in_endpoint=_int("MYSTIC_USB_IN_ENDPOINT", 0),
            device_path=os.environ.get("MYSTIC_DEVICE_PATH", "/dev/usb/lp0"),
            net_host=os.environ.get("MYSTIC_NET_HOST", ""),
            net_port=_int("MYSTIC_NET_PORT", 9100),
            dummy_output=os.environ.get("MYSTIC_DUMMY_OUTPUT", "/tmp/mystic-dummy-printer.bin"),
            journal_path=os.environ.get("MYSTIC_JOURNAL_PATH", "/var/lib/mystic-agent/journal.sqlite3"),
            cache_dir=os.environ.get("MYSTIC_CACHE_DIR", "/var/lib/mystic-agent/assets"),
            push_secret=os.environ.get("MYSTIC_PUSH_SECRET", ""),
            push_port=_int("MYSTIC_PUSH_PORT", 8099),
            govee_enabled=os.environ.get("MYSTIC_LIGHTS", "0") in ("1", "true", "yes"),
            govee_ips=os.environ.get("MYSTIC_GOVEE_IPS", ""),
            projector_url=os.environ.get("MYSTIC_PROJECTOR_URL", "http://127.0.0.1:8000").rstrip("/"),
        )

    def validate_cloud(self) -> None:
        if not self.base_url.startswith("https://") and not self.base_url.startswith("http://localhost") and not self.base_url.startswith("http://127."):
            raise SystemExit("MYSTIC_BASE_URL must be an https:// URL (http is only allowed for localhost testing).")
        if len(self.device_token) < 20:
            raise SystemExit("MYSTIC_DEVICE_TOKEN is missing. Run `make provision-prod` and put the token in the env file.")
