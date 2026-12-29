"""
Free Fire headshot aimbot - host side (color detection).

Captures a box around the crosshair, detects the enemy body,
and aims at the HEAD (top-center of the bounding box), then streams
relative moves to the ESP32 over serial. The board relays them as a
BLE HID mouse.

Detection is pluggable:
  - color (default, no deps beyond cv2)
  - YOLO  (set USE_YOLO=True, needs `pip install ultralytics`)
"""
from __future__ import annotations
import sys
import time

import numpy as np
import cv2
import mss

from common import (
    SerialLink, FocusGuard, make_listener,
    HOLD_KEY, TOGGLE_KEY, QUIT_KEY,
)

# ================== CONFIG ==================
PORT       = "COM5"          # Windows: COMx   Linux: /dev/ttyACM0
BAUD       = 115200
FOV        = 320             # capture box px, centered on screen
GAIN       = 1.0             # HID counts per screen px (tune to game sens)
SMOOTH     = 0.35            # aim lerp 0..1
MAX_STEP   = 80              # clamp per report (px)
MIN_AREA   = 40              # min contour area (noise filter)

AIM_HEAD   = True            # True = head, False = body center
HEAD_Y     = 0.15            # head point as fraction from top of box (0..1)

TRIGGERBOT = False
TRIGGER_TOL = 5              # px radius to auto-click

DRY_RUN       = False        # True = cuma print paket
REQUIRE_FOCUS = True         # True = hanya gerak saat window target fokus
WINDOW_TITLES = ["free fire", "gameloop", "bluestacks", "ldplayer", "memu"]

USE_YOLO   = False           # needs ultralytics
YOLO_MODEL = "ff.pt"         # trained weights
YOLO_CONF  = 0.45

# color range in HSV (default: bright/red-ish; TUNE per enemy skin)
HSV_LO = np.array([0, 120, 120])
HSV_HI = np.array([10, 255, 255])
# ============================================

_yolo = None


def _load_yolo():
    global _yolo
    if _yolo is None:
        from ultralytics import YOLO
        _yolo = YOLO(YOLO_MODEL)
    return _yolo


def _target_from_box(x: float, y: float, w: float, h: float) -> tuple[float, float]:
    cx = x + w / 2.0
    cy = (y + h * HEAD_Y) if AIM_HEAD else (y + h / 2.0)
    return cx, cy


def find_target(img: np.ndarray):
    """Return (head_x, head_y) in image coords, or None. Pluggable."""
    if USE_YOLO:
        res = _load_yolo()(img, conf=YOLO_CONF, verbose=False)[0]
        best, best_d = None, 1e18
        h2 = img.shape[0] / 2.0
        w2 = img.shape[1] / 2.0
        for b in res.boxes.xywh.cpu().numpy():
            cx, cy, bw, bh = b
            tx, ty = _target_from_box(cx - bw / 2, cy - bh / 2, bw, bh)
            d = (tx - w2) ** 2 + (ty - h2) ** 2
            if d < best_d:
                best_d, best = d, (tx, ty)
        return best, None

    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    mask = cv2.inRange(hsv, HSV_LO, HSV_HI)
    cnts, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    w2 = img.shape[1] / 2.0
    h2 = img.shape[0] / 2.0
    best, best_d = None, 1e18
    for c in cnts:
        if cv2.contourArea(c) < MIN_AREA:
            continue
        x, y, w, h = cv2.boundingRect(c)
        tx, ty = _target_from_box(x, y, w, h)
        d = (tx - w2) ** 2 + (ty - h2) ** 2
        if d < best_d:
            best_d, best = d, (tx, ty)
    return best, mask


def selftest() -> int:
    assert _target_from_box(10, 10, 100, 200) == (60.0, 40.0)
    # HEAD_Y override -> center
    global AIM_HEAD
    old = AIM_HEAD
    AIM_HEAD = False
    assert _target_from_box(10, 10, 100, 200) == (60.0, 110.0)
    AIM_HEAD = old
    print("aimbot_ff selftest ok")
    return 0


def main() -> int:
    link = SerialLink(PORT, BAUD, dry_run=DRY_RUN)
    focus = FocusGuard(WINDOW_TITLES) if REQUIRE_FOCUS else FocusGuard(None)

    sct = mss.mss()
    mon = sct.monitors[1]
    cx, cy = mon["width"] // 2, mon["height"] // 2
    box = {"left": cx - FOV // 2, "top": cy - FOV // 2, "width": FOV, "height": FOV}
    half = FOV / 2.0

    state = {"hold": False, "toggle": False, "quit": False}
    listener = make_listener(state, HOLD_KEY, TOGGLE_KEY, QUIT_KEY)
    print(f"FF aimbot up on {PORT}. hold '{HOLD_KEY}', toggle '{TOGGLE_KEY}', quit '{QUIT_KEY}'.")

    frames = 0
    t0 = time.perf_counter()
    try:
        while not state["quit"]:
            if not (state["hold"] or state["toggle"]):
                time.sleep(0.003)
                continue
            if not focus.active():
                time.sleep(0.01)
                continue

            img = np.asarray(sct.grab(box))[:, :, :3]
            target, mask = find_target(img)

            if target is None:
                continue

            tx, ty = target
            dx = (tx - half) * SMOOTH * GAIN
            dy = (ty - half) * SMOOTH * GAIN
            dx = max(-MAX_STEP, min(MAX_STEP, dx))
            dy = max(-MAX_STEP, min(MAX_STEP, dy))

            btn = 0
            if TRIGGERBOT and (tx - half) ** 2 + (ty - half) ** 2 < TRIGGER_TOL ** 2:
                btn = 0x01

            link.send(dx, dy, btn)
            frames += 1

            if frames % 250 == 0:
                dt = time.perf_counter() - t0
                print(f"{frames / dt:.0f} fps  dropped={link.dropped}", end="\r")
    except KeyboardInterrupt:
        pass
    finally:
        listener.stop()
        link.close()
        print()
    return 0


if __name__ == "__main__":
    sys.exit(selftest() if "--selftest" in sys.argv else main())
