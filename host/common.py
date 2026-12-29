"""Shared host helpers: packet framing, serial with reconnect, focus guard, hotkeys.

Semua skrip host (aimbot.py, ml_aimbot.py, mem_aimbot.py) pakai modul ini supaya
format paket dan perilaku serial konsisten.
"""
from __future__ import annotations

import ctypes
import sys
import time

import serial

HDR = 0xAA
END = 0x55

# btn bitmask: bit0 kiri, bit1 kanan, bit2 tengah, bit3 tombol ke-4

QUIT_KEY = "f8"
HOLD_KEY = "c"
TOGGLE_KEY = "v"


def clamp_i8(v: float) -> int:
    return int(max(-127, min(127, round(v))))


def encode_move(dx: float, dy: float, btn: int = 0) -> bytes:
    return bytes((HDR, clamp_i8(dx) & 0xFF, clamp_i8(dy) & 0xFF, btn & 0xFF, END))


def screen_size() -> tuple[int, int]:
    if sys.platform == "win32":
        u = ctypes.windll.user32
        return int(u.GetSystemMetrics(0)), int(u.GetSystemMetrics(1))
    return 1920, 1080


class SerialLink:
    """Serial link yang auto-reconnect dan mendukung dry-run."""

    def __init__(self, port: str, baud: int = 115200, dry_run: bool = False):
        self.port = port
        self.baud = baud
        self.dry_run = dry_run
        self.dropped = 0
        self._ser: serial.Serial | None = None
        self._last_attempt = 0.0
        self._dry_count = 0
        if not dry_run:
            self._open()

    def _open(self) -> None:
        try:
            self._ser = serial.Serial(self.port, self.baud, timeout=0, write_timeout=0.05)
            print(f"[serial] connected {self.port}")
        except serial.SerialException as e:
            self._ser = None
            print(f"[serial] open failed: {e}")

    def send(self, dx: float, dy: float, btn: int = 0) -> None:
        pkt = encode_move(dx, dy, btn)
        if self.dry_run:
            self._dry_count += 1
            if self._dry_count == 1 or self._dry_count % 100 == 0:
                print(f"[dry] {pkt.hex()}")
            return
        if self._ser is None:
            now = time.monotonic()
            if now - self._last_attempt < 1.0:
                self.dropped += 1
                return
            self._last_attempt = now
            self._open()
            if self._ser is None:
                self.dropped += 1
                return
        try:
            self._ser.write(pkt)
        except (serial.SerialException, OSError):
            self._ser = None
            self.dropped += 1

    def close(self) -> None:
        if self._ser is not None:
            try:
                self._ser.write(encode_move(0, 0, 0))
            except Exception:
                pass
            try:
                self._ser.close()
            except Exception:
                pass
            self._ser = None


class FocusGuard:
    """Izinkan input hanya saat window foreground cocok dengan salah satu judul."""

    def __init__(self, titles: list[str] | None = None):
        self.titles = [t.lower() for t in (titles or []) if t]
        self.enabled = bool(self.titles) and sys.platform == "win32"
        if self.enabled:
            self._u32 = ctypes.windll.user32
        elif self.titles and sys.platform != "win32":
            print("[focus] guard hanya didukung di Windows; dimatikan")

    def active(self) -> bool:
        if not self.enabled:
            return True
        hwnd = self._u32.GetForegroundWindow()
        buf = ctypes.create_unicode_buffer(256)
        self._u32.GetWindowTextW(hwnd, buf, 256)
        title = buf.value.lower()
        return any(t in title for t in self.titles)


def make_listener(state: dict, hold_key: str = HOLD_KEY,
                  toggle_key: str = TOGGLE_KEY, quit_key: str = QUIT_KEY):
    """Pasang listener keyboard. state: {'hold': bool, 'toggle': bool, 'quit': bool}."""
    from pynput import keyboard

    def _key_name(k) -> str:
        try:
            ch = k.char
            if ch:
                return ch.lower()
        except AttributeError:
            pass
        return getattr(k, "name", "").lower()

    def on_press(k):
        ch = _key_name(k)
        if ch == hold_key:
            state["hold"] = True
        elif ch == toggle_key:
            state["toggle"] = not state["toggle"]
            print(f"[aim] toggle={state['toggle']}")
        elif ch == quit_key:
            state["quit"] = True

    def on_release(k):
        if _key_name(k) == hold_key:
            state["hold"] = False

    listener = keyboard.Listener(on_press=on_press, on_release=on_release)
    listener.start()
    return listener


def selftest() -> int:
    assert clamp_i8(0) == 0
    assert clamp_i8(200) == 127 and clamp_i8(-200) == -127
    assert clamp_i8(12.6) == 13
    assert encode_move(-5, 7, 1) == bytes((0xAA, 0xFB, 0x07, 0x01, 0x55))
    assert encode_move(300, -300, 0) == bytes((0xAA, 0x7F, 0x81, 0x00, 0x55))
    print("common selftest ok")
    return 0


if __name__ == "__main__":
    sys.exit(selftest())
