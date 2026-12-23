#!/usr/bin/env python3
"""Edge cases for react-native-signpad on Android.  usage: android_edge.py SERIAL OUT_DIR"""
import json, re, sys, time
sys.argv = [sys.argv[0], sys.argv[1], "signpad", sys.argv[2], "none"]
from android_check import *  # starts the app on the signpad tab

r = {}


def note(key, fn):
    try:
        r[key] = fn()
    except Exception as e:
        r[key] = f"ERROR {type(e).__name__}: {e}"


def swipe_pad(kind="", rid="pad", vertical=False):
    p = find(rid=rid)
    x, y = (p[0] + p[2]) // 2, (p[1] + p[3]) // 2 - 40
    if vertical:
        sh(f"input {kind} swipe {x} {p[3]-200} {x} {p[1]+60} 250")
    else:
        sh(f"input {kind} swipe {p[0]+240} {y} {p[2]-100} {y+30} 200")  # clear of the rotated footer
    time.sleep(0.6)


def outer():
    return text_of("outer").get("outer")


open_test("Edge")
note("start", outer)


def parent():
    swipe_pad()
    swipe_pad(vertical=True)
    shot("edge-parent")
    return outer()


note("two_strokes_pressable_and_draggable_parent", parent)


def mode(name, *kinds):
    def go():
        tap(find(text=name))
        out = []
        for k in kinds:
            before = outer()
            swipe_pad(k)
            out.append({k or "finger": [before, outer()]})
        shot(f"edge-{name}")
        return out
    return go


note("disabled", mode("disabled", ""))
note("stylus_only", mode("stylus", "", "stylus"))
note("rotated", mode("rotated", ""))
note("small_after_big", mode("small", ""))


def overlay():
    tap(find(text="overlay"))
    a = outer()
    tap(find(text="Reset"))
    b = outer()
    swipe_pad()
    shot("edge-overlay")
    return {"before": a, "after_reset_button": b, "signing_under_overlay": outer()}


note("overlay_button", overlay)


def edges():
    tap(find(text="plain"))
    before = outer()
    p = find(rid="pad")
    y = (p[1] + p[3]) // 2 - 40
    sh(f"input swipe {p[0]+4} {y} {p[2]-200} {y} 200")
    time.sleep(.5)
    return [before, outer(), "app open" if alive() else "app closed"]


note("stroke_from_edge", edges)


def modal():
    tap(find(text="Modal"))
    time.sleep(1)
    swipe_pad(rid="modalpad")
    swipe_pad(rid="modalpad", vertical=True)
    out = text_of("modal")
    shot("edge-modal")
    tap(find(text="Close"))
    time.sleep(.8)
    return out


note("modal", modal)


def checks():
    tap(find(text="Run checks"))
    time.sleep(5)
    shot("edge-checks")
    fails = [n.get("text") for n in nodes() if (n.get("text") or "").startswith("FAIL")]
    return {**text_of("checks"), "fails": fails}


note("api_checks", checks)
r["crashes"] = [l[:200] for l in adb("logcat", "-d", "-b", "crash").splitlines()][:12]
print(json.dumps(r, indent=1))
