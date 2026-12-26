# ============================================================
#  HEADHUNTER FF  —  Auto Headshot Assistant (Free Fire Emulator)
#  Cara kerja: screen capture -> deteksi health bar musuh (merah)
#  -> auto-aim ke kepala -> auto-fire saat crosshair sudah pas.
#  Tidak menyentuh proses game sama sekali (pure computer vision).
#
#  Requirement: pip install mss opencv-python numpy pydirectinput pynput pillow
#  Build EXE  : pyinstaller --onefile --noconsole --icon=icon.ico headhunter.pyw
# ============================================================

import json
import os
import threading
import time
import tkinter as tk
from tkinter import ttk

import cv2
import mss
import numpy as np
import pydirectinput
from pynput import keyboard

APP_NAME = "HeadHunter FF"
CONFIG_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "config.json")
ICON_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "icon.ico")

DEFAULTS = {
    "fov": 150,            # radius deteksi dari crosshair (px)
    "smoothing": 3.5,      # kecepatan aim (makin besar makin halus)
    "head_offset": 35,     # jarak kepala di atas health bar (px)
    "sensitivity": 120,    # intensitas deteksi warna merah (makin kecil makin sensitif)
    "auto_fire": True,     # tembak otomatis saat crosshair pas
    "fire_threshold": 12,  # jarak crosshair ke kepala dianggap "pas" (px)
    "fire_delay": 180,     # jeda antar tembakan (ms)
    "hold_shift": True,    # tahan Shift = aktif, lepas = berhenti
    "debug_preview": True, # tampilkan jendela deteksi
    "hotkey": "f8",        # tombol on/off
}

# ---------- state bersama antara GUI dan engine ----------
lock = threading.Lock()
settings = dict(DEFAULTS)
engine_on = False          # master switch (tombol ON/OFF di GUI / hotkey)
holding = False            # shift sedang ditahan
stats = {"fps": 0, "targets": 0, "locked": False}


def load_config():
    global settings
    if os.path.exists(CONFIG_PATH):
        try:
            with open(CONFIG_PATH, "r") as f:
                saved = json.load(f)
            settings.update({k: saved.get(k, v) for k, v in DEFAULTS.items()})
        except Exception:
            pass


def save_config():
    with lock:
        with open(CONFIG_PATH, "w") as f:
            json.dump(settings, f, indent=2)


# ============================================================
#  ENGINE  (thread terpisah — capture, deteksi, aim, fire)
# ============================================================
def find_targets(frame, hsv, sens):
    """Deteksi health bar musuh merah, return list kepala + box."""
    s = max(40, int(sens))
    lower1 = np.array([0, s, 100]);  upper1 = np.array([8, 255, 255])
    lower2 = np.array([172, s, 100]); upper2 = np.array([180, 255, 255])
    mask = cv2.inRange(hsv, lower1, upper1) | cv2.inRange(hsv, lower2, upper2)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    targets = []
    h_f, w_f = frame.shape[:2]
    cx, cy = w_f // 2, h_f // 2
    with lock:
        offset = -int(settings["head_offset"])
        fov = int(settings["fov"])
    for c in contours:
        x, y, w, h = cv2.boundingRect(c)
        # filter bentuk: health bar = lebar, tipis
        if 25 < w < 120 and 3 < h < 20 and w > h * 2:
            hx, hy = x + w // 2, y + offset
            dist = ((hx - cx) ** 2 + (hy - cy) ** 2) ** 0.5
            if dist < fov:
                targets.append((hx, hy, dist, (x, y, w, h)))
    targets.sort(key=lambda t: t[2])
    return targets


def engine_loop():
    global engine_on, holding
    pydirectinput.PAUSE = 0
    last_fire = 0.0
    frame_t = 0.0
    fps = 0
    with mss.mss() as sct:
        mon = sct.monitors[1]
        cx, cy = mon["width"] // 2, mon["height"] // 2
        cv2.namedWindow("HeadHunter — Detection", cv2.WINDOW_NORMAL)
        cv2.resizeWindow("HeadHunter — Detection", 640, 360)
        while True:
            if not engine_on:
                cv2.destroyAllWindows()
                time.sleep(0.1)
                with mss.mss() as s2:
                    mon = s2.monitors[1]
                cx, cy = mon["width"] // 2, mon["height"] // 2
                continue

            t0 = time.perf_counter()
            with lock:
                smooth = max(1.0, float(settings["smoothing"]))
                sens = int(settings["sensitivity"])
                fire_on = bool(settings["auto_fire"])
                f_thresh = int(settings["fire_threshold"])
                f_delay = float(settings["fire_delay"]) / 1000.0
                hold_mode = bool(settings["hold_shift"])
                debug = bool(settings["debug_preview"])
            active = (not hold_mode) or holding

            img = np.array(sct.grab(mon))
            frame = cv2.cvtColor(img, cv2.COLOR_BGRA2BGR)
            hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
            targets = find_targets(frame, hsv, sens)

            locked = False
            if targets and active:
                tx, ty, dist, box = targets[0]
                dx, dy = tx - cx, ty - cy
                if abs(dx) > 1 or abs(dy) > 1:
                    pydirectinput.moveRel(int(dx / smooth), int(dy / smooth), relative=False)
                # auto-fire: crosshair sudah dekat kepala -> klik
                if fire_on and dist <= f_thresh and (time.perf_counter() - last_fire) >= f_delay:
                    pydirectinput.click(button="left")
                    last_fire = time.perf_counter()
                locked = dist <= f_thresh

            with lock:
                stats["targets"] = len(targets)
                stats["locked"] = locked
                stats["fps"] = fps

            if debug:
                dbg = frame.copy()
                for hx, hy, d, (x, y, w, h) in targets[:10]:
                    color = (0, 0, 255) if (targets[0] and (hx, hy) == (targets[0][0], targets[0][1]) and locked) else (0, 255, 0)
                    cv2.rectangle(dbg, (x, y), (x + w, y + h), (0, 255, 255), 1)
                    cv2.circle(dbg, (hx, hy), 5, color, -1)
                cv2.circle(dbg, (cx, cy), int(settings["fov"]), (255, 255, 0), 1)
                cv2.drawMarker(dbg, (cx, cy), (255, 255, 255), cv2.MARKER_CROSS, 12, 1)
                cv2.imshow("HeadHunter — Detection", dbg)
                if cv2.waitKey(1) & 0xFF == ord("q"):
                    with lock:
                        settings["debug_preview"] = False
            else:
                try:
                    cv2.destroyWindow("HeadHunter — Detection")
                except cv2.error:
                    pass

            frame_t = time.perf_counter() - t0
            fps = int(1.0 / frame_t) if frame_t > 0 else 0
            sleep_t = max(0.0, (1 / 120) - frame_t)
            time.sleep(sleep_t)


# ============================================================
#  HOTKEY LISTENER
# ============================================================
def on_press(key):
    global holding, engine_on
    try:
        if key == keyboard.Key.shift:
            holding = True
        name = getattr(key, "name", None) or key.char
        if name == settings.get("hotkey", "f8"):
            engine_on = not engine_on
    except Exception:
        pass


def on_release(key):
    global holding
    if key == keyboard.Key.shift:
        holding = False


# ============================================================
#  GUI
# ============================================================
def make_icon(window):
    """PNG -> ICO sekali, cache ke icon.ico."""
    if os.path.exists(ICON_PATH):
        try:
            window.iconbitmap(ICON_PATH)
            return
        except Exception:
            pass
    png = os.path.join(os.path.dirname(ICON_PATH), "icon.png")
    if os.path.exists(png):
        try:
            from PIL import Image
            img = Image.open(png)
            img.save(ICON_PATH, sizes=[(256, 256), (128, 128), (64, 64), (32, 32), (16, 16)])
            window.iconbitmap(ICON_PATH)
        except Exception:
            pass


class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title(APP_NAME)
        self.geometry("420x640")
        self.resizable(False, False)
        self.configure(bg="#0d0f14")
        make_icon(self)

        style = ttk.Style(self)
        style.theme_use("clam")
        style.configure("TScale", troughcolor="#1a1e28", background="#e63946")
        style.configure("TCheckbutton", background="#0d0f14", foreground="#e8e8e8", focuscolor="#e63946")
        style.map("TCheckbutton", background=[("active", "#0d0f14")])

        header = tk.Frame(self, bg="#e63946", height=56)
        header.pack(fill="x")
        tk.Label(header, text="HEADHUNTER", font=("Segoe UI Black", 20),
                 bg="#e63946", fg="#ffffff").pack(side="left", padx=16)
        tk.Label(header, text="FF  v1.0", font=("Segoe UI", 10, "bold"),
                 bg="#e63946", fg="#ffd7d7").pack(side="right", padx=16)

        # status
        self.status = tk.Label(self, text="STATUS: OFF", font=("Consolas", 13, "bold"),
                               bg="#0d0f14", fg="#555")
        self.status.pack(pady=(10, 2))
        self.info = tk.Label(self, text="targets: 0   fps: 0   lock: -",
                             font=("Consolas", 10), bg="#0d0f14", fg="#7a869a")
        self.info.pack()

        self.on_btn = tk.Button(self, text="⬤  TURN ON", font=("Segoe UI Black", 13),
                                bg="#1db954", fg="white", activebackground="#169c46",
                                relief="flat", cursor="hand2", command=self.toggle)
        self.on_btn.pack(fill="x", padx=20, pady=10, ipady=6)

        # sliders
        body = tk.Frame(self, bg="#0d0f14")
        body.pack(fill="both", expand=True, padx=20)
        self.sliders = {}
        defs = [
            ("fov", "FOV (radius deteksi)", 40, 400, 1),
            ("smoothing", "Smoothing (aim halus)", 1.0, 10.0, 0.1),
            ("head_offset", "Head Offset (px di atas bar)", 0, 80, 1),
            ("sensitivity", "Sensitivitas Deteksi", 40, 220, 1),
            ("fire_threshold", "Fire Threshold (pas = px)", 3, 50, 1),
            ("fire_delay", "Fire Delay (ms)", 50, 1000, 10),
        ]
        for key, label, lo, hi, step in defs:
            row = tk.Frame(body, bg="#0d0f14")
            row.pack(fill="x", pady=(8, 0))
            tk.Label(row, text=label, font=("Segoe UI", 10, "bold"),
                     bg="#0d0f14", fg="#c9d1d9").pack(side="left")
            val_lbl = tk.Label(row, text="", font=("Consolas", 10),
                               bg="#0d0f14", fg="#e63946")
            val_lbl.pack(side="right")
            s = tk.DoubleVar(value=settings[key])
            slider = ttk.Scale(row if False else body, from_=lo, to=hi,
                               variable=s, style="TScale",
                               command=lambda v, k=key, l=val_lbl, st=step: self.on_slide(k, v, l, st))
            slider.pack(fill="x", pady=2)
            self.sliders[key] = (s, val_lbl)
            self.on_slide(key, settings[key], val_lbl, step)

        # checkboxes
        cbf = tk.Frame(body, bg="#0d0f14")
        cbf.pack(pady=12)
        self.cbs = {}
        for key, label in [("auto_fire", "Auto Fire (tembak otomatis saat pas)"),
                           ("hold_shift", "Mode Hold Shift (aktif saat shift ditahan)"),
                           ("debug_preview", "Tampilkan jendela deteksi")]:
            var = tk.BooleanVar(value=settings[key])
            cb = ttk.Checkbutton(cbf, text=label, variable=var,
                                 command=lambda k=key, v=var: self.on_check(k, v))
            cb.pack(anchor="w", pady=2)
            self.cbs[key] = var

        tk.Label(self, text="Hotkey: F8 = ON/OFF   |   Shift = tahan untuk aim\n"
                            "Tutup jendela debug dengan 'q' di keyboard",
                 font=("Segoe UI", 9), bg="#0d0f14", fg="#576172", justify="left"
                 ).pack(pady=(0, 8))

        self.after(200, self.refresh_status)

    def on_slide(self, key, value, lbl, step):
        val = round(float(value), 1 if step < 1 else 0)
        if step >= 1:
            val = int(val)
        with lock:
            settings[key] = val
        lbl.config(text=str(val))
        save_config()

    def on_check(self, key, var):
        with lock:
            settings[key] = bool(var.get())
        save_config()

    def toggle(self):
        global engine_on
        engine_on = not engine_on

    def refresh_status(self):
        if engine_on:
            with lock:
                t, f, l = stats["targets"], stats["fps"], stats["locked"]
            self.status.config(text="STATUS: ACTIVE", fg="#1db954")
            self.info.config(text=f"targets: {t}   fps: {f}   lock: {'YES' if l else 'no'}")
            self.on_btn.config(text="⬤  TURN OFF", bg="#e63946", activebackground="#c42e39")
        else:
            self.status.config(text="STATUS: OFF", fg="#555")
            self.info.config(text="targets: -   fps: -   lock: -")
            self.on_btn.config(text="⬤  TURN ON", bg="#1db954", activebackground="#169c46")
        self.after(200, self.refresh_status)


def main():
    load_config()
    threading.Thread(target=engine_loop, daemon=True).start()
    listener = keyboard.Listener(on_press=on_press, on_release=on_release)
    listener.daemon = True
    listener.start()
    App().mainloop()


if __name__ == "__main__":
    main()
