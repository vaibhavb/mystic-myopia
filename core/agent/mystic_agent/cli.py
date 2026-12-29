from __future__ import annotations

import argparse
import base64
import json
import logging
import signal
import sys
import threading

from . import __version__
from .adapters import make_adapter
from .agent import Agent
from .cloud import HttpCloud
from .config import Config
from .journal import Journal
from .render import render_receipt

SELFTEST_DOC = {
    "layoutVersion": 1,
    "profile": {"id": "selftest", "name": "selftest", "paperMm": 58, "dotsWidth": 384, "cols": 32, "imageMaxHeight": 420, "feedLines": 4, "cutSupported": False, "dotsPerMm": 8},
    "blocks": [
        {"t": "lines", "lines": ["MYSTIC MYOPIA"], "size": 2, "bold": True, "align": "center"},
        {"t": "lines", "lines": ["Printer self-test", "If you can read this, the", "Pi can talk to the printer."], "size": 1, "align": "center"},
        {"t": "box", "heightDots": 80, "label": "DRAW HERE"},
        {"t": "lines", "lines": ["ALL EXPERIENCES ARE FINAL."], "size": 1, "bold": True, "align": "center"},
        {"t": "feed", "lines": 4},
        {"t": "cut", "supported": True},
    ],
}


def _setup(verbose: bool):
    logging.basicConfig(level=logging.DEBUG if verbose else logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("urllib3").setLevel(logging.WARNING)


def cmd_run(cfg: Config, a) -> int:
    cfg.validate_cloud()
    agent = Agent(cfg, HttpCloud(cfg), make_adapter(cfg), Journal(cfg.journal_path))
    from . import push
    if cfg.govee_enabled:
        from .lights import Govee
        agent.lights = Govee([i.strip() for i in cfg.govee_ips.split(',') if i.strip()])
    push.start(agent, cfg.push_secret, cfg.push_port)
    stop = threading.Event()
    for s in (signal.SIGINT, signal.SIGTERM):
        signal.signal(s, lambda *_: stop.set())
    logging.getLogger("mystic").info("mystic-agent %s starting: adapter=%s base=%s", __version__, cfg.adapter, cfg.base_url)
    agent.run_forever(stop)
    return 0


def cmd_selftest(cfg: Config, a) -> int:
    ad = make_adapter(cfg)
    print("status:", ad.status())
    ad.send(render_receipt(SELFTEST_DOC, {}))
    print("sent a self-test receipt to the printer (no cloud involved).")
    return 0


def cmd_status(cfg: Config, a) -> int:
    ad = make_adapter(cfg)
    print(json.dumps({"adapter": ad.name, "printer": ad.status(), "journalPending": Journal(cfg.journal_path).count_pending()}, indent=2))
    return 0


def cmd_print_batch(cfg: Config, a) -> int:
    """Emergency fallback: print an exported session batch with NO cloud connection."""
    data = json.load(open(a.file))
    if data.get("format") != "mystic-batch-1":
        print("not a mystic batch file", file=sys.stderr)
        return 2
    assets = {x["versionId"]: (base64.b64decode(x["base64"]), x["mime"]) for x in data.get("assets", [])}
    ad = make_adapter(cfg)
    journal = Journal(cfg.journal_path)
    sid = data["session"]["id"]
    todo = [r for r in data["receipts"] if a.only is None or r["position"] in a.only]
    for r in todo:
        key = f"batch:{sid}:{r['receiptId']}"
        prior = journal.get(key)
        if prior and prior.state in ("sent", "sending", "uncertain") and not a.again:
            print(f"skip {r['position']:02d} {r['roleName']}: journal says {prior.state}. Use --again to print it anyway.")
            continue
        journal.upsert_claim(key, "local")
        payload = render_receipt(r["doc"], assets)
        journal.set_state(key, "sending")
        try:
            ad.send(payload)
        except Exception as ex:
            journal.set_state(key, "uncertain", outcome="uncertain", error=str(ex), acked=True)
            print(f"receipt {r['position']:02d} {r['roleName']}: FAILED ({ex}). Check the paper before retrying with --again.")
            return 1
        journal.set_state(key, "sent", outcome="sent", acked=True)
        print(f"printed {r['position']:02d} {r['roleName']}")
    return 0


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog="mystic-agent")
    p.add_argument("-v", "--verbose", action="store_true")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("run", help="poll the cloud and print (what systemd runs)")
    sub.add_parser("selftest", help="print a local test receipt; no cloud")
    sub.add_parser("status", help="show adapter status and journal backlog")
    pb = sub.add_parser("print-batch", help="print an exported session batch with no cloud (emergency fallback)")
    pb.add_argument("file")
    pb.add_argument("--only", type=lambda s: [int(x) for x in s.split(",")], default=None, help="comma list of receipt numbers")
    pb.add_argument("--again", action="store_true", help="print even if the journal says it was already printed")
    a = p.parse_args(argv)
    _setup(a.verbose)
    cfg = Config.from_env()
    return {"run": cmd_run, "selftest": cmd_selftest, "status": cmd_status, "print-batch": cmd_print_batch}[a.cmd](cfg, a)


if __name__ == "__main__":
    sys.exit(main())
