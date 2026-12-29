# ESP32 Hardware Aimbot

Aimbot di mana gerakan mouse berasal dari perangkat HID fisik (ESP32), bukan
injeksi software. Game melihat mouse hardware asli.

Tiga mode deteksi, satu firmware:

| mode | file | deteksi | butuh |
|------|------|---------|-------|
| color | `host/aimbot.py` | HSV threshold | kamera layar (mss) |
| color FF headshot | `host/aimbot_ff.py` | HSV + head offset | mss |
| ML | `host/ml_aimbot.py` | YOLOv8 | model `best.pt` |
| memory | `host/mem_aimbot.py` | baca memori emulator | offset valid |

Semua mode mengirim paket yang sama ke ESP32:

```
[0xAA][dx int8][dy int8][btn u8][0x55]
btn: bit0 kiri, bit1 kanan, bit2 tengah
```

## Struktur

```
esp32-aimbot/
├── firmware/            ESP32-S3, USB HID (native USB)
├── firmware-ble/        ESP32 classic, BLE HID
├── host/
│   ├── common.py        framing, serial reconnect, focus guard, hotkey
│   ├── aimbot.py        color aimbot
│   ├── aimbot_ff.py     Free Fire headshot
│   ├── ml_aimbot.py     YOLO aimbot
│   ├── mem_aimbot.py    memory aimbot
│   ├── offsets_ff.py    offset placeholder (WAJIB diisi)
│   ├── train_yolo.md    panduan training model
│   ├── requirements.txt
│   ├── requirements-ml.txt
│   └── requirements-mem.txt
├── .gitignore
└── README.md
```

## Pilih board

| board | firmware | HID lewat | catatan |
|-------|----------|-----------|---------|
| ESP32-S3 | `firmware/` | USB native | paling rendah latency |
| ESP32 classic | `firmware-ble/` | BLE | pair sekali di OS |
| ESP32 classic | `firmware-ble/` + CH9329 | USB via chip | paling stabil untuk emulator |

Classic ESP32 tidak punya USB OTG. Kalau butuh USB HID di classic, tambah modul
CH9329 (UART → USB HID).

## Flash firmware

```bash
# S3
cd firmware
pio run -t upload

# classic / BLE
cd firmware-ble
pio run -t upload
```

### Mode koneksi S3

- **Satu kabel (composite CDC + HID):** default, `ARDUINO_USB_CDC_ON_BOOT=1`.
- **Dua kabel (UART command + native HID):** set `ARDUINO_USB_CDC_ON_BOOT=0`
  di `platformio.ini`. Pakai kalau composite gagal enumerate.

BLE: setelah flash, pair board bernama `FF_Aim` di pengaturan Bluetooth OS.

## Host

```bash
cd host
pip install -r requirements.txt      # color
pip install -r requirements-ml.txt   # ML (YOLO)
pip install -r requirements-mem.txt  # memory (pymem)
```

Jalankan salah satu:

```bash
python aimbot.py
python aimbot_ff.py
python ml_aimbot.py
python mem_aimbot.py
```

### Hotkey (semua mode)

| tombol | aksi |
|--------|------|
| `C` (hold) | aim selama ditahan |
| `V` | toggle aim on/off |
| `F8` | keluar bersih |

### Selftest (tanpa hardware)

```bash
python common.py
python aimbot_ff.py --selftest
python ml_aimbot.py --selftest
python mem_aimbot.py --selftest
```

## Fitur aman

- **Failsafe firmware:** tombol mouse dilepas otomatis kalau tidak ada paket
  500 ms. Tidak ada tombol nyangkut.
- **Resync framing:** byte rusak diabaikan, parser menunggu `0xAA` berikutnya.
  Gerakan hanya terjadi kalau paket lengkap dengan `0x55`.
- **Auto-reconnect serial:** kabel lepas / board reset tidak bikin crash;
  link mencoba buka ulang tiap 1 detik dan menghitung `dropped`.
- **DRY_RUN:** set `True` untuk melihat paket yang akan dikirim tanpa
  menggerakkan mouse. Cocok untuk kalibrasi awal.
- **Focus guard:** `REQUIRE_FOCUS=True` membuat aim hanya aktif saat window
  target sedang fokus (Windows). Mencegah mouse bergerak di luar game.
- **Koneksi putus (BLE):** buffer serial dikuras saat tidak terhubung, jadi
  tidak ada gerakan basi saat reconnect.

## Config color (`aimbot.py`)

| key | arti |
|-----|------|
| `PORT`, `BAUD` | serial ke ESP32 |
| `FOV` | ukuran box capture (px) |
| `GAIN` | skala gerakan mouse per piksel layar |
| `SMOOTH` | lerp aim 0..1 |
| `MAX_STEP` | clamp per paket |
| `MIN_AREA` | filter noise kontur |
| `HEAD_BIAS` | 0 = centroid, 1 = atas kontur |
| `TRIGGERBOT`, `TRIGGER_TOL` | auto klik saat dekat crosshair |
| `HSV_LO`, `HSV_HI` | range warna target |
| `DRY_RUN`, `REQUIRE_FOCUS`, `WINDOW_TITLES` | kontrol aman |

## Config FF (`aimbot_ff.py`)

Sama seperti color, plus:

| key | arti |
|-----|------|
| `AIM_HEAD` | `True` = kepala, `False` = badan |
| `HEAD_Y` | titik kepala sebagai fraksi dari atas box (0.15 default) |
| `USE_YOLO` | pakai YOLO, bukan warna |
| `YOLO_MODEL`, `YOLO_CONF` | path model + threshold |

## Config ML (`ml_aimbot.py`)

Mengikuti gaya `gasbarrg/ML-Hardware-Aimbot`:

| key | arti |
|-----|------|
| `ESP_ENABLE` | kirim ke ESP32 |
| `FIRE_ENABLE` | auto klik |
| `AIM` | `"head"` atau `"center"` |
| `HEAD_Y` | offset kepala |
| `DETECTION_RANGE` | box capture px |
| `ACTIVATION_RANGE` | radius lock-on px |
| `SENS`, `SMOOTH`, `MAX_STEP` | kontrol gerak |
| `CONFIDENCE_THRESHOLD`, `NMS_THRESHOLD`, `MAX_DET` | YOLO |
| `MODEL_PATH`, `DEVICE`, `IMG_SIZE`, `CLASSES` | YOLO runtime |
| `DRY_RUN`, `REQUIRE_FOCUS`, `WINDOW_TITLES` | kontrol aman |

Training model: `host/train_yolo.md`.

## Config memory (`mem_aimbot.py`)

| key | arti |
|-----|------|
| `PROC_NAME` | proses emulator (`HD-Player.exe`, dll) |
| `MODULE_NAME` | module game (`GameAssembly.dll`, `libil2cpp.so`) |
| `GAIN`, `SMOOTH`, `MAX_STEP` | kontrol gerak |
| `MIN_HEALTH`, `MAX_DIST_2D`, `MAX_ENTITIES` | filter target |
| `DRY_RUN`, `REQUIRE_FOCUS` | kontrol aman |

Offset di `offsets_ff.py` masih 0. Skrip akan menolak jalan sampai diisi.
Offset berubah tiap update game — cari ulang dengan Cheat Engine / ReClass /
IL2CPP dumper. Yang dibutuhkan:

- `dwLocalPlayer`, `dwEntityList`, `dwViewMatrix`
- `m_iTeamNum`, `m_iHealth`, `m_vecOrigin`, `m_iLifeState`
- `entity_stride`

## Tuning

| gejala | ubah |
|--------|------|
| aim tidak gerak | cek `PORT`, board sudah pair/terhubung, `DRY_RUN=False` |
| aim terlalu jauh | `GAIN`/`SENS` turun |
| aim goyang | `SMOOTH` turun, `MAX_STEP` turun |
| overshoot | `SMOOTH` turun |
| miss warna | sesuaikan `HSV_LO/HI`, naikkan `MIN_AREA` |
| FF salah target | pakai `USE_YOLO=True` + model terlatih |
| FPS rendah | `IMG_SIZE=480`, `DEVICE="cuda:0"`, model `yolov8n` |
| mouse nyangkut klik | firmware failsafe 500 ms menangani; cek `FIRE_ENABLE` |

## Latency

Capture + inference + serial + HID, kira-kira 2–5 ms untuk color, 5–20 ms untuk
YOLO tergantung GPU. `mss` jauh lebih cepat dari `ImageGrab`.

## Catatan

- Game harus mengunci kursor (FPS umumnya begitu). HID relative move bekerja
  dengan kursor terkunci.
- `GAIN` bergantung pada sens in-game + pointer speed OS. Mulai 1.0.
- Deteksi bisa diganti: semua mode punya `find_target()`/`detect()` terpisah.
- Gunakan hanya pada game/perangkat yang kamu miliki atau berwenang mengujinya.
