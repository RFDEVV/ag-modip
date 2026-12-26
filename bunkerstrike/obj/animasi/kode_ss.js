// =====================================================================
// ANIMASI KELUARGA SS / SVD-TUAS-KANAN (SS1 / SS2 / SS3 / SCAR-H / M39) — diekstraksi dari js/game.js
// Paket: s1model (ss1), ssmodel (ss2), s3model (ss3), scmodel (scarh), m39model (m39)
// Digunakan oleh: weapon id ss1, ss2, ss3, scarh, m39 (isSSType)
// Asli: baris 3183-3213 (SSL, ssRigStd), 3421-3425 (ssArm), 3426-3471 (ssVM)
// Dependensi: THREE.js, _helper.js (kf, clampV) + game.js:
//   isFiring, reloadTimer, reloadLen, reloadEmpty, adsT, renderAlpha, ssWasFiring,
//   arSpawnBrass(), arDropMag(), vmFlashLight, inspVM(), inspBolt(), inspChamber(),
//   SSL.T, SSP, HK_BOLT, clampV

const SSL = {
  T: 84,
  snd: [[13, "armagout", 0.8], [34, "magdrop", 0.65], [46, "armagin", 1], [61, "boltback", 1], [68, "boltfwd", 1]],   // [tick, suara, volume]
  gun: [[0, 0], [10, 1], [72, 1], [84, 0]],
  grab: [[2, 0], [11, 1], [47, 1], [54, 0]],
  mx: [[17, 0], [25, -0.075], [25.01, -0.12], [30, -0.12], [39, 0]],
  my: [[12, 0], [18, -0.125], [25, -0.165], [25.01, -0.36], [30, -0.34], [39, -0.125], [46, 0]],
  mz: [[17, 0], [25, 0.02], [25.01, 0.05], [30, 0.05], [39, 0]],
  mrx: [[17, 0], [25, 0.16], [25.01, 0.45], [30, 0.4], [39, 0]],
  slap: [[44, 0], [46, 1], [51, 0]],
  rh: [[51, 0], [59, 1], [69, 1], [79, 0]],              // tangan kanan: grip -> tuas -> grip
  pull: [[60, 0], [65, 1]],
  bolt: [[60, 0], [65, 1], [66.5, 1], [68.3, 0]],
  jolt: [[66.5, 0], [68.3, 1], [73, 0]]
};
const SSP = { x: -0.13, y: 0.10, z: -0.16, rx: 0.40, ry: 0.50, rz: -0.50 };      // senapan diangkat & dimiringkan saat reload, meniru foto referensi
let ssDropped = false, ssRelPrev = false, ssWasFiring = false;

// rig standar SS. Wajib: root, gun, mag, mag0, bolt (carrier + tuas kanan), travel, handle, rest, flash, reticle, ads, shot, brass.
// Opsional: ch (tuas kiri, ikut saat dikokang saja), hold (pose tangan kiri), magGrip (titik pegang magazen), grip (geser tangan kanan),
//           glass (kaca gelap ACOG), flashS (besar semburan api). Tangan dibuat otomatis kalau rh tidak diisi.
function ssRigStd(o) {
  const R = Object.assign({ ch: null, hold: "Handguard", magGrip: new THREE.Vector3(0, -0.078, -0.012), grip: new THREE.Vector3(), glass: null, flashS: 0.17 }, o);
  if (!R.rh) {
    R.rh = ssRH.clone(true); R.rfa = ssRfa.clone(true); o.gun.add(R.rh);
    R.la = ssLA.clone(true); R.lb = ssLB.clone(true); R.lfa = ssLfa.clone(true); o.root.add(R.rfa, R.la, R.lb, R.lfa);
  }
  return R;
}
const SS_RIG = ssRigStd({ root: ssRoot, gun: ss, mag: ssMagG, mag0: SS_MAG0, bolt: ssBoltG, travel: SS_TRAVEL, handle: SS_HANDLE, rest: SS_REST, flash: ssFlash, reticle: ssReticle, glass: ssGlass, ads: SS_ADS, shot: "ssshot",
  rh: ssRH, rfa: ssRfa, la: ssLA, lb: ssLB, lfa: ssLfa, brass: [0.030, 0.014, 0.002] });

function ssArm(root, fa, hand, wx, wy, wz, elbow) {       // lengan bawah dari pergelangan menuju siku
  _sa.set(wx, wy, wz).applyEuler(hand.rotation).add(hand.position); fa.position.copy(_sa);
  _sb.copy(elbow); root.worldToLocal(_sb).sub(_sa).normalize();
  fa.rotation.y = Math.atan2(_sb.x, _sb.z); fa.rotation.x = -Math.asin(_sb.y);
}

function ssVM(dt, px, py, pz, rx, ry, rz, R) {
  const ft = isFiring ? fireStep - 1 + renderAlpha : 99;
  if (isFiring) {
    if (!ssWasFiring) { vmKickYaw = (vr() - 0.5) * 0.02; arSpawnBrass(R); const s = R.flash.children[0], sc = R.flashS * (0.8 + vr() * 0.5); s.material.rotation = vr() * 6.3; s.scale.set(sc, sc, 1); }
    const k = Math.exp(-ft * 0.72) * (1 - 0.6 * adsT) * kickModel(1.40);      // acuan SS2
    pz += 0.034 * k; py += 0.004 * k; rx += 0.050 * k; ry += vmKickYaw * k; rz += vmKickYaw * 0.6 * k;
    R.flash.visible = fireStep <= 2; vmFlashLight.intensity = fireStep <= 2 ? R.flashL || 1.8 : 0;
  } else { R.flash.visible = false; vmFlashLight.intensity = 0; }
  ssWasFiring = isFiring;

  let t = 0, grab = 0, hr = 0, pull = 0, bolt = 0; const M = R.mag;
  M.position.copy(R.mag0); M.rotation.set(0, 0, 0); M.visible = true;
  if (isReloading) {
    t = clampV(reloadTimer - 1 + renderAlpha, 0, reloadLen) * SSL.T / reloadLen;
    if (!ssRelPrev) ssDropped = false;
    const g = kf(t, SSL.gun), slap = kf(t, SSL.slap), jolt = kf(t, SSL.jolt);
    ry += g * SSP.ry; rx += g * SSP.rx - slap * 0.03 + jolt * 0.02; rz += g * SSP.rz; px += g * SSP.x; py += g * SSP.y + slap * 0.008; pz += g * SSP.z - jolt * 0.008;
    grab = kf(t, SSL.grab); hr = kf(t, SSL.rh); pull = kf(t, SSL.pull); bolt = kf(t, SSL.bolt); pz += pull * hr * 0.012;
    M.position.x += kf(t, SSL.mx); M.position.y += kf(t, SSL.my); M.position.z += kf(t, SSL.mz); M.rotation.x = kf(t, SSL.mrx);
  }
  ssRelPrev = isReloading;
  R.root.position.set(px, py, pz); R.root.rotation.set(rx, ry, rz); grab = Math.max(grab, inspVM(R, 0)); bolt = Math.max(bolt, inspBolt()); inspChamber(R);
  R.bolt.position.z = Math.max(kf(ft, HK_BOLT), bolt) * R.travel;     // tuas kanan ikut bolt, juga saat menembak
  if (R.ch) R.ch.position.z = bolt * R.travel;                        // tuas kiri diam saat menembak
  if (R.glass) { R.reticle.material.opacity = clampV(adsT * 1.5, 0, 1); R.glass.material.opacity = clampV(1 - adsT * 2, 0, 1); R.glass.visible = adsT < 0.5; }   // ACOG
  else R.reticle.material.opacity = 0.35 + 0.65 * adsT;
  if (isReloading && t >= 25) {
    if (!ssDropped) { ssDropped = true; M.position.copy(R.mag0); M.position.x -= 0.075; M.position.y -= 0.165; M.position.z += 0.02; M.rotation.x = 0.16; arDropMag(R);
      M.position.copy(R.mag0); M.position.x -= 0.12; M.position.y -= 0.36; M.position.z += 0.05; M.rotation.x = 0.45; }
    if (t < 28) M.visible = false;
  }

  // tangan kiri: handguard -> magazen -> handguard
  _sa.copy(R.magGrip).applyEuler(M.rotation).add(M.position);
  R.la.position.copy(R.rest).lerp(_sa, grab); R.lb.position.copy(R.la.position); R.lb.rotation.x = M.rotation.x;
  R.lb.visible = grab > 0.5; R.la.visible = !R.lb.visible;
  // tangan kanan: grip -> memutar keluar ke sisi kanan -> tarik tuas -> grip
  _sa.copy(R.handle); _sa.z += pull * R.travel;
  R.rh.position.copy(SS_RH0).add(R.grip).lerp(_sa, hr); R.rh.position.x += Math.sin(hr * Math.PI) * 0.055;
  R.rh.rotation.set(0.342 * hr, 0, 1.86 * hr);
  R.root.updateMatrixWorld(true);
  if (R.lb.visible) ssArm(R.root, R.lfa, R.lb, -0.040, -0.022, 0.044, SS_LELBOW); else ssArm(R.root, R.lfa, R.la, 0, -0.004, 0.044, SS_LELBOW);
  ssArm(R.root, R.rfa, R.rh, 0.008, -0.045, 0.035, _ssElb.copy(SS_RELBOW).lerp(SS_RELBOW2, hr));
  ssHands(R, grab, hr, _ssElb, t);
  R.root.updateMatrixWorld(true); R.flash.getWorldPosition(vmFlashLight.position);
}
