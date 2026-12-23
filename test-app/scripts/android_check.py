#!/usr/bin/env python3
"""Runs the Signature Lab checks on one Android device or emulator.

usage: android_check.py SERIAL {canvas|ink|signpad} OUT_DIR [draw|scroll|keyboard|memory ...]

Do not touch the device while this runs: extra strokes change the results.
"""
import json, os, re, subprocess, sys, time
import xml.etree.ElementTree as ET

SERIAL, LIB, OUT = sys.argv[1:4]
ONLY = sys.argv[4:] or ["draw", "scroll", "keyboard", "memory"]
APP = "com.nativesignature.lab"
ADB = os.path.expanduser("~/Library/Android/sdk/platform-tools/adb")
os.makedirs(OUT, exist_ok=True)
report = {"library": LIB}


def adb(*args, binary=False):
    r = subprocess.run([ADB, "-s", SERIAL, *args], capture_output=True, timeout=40)
    return r.stdout if binary else r.stdout.decode(errors="replace")


def sh(cmd):
    return adb("shell", cmd)


def nodes():
    for _ in range(4):
        xml = adb("exec-out", "uiautomator dump /dev/tty")
        start, end = xml.find("<?xml"), xml.rfind("</hierarchy>")
        if start >= 0 and end > 0:
            return list(ET.fromstring(xml[start:end + 12]).iter("node"))
        time.sleep(0.5)
    raise RuntimeError("could not read the screen")


def box(n):
    return [int(v) for v in re.findall(r"-?\d+", n.get("bounds"))]


def find(text=None, rid=None):
    for n in nodes():
        if text and text in (n.get("text"), n.get("content-desc")):
            return box(n)
        if rid and n.get("resource-id", "").endswith(rid):
            return box(n)
    raise RuntimeError(f"not on screen: {text or rid}")


def tap(b):
    sh(f"input tap {(b[0]+b[2])//2} {(b[1]+b[3])//2}")
    time.sleep(0.35)


def text_of(*rids):
    out = {}
    for n in nodes():
        for r in rids:
            if n.get("resource-id", "").endswith(r):
                out[r] = n.get("text")
    return out


def shot(name):
    with open(f"{OUT}/{LIB}-{name}.png", "wb") as f:
        f.write(adb("exec-out", "screencap", "-p", binary=True))


def open_test(name):
    tap(find(text=name))
    time.sleep(1.5)


def alive():
    return sh(f"pidof {APP}").strip()


def memory():
    """App memory plus the separate process Android uses for web content."""
    app = re.search(r"TOTAL PSS:\s+(\d+)", sh(f"dumpsys meminfo {APP}"))
    web = 0
    for line in sh("ps -A -o PID,NAME").splitlines():
        if "webview" in line and "sandboxed" in line:
            m = re.search(r"TOTAL PSS:\s+(\d+)", sh(f"dumpsys meminfo {line.split()[0]}"))
            web += int(m.group(1)) if m else 0
    return {"app_mb": round(int(app.group(1)) / 1024) if app else None, "web_mb": round(web / 1024)}


def step(name, fn):
    try:
        report[name] = fn()
    except Exception as e:
        report[name] = f"ERROR {type(e).__name__}: {e}"


def drawn_columns(area):
    """First and last screen column inside `area` that has ink on it."""
    x1, y1, x2, y2 = area[0] + 12, area[1] + 12, area[2] - 12, area[3] - 12
    w, h = x2 - x1, y2 - y1
    raw = subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-i", "-", "-vf", f"crop={w}:{h}:{x1}:{y1}", "-f", "rawvideo", "-pix_fmt", "gray", "-"],
        input=adb("exec-out", "screencap", "-p", binary=True), capture_output=True).stdout
    cols = [x for x in range(w) if min(raw[x::w]) < 128]
    return (x1 + cols[0], x1 + cols[-1]) if cols else None


def coverage(pad, x1, x2):
    cols = drawn_columns(pad)
    return f"{round(100 * (cols[1] - cols[0]) / (x2 - x1))}%" if cols else "nothing drawn"


def fast_strokes():
    pad, measure, clear = find(rid="pad"), find(text="Measure"), find(text="Clear")
    y, x1, x2 = (pad[1] + pad[3]) // 2, pad[0] + 80, pad[2] - 80
    rows = []
    for ms in (20, 40, 80, 300):
        tap(clear)
        for i in range(3):
            dy = (i - 1) * 90
            sh(f"input swipe {x1} {y+dy} {x2} {y-dy} {ms}")
        time.sleep(0.4)
        tap(measure)
        rows.append({"swipe_ms": ms, "drawn": coverage(pad, x1, x2), **text_of("result", "events")})
        shot(f"stroke-{ms}ms")
    return rows


def export():
    tap(find(text="Export"))
    time.sleep(1)
    shot("export")
    return text_of("result")


def rotation():
    tap(find(text="Measure"))
    seen = {"before": text_of("result")}
    auto, user = (sh(f"settings get system {k}").strip() for k in ("accelerometer_rotation", "user_rotation"))
    try:
        sh("settings put system accelerometer_rotation 0")
        for label, value in (("landscape", 1), ("back", 0)):
            sh(f"settings put system user_rotation {value}")
            time.sleep(2.5)
            shot(f"rotate-{label}")
            if label == "back":
                tap(find(text="Measure"))
                seen[label] = text_of("result")
    finally:
        sh(f"settings put system user_rotation {user if user.isdigit() else 0}")
        sh(f"settings put system accelerometer_rotation {auto if auto.isdigit() else 1}")
    return seen


def sign_down_page():
    """A downward-to-upward stroke, the direction that also scrolls the page."""
    pad = find(rid="pad")
    x = (pad[0] + pad[2]) // 2
    sh(f"input swipe {x} {pad[3]-40} {x} {pad[1]+40} 250")
    time.sleep(0.8)
    tap(find(text="Measure first"))
    return {"stroke_px": pad[3] - pad[1] - 80, **text_of("offset", "first")}


def scrolling():
    pid = alive()
    out = {"plain": sign_down_page()}
    shot("scroll-plain")
    open_test("Keyboard")
    open_test("Scroll")
    tap(find(text="Lock page"))
    out["page_locked_while_signing"] = sign_down_page()
    shot("scroll-locked")
    for i in range(12):
        a, b = (1900, 700) if i % 4 < 2 else (700, 1900)
        sh(f"input swipe 30 {a} 30 {b} 120")
    time.sleep(1)
    out["survived_flinging"] = alive() == pid
    return out


def keyboard():
    pad = find(rid="pad")
    y = (pad[1] + pad[3]) // 2
    sh(f"input swipe {pad[0]+80} {y} {pad[2]-80} {y-60} 200")
    shot("keyboard-before")
    tap(find(rid="name"))
    time.sleep(1.5)
    shot("keyboard-open")
    sh("input keyevent 111")
    time.sleep(1)
    shot("keyboard-closed")
    return "see screenshots"


def repeated_opening():
    time.sleep(1)
    before = memory()
    tap(find(text="Open and close 20 times"))
    time.sleep(25)
    return {"before": before, "after": memory(), **text_of("memory"), "alive": bool(alive())}


sh(f"am force-stop {APP}")
adb("logcat", "-c")
sh(f"monkey -p {APP} -c android.intent.category.LAUNCHER 1")
time.sleep(4)
tap(find(text=LIB if LIB == "signpad" else f"signature-{LIB}"))
time.sleep(2)
if "draw" in ONLY:
    step("fast_strokes", fast_strokes)
    step("export", export)
    step("rotation", rotation)
for tab, fn in (("Scroll", scrolling), ("Keyboard", keyboard), ("Memory", repeated_opening)):
    if tab.lower() in ONLY:
        open_test(tab)
        step(tab.lower(), fn)
report["crashes"] = [l[:200] for l in adb("logcat", "-d", "-b", "crash").splitlines() if APP in l][:5]
json.dump(report, open(f"{OUT}/{LIB}.json", "w"), indent=2)
print(json.dumps(report, indent=1))
