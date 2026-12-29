"""
Free Fire memory aimbot - host side.

Baca memori proses emulator (LDPlayer/GameLoop/Bluestacks) lewat pymem.
Ambil posisi musuh, ubah ke layar via view matrix, aim seperti aimbot biasa.
ESP32 classic sebagai BLE HID mouse menerima perintah lewat serial.

Offsets di offsets_ff.py WAJIB dicari ulang tiap versi game.
"""
from __future__ import annotations
import sys
import struct
import time

from common import (
    SerialLink, FocusGuard, make_listener, screen_size,
    HOLD_KEY, TOGGLE_KEY, QUIT_KEY,
)

# ================== CONFIG ==================
PROC_NAME      = "HD-Player.exe"     # LDPlayer/GameLoop/Bluestacks process name
MODULE_NAME    = "GameAssembly.dll"  # atau libil2cpp.so, tergantung versi/emulator
PORT           = "COM5"
BAUD           = 115200

GAIN           = 1.0
SMOOTH         = 0.35
MAX_STEP       = 80
MIN_HEALTH     = 1
MAX_DIST_2D    = 400          # batas jarak layar (px)
MAX_ENTITIES   = 64
ENTITY_STRIDE  = 0x10         # placeholder; samakan dengan offsets_ff.py

DRY_RUN        = False
REQUIRE_FOCUS  = False        # memory aimbot biasanya jalan di emulator window
WINDOW_TITLES  = ["free fire", "gameloop", "bluestacks", "ldplayer", "memu"]
# ============================================


def read_vec3(pm, addr: int) -> tuple[float, float, float] | None:
    try:
        raw = pm.read_bytes(addr, 12)
    except Exception:
        return None
    if len(raw) < 12:
        return None
    return struct.unpack("<fff", raw)


def read_view_matrix(pm, addr: int) -> list[float] | None:
    try:
        raw = pm.read_bytes(addr, 64)
    except Exception:
        return None
    if len(raw) < 64:
        return None
    return list(struct.unpack("<16f", raw))


def world_to_screen(pos: tuple[float, float, float], vm: list[float], w: int, h: int):
    """vm: 16 floats row-major. Return (sx, sy) or None if behind camera."""
    x = vm[0]*pos[0] + vm[4]*pos[1] + vm[8]*pos[2] + vm[12]
    y = vm[1]*pos[0] + vm[5]*pos[1] + vm[9]*pos[2] + vm[13]
    z = vm[2]*pos[0] + vm[6]*pos[1] + vm[10]*pos[2] + vm[14]
    wv = vm[3]*pos[0] + vm[7]*pos[1] + vm[11]*pos[2] + vm[15]
    if wv < 0.01:
        return None
    invw = 1.0 / wv
    x *= invw
    y *= invw
    sx = (1.0 + x) * w / 2.0
    sy = (1.0 - y) * h / 2.0
    return sx, sy


def selftest() -> int:
    vm = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]
    assert world_to_screen((0,0,0), vm, 1920, 1080) == (960.0, 540.0)
    assert world_to_screen((0,0,0), [0,0,0,0]*4, 1920, 1080) is None
    print("mem_aimbot selftest ok")
    return 0


def main() -> int:
    import pymem
    import pymem.process

    from offsets_ff import (
        dwLocalPlayer, dwEntityList, dwViewMatrix,
        m_iTeamNum, m_iHealth, m_vecOrigin, m_iLifeState, entity_stride,
    )

    try:
        pm = pymem.Pymem(PROC_NAME)
    except Exception as e:
        print(f"gagal attach proses {PROC_NAME}: {e}")
        return 1

    try:
        module = pymem.process.module_from_name(pm.process_handle, MODULE_NAME)
        base = module.lpBaseOfDll
    except Exception as e:
        print(f"gagal cari module {MODULE_NAME}: {e}")
        return 1

    if not any((dwLocalPlayer, dwEntityList, dwViewMatrix)):
        print("offset di offsets_ff.py masih 0. isi dulu offset hasil scan.")
        return 1

    sct_w, sct_h = screen_size()
    cx, cy = sct_w / 2.0, sct_h / 2.0
    print(f"screen {sct_w}x{sct_h}, base=0x{base:X}")

    link = SerialLink(PORT, BAUD, dry_run=DRY_RUN)
    focus = FocusGuard(WINDOW_TITLES) if REQUIRE_FOCUS else FocusGuard(None)

    state = {"hold": False, "toggle": False, "quit": False}
    listener = make_listener(state, HOLD_KEY, TOGGLE_KEY, QUIT_KEY)
    print(f"memory aimbot up: {PROC_NAME} + {MODULE_NAME} | serial {PORT}")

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

            local = pm.read_int(base + dwLocalPlayer)
            if not local:
                continue
            local_team = pm.read_int(local + m_iTeamNum)

            vm = read_view_matrix(pm, base + dwViewMatrix)
            if vm is None:
                continue

            ent_base = pm.read_int(base + dwEntityList)
            if not ent_base:
                continue

            best = None
            best_d = 1e18

            for i in range(MAX_ENTITIES):
                try:
                    ent = pm.read_int(ent_base + i * entity_stride)
                    if not ent:
                        continue
                    team = pm.read_int(ent + m_iTeamNum)
                    if team == 0 or team == local_team:
                        continue
                    hp = pm.read_int(ent + m_iHealth)
                    if hp <= MIN_HEALTH:
                        continue
                    life = pm.read_int(ent + m_iLifeState)
                    if life != 0:  # 0 = alive (version dependent)
                        continue

                    pos = read_vec3(pm, ent + m_vecOrigin)
                    if pos is None:
                        continue

                    ws = world_to_screen(pos, vm, sct_w, sct_h)
                    if ws is None:
                        continue

                    sx, sy = ws
                    dx = sx - cx
                    dy = sy - cy
                    d = dx*dx + dy*dy
                    if d > MAX_DIST_2D * MAX_DIST_2D:
                        continue
                    if d < best_d:
                        best_d = d
                        best = (sx, sy)
                except Exception:
                    continue

            if best is None:
                continue

            tx, ty = best
            dx = (tx - cx) * SMOOTH * GAIN
            dy = (ty - cy) * SMOOTH * GAIN
            dx = max(-MAX_STEP, min(MAX_STEP, dx))
            dy = max(-MAX_STEP, min(MAX_STEP, dy))

            link.send(dx, dy, 0)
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
