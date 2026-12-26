// =====================================================================
// ANIMASI INSPEKSI (tombol [I]) — diekstraksi dari js/game.js baris 3222-3419
// Paket: semua keluarga senjata (AR / SS / AK) — shared
// Digunakan oleh: canInspect(id) = isARType || isSSType || isAKType
// Asli: baris 3222-3247 (INSP), 3249-3277 (INSA), 3285-3331 (inspeksi + AR), 3332-3351 (inspVM),
//       3352-3376 (bantuan bolt / peluru kamar), 3381-3419 (palmUkur / inspPalm / siku),
//       serta ssArm (kode_ss.js) dan akArm (kode_ak.js)
// Dependensi: THREE.js, _helper.js (kf, clampV) + game.js banyak variabel state:
//   inspOn, inspT, inspK, renderAlpha, ammoCount, isFiring, isReloading, swapT, adsHeld,
//   vmPh, vmClock, vmBobAmp, _hZ, INSP_Y, handTo(), handEnd(), inspKnob(), sfx(),
//   HAND_POSE, HAND_CFG, INSP_QB, INSP_QS, INSP_HQ, INSP_TIP, INSP_THUMB, AK_MAGGRIP,
//   INSP_LELB, INSP_LELB2, INSP_RELB, INSP_AR (lihat kode_ar/kode_ak untuk INSA_S)

const INSP = {
  T: 505,
  pivot: [0, -0.02, -0.02],
  w: [[0, 0], [30, 1], [470, 1], [505, 0]],                                                       // pose siap -> pose inspection
  x: [[0, 0.02], [30, 0.02], [90, 0.00], [135, 0.02], [195, -0.01], [235, 0.09], [505, 0.09]],
  y: [[0, -0.04], [30, -0.04], [90, -0.03], [112, -0.05], [135, -0.05], [195, -0.04], [235, -0.05], [505, -0.05]],
  z: [[0, -0.42], [195, -0.42], [235, -0.46], [505, -0.46]],
  yaw: [[0, 0], [30, 84], [90, 80], [135, 84], [195, 78], [235, 60], [470, 60], [505, 0]],       // moncong ke kiri
  roll: [[0, 0], [30, -5], [90, -7], [135, -20], [195, -27], [235, -68], [470, -68], [505, 0]],   // moncong naik
  spin: [[0, 0], [90, 0], [112, 80], [135, 150], [195, 146], [235, 35], [292, 30], [318, 118], [402, 118], [428, 30], [470, 30], [505, 0]],   // memutar pada sumbu laras
  // cek receiver: jempol kiri mengait depan tuas kanan (magazen tetap digenggam), tarik, tahan, lepas
  look: [[292, 0], [318, 1], [402, 1], [428, 0]], port: [-0.02, 0.0, -0.33],                    // tuas senapan dibawa ke titik ini (ruang kamera)
  hook: [[301, 0], [320, 1], [402, 1], [413, 0]],
  hpull: [[324, 0], [350, 0.95]],                                                                  // jempol ikut tuas ke belakang
  bolt: [[324, 0], [350, 0.95], [400, 0.95], [403, 0]],
  // magazen: pull = keluar dari lubangnya, cam = dipegang bebas di depan kamera, side = 0 lihat peluru, 1 sejajar senapan
  fore: [[4, 0], [24, 1], [240, 1], [246, 0]],                                                     // senapan ber-foregrip (SS3, SCAR-H): tangan kiri pindah ke handguard, lengan tidak menutupi senapan saat dibalik
  grab: [[222, 0], [238, 1], [464, 1], [484, 0]],
  pull: [[243, 0], [258, 1], [444, 1], [460, 0]], out: -0.11, rock: 0.40,                          // rock: magazen AK dikungkit, SS lurus
  cam: [[254, 0], [272, 1], [423, 1], [443, 0]],
  side: [[292, 0], [316, 1], [403, 1], [423, 0]],
  mx: [[272, -0.14], [292, -0.13], [304, 0.0], [318, 0.12], [400, 0.12], [411, 0.02], [424, -0.15]],
  my: [[272, -0.05], [292, -0.035], [304, -0.26], [318, -0.05], [400, -0.10], [411, -0.28], [424, -0.08]],
  mz: [[272, -0.36], [292, -0.33], [304, -0.54], [318, -0.46], [400, -0.46], [411, -0.54], [424, -0.40]],
  snd: [[8, "draw", 0.35], [96, "draw", 0.35], [205, "draw", 0.3], [246, "magout", 0.7], [328, "boltback", 0.7], [400, "boltfwd", 0.9], [457, "magin", 0.9], [478, "draw", 0.3]]
};
// ----- keluarga AR (ARL): meniru video "Inspection AR" -----
const INSA = {
  T: 350,
  pivot: [0, -0.02, 0.02],
  w: [[0, 0], [30, 1], [176, 1], [200, 0.25], [214, 0.25], [246, 1], [284, 1], [312, 0.25], [328, 0.25], [350, 0]],
  x: [[0, 0.10], [200, 0.10], [214, 0.03], [312, 0.03], [350, 0.08]],
  y: [[0, -0.08], [30, -0.09], [46, -0.06], [134, -0.07], [152, -0.05], [158, -0.06], [164, -0.035], [172, -0.06], [350, -0.09]],
  z: [[0, -0.44], [350, -0.44]],
  yaw: [[0, 0], [24, 24], [46, 46], [90, 42], [134, 48], [176, 44], [200, 8], [214, 8], [246, 58], [284, 58], [310, 8], [350, 0]],
  roll: [[0, 0], [24, -20], [46, -46], [90, -38], [134, -48], [176, -40], [200, -2], [214, -8], [246, -62], [284, -62], [310, -10], [350, 0]],
  spin: [[0, 0], [24, 8], [46, 14], [176, 12], [200, 18], [214, 40], [246, 146], [284, 146], [310, 34], [330, 12], [350, 0]],
  look: [[214, 0], [246, 1], [284, 1], [310, 0]], port: [-0.03, 0.01, -0.36],                       // lubang selongsong dibawa ke titik ini (ruang kamera)
  // magazen
  grab: [[4, 0], [20, 1], [174, 1], [184, 0.55], [198, 1], [326, 1], [344, 0]],                    // foregrip -> magazen; lepas sebentar -> menahan magazen -> foregrip
  pull: [[26, 0], [38, 1], [136, 1], [150, 0]], out: 0.12,
  cam: [[34, 0], [48, 1], [118, 1], [138, 0]],
  up: [[78, 0], [91, 1], [114, 1], [126, 0.4]],                                                     // 0 = peluru menghadap mata, 1 = magazen tegak
  mx: [[48, -0.16], [78, -0.155], [90, -0.13], [118, -0.12], [136, -0.12]],
  my: [[48, -0.05], [78, -0.04], [90, -0.05], [118, -0.07], [136, -0.06]],
  mz: [[48, -0.36], [78, -0.34], [90, -0.40], [136, -0.42]],
  tap: [[90, 0], [96, 1], [104, 0], [111, 1], [119, 0]],                                            // ketukan ke sisi kiri senapan
  // tangan kanan
  air: [[198, 0], [212, 1], [312, 1], [332, 0]],                                                   // grip -> udara di kanan receiver -> grip
  ch: [[208, 0], [222, 1], [291, 1], [302, 0]],                                                    // -> charging handle
  chHand: [[232, 0], [246, 0.62], [286, 0.62], [290, 0.62], [302, 0]],
  chPos: [[232, 0], [246, 0.62], [288, 0.62], [290.5, 0]],
  snd: [[4, "draw", 0.35], [28, "armagout", 0.7], [96, "magdrop", 0.22], [111, "magdrop", 0.26], [149, "armagin", 0.9], [164, "armagin", 0.35], [200, "draw", 0.35], [236, "archback", 0.7], [289, "archfwd", 0.9], [330, "draw", 0.3]]
};
const canInspect = (id) => isAKType(id) || isSSType(id) || isARType(id);
const inspS = () => isARType(WEAPONS[curW].id) ? INSA : INSP;
let inspOn = false, inspT = 0, inspK = 0;                                                        // inspK = bobot, turun cepat saat dibatalkan
const INSP_LELB = new THREE.Vector3(-0.34, -0.46, -0.10), INSP_LELB2 = new THREE.Vector3(0.02, -0.60, -0.42), INSP_RELB = new THREE.Vector3(0.34, -0.44, -0.12);
const _inq = new THREE.Quaternion(), _inqb = new THREE.Quaternion(), _inqc = new THREE.Quaternion(), _inp = new THREE.Vector3(), _inp2 = new THREE.Vector3(), _inE = new THREE.Vector3(), _inE2 = new THREE.Vector3();
const inspBasis = (y, z) => { const Y = new THREE.Vector3(...y).normalize(), Z = new THREE.Vector3(...z); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(Y, Z), Y, Z)); };
const INSP_QB = inspBasis([0.15, 0.40, 0.90], [0, -1, 0]), INSP_QS = inspBasis([-0.36, 0.93, 0.05], [-0.93, -0.36, 0.1]);   // arah magazen di kamera: bibir ke mata; badan tampak samping
function triggerInspect() {
  if (medT > 0) return;
  if (!isRunning || inspOn || lipOn || swapT > 0 || isReloading || isFiring || adsHeld || !canInspect(WEAPONS[curW].id)) return;
  inspOn = true; inspT = 1; inspK = 1; const id = WEAPONS[curW].id; if (!isARType(id)) palmUkur(AK_RIGS[id] || SS_RIGS[id]);
}
function inspTick() {                    // tiap tick 1/60 detik
  if (!inspOn) return;
  if (isFiring || isReloading || swapT > 0 || adsHeld) { inspOn = false; return; }
  inspT++;
  for (const [t, n, v] of inspS().snd) if (t === inspT) sfx(n, { vol: v });
  if (inspT > inspS().T) { inspOn = false; inspT = 0; inspK = 0; }
}
// dipanggil setelah pose siap dipasang di R.root; menggerakkan senapan & magazen, hasil = bobot tangan kiri di magazen
function inspPose(R, S, t, K) {          // pose senapan dari tabel S
  const d = K * Math.PI / 180, root = R.root, w = kf(t, S.w) * K;
  _inp.fromArray(R.inspPivot || S.pivot); _inp2.copy(_inp).applyQuaternion(root.quaternion).add(root.position);     // letak poros pada pose siap
  const o = R.inspOff || HAND_NOL;
  _inE.set(kf(t, S.x) + o.x + Math.cos(vmPh) * 0.004 * vmBobAmp, kf(t, S.y) + o.y + Math.sin(vmClock * 1.7) * 0.0015 + Math.abs(Math.sin(vmPh)) * 0.005 * vmBobAmp, kf(t, S.z) + o.z);
  _inp2.lerp(_inE, w);
  _inq.setFromAxisAngle(_hZ, kf(t, S.roll) * d).multiply(_inqb.setFromAxisAngle(INSP_Y, kf(t, S.yaw) * d)).multiply(_inqb.setFromAxisAngle(_hZ, (kf(t, S.spin) + (R.inspSpin || 0) * kf(t, S.look)) * d));
  root.quaternion.premultiply(_inq); root.position.copy(_inp2).sub(_inp.applyQuaternion(root.quaternion)); root.updateMatrixWorld(true);
}
const inspTime = (S) => clampV(inspT - 1 + (inspOn ? renderAlpha : 1), 0, S.T), inspW = () => inspK * inspK * (3 - 2 * inspK);
function inspAR(R) {                     // senapan keluarga AR: dipanggil setelah pose siap dipasang. false = tidak sedang inspection
  if (inspK <= 0) { inspRound.visible = false; if (R.magTop) R.magTop.visible = R.port.visible = false; return false; }
  const S = INSA, t = inspTime(S), K = inspW(), I = INSA_S; inspPose(R, S, t, K);
  const look = kf(t, S.look) * K; if (look > 0) { _inE.set(0.012, 0, R.brass[2]); R.gun.localToWorld(_inE); _inE.sub(_inp.fromArray(R.inspPort || S.port)); R.root.position.addScaledVector(_inE, -look); R.root.updateMatrixWorld(true); }
  I.t = t; I.K = K; I.w = kf(t, S.w) * K; I.look = look; I.grab = kf(t, S.grab) * K; I.air = kf(t, S.air) * K; I.ch = kf(t, S.ch) * K; I.chHand = kf(t, S.chHand) * K; I.chPos = kf(t, S.chPos) * K;
  return true;
}
const INSA_S = { t: 0, K: 0, w: 0, look: 0, grab: 0, air: 0, ch: 0, chHand: 0, chPos: 0 }, INSA_QB = inspBasis([0.10, 0.30, 0.95], [-0.25, -1, 0]), INSA_QU = inspBasis([0.34, 0.93, 0.10], [-0.10, 0.0, 1]);
const INSA_AIR = new THREE.Vector3(0.105, 0.015, 0.150), INSA_LELB2 = new THREE.Vector3(-0.12, -0.60, -0.36);
function inspARMag(R) {                  // magazen saat inspection AR
  const S = INSA, t = INSA_S.t, K = INSA_S.K, M = R.mag, pull = kf(t, S.pull) * K, c = kf(t, S.cam) * K; if (R.magTop) R.magTop.visible = false; if (pull <= 0) return;
  M.position.addScaledVector(AR_MAGAX, S.out * pull); if (R.magTop) { R.magTop.visible = true; R.magTop.children[0].visible = ammoCount > 0; } if (c <= 0) return;
  const tap = kf(t, S.tap); _inE.set(kf(t, S.mx), kf(t, S.my), kf(t, S.mz));
  if (tap > 0) { _inp.set(-0.034, -0.050, -0.045); R.gun.localToWorld(_inp); _inp.x -= 0.030; _inp.y -= 0.045; _inE.lerp(_inp, tap); }
  M.parent.worldToLocal(_inE); M.position.lerp(_inE, c);
  _inqc.copy(INSA_QB).slerp(INSA_QU, kf(t, S.up)).premultiply(_inqb.copy(R.root.quaternion).invert()); M.quaternion.slerp(_inqc, c);
}
function inspARRound(R, b) {             // peluru di kamar, ikut bolt
  if (R.port) { const s = b * R.travel; R.port.visible = s > 0.004; R.port.scale.z = Math.max(s, 0.001); R.port.position.z = -0.032 + s / 2; }
  inspRound.visible = b > (R.port ? 0.3 : 0.02) && ammoCount > 0; if (!inspRound.visible) return;
  if (inspRound.parent !== R.gun) R.gun.add(inspRound);
  if (R.port) return inspRound.position.set(0.0195, 0.0105, -0.034 + b * R.travel);
  inspRound.position.set(0.002, 0, R.brass[2] + 0.030 - (0.62 - b) * R.travel);
}
function inspVM(R, rock) {
  if (inspK <= 0) return 0;
  const t = inspTime(INSP), K = inspW(), root = R.root; inspPose(R, INSP, t, K);
  const look = kf(t, INSP.look) * K, hook = kf(t, INSP.hook) * K;
  if (look > 0) { _inE.copy(inspKnob(R)); R.gun.localToWorld(_inE); _inE.sub(_inp.fromArray(R.inspPort || INSP.port)); root.position.addScaledVector(_inE, -look); root.updateMatrixWorld(true); }
  const pull = kf(t, INSP.pull) * K, c = kf(t, INSP.cam) * K, M = R.mag;
  if (pull > 0) {
    M.position.y += INSP.out * pull; M.rotation.x = rock * pull; M.position.z -= 0.02 * rock * pull;
    if (c > 0) {
      _inE.set(kf(t, INSP.mx), kf(t, INSP.my), kf(t, INSP.mz)); M.parent.worldToLocal(_inE); M.position.lerp(_inE, c);
      _inqb.setFromAxisAngle(_hZ, R.inspTilt || 0).multiply(INSP_QS); _inqc.copy(INSP_QB).slerp(_inqb, kf(t, INSP.side)).premultiply(_inqb.copy(root.quaternion).invert()); M.quaternion.slerp(_inqc, c);
      if (hook > 0) {                    // letak magazen dihitung supaya ujung jempol tepat di depan tuas
        _inE.copy(inspKnob(R)); _inE.z += kf(t, INSP.hpull) * R.travel; _inE.add(INSP_TIP);
        _inp.copy(INSP_THUMB).applyQuaternion(HAND_POSE.Mag_Thumb.q).add(HAND_POSE.Mag_Thumb.v).applyQuaternion(INSP_HQ).add(R.magGrip || AK_MAGGRIP).applyQuaternion(M.quaternion);
        M.position.lerp(_inE.sub(_inp), hook);
      }
    }
  }
  return kf(t, INSP.grab) * K;
}
const INSP_HQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.45);      // telapak diputar ke belakang magazen supaya jempol bebas di antara magazen & senapan
const inspBolt = () => inspK > 0 ? kf(inspT, INSP.bolt) * inspK : 0;
const AK_MAGGRIP = new THREE.Vector3(0, -0.085, -0.016), INSP_TIP = new THREE.Vector3(-0.004, 0, -0.012), INSP_THUMB = new THREE.Vector3();   // geseran ujung jempol dari ujung tuas (ruang senapan); ujung jempol dalam ruang tangan
function inspKnob(R) {                   // ujung tuas kokang kanan saat bolt tertutup: titik paling kanan dari mesh bolt (ruang senapan)
  if (R.knob) return R.knob;
  const L = [], v = new THREE.Vector3(), inv = new THREE.Matrix4(); R.root.updateMatrixWorld(true); inv.copy(R.bolt.matrixWorld).invert(); let mx = -1;
  R.bolt.traverse(o => { if (!o.isMesh) return; const p = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : p.count; for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(o.matrixWorld).applyMatrix4(inv); L.push(v.x, v.y, v.z); if (v.x > mx) mx = v.x; } });
  const k = new THREE.Vector3(); let n = 0; for (let i = 0; i < L.length; i += 3) if (L[i] > mx - 0.010) { k.x += L[i]; k.y += L[i + 1]; k.z += L[i + 2]; n++; }
  if (n) k.divideScalar(n); R.knob = k; k.x += R.bolt.position.x; k.y += R.bolt.position.y; return k;
}
function inspTipCalc() {                 // ujung jempol pose Mag_Thumb dari kerangka tangan
  const P = HAND_POSE.Mag_Thumb, c = HAND_CFG.thumb, X = new THREE.Vector3(1, 0, 0), q = (a) => new THREE.Quaternion().setFromAxisAngle(X, -a);
  INSP_THUMB.set(0, c[1][2] * 0.7, 0).applyQuaternion(q(P.a[17])); INSP_THUMB.y += c[1][1]; INSP_THUMB.applyQuaternion(q(P.a[16])); INSP_THUMB.y += c[1][0]; INSP_THUMB.applyQuaternion(P.t).add(new THREE.Vector3(...c[0]));
}
const inspRound = new THREE.Group(); inspRound.visible = false;            // peluru di kamar: ikut tertarik bolt, terlihat dari lubang selongsong (tidak ada kalau amunisi habis)
{
  const kuning = PH_({ color: 0x4a2f0b, specular: 0x4a3a1c, shininess: 40 }), tembaga = PH_({ color: 0x3a1708, specular: 0x3a2418, shininess: 30 });
  const cy = (a, b, l, m, z) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(a, b, l, 14), m); o.rotation.x = -Math.PI / 2; o.position.z = z; inspRound.add(o); };
  cy(0.0052, 0.0056, 0.036, kuning, -0.018); cy(0.0040, 0.0052, 0.005, kuning, -0.0385); cy(0.0008, 0.0039, 0.018, tembaga, -0.050);
}
function inspChamber(R) {
  const b = inspBolt(); inspRound.visible = b > 0.02 && ammoCount > 0; if (!inspRound.visible) return;
  if (inspRound.parent !== R.gun) R.gun.add(inspRound);
  inspRound.position.set(0.003, R.flash.position.y, R.brass[2] + 0.025 - (0.95 - b) * R.travel);      // brass = tengah lubang selongsong
}
function inspThumb(pos, quat) { const h = inspK > 0 ? kf(inspT, INSP.hook) * inspK : 0; if (h > 0) handTo(HAND_L, "Mag_Thumb", pos, _inqc.copy(quat).multiply(INSP_HQ), h); }
// ----- telapak kiri menopang senapan dari bawah saat inspection -----
// Senapan berputar di atas telapak: telapak selalu di sisi bawah menurut kamera, jadi lengan tidak pernah melintang menembus senapan.
const PALM_N = 48, PALM_R = 0.085, _pmD = new THREE.Vector3(), _pmX = new THREE.Vector3(0, 0, -1), _pmY = new THREE.Vector3(), _pmM = new THREE.Matrix4(), _pmQ = new THREE.Quaternion(), _pmP = new THREE.Vector3();
function palmUkur(R) {                   // ukur jarak sumbu -> permukaan senapan (termasuk aksesori) di tiap sudut, lalu pilih letak telapak yang paling rapat
  const cy = R.flash.position.y - 0.006, inv = new THREE.Matrix4(), m = new THREE.Matrix4(), v = new THREE.Vector3(), Z0 = -0.36, NZ = 26, E = new Float32Array(NZ * PALM_N), cs = [], sn = [];
  for (let k = 0; k < PALM_N; k++) { cs.push(Math.cos(k / PALM_N * 6.28319)); sn.push(Math.sin(k / PALM_N * 6.28319)); }
  R.root.updateMatrixWorld(true); inv.copy(R.root.matrixWorld).invert();
  (function jalan(o) {
    if (o !== R.root && (!o.visible || o === R.mag || o === R.bolt || o === R.flash)) return;
    if (o.isMesh && !o.material.isMeshBasicMaterial && ![mGlove, mGloveHi, mSleeve].includes(o.material)) {
      const p = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : p.count, lihat = new Uint8Array(p.count); m.multiplyMatrices(inv, o.matrixWorld);
      for (let i = 0; i < n; i++) {
        const q = ix ? ix.getX(i) : i; if (lihat[q]) continue; lihat[q] = 1; v.fromBufferAttribute(p, q).applyMatrix4(m); const z = Math.floor((v.z - Z0) / 0.01), y = v.y - cy;
        if (z < 0 || z >= NZ || v.x * v.x + y * y > PALM_R * PALM_R) continue;
        for (let k = 0; k < PALM_N; k++) { const e = v.x * cs[k] + y * sn[k]; if (e > E[z * PALM_N + k] && Math.abs(y * cs[k] - v.x * sn[k]) < 0.034) E[z * PALM_N + k] = e; }
      }
    }
    for (const c of o.children) jalan(c);
  })(R.root);
  let best = Infinity; const T = new Float32Array(PALM_N);
  for (let z = 4; z < NZ - 4; z++) {      // lebar telapak = 8 cm di sepanjang laras
    const t = new Float32Array(PALM_N); let s = 0, tipis = Infinity;
    for (let k = 0; k < PALM_N; k++) { for (let j = -4; j < 4; j++) t[k] = Math.max(t[k], E[(z + j) * PALM_N + k]); s += t[k] / PALM_N; tipis = Math.min(tipis, t[k]); }
    const zc = Z0 + z * 0.01, nilai = s + Math.abs(zc + 0.215) * 0.12 + (tipis < 0.017 ? 0.05 : 0); if (nilai < best) { best = nilai; T.set(t); R.palmZ = zc; }
  }
  R.palmE = new Float32Array(PALM_N); R.palmY = cy;
  for (let k = 0; k < PALM_N; k++) { let a = 0; for (let j = -2; j <= 2; j++) { let b = 0; for (let i = -1; i <= 1; i++) b = Math.max(b, T[(k + j + i + PALM_N) % PALM_N]); a += b / 5; } R.palmE[k] = a; }
}
function inspPalm(R) {                   // dipanggil setelah pose senapan dipasang
  if (inspK <= 0 || !R.palmE) return; const w = kf(inspTime(INSP), INSP.fore) * inspW(); if (w <= 0) return;
  _pmD.set(0, -1, 0).applyQuaternion(_pmQ.copy(R.root.quaternion).invert()); _pmD.z = 0; _pmD.normalize();
  const a = ((Math.atan2(_pmD.y, _pmD.x) / 6.28319 + 1) % 1) * PALM_N, i = Math.floor(a), e = R.palmE[i % PALM_N] + (R.palmE[(i + 1) % PALM_N] - R.palmE[i % PALM_N]) * (a - i);
  _pmP.set(0, R.palmY, R.palmZ).addScaledVector(_pmD, e); _pmY.crossVectors(_pmD, _pmX); _pmQ.setFromRotationMatrix(_pmM.makeBasis(_pmX, _pmY, _pmD));
  handTo(HAND_L, "Palm_Open", _pmP, _pmQ, w);
}
const HAND_NOL = new THREE.Vector3();
function inspElbow(base, kiri) {         // siku ikut pose inspection (ruang kamera)
  if (inspK <= 0) return base;
  const t = inspT, w = kf(t, INSP.w) * inspK;
  if (!kiri) return _inE.copy(base).lerp(INSP_RELB, w);
  return _inE2.copy(base).lerp(INSP_LELB, w).lerp(INSP_LELB2, kf(t, INSP.side) * inspK);
}
