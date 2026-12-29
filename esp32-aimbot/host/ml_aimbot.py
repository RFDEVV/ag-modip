"""
ML aimbot host - YOLO object detection + ESP32 HID mouse.

Mirip gasbarrg/ML-Hardware-Aimbot tapi output ke firmware kita
(binary packet 5-byte), bukan format "X:Y".

Alur:
  mss capture box di tengah layar -> YOLO inference -> pilih target
  paling dekat crosshair -> hitung delta -> serial ke ESP32 (BLE HID
  atau USB HID, tergantung board).

Training model: lihat train_yolo.md.
"""
from __future__ import annotations
import sys
import time

import numpy as np
import mss

from common import (
    SerialLink, FocusGuard, make_listener,
    HOLD_KEY, TOGGLE_KEY, QUIT_KEY,
)

# ================== CONFIG ==================
ESP_ENABLE          = True
FIRE_ENABLE         = False
AIM                 = "head"          # "head" | "center"
HEAD_Y              = 0.15            # titik kepala dari atas box (0..1)

DETECTION_RANGE     = 1080            # ukuran box capture px (persegi)
ACTIVATION_RANGE    = 300             # radius lock-on dari crosshair (px)
SENS                = 1.0             # skala mouse per piksel layar
SMOOTH              = 0.35            # lerp 0..1
MAX_STEP            = 80              # clamp per paket

CONFIDENCE_THRESHOLD = 0.45
NMS_THRESHOLD       = 0.70
MAX_DET             = 8

MODEL_PATH          = "best.pt"       # hasil training YOLOv8
DEVICE              = "cuda:0"        # "cpu" kalau gak ada GPU
IMG_SIZE            = 640
CLASSES             = None            # None = semua kelas, [0] = kelas pertama

PORT                = "COM5"
BAUD                = 115200

DRY_RUN             = False           # True = cuma print paket
REQUIRE_FOCUS       = True            # hanya gerak saat window target fokus
WINDOW_TITLES       = ["free fire", "gameloop", "bluestacks", "ldplayer", "memu",
                       "counter-strike", "valorant", "apex", "fortnite"]
SHOW                = False           # tampilkan window deteksi
# ============================================

_model = None


def load_model():
    global _model
    if _model is None:
        from ultralytics import YOLO
        _model = YOLO(MODEL_PATH)
    return _model


def target_point(box: tuple[float, float, float, float]) -> tuple[float, float]:
    """Titik aim dari bbox (x1,y1,x2,y2). Head = top-center, center = centroid."""
    x1, y1, x2, y2 = box
    cx = (x1 + x2) / 2.0
    if AIM == "center":
        return cx, (y1 + y2) / 2.0
    return cx, y1 + (y2 - y1) * HEAD_Y


def detect(img: np.ndarray):
    res = load_model()(
        img, conf=CONFIDENCE_THRESHOLD, iou=NMS_THRESHOLD,
        max_det=MAX_DET, imgsz=IMG_SIZE, device=DEVICE,
        classes=CLASSES, verbose=False,
    )[0]
    boxes = []
    if res.boxes is not None and len(res.boxes) > 0:
        xyxy = res.boxes.xyxy.cpu().numpy()
        cls = res.boxes.cls.cpu().numpy()
        conf = res.boxes.conf.cpu().numpy()
        for i in range(len(xyxy)):
            boxes.append((*xyxy[i], int(cls[i]), float(conf[i])))
    return boxes, res


def pick_target(boxes, w: int, h: int):
    cx, cy = w / 2.0, h / 2.0
    best, best_d = None, 1e18
    for x1, y1, x2, y2, cls, conf in boxes:
        tx, ty = target_point((x1, y1, x2, y2))
        d = (tx - cx) ** 2 + (ty - cy) ** 2
        if d > ACTIVATION_RANGE ** 2:
            continue
        if d < best_d:
            best_d, best = d, (tx, ty)
    return best


def selftest() -> int:
    assert target_point((10, 10, 100, 200)) == (55.0, 38.5)
    global AIM
    old = AIM
    AIM = "center"
    assert target_point((10, 10, 100, 200)) == (55.0, 105.0)
    AIM = old
    print("ml_aimbot selftest ok")
    return 0


def main() -> int:
    if not ESP_ENABLE:
        print("ESP_ENABLE=False; tidak ada output mouse. set True dulu.")
        return 0

    link = SerialLink(PORT, BAUD, dry_run=DRY_RUN)
    focus = FocusGuard(WINDOW_TITLES) if REQUIRE_FOCUS else FocusGuard(None)

    sct = mss.mss()
    mon = sct.monitors[1]
    cx, cy = mon["width"] // 2, mon["height"] // 2
    box = {
        "left": cx - DETECTION_RANGE // 2,
        "top":  cy - DETECTION_RANGE // 2,
        "width": DETECTION_RANGE,
        "height": DETECTION_RANGE,
    }
    half = DETECTION_RANGE / 2.0

    state = {"hold": False, "toggle": False, "quit": False}
    listener = make_listener(state, HOLD_KEY, TOGGLE_KEY, QUIT_KEY)
    print(f"ML aimbot up on {PORT}. hold '{HOLD_KEY}', toggle '{TOGGLE_KEY}', quit '{QUIT_KEY}'.")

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
            boxes, res = detect(img)
            tgt = pick_target(boxes, DETECTION_RANGE, DETECTION_RANGE)

            if SHOW:
                import cv2
                cv2.imshow("ml", res.plot())
                cv2.waitKey(1)

            if tgt is None:
                continue

            tx, ty = tgt
            dx = (tx - half) * SMOOTH * SENS
            dy = (ty - half) * SMOOTH * SENS
            dx = max(-MAX_STEP, min(MAX_STEP, dx))
            dy = max(-MAX_STEP, min(MAX_STEP, dy))

            btn = 0
            if FIRE_ENABLE and (tx - half) ** 2 + (ty - half) ** 2 < 36:
                btn = 0x01

            link.send(dx, dy, btn)
            frames += 1

            if frames % 250 == 0:
                dt = time.perf_counter() - t0
                print(f"{frames/dt:.0f} fps  dropped={link.dropped}", end="\r")
    except KeyboardInterrupt:
        pass
    finally:
        listener.stop()
        link.close()
        print()
    return 0


if __name__ == "__main__":
    sys.exit(selftest() if "--selftest" in sys.argv else main())
