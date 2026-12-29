from mystic_agent.agent import Agent
from mystic_agent.cloud import CloudUnavailable
from mystic_agent.journal import Journal
from .conftest import job


def mk(env):
    cfg, cloud, adapter, journal = env
    return Agent(cfg, cloud, adapter, journal), cloud, adapter, journal


def test_normal_job_prints_once_and_acks(env):
    a, cloud, ad, _ = mk(env)
    cloud.queue.append(job())
    assert a.run_once() is True
    assert len(ad.sent) == 1 and cloud.results == [("job1", "tok1", "sent")]


def test_graphic_is_fetched_verified_and_cached(env):
    a, cloud, ad, _ = mk(env)
    cloud.queue += [job("j1", "t1", image=True), job("j2", "t2", image=True)]
    a.run_once(); a.run_once()
    assert len(ad.sent) == 2 and cloud.asset_fetches == 1   # second job used the cache


def test_lost_ack_after_send_does_not_reprint(env):
    a, cloud, ad, journal = mk(env)
    cloud.queue.append(job())
    orig = cloud.result
    cloud.result = lambda *x, **k: (_ for _ in ()).throw(CloudUnavailable("dropped"))   # ack lost
    a.run_once()
    assert len(ad.sent) == 1 and journal.count_pending() == 1
    # cloud returns; the next iteration flushes the ack BEFORE claiming, and prints nothing new
    cloud.result = orig
    assert a.run_once() is False
    assert cloud.results == [("job1", "tok1", "sent")] and len(ad.sent) == 1


def test_cloud_redelivers_finished_job_is_acked_from_journal(env):
    a, cloud, ad, _ = mk(env)
    cloud.queue.append(job())
    a.run_once()
    cloud.queue.append(job(token="tok2"))           # server re-queued it (e.g. lease expired) and re-claimed
    a.run_once()
    assert len(ad.sent) == 1                        # never printed twice
    assert cloud.results[-1] == ("job1", "tok2", "sent")


def test_crash_after_send_began_is_uncertain_and_never_resent(env):
    cfg, cloud, ad, journal = env
    journal.upsert_claim("job1", "tok1"); journal.set_state("job1", "sending")      # simulated crash mid-send
    a = Agent(cfg, cloud, ad, Journal(cfg.journal_path))                              # restart
    a.start()
    assert cloud.results == [("job1", "tok1", "uncertain")]
    cloud.queue.append(job(token="tok9"))                                              # cloud hands it out again
    a.run_once()
    assert ad.sent == []                                                               # still not reprinted
    assert cloud.results[-1] == ("job1", "tok9", "uncertain")


def test_startup_reconciles_before_claiming(env):
    cfg, cloud, ad, journal = env
    journal.upsert_claim("old", "tokold"); journal.set_state("old", "sent", outcome="sent", acked=False)
    cloud.queue.append(job("new", "toknew"))
    cloud.offline = True
    a = Agent(cfg, cloud, ad, journal)
    a.start()
    try:
        a.run_once(); assert False, "must not claim while acks are pending"
    except CloudUnavailable:
        pass
    assert ad.sent == []
    cloud.offline = False
    a.run_once()
    assert [r[0] for r in cloud.results] == ["old", "new"]


def test_failure_before_send_is_reported_safe_to_retry(env):
    a, cloud, ad, _ = mk(env)
    ad.mode = "not_sent"; cloud.queue.append(job())
    a.run_once()
    assert cloud.results == [("job1", "tok1", "failed_before_send")] and ad.sent == []


def test_partial_write_is_uncertain_not_retried(env):
    a, cloud, ad, _ = mk(env)
    ad.mode = "partial"; cloud.queue.append(job())
    a.run_once()
    assert cloud.results == [("job1", "tok1", "uncertain")]
    ad.mode = "ok"
    cloud.queue.append(job(token="tok2"))
    a.run_once()
    assert ad.sent == []     # the redelivered job is NOT printed automatically


def test_cloud_refusing_start_means_no_printing(env):
    a, cloud, ad, _ = mk(env)
    cloud.reject_started = True; cloud.queue.append(job())
    a.run_once()
    assert ad.sent == []


def test_started_unreachable_still_prints_downloaded_job(env):
    a, cloud, ad, journal = mk(env)
    cloud.queue.append(job())
    cloud.started = lambda *x: (_ for _ in ()).throw(CloudUnavailable("x"))
    a.run_once()
    assert len(ad.sent) == 1


def test_render_failure_is_failed_before_send(env):
    a, cloud, ad, _ = mk(env)
    j = job(); j["doc"]["blocks"].append({"t": "bogus"})
    cloud.queue.append(j)
    a.run_once()
    assert cloud.results[0][2] == "failed_before_send" and ad.sent == []


def test_push_server_auth_and_wake(env):
    import json, threading, urllib.request, urllib.error
    from mystic_agent import push
    a, cloud, ad, _ = mk(env)
    srv = push.make_server(a, "s3cret-s3cret", 0)
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    def req(method, path, tok=None):
        r = urllib.request.Request(f"http://127.0.0.1:{port}{path}", method=method, data=b"" if method == "POST" else None,
                                   headers={"Authorization": f"Bearer {tok}"} if tok else {})
        try:
            with urllib.request.urlopen(r, timeout=3) as x:
                return x.status, json.load(x)
        except urllib.error.HTTPError as e:
            return e.code, json.load(e)
    try:
        assert req("GET", "/health")[0] == 200
        assert req("POST", "/wake")[0] == 401 and not a.wake.is_set()          # no token: no wake
        assert req("POST", "/wake", "wrong")[0] == 401 and not a.wake.is_set()
        assert req("GET", "/status")[0] == 401
        assert req("POST", "/wake", "s3cret-s3cret")[0] == 200 and a.wake.is_set()
        code, st = req("GET", "/status", "s3cret-s3cret")
        assert code == 200 and st["printer"]["state"] == "ready"
        assert req("POST", "/print", "s3cret-s3cret")[0] == 404                # there is no print endpoint
    finally:
        srv.shutdown()
