import itertools
from mystic_agent.animations import ANIMATIONS, Animator, lerp
from mystic_agent.lights import Govee


def test_every_animation_yields_valid_keyframes_and_never_flashes_fast():
    for name, gen in ANIMATIONS.items():
        for r, g, b, hold, fade in itertools.islice(gen(), 60):
            assert all(0 <= v <= 255 for v in (r, g, b)), name
            assert hold + fade >= 0.5, f"{name} changes faster than ~2 Hz"     # photosensitivity guard


def test_lerp_endpoints_and_middle():
    assert lerp((0, 0, 0), (200, 100, 50), 0) == (0, 0, 0)
    assert lerp((0, 0, 0), (200, 100, 50), 1) == (200, 100, 50)
    assert lerp((0, 0, 0), (200, 100, 50), 0.5) == (100, 50, 25)


def test_animator_runs_frames_then_stops_on_request():
    frames = []
    a = Animator(lambda r, g, b: frames.append((r, g, b)), sleep=lambda s: __import__("time").sleep(0.002))
    a.start("rainbow")
    __import__("time").sleep(0.15)
    assert a.name == "rainbow" and len(frames) > 3
    a.stop(); n = len(frames); __import__("time").sleep(0.05)
    assert a.name is None and len(frames) == n


def test_static_scene_stops_animation_and_unknown_name_rejected():
    sent = []
    g = Govee(["10.0.0.5"], send=lambda ip, o: sent.append(o["msg"]["cmd"]), probe=lambda ip: None)
    g.animator._sleep = lambda s: __import__("time").sleep(0.002)
    g.animate("disco", 70); __import__("time").sleep(0.1)
    assert g.animator.name == "disco"
    g.apply("#ff0000", 60)
    assert g.animator.name is None
    try:
        g.animator.start("nope"); assert False
    except ValueError:
        pass
