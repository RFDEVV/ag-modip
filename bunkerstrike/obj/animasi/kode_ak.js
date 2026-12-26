// =====================================================================
// ANIMASI KELUARGA AK (AK-47 / TRAX47 / SVD / AK-12 / AS VAL) — diekstraksi dari js/game.js
// Paket: akmodel (ak47), txmodel (trax47), svdmodel (svd), ak12model (ak12), avmodel (asval)
// Digunakan oleh: weapon id ak47, trax47, svd, ak12, asval (isAKType)
//   - SVD: KOKANG AK LAMA (AKS).   - AK-12 / AS VAL / TRAX47 / AK-47: KOKANG AK TAKTIS (AKD)
// Asli: baris 3480-3536 (AKS, akRigStd, rig), 3546-3575 (AKD), 3578-3604 (lempar/tangan/panjang), 3605-3664 (akVM)
// Dependensi: THREE.js, _helper.js (kf, clampV, vr) + game.js:
//   isFiring, reloadTimer, reloadLen, ammoCount, isReloading, adsT, renderAlpha, vmWasFiring,
//   vmSpawnBrass(), akdLempar(), akdHands(), akHands(), vmFlashLight, inspVM(), inspBolt(), inspChamber(),
//   AKS.T/AKD.T, AKS/AKD, akKokang(), R.taktis, clampV, vr

// =====================================================================
// STANDAR KOKANG AK (lama) - sekarang hanya SVD; AK-47, TRAX47, AK-12, AS VAL memakai KOKANG AK TAKTIS (lihat AKD di bawah)
// Meniru video referensi: angkat miring (sisi kiri terlihat) -> cabut magazen -> pasang magazen ->
// tangan KIRI lewat atas, jempol mengait tuas kanan -> tarik sambil senapan turun -> muncul dari kiri bawah -> siap.
// Waktu dalam tick 0..AKS.T; lama sebenarnya = WEAPONS.reloadT (animasi & suara ikut menyesuaikan).
const AKS = {
  T: 100,
  // pose senapan (tambahan terhadap pose siap)
  px: [[0, 0], [10, -0.005], [57, -0.010], [64, -0.020], [71, -0.030], [78, -0.30], [86, -0.19], [93, -0.05], [100, 0]],
  py: [[0, 0], [10, 0.060], [49, 0.055], [54, 0.070], [57, 0.055], [64, 0.040], [71, -0.060], [78, -0.20], [86, -0.06], [93, 0.005], [100, 0]],
  pz: [[0, 0], [10, 0.185], [64, 0.185], [71, 0.170], [78, 0.10], [86, 0.04], [100, 0]],
  rx: [[0, 0], [10, 0.72], [49, 0.74], [54, 0.77], [57, 0.74], [64, 0.68], [71, 0.36], [78, 0.42], [86, 0.48], [93, 0.20], [100, 0]],
  ry: [[0, 0], [10, 0.66], [64, 0.68], [71, 0.60], [78, 0.42], [86, 0.30], [93, 0.14], [100, 0]],
  rz: [[0, 0], [10, -0.05], [64, -0.08], [71, 0.05], [78, 0.60], [86, 0.75], [93, 0.30], [100, 0]],
  // magazen: dikungkit ke depan, dibawa tangan ke kiri bawah; yang baru datang dari kiri bawah
  mrx: [[12, 0], [18, 0.42], [27, 0.75], [33, 1.0], [38, 0.9], [47, 0.42], [53, 0]],
  mx: [[17, 0], [25, -0.10], [33, -0.30], [38, -0.28], [47, -0.02], [50, 0]],
  my: [[13, 0], [18, -0.020], [25, -0.10], [33, -0.40], [38, -0.40], [47, -0.045], [53, 0]],
  mz: [[13, 0], [18, -0.015], [25, -0.02], [38, 0.02], [47, -0.015], [53, 0]],
  grab: [[3, 0], [10, 1]],                                 // handguard -> magazen
  rack: [[55, 0], [63.5, 1]],                              // magazen -> tuas kokang
  bolt: [[64, 0], [69, 1], [70, 1], [71.8, 0]],
  leave: [[70, 0], [77, 1]],                               // melepas tuas, turun ke kiri bawah
  back: [[79, 0], [89, 1]],                                // kembali ke handguard
  jolt: [[70, 0], [71.8, 1], [76, 0]],
  snd: [[13, "magout", 0.8], [34, "magdrop", 0.5], [51, "magin", 1], [65, "boltback", 1], [71, "boltfwd", 1]]
};

// ----- bentuk tangan standar -----
// kait: telapak di sisi kiri receiver, jempol menyeberang di atas dust cover lalu mengait depan tuas kanan. Titik asal = tengah tuas.
function akHookHand(top) {                // top = tinggi jempol di atas tuas (melewati dust cover)
  const h = new THREE.Group();
  rb(0.030, 0.066, 0.066, 0.010, mGlove, h, -0.074, top - 0.024, 0.016);                              // telapak
  rb(0.034, 0.028, 0.040, 0.009, mGlove, h, -0.058, top - 0.001, 0.004, 0, 0, -0.35);                 // pangkal jempol
  rb(0.056, 0.0175, 0.0185, 0.006, mGlove, h, -0.024, top + 0.001, -0.0150);                          // jempol di atas cover
  rb(0.0165, top + 0.008, 0.0165, 0.006, mGlove, h, 0.0035, top / 2, -0.0150);                      // ujung jempol di depan tuas
  [[0.004, 1.0], [-0.0145, 1.1], [-0.033, 1.05], [-0.051, 0.85]].forEach(([y, L]) => {                // 4 jari terlipat di sisi kiri
    rb(0.0175, 0.0170, 0.046 * L, 0.005, mGlove, h, -0.074, top + y, -0.034, 0, -0.12, 0);
    rb(0.030, 0.0165, 0.0165, 0.005, mGloveHi, h, -0.060, top + y, -0.058 * L, 0, 0.25, 0);
  });
  rb(0.044, 0.050, 0.044, 0.010, mGlove, h, -0.080, top - 0.034, 0.052);                              // pergelangan
  return h;
}
// rig standar: o = { root, gun, mag, mag0, bolt, travel, handle, top, rest, rh, finger, flash, brass, reticle }
function akRigStd(o) {
  const R = Object.assign({ reticle: null, wrist: [-0.084, 0, 0.066] }, o);
  const h = rhG.clone(true), fa = h.children[h.children.length - 1]; h.remove(fa); h.position.add(o.rh); o.gun.add(h);   // tangan kanan tetap di grip
  vb(0.012, 0.012, 0.055, mGlove, o.gun, o.finger[0], o.finger[1], o.finger[2]);                                         // telunjuk
  R.rw = fa.position.clone().add(h.position);
  R.rfa = new THREE.Group(); R.rfa.rotation.order = "YXZ"; while (fa.children.length) R.rfa.add(fa.children[0]);
  R.lA = lhand.clone(true); R.lB = ssLB.clone(true); R.lC = o.hook || akHookHand(o.top); R.lfa = lfa.clone(true);        // A = handguard, B = magazen, C = tuas kokang
  o.root.add(R.rfa, R.lA, R.lB, R.lC, R.lfa);
  R.flashA = o.flash.children[0]; R.flashB = o.flash.children[1];
  return R;
}
const AK_RIG = akRigStd({ root: gunRoot, gun: gun, mag: magG, mag0: MAG0, bolt: boltG, travel: 0.0888, flash: vmFlash,
  handle: new THREE.Vector3(0.030, 0.0138, -0.0364).add(AK_OFF), top: 0.034, rest: new THREE.Vector3(0, -0.026 - 0.011, -0.150).add(AK_OFF),
  rh: new THREE.Vector3(0, 0.052, -0.004), hand: new THREE.Vector3(0, 0.026, -0.004), finger: [0.020, -0.071, 0.072], brass: [0.035, 0.0, -0.065] });
const TX_RIG = akRigStd({ root: txRoot, gun: tx, mag: txMagG, mag0: TX_MAG0, bolt: txBoltG, travel: 0.100, flash: txFlash, reticle: txReticle,
  handle: new THREE.Vector3(0.027, 0.0138, -0.0430).add(TX_OFF), top: 0.034, rest: new THREE.Vector3(0.0, -0.052, -0.215),
  rh: new THREE.Vector3(0, 0.026, 0.002), finger: [0.023, -0.080, 0.070], brass: [0.035, 0.0, -0.075] });
const AK_RIGS = { ak47: AK_RIG, trax47: TX_RIG }; AK_RIG.taktis = TX_RIG.taktis = true;      // taktis = KOKANG AK TAKTIS (AKD)

// =====================================================================
// KOKANG AK TAKTIS - AK-47 Vintage, TRAX47, AK-12, AS VAL (SVD tetap memakai AKS di atas)
// Meniru video "Delta Force - Hawk Ops, AK-12": senapan diputar (magazen ke kiri) -> tangan kiri menyapu magazen lama sampai terlempar ->
// magazen baru dikungkit masuk & ditekan -> tangan kiri kembali ke handguard, senapan diputar balik -> tangan KANAN lepas dari grip,
// menarik tuas kokang dari atas, lepas -> grip -> siap.
// Tick 0..AKD.T = waktu asli video (60 tick = 1 detik); lama sebenarnya = WEAPONS.reloadT (animasi & suara ikut menyesuaikan).
const AKD = {
  T: 154, lepas: 25, baru: 50,                              // lepas = magazen lama terlempar, baru = magazen baru mulai terlihat
  // pose senapan (tambahan terhadap pose siap)
  px: [[0, 0], [14, -0.020], [50, -0.005], [66, -0.020], [78, -0.020], [90, -0.075], [134, -0.075], [143, -0.030], [154, 0]],
  py: [[0, 0], [14, 0.045], [22, 0.050], [27, 0.030], [50, 0.020], [66, 0.032], [69, 0.050], [78, 0.045], [87, 0.005], [98, 0.030], [134, 0.030], [143, -0.012], [154, 0]],
  pz: [[0, 0], [14, 0.120], [78, 0.120], [90, 0.070], [134, 0.070], [154, 0]],
  rx: [[0, 0], [14, 0.80], [22, 0.84], [27, 0.70], [50, 0.64], [66, 0.68], [69, 0.78], [78, 0.74], [87, 0.36], [98, 0.45], [134, 0.45], [143, 0.14], [154, 0]],
  ry: [[0, 0], [14, 0.20], [22, 0.20], [27, 0.10], [50, 0.14], [66, 0.22], [78, 0.20], [90, 0.36], [134, 0.36], [143, 0.18], [154, 0]],
  rz: [[0, 0], [7, -0.35], [14, -0.95], [24, -1.02], [30, -0.86], [66, -0.90], [70, -1.00], [78, -0.90], [89, 0.52], [98, 0.46], [134, 0.46], [143, 0.14], [154, 0]],
  // tangan kiri: handguard -> menyapu magazen -> kantong -> magazen baru -> handguard
  swat: [[2, 0], [13, 1]],
  sz: [[13, 0.030], [21, 0.045], [26, -0.090], [30, -0.120]], sr: [[19, 0], [26, 0.55]],      // ayunan tangan: tarik sedikit, lalu sapu ke depan
  down: [[26, 0], [34, 1]],
  grab: [[42, 0], [48, 1]],
  back: [[76, 0], [89, 1]],
  // magazen lama didorong lepas (kungkit ke depan), lalu magazen baru dari kiri bawah
  mrx: [[21, 0], [25, 0.55], [25.01, 0.45], [60, 0.45], [66, 0.36], [70, 0]],
  mx: [[48, -0.16], [58, -0.06], [64, 0]],
  my: [[21, 0], [25, -0.030], [25.01, -0.46], [48, -0.46], [57, -0.15], [65, -0.045], [70, 0]],
  mz: [[21, 0], [25, -0.030], [25.01, 0.06], [48, 0.06], [57, 0], [65, -0.018], [70, 0]],
  // tangan kanan: grip -> tuas kokang lewat atas kanan -> tarik -> grip
  air: [[95, 0], [101, 1], [122, 1], [134, 0]],
  rack: [[98, 0], [106, 1], [122.5, 1], [130, 0]],
  pull: [[114, 0], [121, 1]],
  bolt: [[114, 0], [121, 1], [123.5, 1], [126, 0]],
  jolt: [[66, 0], [69, 0.7], [74, 0], [123.5, 0], [126, 1], [131, 0]],
  snd: [[2, "draw", 0.3], [23, "magout", 0.9], [46, "magdrop", 0.5], [68, "magin", 1], [84, "draw", 0.35], [115, "boltback", 1], [124.5, "boltfwd", 1], [136, "draw", 0.3]]
};
const akKokang = (id) => AK_RIGS[id] && AK_RIGS[id].taktis ? AKD : AKS;
const AKD_KANTONG = new THREE.Vector3(-0.26, -0.50, -0.26), AKD_UDARA = new THREE.Vector3(0.30, -0.10, -0.34);      // kantong magazen & ayunan tangan kanan (ruang kamera)
const AKD_LELB = new THREE.Vector3(-0.46, -0.42, -0.08), AKD_RELB = new THREE.Vector3(0.52, -0.14, -0.10), _kd = new THREE.Vector3(), _kdq = new THREE.Quaternion();
let akdLepas = false;
function akdLempar(R) {                  // magazen lama terlempar ke kiri depan sambil berputar
  arDropMag(R); const c = droppedMags[droppedMags.length - 1];
  c.vel.set(-0.40, 1.15, -0.90); c.spin.set(-9, 1.5, 2.5); c.life = 1.1;
}
function akdHands(R, M, t, bolt) {
  const S = AKD, pegang = R.hold || "Handguard", root = R.root, w = kf(t, S.swat) * (1 - kf(t, S.back));
  // ----- kiri -----
  handTo(HAND_L, pegang, R.rest);
  _kd.set(-0.046, -0.078, kf(t, S.sz)).add(R.mag0); handTo(HAND_L, "Mag_Swat", _kd, _kdq.setFromAxisAngle(INSP_Y, -kf(t, S.sr)), kf(t, S.swat));
  _kd.copy(AKD_KANTONG); root.worldToLocal(_kd); handTo(HAND_L, "Reach", _kd, null, kf(t, S.down));
  _kd.copy(AK_MAGGRIP).applyEuler(M.rotation).add(M.position); handTo(HAND_L, "Magazine", _kd, _kdq.setFromEuler(M.rotation), kf(t, S.grab));
  handTo(HAND_L, pegang, R.rest, null, kf(t, S.back));
  handEnd(HAND_L, root, _akE.copy(AK_LELBOW).lerp(AKD_LELB, w), true);
  // ----- kanan -----
  const air = kf(t, S.air), rack = kf(t, S.rack);
  _kd.set(0, -0.108, 0.102).add(R.hand || R.rh); handTo(HAND_R, "Pistol_Grip", _kd, hRX(-0.37));
  _kd.copy(AKD_UDARA); root.worldToLocal(_kd); handTo(HAND_R, "AK_Rack", _kd, null, air);
  _kd.copy(inspKnob(R)); _kd.z += (t > 123.5 ? 1 : kf(t, S.pull)) * R.travel; handTo(HAND_R, "AK_Rack", _kd, null, rack);      // tangan tertinggal di belakang saat tuas dilepas
  handEnd(HAND_R, root, _akE.copy(AK_RELBOW).lerp(AKD_RELB, air), true);
}

const AK_LELBOW = new THREE.Vector3(-0.30, -0.46, 0.02), AK_LELBOW2 = new THREE.Vector3(-0.42, -0.36, -0.02), AK_RELBOW = new THREE.Vector3(0.30, -0.50, 0.10), _akE = new THREE.Vector3();   // siku, relatif kamera
const _ka = new THREE.Vector3(), _kb = new THREE.Vector3();
function akArm(R, fa, wrist, elbow) {     // lengan bawah dari pergelangan (koordinat root) menuju siku
  fa.position.copy(wrist); _kb.copy(elbow); R.root.worldToLocal(_kb).sub(wrist).normalize();
  fa.rotation.y = Math.atan2(_kb.x, _kb.z); fa.rotation.x = -Math.asin(_kb.y);
}

function akVM(dt, px, py, pz, rx, ry, rz, R) {
  // ----- tembak -----
  let bolt = 0, k = 0;
  if (isFiring) {
    if (!vmWasFiring) { vmKickYaw = (vr() - 0.5) * 0.02; vmSpawnBrass(R); R.flashA.material.rotation = vr() * 6.3; R.flashB.material.rotation = vr() * 6.3; const sc = (0.85 + vr() * 0.4) * (R.flashK || 1); R.flashA.scale.set(0.2 * sc, 0.2 * sc, 1); R.flashB.scale.set(0.34 * sc, 0.34 * sc, 1); }
    const s = (fireStep - 1 + renderAlpha) / 8; k = Math.exp(-s * 4.2) * (1 - 0.5 * adsT) * kickModel(1.78);      // acuan AK-47
    pz += 0.045 * k * (R.glass ? 1 - 0.7 * adsT : 1); py += 0.006 * k; rx += 0.10 * k; ry += vmKickYaw * k; rz += vmKickYaw * 0.5 * k;
    bolt = Math.max(0, Math.sin(clampV(s * 2.2, 0, 1) * Math.PI)) * 0.9;
    const fn = R.flashN || 3; R.flash.visible = fireStep <= fn; vmFlashLight.intensity = fireStep <= fn ? 2.2 * (R.flashK || 1) : 0;
  } else { R.flash.visible = false; vmFlashLight.intensity = 0; }
  vmWasFiring = isFiring;

  // ----- reload: standar kokang AK -----
  const M = R.mag; let t = 0, grab = 0, rack = 0, leave = 0, back = 1;
  M.position.copy(R.mag0); M.rotation.set(0, 0, 0); M.visible = true;
  const TK = isReloading && R.taktis;
  if (TK) {                              // KOKANG AK TAKTIS (AKD)
    const S = AKD; t = clampV((reloadTimer - 1 + renderAlpha) * S.T / reloadLen, 0, S.T); if (t < S.lepas) akdLepas = false;
    const j = kf(t, S.jolt);
    px += kf(t, S.px); py += kf(t, S.py) + j * 0.004; pz += kf(t, S.pz) - j * 0.010; rx += kf(t, S.rx) + j * 0.025; ry += kf(t, S.ry); rz += kf(t, S.rz);
    M.position.x += t < S.lepas ? 0 : kf(t, S.mx); M.position.y += kf(t, S.my); M.position.z += kf(t, S.mz); M.rotation.x = kf(t, S.mrx);
    M.visible = t < S.lepas || t >= S.baru; bolt = Math.max(bolt, kf(t, S.bolt));
  } else if (isReloading) {
    t = clampV((reloadTimer - 1 + renderAlpha) * AKS.T / reloadLen, 0, AKS.T);
    const j = kf(t, AKS.jolt);
    px += kf(t, AKS.px); py += kf(t, AKS.py); pz += kf(t, AKS.pz) - j * 0.012; rx += kf(t, AKS.rx) + j * 0.03; ry += kf(t, AKS.ry); rz += kf(t, AKS.rz);
    if (R.relOff) { const w = kf(t, AKS.ry) / 0.68; px += R.relOff.x * w; py += R.relOff.y * w; pz += R.relOff.z * w; }   // senapan panjang (SVD): pose reload digeser menjauh dari kamera
    M.position.x += kf(t, AKS.mx); M.position.y += kf(t, AKS.my); M.position.z += kf(t, AKS.mz); M.rotation.x = kf(t, AKS.mrx);
    grab = kf(t, AKS.grab); rack = kf(t, AKS.rack); leave = kf(t, AKS.leave); back = kf(t, AKS.back);
    bolt = Math.max(bolt, kf(t, AKS.bolt));
  }
  R.root.position.set(px, py, pz); R.root.rotation.set(rx, ry, rz); const gi = inspVM(R, INSP.rock); bolt = Math.max(bolt, inspBolt()); inspChamber(R); R.root.updateMatrixWorld(true);
  R.bolt.position.z = bolt * R.travel;
  if (R.glass) { R.reticle.material.opacity = clampV(adsT * 1.5, 0, 1); R.glass.material.opacity = clampV(1 - adsT * 2, 0, 1); R.glass.visible = adsT < 0.5; }   // teropong (PSO-1)
  else if (R.reticle) R.reticle.material.opacity = 0.35 + 0.65 * adsT;

  if (TK) {
    if (t >= AKD.lepas && !akdLepas) { akdLepas = true; const v = M.visible; M.visible = true; M.position.copy(R.mag0); M.position.y -= 0.030; M.position.z -= 0.030; M.rotation.x = 0.55; akdLempar(R); M.visible = v; }
    akdHands(R, M, t, bolt); R.root.updateMatrixWorld(true); R.flash.getWorldPosition(vmFlashLight.position); return;
  }

  // ----- tangan kiri: handguard (A) -> magazen (B) -> tuas kokang (C) -> handguard (A) -----
  const L = !isReloading || back > 0.35 ? R.lA : rack > 0.45 ? R.lC : grab > 0.5 ? R.lB : R.lA;
  R.lA.visible = L === R.lA; R.lB.visible = L === R.lB; R.lC.visible = L === R.lC;
  _v1.copy(R.rest);
  if (isReloading) {
    _v2.set(0, -0.085, -0.016).applyEuler(M.rotation).add(M.position); _v1.lerp(_v2, grab);                        // ikut magazen
    _ka.copy(R.handle); _ka.z += bolt * R.travel * (1 - leave) + leave * 0.10; _ka.x -= leave * 0.10; _ka.y -= leave * 0.16;
    _v1.lerp(_ka, rack); const a = Math.sin(rack * Math.PI); _v1.x -= a * 0.055; _v1.y += a * 0.02; _v1.z -= a * 0.02;   // menyapu di sisi kiri receiver
    _v1.lerp(_ka.copy(R.rest), back);
  }
  L.position.copy(_v1); L.rotation.set(L === R.lB ? M.rotation.x : 0, 0, 0);
  if (L === R.lC) _ka.fromArray(R.wrist); else if (L === R.lB) _ka.set(-0.040, -0.022, 0.044); else _ka.set(0, -0.004, 0.044);
  _ka.applyEuler(L.rotation).add(L.position);
  akArm(R, R.lfa, _ka, _akE.copy(AK_LELBOW).lerp(AK_LELBOW2, rack * (1 - back)));
  _ka.copy(R.rw); akArm(R, R.rfa, _ka, AK_RELBOW);
  _ka.copy(R.handle); _ka.z += bolt * R.travel * (1 - leave) + leave * 0.10; _ka.x -= leave * 0.10; _ka.y -= leave * 0.16;
  akHands(R, M, isReloading ? grab : gi, rack, back, _ka, _akE.copy(AK_LELBOW).lerp(AK_LELBOW2, rack * (1 - back)));
  R.root.updateMatrixWorld(true); R.flash.getWorldPosition(vmFlashLight.position);
}
