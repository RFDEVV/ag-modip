# DAFTAR ANIMASI SENJA PER PAKET OBJ

File ini ada di: `obj/animasi/`. Setiap paket OBJ di `obj/paket/senjata/<nama>/` berisi:
`<nama>.obj` + `<nama>.mtl` + `tex/*.jpeg` (path MTL sudah relatif: `map_Kd tex/xxx.jpeg`).

Warna sudah ada di tekstur (albedo bake). OBJ itu statis: pose bind, tidak ada animasi vertex.
Animasi senjatanya ada di sini (kode, bukan file keyframe) — diekstraksi utuh dari `js/game.js`.

## Animasi per keluarga

| File | Isi | Digunakan paket |
|---|---|---|
| `_helper.js` | `clampV`, `vr`, `kf` (interpolasi kunci smoothstep) | semua |
| `kode_pistol.js` | `pistolVM` + tabel `PRL` (slide, magazen, tangan) | pistol/prosedural (m17) |
| `kode_ar.js` | `arVM` + `ARL` + `arRigStd` + bolt/charging handle | `armodel`, `hkmodel`, `mcmodel`, `kmmodel`, `m7model` |
| `kode_ss.js` | `ssVM` + `SSL` + `ssRigStd` + tuas kokang kanan | `s1model`, `ssmodel`, `s3model`, `scmodel`, `m39model` |
| `kode_ak.js` | `akVM` + `AKS` (lama/SVD) + `AKD` (taktis/AK-12, AS VAL, TRAX47, AK-47) | `akmodel`, `svdmodel`, `ak12model`, `avmodel`, `txmodel` |
| `kode_inspeksi.js` | `inspVM` + `INSP`/`INSA` (tombol [I], receiver, peluru kamar, telapak) | semua keluarga AR/SS/AK |
| `kode_pemanggil.js` | Klasifikasi keluarga + cara memanggil VM per frame + state reload & suara | wiring |

## Mapping paket OBJ -> senjata -> keluarga -> file animasi

| Paket OBJ | Senjata (id di game.js) | Keluarga | File animasi |
|---|---|---|---|
| `ak12model` | ak12 | AK taktis | kode_ak.js |
| `akmodel` | ak47 | AK taktis | kode_ak.js |
| `armodel` | ar15 | AR | kode_ar.js |
| `avmodel` | asval | AK taktis | kode_ak.js |
| `hkmodel` | hk416 | AR | kode_ar.js |
| `kmmodel` | komodo | AR | kode_ar.js |
| `m39model` | m39 | SS | kode_ss.js |
| `m7model` | m7 | AR | kode_ar.js |
| `mcmodel` | mcx | AR | kode_ar.js |
| `s1model` | ss1 | SS | kode_ss.js |
| `s3model` | ss3 | SS | kode_ss.js |
| `scmodel` | scarh | SS | kode_ss.js |
| `ssmodel` | ss2 | SS | kode_ss.js |
| `svdmodel` | svd | AK lama | kode_ak.js |
| `txmodel` | trax47 | AK taktis | kode_ak.js |

Paket tanpa animasi VM: `handmodel` (tangan prosedural di game.js), `ahmedmodel`, `fsbmodel`, `ivanmodel`, `yasirmodel` (musuh — animasi ada di `updateEnemy`/`renderEnemies` dalam game.js, terintegrasi render dunia, tidak dipisahkan per objek).

## Cara pakai (ringkas)

1. Muat `<nama>.obj` + `<nama>.mtl` dari paketnya; tekstur ada di `tex/` dalam paket yang sama.
2. Pilih fungsi VM sesuai keluarga di atas, pasang rig (`arRigStd`/`ssRigStd`/`akRigStd`) dan panggil `vm(dt, x, y, z, rx, ry, rz, rig)` tiap frame dari loop viewmodel.
3. Untuk inspection, panggil `triggerInspect()` saat tombol [I], lalu `inspTick()` tiap tick dan `inspVM(R, 0)` dalam VM.
4. State reload & suara: lihat `kode_pemanggil.js` (adaptasi `updateWeaponState` dari game.js).

## Kompresi

- Setiap paket sudah minimal: 1 OBJ + 1 MTL, tekstur hanya file yang dirujuk MTL-nya (tidak ada duplikasi lintas paket).
- Tekstur disimpan sebagai JPEG asli dari aset game (tidak di-re-encode, kualitas maksimal).
- Untuk pengiriman: zip folder `obj/paket/` (tipe kompresi ZIP standar, lossless; OBJ/MTL/JPEG sudah ringan).

Catatan: kode VM bergantung pada Three.js dan state game (isFiring, reloadTimer, adsT, dst.). Untuk paket OBJ murni di Blender/engine lain, animasi harus dibangun ulang di engine target (pose tabel di setiap file di atas bisa diport ke animasi klip).
