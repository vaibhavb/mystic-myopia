"""Printer adapters. One method that matters: send(data) -> None.

Error contract (this is what keeps "never auto-resend" honest):
  * NotSentError   : failed BEFORE any byte reached the printer. Safe to retry automatically.
  * UncertainError : the write started and did not cleanly finish. Paper may or may not have printed.
status() returns {"state": ready|no_paper|offline|error|unknown, "detail": str}. Adapters that cannot
read the printer MUST return "unknown", never "ready".
"""
from __future__ import annotations

import os
import socket
import threading
from typing import Dict

from .config import Config


class NotSentError(Exception):
    pass


class UncertainError(Exception):
    pass


class Adapter:
    name = "base"

    def send(self, data: bytes) -> None:  # pragma: no cover - interface
        raise NotImplementedError

    def status(self) -> Dict[str, str]:
        return {"state": "unknown", "detail": "this adapter cannot read printer status"}

    def close(self) -> None:
        pass


class DummyAdapter(Adapter):
    """Appends bytes to a file. For development and CI: no hardware needed."""
    name = "dummy"

    def __init__(self, path: str):
        self.path = path

    def send(self, data: bytes) -> None:
        try:
            f = open(self.path, "ab")
        except OSError as e:
            raise NotSentError(str(e))
        try:
            f.write(data); f.flush(); os.fsync(f.fileno())
        except OSError as e:
            raise UncertainError(str(e))
        finally:
            f.close()

    def status(self):
        return {"state": "unknown", "detail": "dummy adapter (writes to a file)"}


class FileAdapter(Adapter):
    """Writes raw bytes to a device node such as /dev/usb/lp0 (the kernel usblp driver). Write-only."""
    name = "file"

    def __init__(self, path: str):
        self.path = path

    def send(self, data: bytes) -> None:
        try:
            fd = os.open(self.path, os.O_WRONLY)
        except OSError as e:
            raise NotSentError(f"cannot open {self.path}: {e}")
        try:
            view = memoryview(data)
            while view:
                n = os.write(fd, view)
                view = view[n:]
        except OSError as e:
            raise UncertainError(f"write to {self.path} failed part-way: {e}")
        finally:
            os.close(fd)

    def status(self):
        ok = os.path.exists(self.path)
        return {"state": "unknown" if ok else "offline", "detail": f"{self.path} present; raw device cannot report paper status" if ok else f"{self.path} not found: printer unplugged?"}


class NetworkAdapter(Adapter):
    """ESC/POS over TCP (port 9100). Only the Pi talks to a LAN printer; the cloud never does."""
    name = "network"

    def __init__(self, host: str, port: int):
        self.host, self.port = host, port

    def send(self, data: bytes) -> None:
        try:
            s = socket.create_connection((self.host, self.port), timeout=5)
        except OSError as e:
            raise NotSentError(f"cannot connect to {self.host}:{self.port}: {e}")
        try:
            s.settimeout(15)
            s.sendall(data)
        except OSError as e:
            raise UncertainError(f"network write failed part-way: {e}")
        finally:
            s.close()

    def status(self):
        try:
            s = socket.create_connection((self.host, self.port), timeout=3)
        except OSError as e:
            return {"state": "offline", "detail": str(e)}
        try:
            s.settimeout(1.5)
            s.sendall(b"\x10\x04\x04")  # DLE EOT 4: paper roll sensor status
            b = s.recv(1)
            return _decode_paper(b[0]) if b else {"state": "unknown", "detail": "no status reply"}
        except OSError:
            return {"state": "unknown", "detail": "printer did not answer status query"}
        finally:
            s.close()


def _decode_paper(b: int) -> Dict[str, str]:
    # DLE EOT 4: bits 5-6 set => paper end; bits 2-3 => near end
    if b & 0x60:
        return {"state": "no_paper", "detail": "paper end sensor"}
    if b & 0x0C:
        return {"state": "ready", "detail": "paper low"}
    return {"state": "ready", "detail": "paper ok"}


class UsbAdapter(Adapter):
    """Direct USB bulk transfer with pyusb. Configure vendor/product IDs (lsusb)."""
    name = "usb"

    def __init__(self, vendor: int, product: int, out_ep: int = 0, in_ep: int = 0):
        if not vendor or not product:
            raise SystemExit("USB adapter needs MYSTIC_USB_VENDOR_ID and MYSTIC_USB_PRODUCT_ID (see `lsusb`).")
        self.vendor, self.product, self.out_ep, self.in_ep = vendor, product, out_ep, in_ep
        self._lock = threading.Lock()

    def _open(self):
        import usb.core, usb.util  # lazy: pyusb optional for other adapters

        dev = usb.core.find(idVendor=self.vendor, idProduct=self.product)
        if dev is None:
            raise NotSentError(f"USB printer {self.vendor:04x}:{self.product:04x} not found (unplugged, off, or no permission: see udev rules)")
        try:
            if dev.is_kernel_driver_active(0):
                dev.detach_kernel_driver(0)
        except (NotImplementedError, usb.core.USBError):
            pass
        try:
            dev.set_configuration()
        except usb.core.USBError:
            pass
        cfg = dev.get_active_configuration()
        intf = cfg[(0, 0)]
        out = self.out_ep or usb.util.find_descriptor(intf, custom_match=lambda e: usb.util.endpoint_direction(e.bEndpointAddress) == usb.util.ENDPOINT_OUT).bEndpointAddress
        inn = self.in_ep or getattr(usb.util.find_descriptor(intf, custom_match=lambda e: usb.util.endpoint_direction(e.bEndpointAddress) == usb.util.ENDPOINT_IN), "bEndpointAddress", 0)
        return dev, out, inn

    def send(self, data: bytes) -> None:
        import usb.core

        with self._lock:
            try:
                dev, out, _ = self._open()
            except NotSentError:
                raise
            except Exception as e:  # opening failed: nothing was written
                raise NotSentError(f"could not open USB printer: {e}")
            try:
                CH = 16384
                for i in range(0, len(data), CH):
                    dev.write(out, data[i:i + CH], timeout=10000)
            except usb.core.USBError as e:
                raise UncertainError(f"USB write failed part-way: {e}")
            finally:
                try:
                    import usb.util
                    usb.util.dispose_resources(dev)
                except Exception:
                    pass

    def status(self):
        with self._lock:
            try:
                dev, out, inn = self._open()
            except NotSentError as e:
                return {"state": "offline", "detail": str(e)}
            except Exception as e:
                return {"state": "error", "detail": str(e)}
            try:
                if not inn:
                    return {"state": "unknown", "detail": "no IN endpoint to read status"}
                dev.write(out, b"\x10\x04\x04", timeout=2000)
                b = bytes(dev.read(inn, 1, timeout=1500))
                return _decode_paper(b[0]) if b else {"state": "unknown", "detail": "no status reply"}
            except Exception:
                return {"state": "unknown", "detail": "printer present but did not answer status query"}
            finally:
                try:
                    import usb.util
                    usb.util.dispose_resources(dev)
                except Exception:
                    pass


def make_adapter(cfg: Config) -> Adapter:
    if cfg.adapter == "usb":
        return UsbAdapter(cfg.usb_vendor_id, cfg.usb_product_id, cfg.usb_out_endpoint, cfg.usb_in_endpoint)
    if cfg.adapter == "file":
        return FileAdapter(cfg.device_path)
    if cfg.adapter == "network":
        if not cfg.net_host:
            raise SystemExit("MYSTIC_NET_HOST is required for the network adapter.")
        return NetworkAdapter(cfg.net_host, cfg.net_port)
    if cfg.adapter == "dummy":
        return DummyAdapter(cfg.dummy_output)
    raise SystemExit(f"Unknown MYSTIC_ADAPTER {cfg.adapter!r} (use usb, file, network or dummy)")
