// Helper murni (tanpa THREE) yang dipakai kode animasi keluarga senjata.
// Asli: js/game.js baris 13 (clampV), 2145 (vr), 2512-2516 (kf).
// _vs (seed vr) harus diinisialisasi seperti di game.js sebelum pemakaian pertama.

const clampV = (v, a, b) => Math.max(a, Math.min(b, v));

let _vs = 0;
function vr() {
  _vs = (_vs + 0x6D2B79F5) | 0;
  let t = Math.imul(_vs ^ (_vs >>> 15), 1 | _vs);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// Interpolasi kunci dengan easing smoothstep (3t^2 - 2t^3). t dalam tick, a = pasang [tick, nilai].
function kf(t, a) {
  if (t <= a[0][0]) return a[0][1];
  for (let i = 1; i < a.length; i++) if (t <= a[i][0]) {
    const p = a[i - 1], q = a[i];
    let u = (t - p[0]) / (q[0] - p[0]);
    u = u * u * (3 - 2 * u);
    return p[1] + (q[1] - p[1]) * u;
  }
  return a[a.length - 1][1];
}
