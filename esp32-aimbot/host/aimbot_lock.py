"""
Free Fire headshot lock aimbot - hardware ESP32.

Lock ke kepala target terakhir. Walau mouse di gerakkan, aim tetap nempel
palak target sampai target mati/keluar layar. Baru reset lock setelah 1000 ms
tidak ketemu target.

Paket: [0xAA][dx int8][dy int8][btn u8][0x55], btn bit3 = tombol ke-4.
"""
from __future__ import annotations
import sys
import time

import cv2
import mss
import numpy as np

from common import (
    SerialLink, FocusGuard, make_listener,
    HOLD_KEY, TOGGLE_KEY, QUIT_KEY,
    clamp_i8, encode_move,
)

# ================== CONFIG ==================
PORT        = "COM5"
BAUD        = 115200
FOV         = 320             # capture box px, centered
GAIN        = 1.0
SMOOTH      = 0.35
MAX_STEP    = 80
MIN_AREA    = 40

AIM_HEAD    = True
HEAD_Y      = 0.15
LOCK_RADIUS = 60              # px scan sekitar lock terakhir
LOCK_LOSE_MS = 1000           # reset lock kalau hilang 1 detik

TRIGGERBOT  = False
TRIGGER_TOL = 5

DRY_RUN        = False
REQUIRE_FOCUS  = True
WINDOW_TITLES  = ["free fire", "gameloop", "bluestacks", "ldplayer", "memu"]

HSV_LO = np.array([0, 120, 120])
HSV_HI = np.array([10, 255, 255])
# ============================================


def head_point(x: float, y: float, w: float, h: float) -> tuple[float, float]:
    cx = x + w / 2.0
    cy = (y + h * HEAD_Y) if AIM_HEAD else (y + h / 2.0)
    return cx, cy


def find_target_full(img: np.ndarray):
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
        tx, ty = head_point(x, y, w, h)
        d = (tx - w2) ** 2 + (ty - h2) ** 2
        if d < best_d:
            best_d, best = d, (tx, ty)
    return best


def find_target_near(img: np.ndarray, cx: float, cy: float, radius: float):
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    mask = cv2.inRange(hsv, HSV_LO, HSV_HI)
    cnts, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    best, best_d = None, 1e18
    r2 = radius * radius
    for c in cnts:
        if cv2.contourArea(c) < MIN_AREA:
            continue
        x, y, w, h = cv2.boundingRect(c)
        tx, ty = head_point(x, y, w, h)
        d = (tx - cx) ** 2 + (ty - cy) ** 2
        if d > r2:
            continue
        if d < best_d:
            best_d, best = d, (tx, ty)
    return best


def selftest() -> int:
    assert head_point(10, 10, 100, 200) == (60.0, 40.0)
    global AIM_HEAD
    old = AIM_HEAD
    AIM_HEAD = False
    assert head_point(10, 10, 100, 200) == (60.0, 110.0)
    AIM_HEAD = old
    print("aimbot_lock selftest ok")
    return 0


def main() -> int:
    link = SerialLink(PORT, BAUD, dry_run=DRY_RUN)
    focus = FocusGuard(WINDOW_TITLES) if REQUIRE_FOCUS else FocusGuard(None)

    sct = mss.mss()
    mon = sct.monitors[1]
    cx_s, cy_s = mon["width"] // 2, mon["height"] // 2
    box = {"left": cx_s - FOV // 2, "top": cy_s - FOV // 2,
           "width": FOV, "height": FOV}
    half = FOV / 2.0

    state = {"hold": False, "toggle": False, "quit": False}
    listener = make_listener(state, HOLD_KEY, TOGGLE_KEY, QUIT_KEY)

    lock_xy = None
    lock_lost_t = None

    print(f"lock aimbot up on {PORT}. hold '{HOLD_KEY}', toggle '{TOGGLE_KEY}', quit '{QUIT_KEY}'.")
    if DRY_RUN:
        print("[dry-run] tidak ada paket yang dikirim ke ESP32")

    frames = 0
    t0 = time.perf_counter()
    try:
        while not state["quit"]:
            active = state["hold"] or state["toggle"]
            if not active:
                time.sleep(0.003)
                continue
            if not focus.active():
                time.sleep(0.01)
                continue

            now = time.monotonic()
            img = np.asarray(sct.grab(box))[:, :, :3]

            if lock_xy is not None:
                tgt = find_target_near(img, lock_xy[0], lock_xy[1], LOCK_RADIUS)
                if tgt is not None:
                    lock_xy = tgt
                    lock_lost_t = None
                else:
                    if lock_lost_t is None:
                        lock_lost_t = now
                    elif (now - lock_lost_t) * 1000.0 >= LOCK_LOSE_MS:
                        lock_xy = None
                        lock_lost_t = None
            else:
                tgt = find_target_full(img)
                if tgt is not None:
                    lock_xy = tgt

            if lock_xy is not None:
                tx, ty = lock_xy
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
                    print(f"{frames/dt:.0f} fps  dropped={link.dropped}", end="\r")
            else:
                time.sleep(0.003)

    except KeyboardInterrupt:
        pass
    finally:
        listener.stop()
        link.close()
        print()
    return 0


if __name__ == "__main__":
    sys.exit(selftest() if "--selftest" in sys.argv else main())
