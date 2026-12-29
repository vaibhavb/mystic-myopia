"""The print loop. The rules this file enforces:

1. Journal BEFORE bytes: the job is marked 'sending' on disk before the first byte goes to the printer.
2. Never resend after a send began: crash/partial write => 'uncertain', reported to the cloud, left for the host.
3. A lost acknowledgement never causes a reprint: the outcome stays in the journal and is re-sent until accepted.
4. A job the cloud hands out again that the journal already finished is acknowledged from the journal, not printed.
5. Before claiming new work the agent must have flushed every pending acknowledgement.
"""
from __future__ import annotations

import hashlib
import logging
import os
import random
import threading
import time
from typing import Callable, Dict, Optional

from . import __version__
from .adapters import Adapter, NotSentError
from .cloud import CloudRejected, CloudUnavailable
from .config import Config
from .journal import Journal
from .render import render_receipt

log = logging.getLogger("mystic")


class Agent:
    def __init__(self, cfg: Config, cloud, adapter: Adapter, journal: Journal):
        self.cfg, self.cloud, self.adapter, self.journal = cfg, cloud, adapter, journal
        self.print_lock = threading.Lock()   # one worker per physical printer: never interleave
        self.last_status: Dict[str, str] = {"state": "unknown", "detail": "not checked yet"}
        self.printing = False
        self.lights = None                   # set by cli when Govee control is enabled
        self.wake = threading.Event()        # set by the push server: poll right now

    # ---- acknowledgements -------------------------------------------------
    def flush_acks(self) -> bool:
        """Report every unreported outcome. Returns False if the cloud could not be reached."""
        for e in self.journal.pending_acks():
            try:
                self.cloud.result(e.job_id, e.claim_token, e.outcome, e.error)
                self.journal.mark_acked(e.job_id)
                log.info("acknowledged %s as %s", e.job_id[:8], e.outcome)
            except CloudRejected as ex:
                # The server moved on (e.g. re-claimed under a new token). Retrying the same ack cannot succeed.
                log.warning("cloud rejected ack for %s: %s (dropping this ack)", e.job_id[:8], ex)
                self.journal.mark_acked(e.job_id)
            except CloudUnavailable as ex:
                log.warning("cannot reach cloud to acknowledge %s (%s); will retry, will NOT reprint", e.job_id[:8], ex)
                return False
        return True

    # ---- startup ----------------------------------------------------------
    def start(self) -> None:
        pending = self.journal.recover_after_restart()
        if pending:
            log.warning("recovered %d unacknowledged job(s) from the journal; reconciling before claiming anything", len(pending))
        self.flush_acks()

    # ---- assets -------------------------------------------------------------
    def _assets(self, job: dict) -> Dict[str, tuple]:
        out = {}
        os.makedirs(self.cfg.cache_dir, exist_ok=True)
        for a in job.get("assets", []):
            path = os.path.join(self.cfg.cache_dir, a["sha256"])
            if os.path.exists(path):
                data = open(path, "rb").read()
            else:
                data = self.cloud.fetch_asset(a["url"])
                if hashlib.sha256(data).hexdigest() != a["sha256"]:
                    raise ValueError(f"asset {a['versionId']} failed its checksum")
                tmp = path + ".part"
                with open(tmp, "wb") as f:
                    f.write(data)
                os.replace(tmp, path)
            out[a["versionId"]] = (data, a["mime"])
        return out

    # ---- one job -----------------------------------------------------------
    def process(self, job: dict) -> None:
        jid, token = job["id"], job["claimToken"]
        prior = self.journal.get(jid)
        if prior and prior.state == "sent":
            log.warning("job %s was already printed (journal says sent): acknowledging, NOT reprinting", jid[:8])
            self.journal.set_token(jid, token)
            self.flush_acks()
            return
        if prior and prior.state in ("sending", "uncertain"):
            log.warning("job %s may have partly printed before: reporting UNCERTAIN, NOT reprinting", jid[:8])
            self.journal.set_token(jid, token)
            self.journal.set_state(jid, "uncertain", outcome="uncertain", error="Redelivered after an interrupted send", acked=False)
            self.flush_acks()
            return

        self.journal.upsert_claim(jid, token)
        try:
            data = render_receipt(job["doc"], self._assets(job))
        except CloudUnavailable as ex:
            self.journal.set_state(jid, "failed_pre", outcome="failed_before_send", error=f"could not fetch graphic: {ex}", acked=False)
            self.flush_acks()
            return
        except Exception as ex:  # rendering failed: nothing was sent
            log.exception("render failed for %s", jid[:8])
            self.journal.set_state(jid, "failed_pre", outcome="failed_before_send", error=f"render failed: {ex}", acked=False)
            self.flush_acks()
            return

        with self.print_lock:
            self.printing = True
            try:
                # (1) journal first, durably, THEN tell the cloud, THEN touch the printer.
                self.journal.set_state(jid, "sending")
                try:
                    self.cloud.started(jid, token)
                except CloudRejected as ex:
                    log.warning("cloud refused to start %s (%s); not printing", jid[:8], ex)
                    self.journal.set_state(jid, "abandoned")
                    return
                except CloudUnavailable:
                    log.warning("cloud unreachable for 'started' on %s; printing anyway (bytes already downloaded)", jid[:8])
                stop = threading.Event()
                threading.Thread(target=self._renew_loop, args=(jid, token, stop), daemon=True).start()
                try:
                    self.adapter.send(data)
                except NotSentError as ex:
                    self.journal.set_state(jid, "failed_pre", outcome="failed_before_send", error=str(ex), acked=False)
                except Exception as ex:  # UncertainError or anything unexpected after bytes may have flowed
                    log.error("send for %s ended uncertainly: %s", jid[:8], ex)
                    self.journal.set_state(jid, "uncertain", outcome="uncertain", error=str(ex), acked=False)
                else:
                    self.journal.set_state(jid, "sent", outcome="sent", acked=False)
                    log.info("sent job %s (%d bytes)", jid[:8], len(data))
                finally:
                    stop.set()
            finally:
                self.printing = False
        self.flush_acks()

    def _renew_loop(self, jid: str, token: str, stop: threading.Event) -> None:
        while not stop.wait(15):
            try:
                self.cloud.renew(jid, token)
            except Exception:
                pass

    # ---- loop ----------------------------------------------------------------
    def run_once(self) -> bool:
        if not self.flush_acks():
            raise CloudUnavailable("acknowledgements pending")
        job = self.cloud.claim()
        if not job:
            return False
        self.process(job)
        return True

    def heartbeat_payload(self) -> dict:
        if self.printing:
            status = {"state": self.last_status.get("state", "unknown"), "detail": "printing"}
        else:
            try:
                self.last_status = self.adapter.status()
            except Exception as ex:
                self.last_status = {"state": "unknown", "detail": f"status check failed: {ex}"}
            status = self.last_status
        payload = {"agentVersion": __version__, "adapter": self.adapter.name, "printer": status, "journalPending": self.journal.count_pending()}
        from . import projector
        payload["projector"] = projector.health(self.cfg.projector_url)
        if self.lights:   # optional Govee lights, off unless MYSTIC_LIGHTS=1
            try:
                payload["lights"] = self.lights.health()
            except Exception as ex:   # lights must never break the heartbeat
                payload["lights"] = {"configured": 0, "reachable": 0, "devices": [], "error": str(ex)[:100]}
        return payload

    def heartbeat_loop(self, stop: threading.Event) -> None:
        while not stop.is_set():
            try:
                self.cloud.heartbeat(self.heartbeat_payload())
            except (CloudUnavailable, CloudRejected) as ex:
                log.warning("heartbeat failed: %s", ex)
            stop.wait(self.cfg.heartbeat_seconds)

    def run_forever(self, stop: Optional[threading.Event] = None, sleep: Callable[[float], None] = time.sleep) -> None:
        stop = stop or threading.Event()
        threading.Thread(target=self.heartbeat_loop, args=(stop,), daemon=True).start()
        self.start()
        delay = 0.0
        while not stop.is_set():
            try:
                worked = self.run_once()
                delay = 0.0
                if not worked:
                    self.wake.wait(self.cfg.poll_seconds)   # a push ping cuts this short
                    self.wake.clear()
            except CloudUnavailable as ex:
                # exponential backoff with jitter; resumes by itself when connectivity returns
                delay = min(self.cfg.backoff_max_seconds, max(self.cfg.poll_seconds, delay * 2 or self.cfg.poll_seconds))
                wait = delay * random.uniform(0.7, 1.3)
                log.warning("cloud unreachable (%s); retrying in %.1fs", ex, wait)
                sleep(wait)
            except CloudRejected as ex:
                log.error("cloud rejected the agent: %s. Check the device token. Retrying in 30s.", ex)
                sleep(30)
            except Exception:
                log.exception("unexpected error in loop; continuing")
                sleep(self.cfg.poll_seconds)
