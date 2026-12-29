"""Durable local job journal (SQLite, WAL, synchronous=FULL).

The journal is the agent's memory of what it did to the PHYSICAL printer. It is written BEFORE any
printer bytes are sent, so after a crash or power loss the agent knows which jobs may have started.

states:  claimed -> sending -> sent          (normal)
                            -> uncertain      (crash, or partial write)
         claimed -> failed_pre                (known to fail before any byte was sent)
`acked` says whether the cloud has been told the outcome.
"""
from __future__ import annotations

import os
import sqlite3
import threading
import time
from dataclasses import dataclass
from typing import List, Optional


@dataclass
class Entry:
    job_id: str
    claim_token: str
    state: str
    outcome: Optional[str]
    error: Optional[str]
    acked: bool
    updated: float


class Journal:
    def __init__(self, path: str):
        if path != ":memory:":
            os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        self._db = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        self._lock = threading.Lock()
        self._db.execute("PRAGMA journal_mode=WAL")
        self._db.execute("PRAGMA synchronous=FULL")
        self._db.execute(
            """CREATE TABLE IF NOT EXISTS jobs (
                 job_id TEXT PRIMARY KEY, claim_token TEXT NOT NULL, state TEXT NOT NULL,
                 outcome TEXT, error TEXT, acked INTEGER NOT NULL DEFAULT 0,
                 created REAL NOT NULL, updated REAL NOT NULL)"""
        )

    def _row(self, r) -> Entry:
        return Entry(r[0], r[1], r[2], r[3], r[4], bool(r[5]), r[6])

    def get(self, job_id: str) -> Optional[Entry]:
        with self._lock:
            r = self._db.execute("SELECT job_id,claim_token,state,outcome,error,acked,updated FROM jobs WHERE job_id=?", (job_id,)).fetchone()
        return self._row(r) if r else None

    def upsert_claim(self, job_id: str, token: str) -> None:
        now = time.time()
        with self._lock:
            self._db.execute(
                """INSERT INTO jobs (job_id,claim_token,state,created,updated) VALUES (?,?,'claimed',?,?)
                   ON CONFLICT(job_id) DO UPDATE SET claim_token=excluded.claim_token, updated=excluded.updated""",
                (job_id, token, now, now),
            )

    def set_state(self, job_id: str, state: str, outcome: Optional[str] = None, error: Optional[str] = None, acked: Optional[bool] = None) -> None:
        with self._lock:
            sets, vals = ["state=?", "updated=?"], [state, time.time()]
            if outcome is not None:
                sets.append("outcome=?"); vals.append(outcome)
            if error is not None:
                sets.append("error=?"); vals.append(error[:500])
            if acked is not None:
                sets.append("acked=?"); vals.append(1 if acked else 0)
            self._db.execute(f"UPDATE jobs SET {', '.join(sets)} WHERE job_id=?", (*vals, job_id))

    def set_token(self, job_id: str, token: str) -> None:
        with self._lock:
            self._db.execute("UPDATE jobs SET claim_token=?, acked=0, updated=? WHERE job_id=?", (token, time.time(), job_id))

    def mark_acked(self, job_id: str) -> None:
        self.set_state(job_id, self.get(job_id).state, acked=True)  # type: ignore[union-attr]

    def pending_acks(self) -> List[Entry]:
        with self._lock:
            rows = self._db.execute(
                "SELECT job_id,claim_token,state,outcome,error,acked,updated FROM jobs WHERE acked=0 AND outcome IS NOT NULL ORDER BY updated"
            ).fetchall()
        return [self._row(r) for r in rows]

    def recover_after_restart(self) -> List[Entry]:
        """Anything left in 'sending' may or may not have printed: it becomes UNCERTAIN and is never auto-resent.
        'claimed' (nothing sent) is abandoned; the cloud lease will expire and re-queue it."""
        now = time.time()
        with self._lock:
            self._db.execute(
                "UPDATE jobs SET state='uncertain', outcome='uncertain', error='Agent restarted while sending', acked=0, updated=? WHERE state='sending'",
                (now,),
            )
            self._db.execute("UPDATE jobs SET state='abandoned', updated=? WHERE state='claimed'", (now,))
        return self.pending_acks()

    def count_pending(self) -> int:
        with self._lock:
            return self._db.execute("SELECT COUNT(*) FROM jobs WHERE acked=0 AND outcome IS NOT NULL").fetchone()[0]
