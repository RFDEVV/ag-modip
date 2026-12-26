# Bunker Strike — aset 3D dari bunkerstrike.netlify.app

Hasil ambil (fetch) semua file `js/*model.js`, `js/*tex.js` dari situs, lalu decode geometri biner (base64 `P/N/U/C/I`) menjadi OBJ + MTL.

## Isi folder

- `obj/peta/` — 4 map (place/terrain): `dag_dust` (Dust), `des_dessert` (Dessert), `eu_eastern_ukraine` (Eastern Ukraine), `ch_chernobyl` (Chernobyl). Setiap map = `.obj` (geometri chunk), `.mtl` (bahan + map tekstur), `*_info.json` (spawn, label zona, ukuran), `instances/*.json` (pohon/semak: chunk + posisi/skala/rotasi).
- `obj/senjata/` — 24 model senjata + tangan: satu `.obj` per file dengan `o` per bagian (mis. `IB`, `IM`, `IT`), `.mtl` masing-masing. `handmodel` = tangan pemain. Karakter (handmodel, ahmedmodel, fsbmodel, ivanmodel, yasirmodel) adalah model terskin — diekspor dalam pose bind (statis); data bobot skinning (`SI`/`SW`) & matriks tulang (`bones`/`clips`) tidak dipakai karena OBJ tidak mendukung skinning.
- `obj/tex/` — tekstur diekstrak dari data URL (jpg / webp). MTL merujuk ke `../tex/<file>`.
- `convert.js` — skrip konversi Node (dapat dijalankan ulang).

## Peta & spawn

`peta/*_info.json`: `spawn` [x,z], sudut, daftar `label` zona, ukuran `W/H` (tile ~1,8 m). Sumbu game: x = timur, z = selatan, y = atas.

## Animasi

Situs Tidak ada file animasi (keyframe). Gerakan senjata (recoil, bolt carrier, muzzle flash), daun berkibar, lampu, air, cuaca = kode prosedural di `js/game.js` (contoh: `matKibar`, `putar`, `percik`, `flashA`). Untuk pakai di engine lain, buat animasi dari kode tersebut atau animate manual.

## Catatan

- Vertex colors (C) diabaikan OBJ — hanya geometri + UV + normal + tekstur.
- Terrain Eastern Ukraine/Chernobyl dibangun prosedural dari heightmap `M.tanah` di `game.js` (`buatTanah`) — belum diekspor mesh; ada data mentah di `eumodel.js`/`chmodel.js` (`tanah: {n,R,h,c,k}`).
- Instansi pohon EU/Chernobyl (bentuk yang disalin ribuan kali) belum diekspor OBJ per pohon; ada di dalam model sebagai instance matrix di `game.js`. Instansi Dust/Dessert ada di `instances/*.json`.
- popormodel dilewati (struktur berbeda, non-geometri standar).

## Buka

OBJ/MTL bisa dibuka Blender, MeshLab, Online 3D Viewer, atau import ke engine (Unity/Unreal/Godot) via impor OBJ. Tekstur jpg/webp harus tersedia di jalur yang sama dengan MTL.
