// =====================================================================
// ANIMASI KELUARGA AR (AR-15 / HK416 / MCX / Komodo / M7) — diekstraksi dari js/game.js
// Paket: armodel (ar15), hkmodel (hk416), mcmodel (mcx), kmmodel (komodo), m7model (m7)
// Digunakan oleh: weapon id ar15, hk416, mcx, komodo, m7 (isARType)
// Asli: baris 2898-2941 (ARL, arRigStd, brass), 2948-3016 (arVM), 3952-3965 (arHands)
// Dependensi: THREE.js, _helper.js (kf, clampV) + game.js:
//   isFiring, reloadTimer, reloadLen, reloadEmpty, ammoCount, isReloading, adsT, renderAlpha,
//   arWasFiring, vmKickYaw, fireStep, kickModel(), arSpawnBrass(), arDropMag(), arHands(),
//   vmFlashLight, ARL.T/ARL.TE, clampV

const HK_BOLT = [[0, 0], [1.1, 1], [1.7, 1], [4.0, 0]], HK_BOLT_TRAVEL = 0.0905;   // siklus bolt per tembakan (tick)

const AR_BASE = { x: 0.12, y: -0.135, z: -0.47, ry: 0.07, rx: 0.03 };
const ARL = {
  T: 50, TE: 68, chTravel: 0.068,        // lama biasa / kosong, tarikan penuh charging handle (meter)
  snd: [[9, "armagout", 0.8], [17, "magdrop", 0.65], [31, "armagin", 1], [42, "archback", 0.9, 1], [47, "archfwd", 1, 1]],   // [tick, suara, volume, 1 = hanya saat kosong]
  roll: [[0, 0], [7, -0.30], [30, -0.28], [35, -0.06], [40, 0]],
  pitch: [[0, 0], [7, 0.09], [30, 0.08], [35, 0.02], [40, 0]],
  yaw: [[0, 0], [7, 0.10], [30, 0.08], [36, 0]],
  gy: [[0, 0], [7, 0.030], [30, 0.025], [36, 0]],
  gx: [[0, 0], [7, -0.020], [30, -0.020], [36, 0]],
  oldMag: [[0, 0], [8, 0], [15, -0.20]],
  newMag: [[19, -0.24], [28, -0.06], [31, 0]],
  away: [[0, 0], [3, 0], [10, 1], [20, 1], [22, 0]],
  onMag: [[17, 0], [21, 1], [31, 1], [35, 0]],
  slap: [[29, 0], [31, 1], [35, 0]],
  // magazen kosong: tangan kiri ke charging handle, jepit, tarik penuh ke belakang, lepas (slingshot)
  chGun: [[33, 0], [38, 1], [52, 1], [60, 0]],
  toCH: [[33, 0], [39, 1], [50, 1], [57, 0]],
  chHand: [[40, 0], [45, 1], [56, 1], [57, 0]],
  chPos: [[40, 0], [45, 1], [46.5, 1], [48, 0]],
  backRest: [[34, 0], [42, 1]]          // reload biasa: tangan kembali ke foregrip
};
const AR_FIRE_K = 6;
let arDropped = false, arRelPrev = false, arWasFiring = false;
function arSpawnBrass(R) {
  const s = brassPool.find(b => b.life <= 0) || brassPool[0];
  R.root.updateMatrixWorld(true);
  s.position.fromArray(R.brass); R.gun.localToWorld(s.position);
  s.vel.set(0.95 + vr() * 0.6, 0.7 + vr() * 0.5, 0.35 + vr() * 0.4); s.spin.set(vr() * 20, vr() * 20, vr() * 20);
  s.life = 0.9; s.visible = true;
}
function arDropMag(R) {
  R.root.updateMatrixWorld(true);
  const c = R.mag.clone(true); R.mag.getWorldPosition(c.position); R.mag.getWorldQuaternion(c.quaternion);
  c.vel = new THREE.Vector3(-0.05, -0.4, 0.05); c.spin = new THREE.Vector3(0.9, 0.2, -0.7); c.life = 1.1;
  vmScene.add(c); droppedMags.push(c);
}
function arVM(dt, px, py, pz, rx, ry, rz, R) {
  // ----- tembak: tendangan lurus ke bahu (buffer tube segaris laras), muzzle rise kecil -----
  if (isFiring) {
    const ft = fireStep - 1 + renderAlpha;
    if (!arWasFiring) {
      vmKickYaw = (vr() - 0.5) * 0.018; arSpawnBrass(R);
      R.flashA.material.rotation = vr() * 6.3; const sc = 0.8 + vr() * 0.5; R.flashA.scale.set(R.flashS * sc, R.flashS * sc, 1);
    }
    const k = Math.exp(-ft * 0.75) * (1 - 0.55 * adsT) * kickModel(1.43);      // acuan HK416
    pz += 0.032 * k; py += 0.004 * k; rx += 0.045 * k; ry += vmKickYaw * k; rz += vmKickYaw * 0.6 * k;
    R.flash.visible = fireStep <= 2; vmFlashLight.intensity = fireStep <= 2 ? R.flashL : 0;
  } else { R.flash.visible = false; vmFlashLight.intensity = 0; }
  arWasFiring = isFiring;
  R.flash.getWorldPosition(vmFlashLight.position);

  // ----- reload -----
  let mY = 0, magVis = true, away = 0, onMag = 0, toCH = 0, chHand = 0, chPos = 0, t = 0;
  if (isReloading) {
    t = clampV(reloadTimer - 1 + renderAlpha, 0, reloadLen) * (reloadEmpty ? ARL.TE : ARL.T) / reloadLen;
    if (!arRelPrev) arDropped = false;
    rz += kf(t, ARL.roll); rx += kf(t, ARL.pitch); ry += kf(t, ARL.yaw); py += kf(t, ARL.gy); px += kf(t, ARL.gx);
    const slap = kf(t, ARL.slap); py += slap * 0.005; rx -= slap * 0.02;
    mY = t < 16 ? kf(t, ARL.oldMag) : kf(t, ARL.newMag);
    if (t >= 15 && !arDropped) { arDropped = true; arDropMag(R); }
    magVis = !(t >= 15 && t < 19);
    away = kf(t, ARL.away); onMag = kf(t, ARL.onMag);
    if (reloadEmpty) {
      const cg = kf(t, ARL.chGun); rz += cg * 0.10; ry -= cg * 0.05; rx += cg * 0.06; py += cg * 0.012;   // senapan dimiringkan sedikit agar charging handle terjangkau
      toCH = kf(t, ARL.toCH); chHand = kf(t, ARL.chHand); chPos = kf(t, ARL.chPos);
    }
  }
  arRelPrev = isReloading;

  R.root.position.set(px, py, pz); R.root.rotation.set(rx, ry, rz);
  const insp = inspAR(R); if (insp) { onMag = Math.max(onMag, INSA_S.grab * (1 - away)); chPos = Math.max(chPos, INSA_S.chPos); inspARRound(R, INSA_S.chPos); }
  R.mag.position.copy(R.mag0).addScaledVector(AR_MAGAX, -mY); R.mag.rotation.set(0, 0, 0); R.mag.visible = magVis; if (insp) inspARMag(R);
  R.ch.position.z = chPos * ARL.chTravel;
  if (R.bolt) {
    // bolt: bergerak tiap tembakan, terkunci di belakang saat magazen kosong, ikut charging handle saat dikokang
    const ft = isFiring ? fireStep - 1 + renderAlpha : 99, locked = ammoCount === 0 && (!isReloading || (reloadEmpty && t < 46.5));
    const cyc = locked && ft > 1.2 ? 1 : kf(ft, HK_BOLT);
    R.bolt.position.z = Math.max(cyc, chPos) * R.travel;
  }
  if (R.flip) { const q = clampV(adsT * 1.25, 0, 1), e = q * q * (3 - 2 * q); R.flip.rotation.z = -2.75 * e; R.flip.position.y = HK_HINGE.y - 0.05 * e; }   // magnifier dilipat agar sight bisa dipakai
  if (R.cover) {      // penutup jendela: terbuka oleh bolt pada tembakan / kokangan pertama, lalu tetap terbuka
    if (R.coverT < 1 && (isFiring || chPos > 0 || R.coverT > 0)) R.coverT = Math.min(1, R.coverT + dt * 16);
    R.cover.rotation.z = R.coverOpen * R.coverT;
  }
  if (R.glass) { R.reticle.material.opacity = clampV(adsT * 1.5, 0, 1); R.glass.material.opacity = clampV(1 - adsT * 2, 0, 1); R.glass.visible = adsT < 0.5; }   // ACOG
  else R.reticle.material.opacity = 0.35 + 0.65 * adsT;

  // tangan kiri: foregrip -> kantong magazen -> pegang magazen baru -> (kosong) charging handle -> foregrip
  _pv.copy(R.rest);
  if (away > 0.001) _pv.lerp(AR_LH_POUCH, away);
  if (onMag > 0.001) { _pv2.copy(R.mag.position).addScaledVector(AR_MAGAX, R.magHold); _pv2.x -= 0.006; _pv.lerp(_pv2, onMag); }
  if (toCH > 0.001) { _pv2.copy(R.chHand); _pv2.z += chHand * ARL.chTravel; _pv.lerp(_pv2, toCH); }
  if (dt > 0 && isReloading) R.lh.position.lerp(_pv, Math.min(1, dt * 30)); else R.lh.position.copy(_pv);
  R.lh.rotation.set(0.7 * away * (1 - onMag) + 1.35 * toCH, -0.35 * toCH, -1.25 * onMag);
  let under = false;
  if (R.lu && R.under) {           // tanpa foregrip: telapak terbuka di bawah handguard, berganti kepalan saat meraih magazen / charging handle
    under = Math.max(away, onMag, toCH) < 0.4; R.lu.visible = under; R.lh.visible = !under;
    if (under) { R.lu.position.copy(R.lh.position); if (!isReloading) R.lu.position.copy(R.under); }
  }
  if (under) _pv2.set(0, -0.004, 0.044).add(R.lu.position); else _pv2.set(-0.024, -0.040, 0.044).applyEuler(R.lh.rotation).add(R.lh.position);
  R.lfa.position.copy(_pv2);
  _pv.set(-0.30, -0.34, 0.30).sub(_pv2).normalize();
  R.lfa.rotation.y = Math.atan2(_pv.x, _pv.z); R.lfa.rotation.x = -Math.asin(_pv.y);
  arHands(R, away, onMag, toCH, chHand);
}

// ----- tangan AR: foregrip / handguard -> kantong -> magazen -> charging handle -----
const HAND_AR_E = new THREE.Vector3(-0.30, -0.34, 0.30);
function arHands(R, away, onMag, toCH, chHand) {
  if (R.under) handTo(HAND_L, R.hold || "Handguard", R.under); else handTo(HAND_L, "Vertical_Grip", R.rest);
  handTo(HAND_L, "Reach", AR_LH_POUCH, null, away);
  handTo(HAND_L, "Magazine", _ha.copy(AR_MAGAX).multiplyScalar(R.magGrip || 0.045).applyQuaternion(R.mag.quaternion).add(R.mag.position), hRX(0.166).premultiply(R.mag.quaternion), onMag);
  _ha.copy(R.chAt || R.chHand); _ha.z += chHand * ARL.chTravel; handTo(HAND_L, "Charging_Handle", _ha, null, toCH);
  const I = INSA_S, ins = inspK > 0;      // inspection: siku dalam ruang kamera
  if (ins) handEnd(HAND_L, R.root, R.root.localToWorld(_inE.copy(HAND_AR_E)).lerp(INSP_LELB, I.w).lerp(INSA_LELB2, I.look), true); else handEnd(HAND_L, R.root, HAND_AR_E);
  _ha.copy(AR_GRIP_P); if (R.rh) _ha.add(R.rh); handTo(HAND_R, "Pistol_Grip", _ha, hRX(AR_GRIP_RX));
  if (ins) {
    handTo(HAND_R, "Reach", INSA_AIR, null, I.air); _ha.copy(R.chAt || R.chHand); _ha.x *= -1; _ha.z += I.chHand * ARL.chTravel; handTo(HAND_R, "Charging_Handle", _ha, null, I.ch);
    handEnd(HAND_R, R.root, R.root.localToWorld(_inE.set(0.20, -0.42, 0.52)).lerp(INSP_RELB, I.w), true);
  } else handEnd(HAND_R, R.root, _hc.set(0.20, -0.42, 0.52));
}
