#!/usr/bin/env python3
"""Signs inside sheets, drawers, back-swipe screens and gesture-handler parents.

usage: android_gestures.py SERIAL {canvas|ink|signpad} OUT_DIR [sheet|sheetscroll|drawer|back|pan ...]
Each parent is first dragged outside the pad, to prove the test can see it move.
"""
import json, sys, time
WANTED = sys.argv[4:]
sys.argv = [*sys.argv[:4], "none"]
from android_check import *

r = {}


def log():
    return text_of("log").get("log")


def drag(b, dx, dy, ms=250):
    x, y = (b[0] + b[2]) // 2, (b[1] + b[3]) // 2
    sh(f"input swipe {x - dx} {y - dy} {x + dx} {y + dy} {ms}")
    time.sleep(1)


def open_parent(name):
    tap(find(text=name))
    time.sleep(1)
    if name == "back":
        tap(find(text="Open signing"))
        time.sleep(1.2)
    tap(find(text="reset"))


# how to move each parent on purpose
MOVES = {"sheet": (0, 300), "sheetscroll": (0, -300), "drawer": (300, 0), "back": None, "pan": (300, 0)}
open_test("Gestures")
for name, move in MOVES.items():
    if WANTED and name not in WANTED:
        continue
    try:
        open_parent(name)
        pad = find(rid="pad")
        for dx, dy in ((0, 200), (0, -200), (300, 0), (-300, 0)):
            drag(pad, dx, dy)
        signing = log()
        shot(f"gestures-{name}")
        # a stroke from the pad's edge, inside the strip where Android's back swipe starts
        y = (pad[1] + pad[3]) // 2
        sh(f"input swipe {pad[0]+4} {y} 700 {y} 200")
        time.sleep(1)
        edge = log()
        out = {"signing": signing, "from_pad_edge": edge}
        if move:
            tap(find(text="reset"))
            h = find(text="drag here")  # start on the handle, not around it
            x, y = (h[0] + h[2]) // 2 - move[0], (h[1] + h[3]) // 2
            sh(f"input swipe {x} {y} {x + 2 * move[0]} {y + 2 * move[1]} 250")
            time.sleep(1)
            out["dragging_outside_pad"] = log()
        r[name] = out
    except Exception as e:
        r[name] = f"ERROR {type(e).__name__}: {e}"
r["crashes"] = [l[:200] for l in adb("logcat", "-d", "-b", "crash").splitlines()][:12]
print(json.dumps(r, indent=1))
