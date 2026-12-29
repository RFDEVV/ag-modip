"""
ESP32 hardware aimbot - host side (color detection).

Captures a box around the crosshair, detects the target by color,
and streams relative mouse moves to the ESP32 over serial.
The ESP32 acts as a USB HID (S3) or BLE HID (classic) mouse, so input
is hardware-level.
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
PORT        = "COM5"          # Windows: COMx   Linux: /dev/ttyACM0
BAUD        = 115200
FOV         = 240             # capture box size in px, centered on screen
GAIN        = 1.0             # HID counts per screen px  (tune to game sens)
SMOOTH      = 0.30            # aim lerp 0..1
MAX_STEP    = 60              # clamp per report (px)
MIN_AREA    = 10              # min contour area (noise filter)
HEAD_BIAS   = 0.30            # 0 = centroid, 1 = top of contour
TRIGGERBOT  = False
TRIGGER_TOL = 6               # px radius to auto-click

DRY_RUN       = False         # True = jangan kirim ke ESP32, cuma print
REQUIRE_FOCUS = True          # True = hanya bergerak saat window target fokus
WINDOW_TITLES = ["counter-strike", "valorant", "apex", "fortnite"]  # substring judul

# target color range in HSV (default: purple enemy outline)
HSV_LO = np.array([140, 110, 120])
HSV_HI = np.array([170, 255, 255])
# ============================================


def find_target(img: np.ndarray):
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    mask = cv2.inRange(hsv, HSV_LO, HSV_HI)
    cnts, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    half = img.shape[1] / 2.0
    best, best_d = None, 1e18
    for c in cnts:
        if cv2.contourArea(c) < MIN_AREA:
            continue
        M = cv2.moments(c)
        if M["m00"] <= 0:
            continue
        tx = M["m10"] / M["m00"]
        ty = M["m01"] / M["m00"]
        _, y, _, _ = cv2.boundingRect(c)
        ty = ty * (1.0 - HEAD_BIAS) + y * HEAD_BIAS
        d = (tx - half) ** 2 + (ty - half) ** 2
        if d < best_d:
            best_d, best = d, (tx, ty)
    return best, mask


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
    print(f"aimbot up on {PORT}. hold '{HOLD_KEY}', toggle '{TOGGLE_KEY}', quit '{QUIT_KEY}'.")
    if DRY_RUN:
        print("[dry-run] tidak ada paket yang dikirim ke ESP32")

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
                frames += 1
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
    sys.exit(main())
