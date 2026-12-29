# Train YOLO untuk aimbot

Tujuannya: model yang bisa deteksi kepala musuh di game pilihan (Free Fire / lainnya).
Default `ml_aimbot.py` pake YOLOv8, jadi trainingnya gampang.

## 1. Install

```bash
pip install ultralytics
```

## 2. Kumpulkan gambar

- Screenshot 300-800 frame gameplay, variasi map, skin, jarak, lighting.
- Emulator fullscreen biar hasilnya representatif.

## 3. Label

- Buka [LabelImg](https://github.com/HumanSignal/labelImg) atau [Roboflow](https://roboflow.com).
- Format YOLO (txt per image).
- Kelas yang disarankan:
  - `0 = head` (kepala)
  - `1 = body` (badan, opsional, buat fallback)
- Kalau cuma satu kelas (`player`), set `HEAD_Y` di `ml_aimbot.py` biar aim ke atas box.

## 4. Train

```bash
yolo detect train data=dataset/data.yaml model=yolov8n.pt epochs=100 imgsz=640
```

Hasil di `runs/detect/train/weights/best.pt`.

## 5. Pakai

Salin `best.pt` ke folder `host/`, lalu:

```bash
cd host
python ml_aimbot.py
```

## 6. Tuning

| gejala | ubah |
|--------|------|
| miss banyak | `CONFIDENCE_THRESHOLD` turun (0.3) |
| false positive | `CONFIDENCE_THRESHOLD` naik (0.6) |
| aim ke badan | set `AIM="head"` + `HEAD_Y` lebih kecil |
| terlalu jauh | `ACTIVATION_RANGE` turun |
| lambat | `IMG_SIZE` 480, `DEVICE="cuda:0"`, model `yolov8n` |
| overshoot | `SENS` turun, `SMOOTH` turun |

## Format dataset (YOLO)

```
dataset/
├── images/
│   ├── train/
│   └── val/
├── labels/
│   ├── train/
│   └── val/
└── data.yaml
```

`data.yaml`:

```yaml
path: dataset
train: images/train
val: images/val
names:
  0: head
  1: body
```
