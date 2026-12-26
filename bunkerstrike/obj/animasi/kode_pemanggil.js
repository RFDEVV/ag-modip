// =====================================================================
// PEMANGGIL ANIMASI (wiring) — diekstraksi dari js/game.js
// Tempatkan pemanggilan VM di loop render viewmodel kamu, per frame, dengan dt = delta detik.
// Asli: baris 482-484 (keluarga), 4818-4842 (pose siap + dispatch VM), 6098-6132 (reload state + suara)

// ---------- klasifikasi keluarga ----------
const isARType = (id) => id === "ar15" || id === "hk416" || id === "mcx" || id === "komodo" || id === "m7";   // arVM + ARL
const isSSType = (id) => id === "ss1" || id === "ss2" || id === "ss3" || id === "scarh" || id === "m39";       // ssVM + SSL
const isAKType = (id) => id === "ak47" || id === "trax47" || id === "svd" || id === "ak12" || id === "asval"; // akVM + AKS / AKD
const isPis = (id) => id === "m17";                                                                          // pistolVM + PRL

// ---------- contoh pemanggilan per frame (adaptasi renderViewmodel baris 4818-4842) ----------
// const wid = WEAPONS[curW].id;
// const isPis = wid === "m17", isAR = isARType(wid), rig = AR_RIGS[wid], akRig = AK_RIGS[wid] || AK_RIG;
// const isSS = isSSType(wid);
// const BS = isSS ? SS_BASE : isPis ? P_BASE : isAR ? AR_BASE : (akRig.base || VM_BASE);
// const AD = isSS ? SS_RIGS[wid].ads : isPis ? P_ADS : isAR ? rig.ads : akRig.ads || ADS;
// let px = BS.x + (AD.x - BS.x) * adsT, ...          // lerp pose siap <-> bidik (ADS)
// ... tambahkan geseran pelarian, goyang, lipat popor, intip ...
// if (isSS) ssVM(dt, px, py, pz, rx, ry, rz, SS_RIGS[wid]);
// else if (isPis) pistolVM(dt, px, py, pz, rx, ry, rz);
// else if (isAR) arVM(dt, px, py, pz, rx, ry, rz, rig);
// else akVM(dt, px, py, pz, rx, ry, rz, akRig);

// ---------- state reload + suara (updateWeaponState baris 6098-6132) ----------
function updateWeaponStateReload() {
  const W = WEAPONS[curW];
  if (isReloading) {
    reloadTimer++;
    if (isAKType(W.id)) {
      const K = akKokang(W.id); for (const [t, n, v] of K.snd) if (Math.round(t * reloadLen / K.T) === reloadTimer) sfx(n, { vol: v });
    } else if (isSSType(W.id)) {
      for (const [t, n, v] of SSL.snd) if (Math.round(t * reloadLen / SSL.T) === reloadTimer) sfx(n, { vol: v });
    } else if (isARType(W.id)) {
      const T = reloadEmpty ? ARL.TE : ARL.T;
      for (const [t, n, v, e] of ARL.snd) if ((!e || reloadEmpty) && Math.round(t * reloadLen / T) === reloadTimer) sfx(n, { vol: v });
    } else {
      if (reloadTimer === 7) sfx("pmagout", { vol: 0.8 });
      else if (reloadTimer === 17) sfx("magdrop", { vol: 0.4 });
      else if (reloadTimer === 30) sfx("pmagin");
      else if (reloadEmpty && reloadTimer === 41) sfx("pslide");
    }
    if (reloadTimer > reloadLen) { isReloading = false; reloadTimer = 0; ammoCount = isiMagazen(W); }
  }
}
