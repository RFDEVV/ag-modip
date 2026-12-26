// =====================================================================
// ANIMASI PISTOL M17 — diekstraksi dari js/game.js baris 2668-2747
// Paket yang pakai: (tangan viewmodel pistoler dibuat prosedural di game.js;
//                    OBJ handmodel = mesh tangan, tidak animasi VM ini)
// Digunakan oleh: weapon id "m17" (isPis)
// Dependensi: THREE.js, _helper.js (kf, clampV, vr) + variabel/objek game.js:
//   isFiring, reloadTimer, reloadLen, reloadEmpty, ammoCount, isReloading,
//   vmWasFiring, vmKickYaw, fireStep, renderAlpha, adsT, pvmFlash, vmFlashLight,
//   pisRoot, pslideG, pmagG, pBrassPool, pSpawnBrass(), pDropMag(), plh, plfa,
//   pisHands(), PLH_REST, PLH_POUCH, PGRIP_P, PGRIP_RX, MAGP0_Y, droppedMags, vmScene

// ----- animasi pistol (tick 60Hz) -----
const P_BASE = { x: 0.075, y: -0.090, z: -0.34, ry: 0.22, rx: 0.07 };   // posisi pinggul (kanan bawah layar)
const P_ADS = { x: 0.0, y: -0.0300, z: -0.37, ry: 0.0, rx: 0.0 };       // bidik: pejera depan & belakang sejajar crosshair
const PRL = {
  roll: [[0, 0], [6, -0.32], [28, -0.30], [33, -0.06], [40, 0]],
  pitch: [[0, 0], [6, 0.17], [28, 0.15], [33, 0.04], [40, 0]],
  yaw: [[0, 0], [6, 0.10], [28, 0.08], [34, 0.02], [40, 0]],
  gy: [[0, 0], [6, 0.035], [28, 0.03], [34, 0.005], [40, 0]],
  gx: [[0, 0], [6, -0.035], [28, -0.03], [34, -0.005], [40, 0]],
  oldMag: [[0, 0], [6, 0], [12, -0.17]],
  newMag: [[20, -0.22], [28, -0.075], [31, 0]],
  away: [[0, 0], [3, 0], [10, 1], [20, 1], [22, 0]],
  onMag: [[17, 0], [21, 1], [31, 1], [36, 0]],
  slap: [[29, 0], [31, 1], [35, 0]],
  release: [[40, 0], [41, 1], [46, 0]]
};
const PFIRE_SLIDE = [[0, 0], [0.7, 1], [1.6, 1], [3.2, 0]];
let pDropped = false, pRelPrev = false;
const _pe = new THREE.Euler(), _pv = new THREE.Vector3(), _pv2 = new THREE.Vector3();
function pSpawnBrass() {
  const s = pBrassPool.find(b => b.life <= 0) || pBrassPool[0];
  pisRoot.updateMatrixWorld(true);
  s.position.set(0.012, 0.019, -0.009); pslideG.localToWorld(s.position);
  s.vel.set(0.75 + vr() * 0.5, 0.85 + vr() * 0.45, 0.1 + vr() * 0.3); s.spin.set(vr() * 25, vr() * 25, vr() * 25);
  s.life = 0.8; s.visible = true;
}
function pDropMag() {
  pisRoot.updateMatrixWorld(true);
  const c = pmagG.clone(true); pmagG.getWorldPosition(c.position); pmagG.getWorldQuaternion(c.quaternion);
  c.vel = new THREE.Vector3(-0.05, -0.35, 0.1); c.spin = new THREE.Vector3(0.6, 0.3, -0.9); c.life = 1.0;
  vmScene.add(c); droppedMags.push(c);
}
function pistolVM(dt, px, py, pz, rx, ry, rz) {
  // ----- tembak: slide mundur, muzzle flip, flash -----
  let slide = 0;
  if (isFiring) {
    const ft = fireStep - 1 + renderAlpha;
    if (!vmWasFiring) {
      vmKickYaw = (vr() - 0.5) * 0.035; pSpawnBrass();
      pflashA.material.rotation = vr() * 6.3; pflashB.material.rotation = vr() * 6.3;
      const sc = 0.8 + vr() * 0.45; pflashA.scale.set(0.10 * sc, 0.10 * sc, 1); pflashB.scale.set(0.17 * sc, 0.17 * sc, 1);
    }
    const k = Math.exp(-ft * 0.55) * (1 - 0.45 * adsT);
    pz += 0.032 * k; py += 0.010 * k; rx += 0.19 * k; ry += vmKickYaw * k; rz += vmKickYaw * 0.8 * k;
    slide = kf(ft, PFIRE_SLIDE);
    pvmFlash.visible = fireStep <= 2; vmFlashLight.intensity = fireStep <= 2 ? 1.8 : 0;
  } else { pvmFlash.visible = false; vmFlashLight.intensity = 0; }
  vmWasFiring = isFiring;
  pvmFlash.getWorldPosition(vmFlashLight.position);

  // ----- reload: miringkan, buang magazen, tangan kiri ambil magazen baru, masukkan, slide release -----
  let mY = MAGP0_Y, magVis = true, away = 0, onMag = 0, t = 0;
  if (isReloading) {
    t = clampV(reloadTimer - 1 + renderAlpha, 0, reloadLen);
    if (!pRelPrev) pDropped = false;
    rz += kf(t, PRL.roll); rx += kf(t, PRL.pitch); ry += kf(t, PRL.yaw); py += kf(t, PRL.gy); px += kf(t, PRL.gx);
    const slap = kf(t, PRL.slap); py += slap * 0.006; rx -= slap * 0.03;
    mY += t < 14 ? kf(t, PRL.oldMag) : kf(t, PRL.newMag);
    if (t >= 12 && !pDropped) { pDropped = true; pDropMag(); }
    magVis = !(t >= 12 && t < 20);
    away = kf(t, PRL.away); onMag = kf(t, PRL.onMag);
    if (reloadEmpty) { const j = kf(t, PRL.release); rx += j * 0.05; pz += j * 0.012; }
  }
  pRelPrev = isReloading;
  const locked = ammoCount === 0 && (!isReloading || (reloadEmpty && t < 40));   // slide terkunci di belakang saat magazen kosong

  pisRoot.position.set(px, py, pz); pisRoot.rotation.set(rx, ry, rz);
  pslideG.position.z = Math.max(slide, locked ? 1 : 0) * 0.040;
  pmagG.position.y = mY; pmagG.visible = magVis;

  _pv.copy(PLH_REST);
  if (away > 0.001) _pv.lerp(PLH_POUCH, away);
  if (onMag > 0.001) { _pe.set(PGRIP_RX, 0, 0); _pv2.set(-0.006, mY - 0.122, 0.004).applyEuler(_pe).add(PGRIP_P); _pv.lerp(_pv2, onMag); }
  if (dt > 0 && isReloading) plh.position.lerp(_pv, Math.min(1, dt * 30)); else plh.position.copy(_pv);
  plh.rotation.set(PGRIP_RX + 0.8 * away * (1 - onMag), 0, -1.25 * onMag);
  _pv2.set(-0.010, -0.040, 0.034).applyEuler(plh.rotation).add(plh.position); plfa.position.copy(_pv2);
  _pv.set(-0.30, -0.36, 0.45).sub(_pv2).normalize();
  plfa.rotation.y = Math.atan2(_pv.x, _pv.z); plfa.rotation.x = -Math.asin(_pv.y);
  pisHands(mY, away, onMag);
}
