const TOUCH = { f: 0, s: 0 };      // joystick HP, diisi mobile.js
const PAD = { f: 0, s: 0 };      // stik PS5, diisi gamepad.js
// =====================================================================
//  MAP DUST-INSPIRED 3D  -  data, fisika, ray, pathfinding
//  1 unit = 1 tile ~ 1.8 m.  Sumbu: x = timur, z (=pY di game) = selatan, y = atas
// =====================================================================
let BESAR = null;                           // data map besar yang aktif (Eastern Ukraine), null = map biasa. Lihat MESIN MAP BESAR
let MAP_W = 52, MAP_H = 50;                 // data peta memakai let: diganti pasangMap() saat pemain memilih map lain
const EYE = 0.9, PH = 1.0, CROUCH_PH = 0.65, CROUCH_EYE = 0.58, PR = 0.22, STEP = 0.35, SNAP = 0.3, GRAV = 16, JUMP_V = 4.3;
let SPAWN_X = 27.5, SPAWN_Y = 44.5, SPAWN_ANGLE = -Math.PI / 2, LANGIT_Y = 5;      // LANGIT_Y: di atas tinggi ini tidak ada tembok lagi
const SIGHT_RANGE = 11;

const clampV = (v, a, b) => Math.max(a, Math.min(b, v));
function grid(v) { return Array.from({ length: MAP_H }, () => new Array(MAP_W).fill(v)); }
function fillRect(g, r, v) { for (let y = r[1]; y < r[3]; y++) for (let x = r[0]; x < r[2]; x++) g[y][x] = v; }
function hash2(x, z) { let h = (x * 374761393 + z * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// ---------- area terbuka (tile) ----------
let isOpen = grid(false);
const OPEN = [
  [16, 40, 38, 48],  // T spawn
  [34, 34, 48, 44],  // outside long
  [38, 12, 47, 32],  // long A + A ramp
  [42, 32, 45, 34],  // long doors
  [47, 9, 50, 15],   // pit
  [29, 3, 47, 12],   // A site
  [20, 3, 27, 14],   // CT spawn
  [27, 6, 29, 10],   // CT -> A
  [3, 4, 16, 15],    // B site
  [16, 7, 20, 11],   // B <-> CT
  [22, 14, 26, 18],  // mid doors
  [22, 18, 31, 22],  // top mid
  [27, 12, 33, 22],  // short A / catwalk
  [22, 22, 28, 40],  // mid
  [12, 24, 18, 30],  // lower tunnels (ruang)
  [18, 26, 22, 29],  // lower tunnels -> mid
  [10, 14, 16, 24],  // lower tunnels utara
  [3, 15, 9, 44],    // upper tunnels
  [9, 36, 16, 44],   // upper tunnels -> T spawn
  [17, 12, 22, 16]   // B window alcove
];
OPEN.forEach(r => fillRect(isOpen, r, true));
isOpen[12][26] = false; isOpen[13][26] = false; isOpen[12][27] = false;   // tembok pemisah CT <-> catwalk

// ---------- tinggi lantai di tiap vertex ----------
let HV = Array.from({ length: MAP_H + 1 }, () => new Array(MAP_W + 1).fill(0));
function setH(x0, z0, x1, z1, fn) { for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) HV[z][x] = fn(x, z); }
const longH = z => z >= 18 ? 0.3 * (34 - z) / 16 : 0.3 + 0.6 * (18 - z) / 6;
setH(3, 15, 9, 34, (x, z) => clampV(0.6 * (34 - z) / 18, 0, 0.6));      // upper tunnels naik ke B
setH(10, 14, 16, 24, (x, z) => clampV(0.6 * (24 - z) / 9, 0, 0.6));     // lower tunnels naik ke B
setH(3, 4, 16, 15, () => 0.6);                                          // B site
setH(3, 4, 9, 11, (x, z) => 0.6 + 0.5 * Math.min(clampV((9 - x) / 2, 0, 1), clampV(11 - z, 0, 1))); // back plat
setH(20, 3, 27, 14, () => 0.2);                                         // CT
setH(16, 7, 20, 11, (x) => 0.6 - 0.4 * (x - 16) / 4);                   // ramp B <-> CT
setH(29, 3, 47, 12, () => 0.9);                                         // A site
setH(27, 6, 29, 10, (x) => 0.2 + 0.7 * (x - 27) / 2);                   // ramp CT -> A
setH(27, 12, 33, 18, (x, z) => 0.9 * (18 - z) / 6);                     // short A / catwalk naik
setH(17, 12, 22, 16, () => 0.2);                                        // alcove window
setH(22, 14, 26, 18, (x, z) => 0.2 * (18 - z) / 4);                     // mid doors naik ke CT
HV[12][27] = 0.2;                                                       // vertex di bawah tembok CT/catwalk
setH(38, 12, 47, 34, (x, z) => longH(z));                               // long A + A ramp
setH(47, 9, 50, 15, (x, z) => { const b = z < 12 ? 0.9 : longH(z); return b + (-0.3 - b) * clampV((x - 47) / 2, 0, 1); }); // pit

function terrainHeight(x, z) {
  if (BESAR) return tanahBesar(x, z);
  if (x < 0 || z < 0 || x >= MAP_W || z >= MAP_H) return 0;
  const ix = x | 0, iz = z | 0, u = x - ix, v = z - iz;
  const h00 = HV[iz][ix], h10 = HV[iz][ix + 1], h01 = HV[iz + 1][ix], h11 = HV[iz + 1][ix + 1];
  return u >= v ? h00 + u * (h10 - h00) + v * (h11 - h10) : h00 + v * (h01 - h00) + u * (h11 - h01);
}

// ---------- dinding: tipe + tinggi absolut ----------
const wType = grid('sandstone'), wTop = grid(3.8), floorType = grid(0), ceilTile = grid(false), ambient = grid(1);
function style(r, type, top) {
  for (let y = r[1]; y < r[3]; y++) for (let x = r[0]; x < r[2]; x++) if (!isOpen[y][x]) { if (type) wType[y][x] = type; if (top != null) wTop[y][x] = top; }
}
style([28, 2, 50, 13], 'sandstone', 3.5);
style([47, 15, 50, 34], 'sandstone', 3.8);
style([16, 0, 28, 15], 'plaster', 3.4);
style([28, 22, 38, 40], 'plaster', 3.1);
style([33, 12, 38, 22], 'plaster', 3.3);
style([33, 22, 38, 34], 'plaster', 2.9);
style([16, 22, 22, 40], 'sandstone', 3.0);
style([2, 15, 17, 46], 'dark', 3.0);
style([10, 14, 23, 31], 'dark', 3.0);
style([2, 3, 17, 15], 'plaster', 3.6);
style([34, 34, 48, 36], 'plaster', 3.0);

// lantai: 0 pasir, 1 ubin, 2 batu
fillRect(floorType, [29, 3, 47, 12], 1);
fillRect(floorType, [3, 4, 16, 15], 1);
fillRect(floorType, [20, 3, 27, 14], 1);
[[3, 15, 9, 44], [10, 14, 16, 24], [12, 24, 18, 30], [18, 26, 22, 29]].forEach(r => fillRect(floorType, r, 2));

// ---------- segmen vertikal tiap tile ----------
let segs = grid(null);
for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++)
  segs[y][x] = isOpen[y][x] ? [] : [{ b: -5, t: wTop[y][x], type: wType[y][x] }];

// atap tunnel
const CEIL_B = 2.3, CEIL_T = 2.6;
[[3, 17, 9, 36], [10, 16, 16, 24], [12, 24, 18, 30], [18, 26, 22, 29]].forEach(r => fillRect(ceilTile, r, true));
[[5, 22], [5, 29], [13, 19], [15, 27]].forEach(p => { ceilTile[p[1]][p[0]] = false; });  // skylight
for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (ceilTile[y][x]) { segs[y][x].push({ b: CEIL_B, t: CEIL_T, type: 'dark' }); ambient[y][x] = 0.5; }
for (let y = 1; y < MAP_H - 1; y++) for (let x = 1; x < MAP_W - 1; x++) if (isOpen[y][x] && !ceilTile[y][x]) {
  let near = false; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (ceilTile[y + dy][x + dx]) near = true;
  if (near) ambient[y][x] = 0.78;
}

// jendela B (sill + lintel) di x=16, baris 12..14
for (let y = 12; y <= 14; y++) segs[y][16] = [{ b: -5, t: 0.6 + 0.8, type: 'plaster' }, { b: 0.6 + 2.0, t: 3.4, type: 'plaster' }];
// lintel / ambang pintu
for (let x = 22; x <= 25; x++) segs[14][x].push({ b: 2.45, t: 3.4, type: 'plaster' });      // mid doors
for (let x = 42; x <= 44; x++) segs[32][x].push({ b: 2.5, t: 3.3, type: 'plaster' });       // long doors
for (let y = 7; y <= 10; y++) segs[y][18].push({ b: 2.4, t: 3.2, type: 'plaster' });        // lengkung B <-> CT
for (let y = 6; y <= 9; y++) segs[y][27].push({ b: 2.5, t: 3.3, type: 'plaster' });         // lengkung CT -> A
for (let x = 3; x <= 8; x++) segs[16][x].push({ b: 2.3, t: 2.6, type: 'dark' });            // mulut upper tunnels

// ---------- props ----------
let colliders = [];
let propGrid = Array.from({ length: MAP_H }, () => Array.from({ length: MAP_W }, () => []));
const renderList = [];
function terrainMin(x0, x1, z0, z1) {
  let m = 1e9;
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [(x0 + x1) / 2, (z0 + z1) / 2]]) m = Math.min(m, terrainHeight(clampV(x, 0, MAP_W - 0.001), clampV(z, 0, MAP_H - 0.001)));
  return m;
}
function addCollider(c) {
  colliders.push(c);
  for (let ty = Math.floor(c.z0); ty <= Math.floor(c.z1); ty++) for (let tx = Math.floor(c.x0); tx <= Math.floor(c.x1); tx++)
    if (tx >= 0 && ty >= 0 && tx < MAP_W && ty < MAP_H) propGrid[ty][tx].push(c);
}
function addBox(x, z, w, d, h, mat, lift, opt) {
  opt = opt || {}; lift = lift || 0;
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
  const base = terrainMin(x0, x1, z0, z1) + lift;
  const bottom = lift ? base : base - 0.08, top = base + h;
  renderList.push({ k: 'box', x, z, w, d, y0: bottom, h: top - bottom, mat, rep: opt.rep || 0 });
  if (opt.collide !== false) addCollider({ x0, x1, z0, z1, bottom, top });
  return top;
}
const SZ = { S: [0.85, 0.6], M: [1.1, 0.85], L: [1.4, 1.1] };
function crate(x, z, s, lift) { const [w, h] = SZ[s]; return addBox(x, z, w, w, h, 'crate', lift || 0); }
function barrel(x, z) {
  const r = 0.28, h = 0.75, base = terrainMin(x - r, x + r, z - r, z + r);
  renderList.push({ k: 'barrel', x, z, r, y0: base - 0.05, h: h + 0.05 });
  addCollider({ x0: x - r, x1: x + r, z0: z - r, z1: z + r, bottom: base, top: base + h });
}
function car(x, z, alongZ) {
  const w = alongZ ? 1.1 : 2.15, d = alongZ ? 2.15 : 1.1;
  const base = terrainMin(x - w / 2, x + w / 2, z - d / 2, z + d / 2);
  renderList.push({ k: 'car', x, z, alongZ, y0: base });
  addCollider({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, bottom: base, top: base + 0.95 });
}
function leaf(x, z, w, d) { addBox(x, z, w, d, 2.2, 'blue', 0, { collide: false }); }

// T spawn
crate(22.5, 44.5, 'M'); crate(30.5, 42.5, 'L'); crate(30.5, 42.5, 'S', 1.1); crate(19.5, 45.5, 'S'); crate(35, 41.5, 'M'); crate(26.5, 46.3, 'S');
barrel(33.5, 45.3); barrel(34.3, 45.9); barrel(17.4, 41.6);
// outside long
crate(40, 40, 'L'); crate(40, 40, 'S', 1.1); crate(44, 37.5, 'M'); crate(36.5, 36.6, 'S'); barrel(46.3, 41.5); barrel(46.9, 40.9);
// long A
addBox(38.8, 22, 1.6, 3.4, 1.35, 'container', 0, { rep: 1.8 });
crate(44, 26.5, 'M'); crate(42, 17.5, 'S'); crate(45, 15.8, 'M'); crate(41.2, 29.3, 'S');
// A site
car(42.5, 5.4, true);
crate(36.5, 6.6, 'L'); crate(36.5, 6.6, 'S', 1.1);
crate(31.5, 4.6, 'L'); crate(33.3, 4.6, 'M'); crate(31.5, 6.4, 'M');
crate(44.8, 10.3, 'L'); crate(44.8, 10.3, 'S', 1.1);
crate(30.9, 9.6, 'M'); barrel(45.4, 4.2); barrel(45.9, 5.0);
// pit
barrel(48.5, 12.5); crate(48.8, 10.6, 'S');
// CT
crate(21.8, 4.8, 'L'); crate(24.9, 9.4, 'M'); barrel(25.2, 3.8); barrel(25.8, 4.4); crate(22.2, 11.6, 'S');
crate(18.3, 14.4, 'M');
// B site
crate(4.5, 5.6, 'L'); crate(10.5, 7.6, 'L'); crate(10.5, 7.6, 'M', 1.1); crate(13.9, 11.8, 'M');
crate(6.5, 13.0, 'M'); crate(7.9, 12.4, 'S'); barrel(14.2, 5.0); barrel(14.9, 5.6);
// upper tunnels
crate(4.2, 26, 'M'); crate(7.2, 31, 'L'); crate(5, 38.4, 'S'); crate(7.2, 41.4, 'M'); crate(3.9, 20.2, 'S');
// lower tunnels
crate(13.2, 25.6, 'M'); crate(16.3, 28.3, 'L'); crate(12.6, 19, 'S'); crate(14.6, 22.2, 'M');
// mid & short
crate(24.5, 27.5, 'L'); crate(22.8, 35.6, 'M'); barrel(26.6, 31.6); crate(28.5, 19.8, 'S'); crate(30.3, 15.6, 'M'); crate(28.3, 14.0, 'L');
// daun pintu biru menempel di tembok (mid doors, long doors)
leaf(22.07, 14.6, 0.14, 1.1); leaf(22.07, 16.2, 0.14, 1.1); leaf(25.93, 14.6, 0.14, 1.1); leaf(25.93, 16.2, 0.14, 1.1);
leaf(42.07, 32.55, 0.14, 1.1); leaf(44.93, 32.55, 0.14, 1.1);

// ---------- helper fisika ----------
function circRect(x, z, r, x0, x1, z0, z1) {
  const cx = Math.max(x0, Math.min(x, x1)), cz = Math.max(z0, Math.min(z, z1)), dx = x - cx, dz = z - cz;
  return dx * dx + dz * dz < r * r;
}
function blockedAt(x, z, feet, r, ph) {
  const H = ph || PH; if (BESAR) return blockedBesar(x, z, feet, r, H);
  if (x - r < 0 || z - r < 0 || x + r >= MAP_W || z + r >= MAP_H) return true;
  const x0 = Math.floor(x - r), x1 = Math.floor(x + r), z0 = Math.floor(z - r), z1 = Math.floor(z + r);
  for (let ty = z0; ty <= z1; ty++) for (let tx = x0; tx <= x1; tx++) {
    const sg = segs[ty][tx];
    for (let i = 0; i < sg.length; i++) { const s = sg[i]; if (s.t > feet + STEP && s.b < feet + H && circRect(x, z, r, tx, tx + 1, ty, ty + 1)) return true; }
    const pl = propGrid[ty][tx];
    for (let i = 0; i < pl.length; i++) { const p = pl[i]; if (p.top > feet + STEP && p.bottom < feet + H && circRect(x, z, r, p.x0, p.x1, p.z0, p.z1)) return true; }
  }
  return false;
}
function groundAt(x, z, feet, r) {
  if (BESAR) return groundBesar(x, z, feet, r);
  let g = terrainHeight(x, z);
  const x0 = Math.floor(x - r), x1 = Math.floor(x + r), z0 = Math.floor(z - r), z1 = Math.floor(z + r);
  const lim = feet + STEP + 0.001;
  for (let ty = Math.max(0, z0); ty <= Math.min(MAP_H - 1, z1); ty++) for (let tx = Math.max(0, x0); tx <= Math.min(MAP_W - 1, x1); tx++) {
    const sg = segs[ty][tx];
    for (let i = 0; i < sg.length; i++) { const s = sg[i]; if (s.b < -1 && s.t <= lim && s.t > g && circRect(x, z, r, tx, tx + 1, ty, ty + 1)) g = s.t; }
    const pl = propGrid[ty][tx];
    for (let i = 0; i < pl.length; i++) { const p = pl[i]; if (p.top <= lim && p.top > g && circRect(x, z, r, p.x0, p.x1, p.z0, p.z1)) g = p.top; }
  }
  return g;
}
// jarak ke objek pertama yang kena (tile/lantai/props), Infinity bila bebas
function rayWorld(ox, oy, oz, dx, dy, dz, maxD) {
  if (BESAR) return rayBesar(ox, oy, oz, dx, dy, dz, maxD);
  const step = 0.06;
  for (let t = step; t <= maxD; t += step) {
    const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
    if (x < 0 || z < 0 || x >= MAP_W || z >= MAP_H) return t;
    if (y > LANGIT_Y && dy > 0) return Infinity;
    if (y < terrainHeight(x, z)) return t;
    const ix = x | 0, iz = z | 0, sg = segs[iz][ix];
    for (let i = 0; i < sg.length; i++) if (y >= sg[i].b && y <= sg[i].t) return t;
    const pl = propGrid[iz][ix];
    for (let i = 0; i < pl.length; i++) { const p = pl[i]; if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1 && y >= p.bottom && y <= p.top) return t; }
  }
  return Infinity;
}

// ---------- pathfinding (flow field BFS) ----------
let walk;
function hitungWalk() { walk = grid(false); for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
  if (!isOpen[y][x]) continue;
  const hc = terrainHeight(x + 0.5, y + 0.5); let ok = true;
  for (const p of propGrid[y][x]) {
    const ox = Math.min(p.x1, x + 1) - Math.max(p.x0, x), oz = Math.min(p.z1, y + 1) - Math.max(p.z0, y);
    if (p.top - hc > STEP && p.bottom < hc + PH && ox > 0.3 && oz > 0.3) ok = false;
  }
  walk[y][x] = ok;
} }
hitungWalk();
const INF = 32000; let LAPIS = null, flowDist = new Int16Array(MAP_W * MAP_H);
let flowTX = -1, flowTZ = -1;
function stepOk(ax, az, bx, bz) {
  if (bx < 0 || bz < 0 || bx >= MAP_W || bz >= MAP_H || !walk[bz][bx]) return false;
  if (Math.abs(terrainHeight(ax + 0.5, az + 0.5) - terrainHeight(bx + 0.5, bz + 0.5)) > 0.65) return false;
  if (ax !== bx && az !== bz) return walk[az][bx] && walk[bz][ax];
  return true;
}
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
// badan musuh (jari-jari r) bisa berjalan lurus dari titik 0 ke titik 1 tanpa tersangkut
function bodyLine(x0, z0, x1, z1, feet, r) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.1)); let f = feet;
  for (let i = 1; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n;
    if (blockedAt(x, z, f, r)) return false; f = groundAt(x, z, f, r);
  }
  return true;
}
const BODY_R = 0.22; let stand, edges;   // edges: bit ke-k = boleh pindah ke tetangga NB[k]
const tileFeet = (x, z) => groundAt(x + 0.5, z + 0.5, terrainHeight(x + 0.5, z + 0.5), BODY_R);
function hitungJalur() {
stand = grid(false); edges = new Uint8Array(MAP_W * MAP_H);
for (let z = 0; z < MAP_H; z++) for (let x = 0; x < MAP_W; x++) stand[z][x] = walk[z][x] && !blockedAt(x + 0.5, z + 0.5, tileFeet(x, z), BODY_R);
for (let z = 0; z < MAP_H; z++) for (let x = 0; x < MAP_W; x++) {
  if (!stand[z][x]) continue;
  NB.forEach(([dx, dz], k) => { const a = x + dx, b = z + dz; if (stepOk(x, z, a, b) && stand[b][a] && bodyLine(x + 0.5, z + 0.5, a + 0.5, b + 0.5, tileFeet(x, z), BODY_R)) edges[z * MAP_W + x] |= 1 << k; });
}
}
hitungJalur();
function computeFlow(tx, tz) {
  if (tx === flowTX && tz === flowTZ) return;
  flowTX = tx; flowTZ = tz; flowDist.fill(INF);
  if (tx < 0 || tz < 0 || tx >= MAP_W || tz >= MAP_H) return;
  const q = [], c0 = tz * MAP_W + tx; flowDist[c0] = 0;
  if (stand[tz][tx]) q.push(c0);
  else for (let r = 1; r < 4 && !q.length; r++) for (let z = Math.max(0, tz - r); z <= Math.min(MAP_H - 1, tz + r); z++) for (let x = Math.max(0, tx - r); x <= Math.min(MAP_W - 1, tx + r); x++)
    if (stand[z][x]) { flowDist[z * MAP_W + x] = r; q.push(z * MAP_W + x); }      // pemain di atas peti / mepet: tuju petak terdekat yang bisa diinjak
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi], cx = c % MAP_W, cz = (c / MAP_W) | 0, cd = flowDist[c];
    for (let k = 0; k < 8; k++) {
      const nx = cx - NB[k][0], nz = cz - NB[k][1]; if (nx < 0 || nz < 0 || nx >= MAP_W || nz >= MAP_H) continue;
      const ni = nz * MAP_W + nx; if (edges[ni] >> k & 1 && flowDist[ni] > cd + 1) { flowDist[ni] = cd + 1; q.push(ni); }
    }
  }
}
function flowTarget(x, z, feet) {
  const tx = Math.floor(x), tz = Math.floor(z); if (tx < 0 || tz < 0 || tx >= MAP_W || tz >= MAP_H) return null;
  const here = tz * MAP_W + tx, d0 = stand[tz][tx] ? flowDist[here] : INF; let best = INF, out = null;
  // petak tetangga yang lebih dekat ke pemain dan bisa dicapai lurus dari posisi sekarang
  for (let k = 0; k < 8; k++) {
    const nx = tx + NB[k][0], nz = tz + NB[k][1]; if (nx < 0 || nz < 0 || nx >= MAP_W || nz >= MAP_H || !stand[nz][nx]) continue;
    const d = flowDist[nz * MAP_W + nx]; if (d < best && d < d0 && bodyLine(x, z, nx + 0.5, nz + 0.5, feet, 0.2)) { best = d; out = [nx + 0.5, nz + 0.5]; }
  }
  return out || (d0 < INF && d0 > 0 ? [tx + 0.5, tz + 0.5] : null);                // tersangkut sudut: ke tengah petak dulu
}
// ---------- jalur bertingkat (jembatan, titian, lantai atas) ----------
// LAPIS: null = map satu lantai. Kalau ada: tiap petak bisa punya beberapa titik pijak dengan tinggi berbeda
// jalan lurus tanpa menabrak dan tanpa jatuh; hasil: tinggi kaki di ujung, atau null
function jalanLapis(x0, z0, f, x1, z1, r) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.1));
  for (let i = 1; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n;
    if (blockedAt(x, z, f, r)) return null; const g = groundAt(x, z, f, r); if (f - g > 0.5 || blockedAt(x, z, g, r)) return null; f = g;
  }
  return f;
}
function buatLapis() {
  const node = [], petak = Array.from({ length: MAP_W * MAP_H }, () => []), GESER = [[0, 0], [0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25], [0.25, 0.25], [-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25]];
  for (let z = 0; z < MAP_H; z++) for (let x = 0; x < MAP_W; x++) if (isOpen[z][x]) {
    const c = z * MAP_W + x;
    for (const [gx, gz] of GESER) {                             // tengah petak dulu; kalau terhalang barang, coba agak ke pinggir
      const px = x + 0.5 + gx, pz = z + 0.5 + gz, tinggi = [terrainHeight(px, pz)];
      for (const p of propGrid[z][x]) if (px > p.x0 && px < p.x1 && pz > p.z0 && pz < p.z1) tinggi.push(p.top);
      for (const h of tinggi) {
        const f = groundAt(px, pz, h, BODY_R); if (blockedAt(px, pz, f, BODY_R) || petak[c].some(i => Math.abs(node[i].f - f) < 0.7)) continue;
        petak[c].push(node.length); node.push({ x: px, z: pz, f, petak: c, mati: false });
      }
    }
  }
  const balik = node.map(() => []), maju = node.map(() => []);     // balik[b] = titik yang bisa melangkah ke b, maju[a] = tujuan dari a
  node.forEach((a, i) => {
    const ax = a.petak % MAP_W, az = (a.petak / MAP_W) | 0;
    for (const [dx, dz] of NB) {
      const bx = ax + dx, bz = az + dz; if (bx < 0 || bz < 0 || bx >= MAP_W || bz >= MAP_H) continue;
      for (const j of petak[bz * MAP_W + bx]) { const b = node[j]; if (Math.abs(b.f - a.f) > 1.7) continue; const f = jalanLapis(a.x, a.z, a.f, b.x, b.z, BODY_R); if (f !== null && Math.abs(f - b.f) < 0.36) { balik[j].push(i); maju[i].push(j); } }
    }
  });
  return { node, petak, balik, maju, jarak: new Int16Array(node.length).fill(INF), akhir: -1 };
}
function computeFlowLapis(x, z, feet) {
  const { node, petak, balik, jarak } = LAPIS, tx = Math.floor(x), tz = Math.floor(z); let s = -1, bs = 1e9;
  for (let r = 0; r < 4 && s < 0; r++) for (let b = Math.max(0, tz - r); b <= Math.min(MAP_H - 1, tz + r); b++) for (let a = Math.max(0, tx - r); a <= Math.min(MAP_W - 1, tx + r); a++) for (const i of petak[b * MAP_W + a]) {
    const n = node[i], h = feet - n.f; if (n.mati || h < -0.5) continue;
    const k = Math.hypot(n.x - x, n.z - z) + (h > 0.5 ? h * 2 : 0); if (k < bs) { bs = k; s = i; }      // lantai yang sama dengan pemain, atau di bawahnya kalau pemain melompat / di atas peti
  }
  if (s < 0 || s === LAPIS.akhir) return; LAPIS.akhir = s;
  jarak.fill(INF); jarak[s] = 0; const q = [s];
  for (let i = 0; i < q.length; i++) for (const a of balik[q[i]]) if (jarak[a] > jarak[q[i]] + 1) { jarak[a] = jarak[q[i]] + 1; q.push(a); }
}
function flowTargetLapis(x, z, feet) {
  const { node, petak, jarak } = LAPIS, tx = Math.floor(x), tz = Math.floor(z), C = []; let d0 = INF, sini = null;
  for (let b = Math.max(0, tz - 1); b <= Math.min(MAP_H - 1, tz + 1); b++) for (let a = Math.max(0, tx - 1); a <= Math.min(MAP_W - 1, tx + 1); a++) for (const i of petak[b * MAP_W + a]) {
    const n = node[i]; if (n.mati || jarak[i] >= INF || Math.abs(n.f - feet) > 1.7) continue;
    if (a === tx && b === tz && Math.abs(n.f - feet) < 0.6 && jalanLapis(x, z, feet, n.x, n.z, 0.2) !== null) { if (jarak[i] < d0) { d0 = jarak[i]; sini = n; } } else C.push(i);
  }
  C.sort((a, b) => jarak[a] - jarak[b]);
  for (const i of C) { if (jarak[i] >= d0) break; const n = node[i], f = jalanLapis(x, z, feet, n.x, n.z, 0.2); if (f !== null && Math.abs(f - n.f) < 0.25) return [n.x, n.z]; }
  return sini && d0 > 0 ? [sini.x, sini.z] : null;
}
// pengejar yang 1 detik tidak maju (tersangkut sudut) mundur dulu ke titik sebelah, lalu mencari jalan lagi
function lepasMacet(e, dist) {
  if (e.mcT > 0) { e.mcT--; return [e.mcX, e.mcZ]; }
  if (e.mcA === undefined || ++e.mcA < 60) { if (e.mcA === undefined) { e.mcA = 0; e.mcPX = e.x; e.mcPZ = e.y; } return null; }
  const diam = Math.hypot(e.x - e.mcPX, e.y - e.mcPZ) < 0.3; e.mcA = 0; e.mcPX = e.x; e.mcPZ = e.y; if (!diam || dist < 1) { e.mcN = 0; return null; } if (++e.mcN >= 4 && !e.spotted) { if (avi()) keTitikDekat(e); else spawnEnemy(e); return null; }
  const { node, petak } = LAPIS, tx = Math.floor(e.x), tz = Math.floor(e.y), C = [];
  for (let b = Math.max(0, tz - 1); b <= Math.min(MAP_H - 1, tz + 1); b++) for (let a = Math.max(0, tx - 1); a <= Math.min(MAP_W - 1, tx + 1); a++) for (const i of petak[b * MAP_W + a]) { const n = node[i]; if (!n.mati && Math.hypot(n.x - e.x, n.z - e.y) > 0.3 && jalanLapis(e.x, e.y, e.feet, n.x, n.z, 0.2) !== null) C.push(n); }
  if (!C.length) return null; const n = C[Math.floor(Math.random() * C.length)]; e.mcX = n.x; e.mcZ = n.z; e.mcT = 25; return [n.x, n.z];
}
function keTitikDekat(e) {                 // mode Army vs Insurgent: bot yang benar-benar macet digeser ke titik pijak terdekat
  let b = null, bd = 4; for (const n of LAPIS.node) if (!n.mati) { const d = Math.hypot(n.x - e.x, n.z - e.y) + Math.abs(n.f - e.feet); if (d < bd && d > 0.3) { bd = d; b = n; } }
  e.mcN = 0; if (b) { e.x = b.x; e.y = b.z; e.feet = b.f; }
}
// bot bisa lari lurus ke tujuan G?
function jalurLurus(e, G) {
  if (!LAPIS) return gridLineClear(e.x, e.y, G.x, G.y) && bodyLine(e.x, e.y, G.x, G.y, e.feet, 0.2);
  if (Math.hypot(G.x - e.x, G.y - e.y) > 14) return false;
  const f = jalanLapis(e.x, e.y, e.feet, G.x, G.y, 0.2); return f !== null && Math.abs(f - G.feet) < 0.9;
}
function walkAt(x, z) { const tx = Math.floor(x), tz = Math.floor(z); return tx >= 0 && tz >= 0 && tx < MAP_W && tz < MAP_H && walk[tz][tx]; }
function gridLineClear(x0, z0, x1, z1) {
  const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz); if (len < 0.01) return true;
  const n = Math.ceil(len / 0.2), px = -dz / len * 0.22, pz = dx / len * 0.22;
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = x0 + dx * t, z = z0 + dz * t;
    if (!walkAt(x, z) || !walkAt(x + px, z + pz) || !walkAt(x - px, z - pz)) return false;
  }
  return true;
}

// ---------- zona & label ----------
let ZONES = [
  ["PIT", 47, 9, 50, 15], ["A SITE", 29, 3, 47, 12], ["A RAMP", 38, 12, 47, 18], ["LONG A", 38, 18, 47, 32], ["LONG DOORS", 42, 32, 45, 34],
  ["OUTSIDE LONG", 34, 34, 48, 44], ["CATWALK / SHORT A", 27, 12, 33, 18], ["MID DOORS", 22, 14, 26, 18], ["TOP MID", 22, 18, 31, 22], ["MID", 22, 22, 28, 40],
  ["CT SPAWN", 20, 3, 27, 14], ["CT - B", 16, 7, 20, 11], ["B WINDOW", 17, 12, 22, 16], ["BACK PLAT", 3, 4, 9, 11], ["B SITE", 3, 4, 16, 15],
  ["LOWER TUNNELS", 10, 14, 22, 30], ["UPPER TUNNELS", 3, 15, 9, 44], ["UPPER TUNNELS", 9, 36, 16, 44], ["T SPAWN", 16, 40, 38, 48]
];
const LABELS = [["A", 38, 8], ["B", 10, 12], ["T", 27, 45], ["CT", 23, 9], ["MID", 25, 31], ["LONG", 42, 25], ["TUNNELS", 6, 30]];
let MONSTER_SPOTS = [[38, 7], [33, 8.5], [12.5, 9.5],[6, 24], [7, 38], [24.5, 24], [24.5, 34], [23, 8], [42, 26], [40, 36.5], [14, 27], [30, 17], [44, 12.5], [30, 44.5], [14, 20], [24, 19.5]];

// =====================================================================
//  BUNKER STRIKE - versi Three.js (map Dust-inspired 3D)
//  Aset PNG senjata & musuh tetap dipakai lewat canvas 2D overlay.
// =====================================================================
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlay-title");
const overlayDesc = document.getElementById("overlay-desc");
const startBtn = document.getElementById("start-btn");
document.documentElement.style.setProperty("--latar", 'url("' + BACKDROP.latar + '")');      // gambar latar layar mulai & pilih senjata
const missingWarning = document.getElementById("missing-warning");

let VIEW_W = 800;
const VIEW_H = 500;
const FOV_V = 58;

const GUN_W = 340;
const GUN_H = 250;
const MAX_AMMO = 30;
const MON_H = 1.1;

// ---------------------------------------------------------------------
//  DAFTAR SENJATA. Senjata baru: tambah satu baris di sini + model-nya di VM_ROOT.
//  Layar pilih senjata menampilkan ARMORY_SLOTS kotak; sisanya otomatis "SEGERA HADIR".
//  fireTicks: lama satu siklus tembak (tick 60Hz) untuk musuh dan senjata semi; pemain full auto memakai rpm asli di FISIKA. auto=false -> semi-otomatis
// ---------------------------------------------------------------------
const WEAPONS = [
  { id: "ak47", name: "AK-47 VINTAGE", short: "AK-47", mag: 30, auto: true, fireTicks: 8, dmgBody: 20, dmgHead: 60, reloadT: 100 },
  { id: "m39", name: "M39 EBR", short: "M39", mag: 20, auto: false, fireTicks: 10, dmgBody: 40, dmgHead: 60, reloadT: 84, adsZoom: 1.15, scope: 6 },   // 7.62x51 semi otomatis (DMR), pengganti pistol M17. Teropong PM II 3-12x50 (tampak 10x), kokang standar SS seperti SCAR-H
  { id: "ar15", name: "AR-15", short: "AR-15", mag: 30, auto: true, fireTicks: 6, dmgBody: 19, dmgHead: 60, reloadT: 50, reloadEmptyT: 68, adsZoom: 1.15, scope: 4 },   // 5.56 + peredam, teropong LPVO 4x
  { id: "hk416", name: "HK416", short: "HK416", mag: 30, auto: true, fireTicks: 6, dmgBody: 19, dmgHead: 60, reloadT: 50, reloadEmptyT: 68 },
  { id: "trax47", name: "TRAX47", short: "TRAX47", mag: 30, auto: true, fireTicks: 8, dmgBody: 20, dmgHead: 60, reloadT: 100 },   // angka sama dengan AK-47
  { id: "ss2", name: "SS2-V1", short: "SS2", mag: 30, auto: true, fireTicks: 5, dmgBody: 18, dmgHead: 60, reloadT: 84, adsZoom: 1.15, scope: 4 },   // 5.56, +/-720 peluru/menit; scope = pembesaran ACOG
  { id: "mcx", name: "MCX SPEAR-LT", short: "MCX", mag: 30, auto: true, fireTicks: 6, dmgBody: 19, dmgHead: 60, reloadT: 50, reloadEmptyT: 68, adsZoom: 1.15, scope: 4 },   // angka sama dengan HK416, ACOG seperti SS2
  { id: "ss3", name: "SS3", short: "SS3", mag: 20, auto: true, fireTicks: 7, dmgBody: 30, dmgHead: 60, reloadT: 84 },   // 7.62x51: 2 peluru badan, hentakan lebih besar, magazen 20
  { id: "scarh", name: "SCAR-H", short: "SCAR-H", mag: 20, auto: true, fireTicks: 7, dmgBody: 30, dmgHead: 60, reloadT: 84, adsZoom: 1.15, scope: 4 },   // 7.62x51: angka sama dengan SS3, optik 4x
  { id: "komodo", name: "KOMODO G7", short: "KOMODO", mag: 20, auto: true, fireTicks: 7, dmgBody: 30, dmgHead: 60, reloadT: 50, reloadEmptyT: 68 },   // 7.62x51: daya sama dengan SS3, kokang & holosight keluarga AR
  { id: "m7", name: "SIG SAUER M7", short: "M7", mag: 20, auto: true, fireTicks: 7, dmgBody: 30, dmgHead: 60, reloadT: 50, reloadEmptyT: 68, adsZoom: 1.15, scope: 4 },   // 6.8x51: angka sama dengan Komodo G7, teropong 4x
  { id: "svd", name: "SVD DRAGUNOV", short: "SVD", mag: 10, auto: false, fireTicks: 12, dmgBody: 45, dmgHead: 60, reloadT: 100, adsZoom: 1.15, scope: 6.6 },   // 7.62x54R semi otomatis: 2 peluru badan / 1 kepala, PSO-1 (mata lebih dekat dan lensa memenuhi layar -> tampak 11x), kokang standar AK
  { id: "ss1", name: "SS1-V1", short: "SS1", mag: 30, auto: true, fireTicks: 5, dmgBody: 18, dmgHead: 60, reloadT: 84 },   // 5.56, +/-720 peluru/menit: angka sama dengan SS2, pejera besi (tanpa optik)
  { id: "ak12", name: "AK-12 TACTICAL", short: "AK-12", mag: 30, auto: true, fireTicks: 8, dmgBody: 20, dmgHead: 60, reloadT: 100 },   // 5.45x39, 700 peluru/menit: angka & suara sama dengan TRAX47, holosight
  { id: "asval", name: "AS VAL TACTICAL", short: "AS VAL", mag: 30, auto: true, fireTicks: 4, dmgBody: 18, dmgHead: 60, reloadT: 100 }   // 9x39 subsonik + peredam terpadu, 900 peluru/menit, holosight, kokang standar AK
];
// ---------------------------------------------------------------------
//  FISIKA RECOIL. Angka dari asset 3D\Bahan\DATABASE SENJATA\hitung_recoil.py (berat, kaliber, mesiu).
//  rpm = laju tembak asli (0 = semi, pakai fireTicks), v = kecepatan mundur senjata (m/s), E = energi recoil (J)
//  Senjata ber-rel: v & E dihitung ulang dari aksesori yang dipasang (kuTerapkan).
//  v -> besar gerakan model senjata.  E -> tendangan kamera dan bidikan naik tiap peluru.
// ---------------------------------------------------------------------
const FISIKA = {
  ak12: { rpm: 700, v: 0.98, E: 2.1 },
  ar15: { rpm: 800, v: 0.98, E: 2.5 },
  asval: { rpm: 900, v: 1.19, E: 2.9 },
  ss1: { rpm: 650, v: 1.35, E: 4.2 },
  ss2: { rpm: 740, v: 1.45, E: 4.5 },
  hk416: { rpm: 850, v: 1.22, E: 3.7 },
  mcx: { rpm: 850, v: 1.66, E: 4.9 },
  ss3: { rpm: 740, v: 1.57, E: 8.0 },
  trax47: { rpm: 600, v: 1.63, E: 6.2 },
  ak47: { rpm: 600, v: 1.78, E: 6.8 },
  m7: { rpm: 700, v: 1.66, E: 8.8 },
  komodo: { rpm: 700, v: 2.27, E: 13.4 },
  scarh: { rpm: 600, v: 2.18, E: 12.8 },
  svd: { rpm: 0, v: 2.80, E: 17.7 },
  m39: { rpm: 0, v: 1.66, E: 10.4 },
};
const KICK_KAMERA = 0.0016, KICK_NAIK = 0.0005, KICK_PISTOL = 3;     // rad per joule; pistol tanpa popor: 3x
const kickModel = acuan => (FISIKA[WEAPONS[curW].id] ? FISIKA[WEAPONS[curW].id].v : acuan) / acuan;      // 1 = sebesar senjata acuan keluarganya
let fireLen = 6, sisaTembak = 0;      // lama siklus tembakan ini (tick); pecahan tick dibawa ke peluru berikutnya supaya rpm rata-rata tepat
function lamaSiklus(W) {
  const F = FISIKA[W.id]; if (!W.auto || !F || !F.rpm) return W.fireTicks;
  sisaTembak += 3600 / F.rpm; const n = Math.floor(sisaTembak + 1e-6); sisaTembak = Math.max(0, sisaTembak - n); return n;
}
function recoilTembak(W) {
  const F = FISIKA[W.id]; if (!F) return;
  const E = F.E * (W.id === "m17" ? KICK_PISTOL : 1), naik = E * KICK_NAIK * (F.kendali || 1);      // kendali: pengaruh grip depan (kustomisasi)
  punch += E * KICK_KAMERA;                                                       // tendangan kamera, kembali sendiri
  pPitch = Math.min(1.45, pPitch + naik * (0.8 + Math.random() * 0.4));           // bidikan naik dan menumpuk
  pAngle += (Math.random() - 0.5) * naik * 0.9;                                   // goyang kiri-kanan
}
const ARMORY_SLOTS = 15;      // jumlah kotak di layar pilih senjata
const CARRY_MAX = 2;          // senjata yang boleh dibawa ke arena
const SWAP_KILLS = 5;         // musuh yang harus dibunuh untuk setiap kali tukar senjata
let ARMORY_BOX = { x: 26.5, z: 46.3, half: 0.425, top: 0.6 };   // kotak hijau di tempat spawn
const isARType = (id) => id === "ar15" || id === "hk416" || id === "mcx" || id === "komodo" || id === "m7";   // keluarga AR: memakai STANDAR KOKANG AR (lihat ARL & arVM)
const isSSType = (id) => id === "ss1" || id === "ss2" || id === "ss3" || id === "scarh" || id === "m39";   // keluarga Pindad SS1/SS2/SS3 + SCAR-H + M39 EBR (tuas kokang kanan): memakai STANDAR KOKANG SS (lihat SSL & ssVM)
const isAKType = (id) => id === "ak47" || id === "trax47" || id === "svd" || id === "ak12" || id === "asval";   // senapan berbasis AK: memakai STANDAR KOKANG AK (lihat AKS & akVM)
const SWAP_DOWN = 10, SWAP_UP = 14;   // durasi turunkan / angkat senjata saat ganti (tick)

const gunFiles = [
  "gunfireidle.png",
  "gunfiresequence1.png", "gunfiresequence2.png", "gunfiresequence3.png", "gunfiresequence4.png",
  "gunreload1.png", "gunreload2.png", "gunreload3.png", "gunreload4.png"
];
const gunImages = [];
let missingFiles = [];

function loadSprite(src) {
  const img = new Image();
  img.loaded = false;
  img.onload = () => { img.loaded = true; };
  img.onerror = () => {
    missingFiles.push(src);
    missingWarning.innerText = "Catatan: Sebagian file PNG tidak ditemukan di folder (" + missingFiles.length + " file). Bentuk pengganti otomatis aktif.";
  };
  img.src = src;
  return img;
}

// senjata sekarang 3D (lihat bagian VIEWMODEL), PNG senjata tidak dipakai lagi

// ---------------------------------------------------------------------
//  WEBGL
// ---------------------------------------------------------------------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: document.getElementById("glCanvas"), antialias: true });
} catch (e) {
  overlayDesc.innerText = "WebGL tidak tersedia di browser ini. Coba Chrome/Edge/Firefox terbaru dan aktifkan akselerasi hardware.";
  startBtn.style.display = "none";
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(VIEW_W, VIEW_H, false);
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;           // bayangan statis, dihitung sekali
const MAX_ANISO = Math.min(MOBILE ? 4 : 8, renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
const FOG_COL = 0xd8cdb2;
scene.fog = new THREE.Fog(FOG_COL, 28, 105);
const cam = new THREE.PerspectiveCamera(FOV_V, VIEW_W / VIEW_H, 0.05, 400);
cam.rotation.order = "YXZ";

// ---------------------------------------------------------------------
//  TEXTURE PROSEDURAL (tanpa file gambar)
// ---------------------------------------------------------------------
let _seed = 20261211;
function rnd() { _seed = (_seed + 0x6D2B79F5) | 0; let t = Math.imul(_seed ^ (_seed >>> 15), 1 | _seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
function mkCanvas(w, h, fn) { const c = document.createElement("canvas"); c.width = w; c.height = h; fn(c.getContext("2d"), w, h); return c; }
function speck(x, s, n, a) { for (let i = 0; i < n; i++) { const v = rnd() < 0.5 ? 0 : 255; x.fillStyle = "rgba(" + v + "," + v + "," + v + "," + (a * rnd()).toFixed(3) + ")"; x.fillRect(rnd() * s, rnd() * s, 1 + rnd() * 2, 1 + rnd() * 2); } }
function blotches(x, s, n, rgb, a, rad) {
  for (let i = 0; i < n; i++) {
    const px = rnd() * s, py = rnd() * s, r = rad * (0.5 + rnd());
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, "rgba(" + rgb + "," + a + ")"); g.addColorStop(1, "rgba(" + rgb + ",0)");
    x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2);
  }
}
function cracks(x, s, n, a) {
  x.strokeStyle = "rgba(60,42,22," + a + ")"; x.lineWidth = 1.2;
  for (let k = 0; k < n; k++) { let px = rnd() * s, py = rnd() * s * 0.6; x.beginPath(); x.moveTo(px, py); for (let i = 0; i < 12; i++) { px += (rnd() - 0.5) * 20; py += rnd() * 11; x.lineTo(px, py); } x.stroke(); }
}
function brickWall(x, s, rows, cols, h0, sat, l0, lv) {
  const bh = s / rows, bw = s / cols;
  x.fillStyle = "#3a2e1f"; x.fillRect(0, 0, s, s);
  for (let r = 0; r < rows; r++) {
    const o = r % 2 ? bw / 2 : 0;
    for (let c = -1; c < cols; c++) {
      x.fillStyle = "hsl(" + (h0 + rnd() * 6) + "," + (sat + rnd() * 8) + "%," + (l0 + rnd() * lv) + "%)";
      x.fillRect(c * bw + o + 2, r * bh + 2, bw - 4, bh - 4);
      x.fillStyle = "rgba(255,255,255,0.08)"; x.fillRect(c * bw + o + 2, r * bh + 2, bw - 4, 3);
      x.fillStyle = "rgba(0,0,0,0.12)"; x.fillRect(c * bw + o + 2, r * bh + bh - 5, bw - 4, 3);
    }
  }
}
const CV = {};
CV.sand = mkCanvas(256, 256, (x, s) => {
  x.fillStyle = "#c9ac78"; x.fillRect(0, 0, s, s);
  blotches(x, s, 14, "150,115,65", 0.16, 60); blotches(x, s, 10, "235,210,160", 0.14, 50);
  x.strokeStyle = "rgba(120,90,50,0.10)"; x.lineWidth = 1;
  for (let i = 0; i < 18; i++) { const py = rnd() * s; x.beginPath(); x.moveTo(0, py); x.bezierCurveTo(s * 0.3, py + rnd() * 8 - 4, s * 0.7, py + rnd() * 8 - 4, s, py); x.stroke(); }
  for (let i = 0; i < 30; i++) { x.fillStyle = "rgba(90,70,45," + (0.2 + rnd() * 0.3) + ")"; x.fillRect(rnd() * s, rnd() * s, 2 + rnd() * 3, 2 + rnd() * 2); }
  speck(x, s, 9000, 0.12);
});
CV.tilefloor = mkCanvas(256, 256, (x, s) => {
  x.fillStyle = "#6e5a3b"; x.fillRect(0, 0, s, s);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = "hsl(" + (36 + rnd() * 6) + "," + (30 + rnd() * 10) + "%," + (56 + rnd() * 12) + "%)"; x.fillRect(i * 64 + 2, j * 64 + 2, 60, 60); }
  blotches(x, s, 12, "200,170,110", 0.22, 40); cracks(x, s, 3, 0.35); speck(x, s, 7000, 0.12);
});
CV.stonefloor = mkCanvas(256, 256, (x, s) => {
  x.fillStyle = "#3d352b"; x.fillRect(0, 0, s, s);
  for (let r = 0; r < 3; r++) { let px = -((r * 37) % 60); while (px < s) { const w = 60 + rnd() * 50; x.fillStyle = "hsl(32," + (10 + rnd() * 8) + "%," + (36 + rnd() * 12) + "%)"; x.fillRect(px + 2, r * 85 + 2, w - 4, 81); px += w; } }
  blotches(x, s, 10, "20,15,10", 0.22, 45); speck(x, s, 9000, 0.16);
});
CV.sandstone = mkCanvas(256, 256, (x, s) => {
  brickWall(x, s, 4, 2, 36, 34, 56, 14); blotches(x, s, 10, "110,80,45", 0.14, 50); cracks(x, s, 2, 0.4); speck(x, s, 7000, 0.14);
});
CV.plaster = mkCanvas(256, 256, (x, s) => {
  x.fillStyle = "#dac59a"; x.fillRect(0, 0, s, s);
  blotches(x, s, 14, "170,135,85", 0.16, 55); blotches(x, s, 10, "245,230,195", 0.16, 55);
  for (let i = 0; i < 5; i++) { x.fillStyle = "rgba(150,112,68," + (0.25 + rnd() * 0.25) + ")"; x.fillRect(rnd() * s, rnd() * s, 18 + rnd() * 34, 10 + rnd() * 22); }
  cracks(x, s, 4, 0.5); speck(x, s, 6000, 0.1);
});
CV.dark = mkCanvas(256, 256, (x, s) => {
  brickWall(x, s, 4, 2, 28, 16, 24, 10); blotches(x, s, 12, "15,10,6", 0.3, 55); cracks(x, s, 3, 0.5); speck(x, s, 6000, 0.12);
});
CV.roof = mkCanvas(128, 128, (x, s) => { x.fillStyle = "#b8ab92"; x.fillRect(0, 0, s, s); blotches(x, s, 8, "120,100,70", 0.2, 40); speck(x, s, 3000, 0.14); });
CV.blue = mkCanvas(256, 256, (x, s) => {
  x.fillStyle = "#2c68a8"; x.fillRect(0, 0, s, s);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    x.fillStyle = "rgba(0,0,0,.22)"; x.fillRect(14 + i * 122, 14 + j * 122, 106, 106);
    x.strokeStyle = "rgba(255,255,255,.28)"; x.lineWidth = 3; x.strokeRect(18 + i * 122, 18 + j * 122, 98, 98);
  }
  x.fillStyle = "rgba(0,0,0,.35)"; x.fillRect(s / 2 - 2, 0, 4, s);
  for (let i = 0; i < 40; i++) { x.strokeStyle = "rgba(235,235,225," + (0.1 + rnd() * 0.25) + ")"; const a = rnd() * s, b = rnd() * s; x.beginPath(); x.moveTo(a, b); x.lineTo(a + rnd() * 24 - 12, b + rnd() * 24 - 12); x.stroke(); }
  blotches(x, s, 6, "120,70,30", 0.3, 38); speck(x, s, 3500, 0.12);
});
CV.crate = mkCanvas(256, 256, (x, s) => {
  for (let i = 0; i < 5; i++) { x.fillStyle = "hsl(" + (28 + rnd() * 5) + "," + (40 + rnd() * 10) + "%," + (36 + rnd() * 8) + "%)"; x.fillRect(i * 51, 0, 51, s); x.fillStyle = "rgba(0,0,0,.38)"; x.fillRect(i * 51, 0, 2, s); }
  x.strokeStyle = "rgba(40,20,5,.25)"; for (let i = 0; i < 60; i++) { const gx = rnd() * s; x.beginPath(); x.moveTo(gx, 0); x.lineTo(gx + rnd() * 6 - 3, s); x.stroke(); }
  x.strokeStyle = "#69441f"; x.lineWidth = 26; x.strokeRect(13, 13, s - 26, s - 26);
  x.lineWidth = 18; x.beginPath(); x.moveTo(13, 13); x.lineTo(s - 13, s - 13); x.stroke();
  x.strokeStyle = "rgba(0,0,0,.35)"; x.lineWidth = 2; x.strokeRect(0, 0, s, s);
  x.fillStyle = "#24160a"; [[13, 13], [243, 13], [13, 243], [243, 243], [128, 128]].forEach(p => x.fillRect(p[0] - 3, p[1] - 3, 6, 6));
  speck(x, s, 3000, 0.15);
});
CV.metal = mkCanvas(256, 256, (x, s) => {
  x.fillStyle = "#6b5a46"; x.fillRect(0, 0, s, s);
  for (let i = 0; i < 70; i++) { x.fillStyle = "rgba(" + (150 + rnd() * 60) + ",72,30," + (0.1 + rnd() * 0.22) + ")"; x.fillRect(rnd() * s, 0, 2 + rnd() * 7, s); }
  x.fillStyle = "rgba(0,0,0,.45)"; [30, 128, 226].forEach(y => x.fillRect(0, y, s, 6));
  x.fillStyle = "#2f5d8a"; x.fillRect(0, 150, s, 40); speck(x, s, 4500, 0.18);
});
CV.container = mkCanvas(256, 256, (x, s) => {
  x.fillStyle = "#2b5f96"; x.fillRect(0, 0, s, s);
  for (let i = 0; i < s; i += 8) { x.fillStyle = "rgba(255,255,255,0.10)"; x.fillRect(i, 0, 3, s); x.fillStyle = "rgba(0,0,0,0.22)"; x.fillRect(i + 5, 0, 3, s); }
  x.fillStyle = "rgba(0,0,0,.45)"; x.fillRect(0, 0, s, 10); x.fillRect(0, s - 10, s, 10);
  x.fillStyle = "rgba(235,235,225,.55)"; x.fillRect(40, 70, 90, 8); x.fillRect(40, 88, 60, 5);
  blotches(x, s, 10, "150,80,30", 0.3, 40); for (let i = 0; i < 30; i++) { x.strokeStyle = "rgba(225,225,215," + (0.1 + rnd() * 0.3) + ")"; const a = rnd() * s, b = rnd() * s; x.beginPath(); x.moveTo(a, b); x.lineTo(a + rnd() * 30 - 15, b + rnd() * 10 - 5); x.stroke(); }
  speck(x, s, 3000, 0.12);
});
CV.window = mkCanvas(128, 256, (x, w, h) => {
  x.fillStyle = "#eadcbd"; x.beginPath(); x.moveTo(4, h - 4); x.lineTo(4, 70); x.arc(w / 2, 70, w / 2 - 4, Math.PI, 0); x.lineTo(w - 4, h - 4); x.closePath(); x.fill();
  const g = x.createLinearGradient(0, 40, 0, h); g.addColorStop(0, "#1b1713"); g.addColorStop(1, "#3a2c20");
  x.fillStyle = g; x.beginPath(); x.moveTo(16, h - 16); x.lineTo(16, 72); x.arc(w / 2, 72, w / 2 - 16, Math.PI, 0); x.lineTo(w - 16, h - 16); x.closePath(); x.fill();
  x.fillStyle = "#6b4a2a"; x.fillRect(16, 130, w / 2 - 16, h - 146); x.fillStyle = "rgba(0,0,0,.35)";
  for (let i = 0; i < 8; i++) x.fillRect(16, 134 + i * 12, w / 2 - 16, 2);
  x.fillStyle = "#cdb98f"; x.fillRect(0, h - 14, w, 14);
});
CV.doorway = mkCanvas(128, 256, (x, w, h) => {
  x.fillStyle = "#e3d3b0"; x.fillRect(0, 60, w, h - 60); x.beginPath(); x.arc(w / 2, 60, w / 2, Math.PI, 0); x.fill();
  const g = x.createLinearGradient(0, 40, 0, h); g.addColorStop(0, "#15110d"); g.addColorStop(1, "#2a2018");
  x.fillStyle = g; x.beginPath(); x.moveTo(14, h); x.lineTo(14, 66); x.arc(w / 2, 66, w / 2 - 14, Math.PI, 0); x.lineTo(w - 14, h); x.closePath(); x.fill();
});
function paintDecal(letter) {
  return mkCanvas(256, 256, (x, s) => {
    x.strokeStyle = "rgba(170,45,35,0.8)"; x.lineWidth = 16; x.beginPath(); x.arc(s / 2, s / 2, 108, 0, Math.PI * 2); x.stroke();
    x.fillStyle = "rgba(170,45,35,0.8)"; x.font = "bold 150px Arial, Helvetica, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(letter, s / 2, s / 2 + 8);
    x.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 700; i++) { x.fillStyle = "rgba(0,0,0," + (0.2 + rnd() * 0.6) + ")"; x.fillRect(rnd() * s, rnd() * s, 2 + rnd() * 9, 2 + rnd() * 5); }
  });
}
CV.decalA = paintDecal("A");
CV.decalB = paintDecal("B");
CV.puff = mkCanvas(64, 64, (x, s) => { const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, "rgba(220,200,160,0.95)"); g.addColorStop(0.5, "rgba(200,175,130,0.5)"); g.addColorStop(1, "rgba(200,175,130,0)"); x.fillStyle = g; x.fillRect(0, 0, s, s); });
CV.sun = mkCanvas(128, 128, (x, s) => { const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, "rgba(255,252,235,1)"); g.addColorStop(0.18, "rgba(255,244,205,0.95)"); g.addColorStop(0.5, "rgba(255,225,160,0.25)"); g.addColorStop(1, "rgba(255,220,150,0)"); x.fillStyle = g; x.fillRect(0, 0, s, s); });
CV.sky = mkCanvas(8, 256, (x, w, h) => {
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#2f64b0"); g.addColorStop(0.38, "#6b9bd4"); g.addColorStop(0.5, "#cfe0ee"); g.addColorStop(0.53, "#e2d8bf"); g.addColorStop(1, "#d8cdb2");
  x.fillStyle = g; x.fillRect(0, 0, w, h);
});
CV.wrap = mkCanvas(32, 32, (x, s) => {
  x.fillStyle = "#f2f2f2"; x.fillRect(0, 0, s, s);
  x.fillStyle = "#b8b8b8"; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) x.fillRect(i * 8, j * 8, 8, 8);
  x.fillStyle = "rgba(0,0,0,0.25)"; x.fillRect(0, 15, s, 2); x.fillRect(15, 0, 2, s);
});
CV.blob = mkCanvas(64, 64, (x, s) => { const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); g.addColorStop(0, "rgba(0,0,0,0.85)"); g.addColorStop(0.6, "rgba(0,0,0,0.4)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, s, s); });
const T = {};
for (const k in CV) {
  const t = new THREE.CanvasTexture(CV[k]);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = MAX_ANISO;
  T[k] = t;
}
T.sky.wrapS = T.sky.wrapT = THREE.ClampToEdgeWrapping;
T.window.wrapS = T.window.wrapT = THREE.ClampToEdgeWrapping;
T.doorway.wrapS = T.doorway.wrapT = THREE.ClampToEdgeWrapping;
T.puff.wrapS = T.puff.wrapT = THREE.ClampToEdgeWrapping;
T.sun.wrapS = T.sun.wrapT = THREE.ClampToEdgeWrapping;

// ---------- tekstur HD (base64) ----------
const NM = {}, SM = {};
function loadTex(key, srgb, clamp) {
  const t = new THREE.Texture(); const im = new Image();
  im.onload = () => { t.image = im; t.needsUpdate = true; };
  im.src = TEXDATA[key];
  t.wrapS = t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
  if (srgb) t.encoding = THREE.sRGBEncoding;
  return t;
}
["tilefloor", "stonefloor", "dark", "roof", "blue", "crate", "crateGreen", "metal", "container"].forEach(k => {
  T[k] = loadTex(k, true); NM[k] = loadTex(k + "_n", false);
  if (TEXDATA[k + "_s"]) SM[k] = loadTex(k + "_s", false);
});
["doorway", "window", "graf1", "graf2"].forEach(k => { T[k] = loadTex(k, true, true); });

function phong(map, opts) {
  return new THREE.MeshPhongMaterial(Object.assign({ map: map, specular: 0x000000, shininess: 1, side: THREE.DoubleSide }, opts || {}));
}
const TS = { sand: 4.5, tilefloor: 2.4, stonefloor: 3, sandstone: 2.0, plaster: 2.6, dark: 2.4, roof: 3 };
const WMAT = {};
for (const k in TS) WMAT[k] = phong(T[k], { vertexColors: true, normalMap: NM[k], normalScale: new THREE.Vector2(1.1, 1.1) });

// ---------------------------------------------------------------------
//  GEOMETRI DUNIA
// ---------------------------------------------------------------------
const GB = {};
function bufs(key) { return GB[key] || (GB[key] = { p: [], n: [], u: [], c: [] }); }
function tri(key, a, b, c, ua, ub, uc, ca, cb, cc) {
  const g = bufs(key);
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return;
  nx /= l; ny /= l; nz /= l;
  const P = [a, b, c], U = [ua, ub, uc], C = [ca, cb, cc];
  for (let i = 0; i < 3; i++) { g.p.push(P[i][0], P[i][1], P[i][2]); g.n.push(nx, ny, nz); g.u.push(U[i][0], U[i][1]); g.c.push(C[i], C[i], C[i]); }
}
function quad(key, v0, v1, v2, v3, u0, u1, u2, u3, c0, c1, c2, c3) {
  tri(key, v0, v1, v2, u0, u1, u2, c0, c1, c2);
  tri(key, v0, v2, v3, u0, u2, u3, c0, c2, c3);
}
function vLight(vx, vz) {
  let a = 0, n = 0, s = 0;
  for (let dz = -1; dz <= 0; dz++) for (let dx = -1; dx <= 0; dx++) {
    const x = vx + dx, z = vz + dz;
    if (x < 0 || z < 0 || x >= MAP_W || z >= MAP_H) continue;
    if (isOpen[z][x]) { a += ambient[z][x]; n++; } else s++;
  }
  return (n ? a / n : 1) * (1 - 0.07 * s) * (0.94 + 0.06 * hash2(vx * 7 + 3, vz * 13 + 1));
}
const FLOORKEY = ["sand", "tilefloor", "stonefloor"];
function emitFloors() {
  for (let ty = 0; ty < MAP_H; ty++) for (let tx = 0; tx < MAP_W; tx++) {
    if (!isOpen[ty][tx]) continue;
    const key = FLOORKEY[floorType[ty][tx]], ts = TS[key];
    const v0 = [tx, HV[ty][tx], ty], v1 = [tx, HV[ty + 1][tx], ty + 1], v2 = [tx + 1, HV[ty + 1][tx + 1], ty + 1], v3 = [tx + 1, HV[ty][tx + 1], ty];
    quad(key, v0, v1, v2, v3,
      [tx / ts, ty / ts], [tx / ts, (ty + 1) / ts], [(tx + 1) / ts, (ty + 1) / ts], [(tx + 1) / ts, ty / ts],
      vLight(tx, ty), vLight(tx, ty + 1), vLight(tx + 1, ty + 1), vLight(tx + 1, ty));
  }
}
const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]];
function emitSeg(tx, ty, s) {
  const key = s.type, ts = TS[key], deep = s.b < -1;
  for (const [dx, dz] of DIRS) {
    const nx = tx + dx, nz = ty + dz;
    if (nx < 0 || nz < 0 || nx >= MAP_W || nz >= MAP_H) continue;
    let ax, az, bx, bz;
    if (dz === -1) { ax = tx; az = ty; bx = tx + 1; bz = ty; }
    else if (dz === 1) { ax = tx + 1; az = ty + 1; bx = tx; bz = ty + 1; }
    else if (dx === -1) { ax = tx; az = ty + 1; bx = tx; bz = ty; }
    else { ax = tx + 1; az = ty; bx = tx + 1; bz = ty + 1; }
    const ns = segs[nz][nx];
    let ba, bb;
    if (deep) {
      let nt = -99; for (const q of ns) if (q.b < -1 && q.t > nt) nt = q.t;
      if (nt >= s.t - 0.001) continue;
      if (nt > -50) { ba = bb = nt; } else { ba = HV[az][ax]; bb = HV[bz][bx]; }
      if (ba >= s.t && bb >= s.t) continue;
      ba = Math.min(ba, s.t); bb = Math.min(bb, s.t);
    } else {
      let covered = false; for (const q of ns) if (q.b <= s.b + 0.01 && q.t >= s.t - 0.01) { covered = true; break; }
      if (covered) continue;
      ba = bb = s.b;
    }
    const lt = isOpen[nz][nx] ? ambient[nz][nx] : (isOpen[ty][tx] ? ambient[ty][tx] : 1);
    const cb0 = deep ? 0.62 * lt : 0.92 * lt, cb1 = cb0;
    const ct0 = deep ? (0.62 + 0.38 * clampV((s.t - ba) / 1.1, 0, 1)) * lt : lt;
    const ct1 = deep ? (0.62 + 0.38 * clampV((s.t - bb) / 1.1, 0, 1)) * lt : lt;
    const ua = (dz !== 0 ? ax : az) / ts, ub = (dz !== 0 ? bx : bz) / ts;
    quad(key, [ax, ba, az], [bx, bb, bz], [bx, s.t, bz], [ax, s.t, az],
      [ua, ba / ts], [ub, bb / ts], [ub, s.t / ts], [ua, s.t / ts], cb0, cb1, ct1, ct0);
  }
  const top = [[tx, s.t, ty], [tx, s.t, ty + 1], [tx + 1, s.t, ty + 1], [tx + 1, s.t, ty]], r = TS.roof;
  quad("roof", top[0], top[1], top[2], top[3], [tx / r, ty / r], [tx / r, (ty + 1) / r], [(tx + 1) / r, (ty + 1) / r], [(tx + 1) / r, ty / r], 1, 1, 1, 1);
  if (!deep) {
    const bt = [[tx, s.b, ty], [tx, s.b, ty + 1], [tx + 1, s.b, ty + 1], [tx + 1, s.b, ty]], l = 0.75;
    quad(key, bt[0], bt[1], bt[2], bt[3], [tx / ts, ty / ts], [tx / ts, (ty + 1) / ts], [(tx + 1) / ts, (ty + 1) / ts], [(tx + 1) / ts, ty / ts], l, l, l, l);
  }
}
function buildWorld() {
  emitFloors();
  for (let ty = 0; ty < MAP_H; ty++) for (let tx = 0; tx < MAP_W; tx++) for (const s of segs[ty][tx]) emitSeg(tx, ty, s);
  for (const key in GB) {
    const g = GB[key], geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(g.p, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(g.n, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(g.u, 2));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(g.c, 3));
    const m = new THREE.Mesh(geo, WMAT[key]);
    m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
    scene.add(m);
  }
}
buildWorld();


// ---------- mobil Mercedes W123 tua ----------
const CARTEX = (function () {
  const c = document.createElement("canvas"); c.width = c.height = 512; const x = c.getContext("2d");
  x.fillStyle = "#b8a67b"; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 70; i++) { const r = 20 + Math.random() * 90; const g = x.createRadialGradient(0, 0, 0, 0, 0, r); const a = Math.random() < 0.5 ? "255,245,215" : "120,95,60"; g.addColorStop(0, "rgba(" + a + "," + (0.05 + Math.random() * 0.09) + ")"); g.addColorStop(1, "rgba(" + a + ",0)"); x.save(); x.translate(Math.random() * 512, Math.random() * 512); x.fillStyle = g; x.fillRect(-r, -r, 2 * r, 2 * r); x.restore(); }
  for (let i = 0; i < 14; i++) { // karat
    const cx = Math.random() * 512, cy = Math.random() * 512, n = 10 + Math.random() * 30;
    for (let k = 0; k < n; k++) { const r = 1.5 + Math.random() * 7; x.fillStyle = "rgba(" + (110 + Math.random() * 40 | 0) + "," + (55 + Math.random() * 25 | 0) + ",25," + (0.12 + Math.random() * 0.3) + ")"; x.beginPath(); x.arc(cx + (Math.random() - 0.5) * 36, cy + (Math.random() - 0.5) * 22, r, 0, 7); x.fill(); }
  }
  for (let i = 0; i < 40; i++) { x.strokeStyle = "rgba(70,50,30," + (0.12 + Math.random() * 0.2) + ")"; x.lineWidth = 0.7; x.beginPath(); const a = Math.random() * 512, b = Math.random() * 512; x.moveTo(a, b); x.lineTo(a + (Math.random() - 0.5) * 70, b + (Math.random() - 0.5) * 30); x.stroke(); }
  for (let i = 0; i < 6000; i++) { x.fillStyle = "rgba(" + (Math.random() < 0.5 ? "0,0,0" : "255,255,255") + ",0.05)"; x.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.9, 0.9); t.encoding = THREE.sRGBEncoding; t.anisotropy = MAX_ANISO; return t;
})();
function buildMercy() {
  const g = new THREE.Group();
  const body = phong(CARTEX, { specular: 0x2a2a2a, shininess: 14 });
  const glass = phong(null, { color: 0x1d262a, specular: 0x667788, shininess: 60 });
  const dark = phong(null, { color: 0x151515 });
  const grey = phong(null, { color: 0x7d7a70, specular: 0x555555, shininess: 30 });
  const rim = phong(null, { color: 0x6a5d4a, specular: 0x333333, shininess: 20 });
  const lamp = phong(null, { color: 0xe4d9a8, specular: 0x888888, shininess: 50 });
  const tail = phong(null, { color: 0x8a2a20 });
  const add = (geo, m, px, py, pz, rx, ry) => { const me = new THREE.Mesh(geo, m); me.position.set(px, py, pz); if (rx) me.rotation.x = rx; if (ry) me.rotation.y = ry; me.castShadow = me.receiveShadow = true; g.add(me); return me; };
  const extr = (pts, w, bev) => {
    const sh = new THREE.Shape(); pts.forEach((p, i) => i ? sh.lineTo(p[1], p[0]) : sh.moveTo(p[1], p[0])); // x=y(tinggi) dummy, diperbaiki di bawah
    return sh;
  };
  const prism = (pts, w, bev) => { // pts: [z,y]; ekstrusi sepanjang x
    const sh = new THREE.Shape(); pts.forEach((p, i) => i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: w - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2 });
    geo.rotateY(-Math.PI / 2); geo.translate(w / 2 - bev, 0, 0); // z->x? setelah rotasi: depth sepanjang x, shape x -> z
    return geo;
  };
  const W = 0.8;
  add(prism([[-1.05, 0.14], [-1.05, 0.42], [-0.62, 0.46], [0.48, 0.44], [1.0, 0.38], [1.05, 0.3], [1.05, 0.14]], W, 0.02), body, 0, 0, 0);
  add(prism([[-0.56, 0.45], [-0.43, 0.68], [0.12, 0.69], [0.39, 0.45]], 0.7, 0.015), body, 0, 0, 0);
  const pane = (z1, y1, z2, y2, w, cx) => {
    const len = Math.hypot(z2 - z1, y2 - y1), ny = (z2 - z1) / len, nz = -(y2 - y1) / len;
    const sgn = nz * ((z2 - z1)) < 0 ? 1 : 1;
    const m = add(new THREE.PlaneGeometry(w, len), glass, 0, (y1 + y2) / 2 + ny * 0.004, (z1 + z2) / 2 + nz * 0.004);
    m.rotation.x = Math.atan2(-ny, nz); return m;
  };
  pane(0.39, 0.45, 0.12, 0.69, 0.6); // kaca depan
  pane(-0.56, 0.45, -0.43, 0.68, 0.6); // kaca belakang
  const sidePane = (pts, sx) => {
    const sh = new THREE.Shape(); pts.forEach((p, i) => i ? sh.lineTo(sx > 0 ? -p[0] : p[0], p[1]) : sh.moveTo(sx > 0 ? -p[0] : p[0], p[1]));
    const m = add(new THREE.ShapeGeometry(sh), glass, sx * 0.361, 0, 0); m.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2; return m;
  };
  [1, -1].forEach(sx => {
    sidePane([[0.34, 0.47], [0.165, 0.655], [0.0, 0.655], [0.0, 0.47]], sx);
    sidePane([[-0.07, 0.47], [-0.07, 0.655], [-0.42, 0.655], [-0.52, 0.47]], sx);
    // pintu: garis celah, gagang
    [0.38, 0.0, -0.40].forEach(z => add(new THREE.BoxGeometry(0.004, 0.27, 0.006), dark, sx * 0.4, 0.3, z));
    add(new THREE.BoxGeometry(0.01, 0.014, 0.07), grey, sx * 0.402, 0.39, 0.12);
    add(new THREE.BoxGeometry(0.01, 0.014, 0.07), grey, sx * 0.402, 0.39, -0.22);
    add(new THREE.BoxGeometry(0.05, 0.04, 0.03), body, sx * 0.4, 0.55, 0.3); // spion
    // lampu
    add(new THREE.BoxGeometry(0.15, 0.1, 0.03), lamp, sx * 0.29, 0.355, 1.045);
    add(new THREE.BoxGeometry(0.12, 0.09, 0.03), tail, sx * 0.3, 0.37, -1.045);
    // roda + fender gelap
    [0.68, -0.68].forEach(z => {
      add(new THREE.CylinderGeometry(0.2, 0.2, W + 0.006, 20), dark, 0, 0.155, z, 0, 0).rotation.z = Math.PI / 2;
      const t = add(new THREE.CylinderGeometry(0.155, 0.155, 0.1, 20), dark, sx * 0.36, 0.155, z); t.rotation.z = Math.PI / 2;
      const h = add(new THREE.CylinderGeometry(0.1, 0.1, 0.104, 16), rim, sx * 0.36, 0.155, z); h.rotation.z = Math.PI / 2;
      const hc = add(new THREE.CylinderGeometry(0.04, 0.04, 0.11, 10), grey, sx * 0.36, 0.155, z); hc.rotation.z = Math.PI / 2;
    });
  });
  // roda fender cylinder dibuat 2x (per sx); aman. Grille & bumper
  add(new THREE.BoxGeometry(0.3, 0.13, 0.03), dark, 0, 0.34, 1.05);
  add(new THREE.BoxGeometry(0.31, 0.014, 0.034), grey, 0, 0.41, 1.05);
  add(new THREE.BoxGeometry(0.86, 0.075, 0.07), grey, 0, 0.2, 1.06);
  add(new THREE.BoxGeometry(0.86, 0.075, 0.07), grey, 0, 0.22, -1.06);
  add(new THREE.BoxGeometry(0.2, 0.03, 0.03), phong(null, { color: 0xb8b3a4 }), 0, 0.24, -1.09); // plat
  return g;
}
// ---------- props ----------
const PM = {
  crate: phong(T.crate, { normalMap: NM.crate }),
  crateGreen: phong(T.crateGreen, { normalMap: NM.crateGreen }),
  container: phong(T.container, { normalMap: NM.container, specularMap: SM.container, specular: 0x555555, shininess: 30 }),
  blue: phong(T.blue, { normalMap: NM.blue, specularMap: SM.blue, specular: 0x333333, shininess: 18 }),
  metal: phong(T.metal, { normalMap: NM.metal, specularMap: SM.metal, specular: 0x444444, shininess: 28 }),
  carBody: phong(null, { color: 0xcdc3aa }), carGlass: phong(null, { color: 0x232a30 }), wheel: phong(null, { color: 0x191919 })
};
function addMesh(geo, mat, x, y, z) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; }
renderList.forEach(o => {
  if (o.k === "box") {
    const g = new THREE.BoxGeometry(o.w, o.h, o.d);
    if (o.rep) {
      const uv = g.attributes.uv, sz = [[o.d, o.h], [o.d, o.h], [o.w, o.d], [o.w, o.d], [o.w, o.h], [o.w, o.h]];
      for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * sz[f][0] / o.rep, uv.getY(i) * sz[f][1] / o.rep); }
    }
    let mk = o.mat;
    if (mk === "crate" && hash2(Math.floor(o.x * 7), Math.floor(o.z * 7)) < 0.3) mk = "crateGreen";
    addMesh(g, PM[mk], o.x, o.y0 + o.h / 2, o.z);
  } else if (o.k === "barrel") {
    addMesh(new THREE.CylinderGeometry(o.r, o.r, o.h, 16), PM.metal, o.x, o.y0 + o.h / 2, o.z);
  } else if (o.k === "car") {
    const grp = buildMercy(); grp.position.set(o.x, o.y0, o.z);
    if (!o.alongZ) grp.rotation.y = Math.PI / 2;
    scene.add(grp);
  }
});

// ---------- decal ----------
function addDecal(map, x, y, z, w, h, nx, nz, floor) {
  const mat = new THREE.MeshPhongMaterial({ map: map, transparent: true, specular: 0, shininess: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  if (floor) m.rotation.x = -Math.PI / 2; else m.rotation.y = Math.atan2(nx, nz);
  m.receiveShadow = true; scene.add(m);
}
addDecal(T.decalA, 39.2, 0.915, 7.6, 3.0, 3.0, 0, 0, true);
addDecal(T.decalB, 9.4, 0.615, 11.3, 3.0, 3.0, 0, 0, true);
(function wallDecals() {
  let count = 0;
  for (let ty = 1; ty < MAP_H - 1; ty++) for (let tx = 1; tx < MAP_W - 1; tx++) {
    if (isOpen[ty][tx] || wType[ty][tx] === "dark" || wTop[ty][tx] < 2.7 || segs[ty][tx].length !== 1) continue;
    for (let di = 0; di < 4; di++) {
      const dx = DIRS[di][0], dz = DIRS[di][1], nx = tx + dx, nz = ty + dz;
      if (!isOpen[nz][nx] || ceilTile[nz][nx]) continue;
      const h = hash2(tx * 31 + di, ty * 17 + di * 5);
      if (h > 0.24 || count > 130) continue;
      const fl = (HV[nz][nx] + HV[nz + 1][nx + 1]) / 2;
      const cx = tx + 0.5 + dx * 0.515, cz = ty + 0.5 + dz * 0.515;
      if (h < 0.05) addDecal(T.doorway, cx, fl + 0.95, cz, 0.62, 1.2, dx, dz, false);
      else if (h < 0.16) addDecal(T.window, cx, fl + 1.65, cz, 0.5, 0.95, dx, dz, false);
      else addDecal(h < 0.2 ? T.graf1 : T.graf2, cx, fl + 1.1, cz, 1.0, 1.0, dx, dz, false);
      count++;
    }
  }
})();

// ---------- cahaya, langit ----------
const hemi = new THREE.HemisphereLight(0xbfd9f5, 0xb09366, 0.85);
scene.add(hemi);
scene.add(new THREE.AmbientLight(0xffffff, 0.12));
const SUN_DIR = new THREE.Vector3(-0.45, 0.8, -0.38).normalize();
const sun = new THREE.DirectionalLight(0xfff0d4, 1.35);
sun.position.copy(SUN_DIR).multiplyScalar(90).add(new THREE.Vector3(26, 0, 25));
sun.target.position.set(26, 0, 25);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 10, far: 200 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
scene.add(sun); scene.add(sun.target);
[[5.5, 2.0, 24], [5.5, 1.8, 31], [13, 1.9, 20], [15.5, 1.8, 27], [20.5, 1.7, 27.5]].forEach(p => {
  const l = new THREE.PointLight(0xffa860, 0.8, 9, 1.6); l.position.set(p[0], p[1], p[2]); scene.add(l);
});
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 16), new THREE.MeshBasicMaterial({ map: T.sky, side: THREE.BackSide, fog: false, depthWrite: false }));
skyDome.renderOrder = -2; scene.add(skyDome);
const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.sun, fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
sunGlow.scale.set(70, 70, 1); sunGlow.renderOrder = -1; scene.add(sunGlow);

// ---------- detail lingkungan ----------
(function envDetail() {
  // merlon (gigi benteng) di atas tembok luar
  const mat = phong(T.sandstone, { normalMap: NM.sandstone, color: 0xe6dcc8 });
  const geo = new THREE.BoxGeometry(0.36, 0.34, 0.36);
  const list = [];
  for (let ty = 1; ty < MAP_H - 1; ty++) for (let tx = 1; tx < MAP_W - 1; tx++) {
    if (isOpen[ty][tx] || wTop[ty][tx] < 2.7 || wType[ty][tx] === "dark" || segs[ty][tx].length !== 1) continue;
    for (let di = 0; di < 4; di++) {
      const dx = DIRS[di][0], dz = DIRS[di][1], nx = tx + dx, nz = ty + dz;
      if (!isOpen[nz][nx] || ceilTile[nz][nx]) continue;
      const h = hash2(tx * 13 + di, ty * 7 + 3);
      if (h > 0.55) continue;
      for (let k = 0; k < 2; k++) {
        const along = (k ? 0.75 : 0.25);
        const px = tx + (dx ? 0.5 + dx * 0.36 : along), pz = ty + (dz ? 0.5 + dz * 0.36 : along);
        list.push([px, wTop[ty][tx] + 0.17, pz]);
      }
    }
  }
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  const M = new THREE.Matrix4();
  list.forEach((p, i) => { M.makeTranslation(p[0], p[1], p[2]); im.setMatrixAt(i, M); });
  im.castShadow = im.receiveShadow = true; im.frustumCulled = false; scene.add(im);

  // batu reruntuhan di dasar tembok
  const rg = new THREE.IcosahedronGeometry(0.2, 1);
  const rp = rg.attributes.position;
  for (let i = 0; i < rp.count; i++) { const f = 0.75 + hash2(i * 3, 11) * 0.5; rp.setXYZ(i, rp.getX(i) * f, rp.getY(i) * f * 0.7, rp.getZ(i) * f); }
  rg.computeVertexNormals();
  const rmat = phong(T.stonefloor, { normalMap: NM.stonefloor, color: 0xcfc2a8 });
  const rocks = [];
  for (let ty = 1; ty < MAP_H - 1; ty++) for (let tx = 1; tx < MAP_W - 1; tx++) {
    if (!isOpen[ty][tx] || ceilTile[ty][tx] || hash2(tx * 5 + 1, ty * 9 + 2) > 0.1) continue;
    for (let di = 0; di < 4; di++) {
      const dx = DIRS[di][0], dz = DIRS[di][1];
      if (isOpen[ty + dz][tx + dx]) continue;
      const fl = (HV[ty][tx] + HV[ty + 1][tx + 1]) / 2;
      for (let k = 0; k < 3; k++) {
        const r1 = hash2(tx * 17 + k, ty * 3 + di), r2 = hash2(tx + k * 7, ty * 11 + di);
        const px = tx + 0.5 + dx * 0.4 + (dz ? (r1 - 0.5) * 0.8 : r2 * 0.15), pz = ty + 0.5 + dz * 0.4 + (dx ? (r1 - 0.5) * 0.8 : r2 * 0.15);
        rocks.push([px, fl + 0.05, pz, 0.6 + r2 * 1.1, r1 * 6.28]);
      }
      break;
    }
  }
  const rim = new THREE.InstancedMesh(rg, rmat, Math.max(1, rocks.length));
  const Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), P = new THREE.Vector3();
  rocks.forEach((r, i) => { E.set(r[4], r[4] * 2, 0); Q.setFromEuler(E); S.set(r[3], r[3], r[3]); P.set(r[0], r[1], r[2]); M.compose(P, Q, S); rim.setMatrixAt(i, M); });
  rim.castShadow = rim.receiveShadow = true; rim.frustumCulled = false; scene.add(rim);

  // kabel listrik melintang di Long A
  const cm = new THREE.MeshBasicMaterial({ color: 0x141414 });
  [[38, 47, 18], [38, 47, 26]].forEach(c => {
    const pts = []; for (let i = 0; i <= 14; i++) { const t = i / 14; pts.push(new THREE.Vector3(c[0] + (c[1] - c[0]) * t, 3.5 - 0.55 * Math.sin(Math.PI * t), c[2])); }
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.012, 4), cm));
  });
})();
renderer.shadowMap.needsUpdate = true;

// bekukan dunia Dessert jadi satu grup supaya bisa disembunyikan saat map lain dipakai
const dessertGrup = new THREE.Group();
scene.children.slice().forEach(o => { if (![hemi, sun, sun.target, skyDome, sunGlow].includes(o) && !o.isAmbientLight) dessertGrup.add(o); });
scene.add(dessertGrup);

// ---------- debu tembakan ----------
const puffs = [];
for (let i = 0; i < 14; i++) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.puff, transparent: true, depthWrite: false }));
  s.visible = false; s.life = 0; scene.add(s); puffs.push(s);
}
function spawnPuff(x, y, z, r, g, b) {
  const p = puffs.find(q => q.life <= 0) || puffs[0];
  p.position.set(x, y, z); p.life = 1; p.besar = 1; p.visible = true; p.material.color.setRGB(r, g, b);
}
function updatePuffs(dt) {
  for (const p of puffs) if (p.life > 0) {
    p.life -= dt * 2.6;
    if (p.life <= 0) { p.visible = false; continue; }
    const k = 1 - p.life; p.scale.set((0.12 + k * 0.55) * (p.besar || 1), (0.12 + k * 0.55) * (p.besar || 1), 1); p.material.opacity = p.life * 0.85; p.position.y += dt * 0.25;
  }
}

// ---------- minimap ----------
let MM = 3;
let minimapCanvas = document.createElement("canvas"); minimapCanvas.width = MAP_W * MM; minimapCanvas.height = MAP_H * MM;
(function () {
  const m = minimapCanvas.getContext("2d");
  const wc = { sandstone: "#7d6a4a", plaster: "#a89368", dark: "#4a4036" }, fc = [[217, 199, 156], [196, 165, 116], [143, 133, 118]];
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    if (!isOpen[y][x]) { m.fillStyle = wc[wType[y][x]] || "#7d6a4a"; }
    else { const f = fc[floorType[y][x]], k = 0.82 + 0.22 * terrainHeight(x + 0.5, y + 0.5); m.fillStyle = "rgb(" + Math.min(255, f[0] * k | 0) + "," + Math.min(255, f[1] * k | 0) + "," + Math.min(255, f[2] * k | 0) + ")"; }
    m.fillRect(x * MM, y * MM, MM, MM);
  }
  m.fillStyle = "#5a3d1c"; colliders.forEach(c => m.fillRect(c.x0 * MM, c.z0 * MM, (c.x1 - c.x0) * MM, (c.z1 - c.z0) * MM));
  m.fillStyle = "#1a1408"; m.font = "bold 9px sans-serif"; m.textAlign = "center";
  LABELS.forEach(l => m.fillText(l[0], l[1] * MM, l[2] * MM));
})();
function currentZone() { if (typeof ZONES === "function") return ZONES(pX, pY); for (const z of ZONES) if (pX >= z[1] && pX < z[3] && pY >= z[2] && pY < z[4]) return z[0]; return "-"; }

// =====================================================================
//  GANTI MAP: DUNIA[id] menyimpan semua data satu map, pasangMap(id) memakainya.
//  New-Dagestan (DAGMODEL) dan New-Dessert (DESMODEL) dibuat dari hasil ekspor Blender saat pertama kali dipilih.
// =====================================================================
const DUNIA = {
  dessert: {
    MAP_W, MAP_H, SPAWN_X, SPAWN_Y, SPAWN_ANGLE, LANGIT_Y, isOpen, HV, segs, colliders, propGrid, walk, stand, edges, ZONES, MONSTER_SPOTS, ARMORY_BOX, minimapCanvas, MM, LAPIS,
    grup: dessertGrup, kabut: scene.fog, langit: T.sky, arah: SUN_DIR.clone(), matahari: [0xfff0d4, 1.35], hemi: [0xbfd9f5, 0xb09366, 0.85], pusat: [26, 25], bayang: [48, 2048]
  }
};
let mapAktif = "dessert";
function pakaiData(d) {
  ({ MAP_W, MAP_H, SPAWN_X, SPAWN_Y, SPAWN_ANGLE, LANGIT_Y, isOpen, HV, segs, colliders, propGrid, walk, stand, edges, ZONES, MONSTER_SPOTS, ARMORY_BOX, minimapCanvas, MM, LAPIS } = d); BESAR = d.BESAR || null;
  flowDist = new Int16Array(MAP_W * MAP_H); flowTX = flowTZ = -1;
}
function pasangMap(id, paksa) {
  if (id === mapAktif && !paksa) return;
  if (debuObj) debuObj.visible = false;
  const d = DUNIA[id]; mapAktif = id; pakaiData(d);
  for (const k in DUNIA) DUNIA[k].grup.visible = DUNIA[k].grup === d.grup;      // Fire Range memakai dunia Eastern Ukraine
  scene.fog = d.kabut; skyDome.material.map = d.langit; SUN_DIR.copy(d.arah);
  hemi.color.setHex(d.hemi[0]); hemi.groundColor.setHex(d.hemi[1]); hemi.intensity = d.hemi[2];
  sun.color.setHex(d.matahari[0]); sun.intensity = d.matahari[1];
  sun.target.position.set(d.pusat[0], 0, d.pusat[1]); sun.position.copy(SUN_DIR).multiplyScalar(90).add(sun.target.position);
  const sc = sun.shadow.camera, [r, uk] = d.bayang; sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.updateProjectionMatrix();
  if (sun.shadow.mapSize.x !== uk) { sun.shadow.mapSize.set(uk, uk); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  for (const p of puffs) { p.life = 0; p.visible = false; }
  pasangBesar(d);
  renderer.shadowMap.needsUpdate = true;                       // bayangan statis dihitung ulang sekali
}
// true = map siap dipakai. Kalau belum: mulai memuat, lalu panggil beres()
let sedangMuat = false;
const SUMBER_MAP = { "new-dagestan": () => [DAGMODEL, DAGTEX], "new-dessert": () => [DESMODEL, DESTEX], "eastern-ukraine": () => [EUMODEL, EUTEX], chernobyl: () => [CHMODEL, Object.assign({}, EUTEX, CHTEX)] };      // [model, tekstur] per map
function siapkanMap(id, beres) {
  if (DUNIA[id]) return true;
  if (id === "fire-range") { if (!DUNIA["eastern-ukraine"]) { siapkanMap("eastern-ukraine", beres); return false; } DUNIA[id] = buatFireRange(DUNIA["eastern-ukraine"]); return true; }
  if (!sedangMuat) {
    sedangMuat = true;
    setTimeout(() => {                                         // beri waktu tulisan MEMUAT tampil dulu
      const tx = {}, tunggu = [], [MODEL, TEX] = SUMBER_MAP[id]();
      for (const k in TEX) tunggu.push(new Promise(ok => {
        const im = new Image(), t = tx[k] = new THREE.Texture(im);
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = MAX_ANISO; if (!k.endsWith("_n")) t.encoding = THREE.sRGBEncoding;
        im.onload = () => { t.needsUpdate = true; if (renderer.initTexture) renderer.initTexture(t); ok(); }; im.onerror = ok; im.src = TEX[k];
      }));
      const d = mapBesar(id) ? buatDuniaBesar(MODEL, tx) : buatDunia(MODEL, tx);
      Promise.all(tunggu).then(() => { DUNIA[id] = d; sedangMuat = false; beres(); });
    }, 60);
  }
  return false;
}

// ---------- cuaca map (siang / senja / badai pasir), debu beterbangan, kain berkibar ----------
const kibarU = { value: 0 }, kibarK = { value: 1 };
const CUACA = [
  { id: "siang", name: "SIANG", info: "Terik, debu tipis", env: {}, debu: { n: 240, ukuran: 0.05, op: 0.5, warna: "#eadbb8", angin: [0.5, 0.2], r: 10, h: 3.5 }, lampu: 0.9, kibar: 1 },
  { id: "senja", name: "SENJA", info: "Matahari rendah, lampu menyala", env: { langit: ["#26355f", "#7d5a78", "#e08a5c", "#f3b47c"], kabut: "#c98d66", kabutDekat: 20, kabutJauh: 185, arah: [-0.82, 0.22, 0.52], matahari: ["#ffad6a", 1.5], hemi: ["#8d90b8", "#7a5a3e", 0.72], awan: 24 },
    debu: { n: 200, ukuran: 0.05, op: 0.45, warna: "#f2c28e", angin: [0.4, 0.2], r: 10, h: 3.5 }, lampu: 1.6, kibar: 0.8 },
  { id: "badai", name: "BADAI PASIR", info: "Kabut coklat, jarak pandang pendek", env: { langit: ["#9c8160", "#b39570", "#c2a37c", "#c8aa82"], kabut: "#b9986c", kabutDekat: 1, kabutJauh: 34, matahari: ["#ffe0b4", 0.95], hemi: ["#d6be98", "#8c704c", 1.08], awan: 0 },
    debu: { n: 2600, ukuran: 0.11, op: 0.65, warna: "#c9a679", angin: [6, 1.8], r: 13, h: 6 }, lampu: 1.1, kibar: 2.8 }
];
let cuaca = "siang";
function terapkanCuaca(d, mode) {
  if (!d.E) return; if (d.BESAR) { cuacaBesar(d, mode); return; }
  const c = CUACA.find(q => q.id === mode) || CUACA[0]; d.cuacaSimpan = d.cuacaSimpan || {};
  if (d.cuacaSimpan[c.id]) Object.assign(d, d.cuacaSimpan[c.id]);
  else {
    const E = Object.assign({}, d.E, c.env), hx = d.hx;
  // ---------- langit & cahaya pegunungan ----------
  const awan = mkCanvas(1024, 512, (x, w, h) => {
    const L = E.langit || ["#4f7fb4", "#84a9ca", "#bccbd6", "#c3ced6"], g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, L[0]); g.addColorStop(0.3, L[1]); g.addColorStop(0.47, L[2]); g.addColorStop(0.52, L[3]); g.addColorStop(1, L[3]); x.fillStyle = g; x.fillRect(0, 0, w, h);
    for (let i = 0; i < (E.awan !== undefined ? E.awan : 46); i++) {
      const cx = rnd() * w, cy = h * (0.12 + 0.3 * rnd()), L = 40 + rnd() * 110;
      for (let k = 0; k < 16; k++) {
        const px = cx + (rnd() - 0.5) * L * 2, py = cy + (rnd() - 0.5) * L * 0.3, r = L * (0.15 + 0.3 * rnd());
        for (const o of [0, -w, w]) { const q = x.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, "rgba(246,248,250,0.16)"); q.addColorStop(1, "rgba(246,248,250,0)"); x.save(); x.translate(px + o, py); x.scale(1.8, 0.5); x.fillStyle = q; x.fillRect(-r, -r, r * 2, r * 2); x.restore(); }
      }
    }
  });
  const langit = new THREE.CanvasTexture(mkCanvas(1024, 512, x => { x.imageSmoothingQuality = "high"; x.drawImage(mkCanvas(256, 128, y => { y.imageSmoothingQuality = "high"; y.drawImage(awan, 0, 0, 256, 128); }), 0, 0, 1024, 512); }));      // dihaluskan
  langit.encoding = THREE.sRGBEncoding;
  d.langit = langit; d.kabut = new THREE.Fog(0xffffff, E.kabutDekat || 25, E.kabutJauh || 250); d.kabut.color.set(E.kabut || "#c3ced6").convertSRGBToLinear();
  d.arah = new THREE.Vector3(...(E.arah || [-0.472, 0.643, 0.604])).normalize(); d.matahari = E.matahari ? [hx(E.matahari[0]), E.matahari[1]] : [0xffe6c2, 1.95];
  d.hemi = E.hemi ? [hx(E.hemi[0]), hx(E.hemi[1]), E.hemi[2]] : [0xc3d6ea, 0x968c78, 0.88]; d.pusat = E.pusat || [44, 40];
    d.cuacaSimpan[c.id] = { langit: d.langit, kabut: d.kabut, arah: d.arah, matahari: d.matahari, hemi: d.hemi };
  }
  d.debu = c.debu; d.lampuKuat = c.lampu; d.kibar = c.kibar; d.cuaca = c.id;
}
// kain: tiap potong kain bergoyang, makin ke bawah makin jauh (bagian atas menempel di tali)
function kibarkan(g) {
  const p = g.attributes.position.array, n = p.length / 3, ix = g.index.array, par = new Int32Array(n);
  for (let i = 0; i < n; i++) par[i] = i;
  const cari = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, satu = (a, b) => { a = cari(a); b = cari(b); if (a !== b) par[a] = b; };
  const kunci = {}; for (let i = 0; i < n; i++) { const k = Math.round(p[i * 3] * 500) + "," + Math.round(p[i * 3 + 1] * 500) + "," + Math.round(p[i * 3 + 2] * 500); if (k in kunci) satu(i, kunci[k]); else kunci[k] = i; }
  for (let t = 0; t < ix.length; t += 3) { satu(ix[t], ix[t + 1]); satu(ix[t + 1], ix[t + 2]); }
  const lo = {}, hi = {}; for (let i = 0; i < n; i++) { const r = cari(i), y = p[i * 3 + 1]; lo[r] = r in lo ? Math.min(lo[r], y) : y; hi[r] = r in hi ? Math.max(hi[r], y) : y; }
  const w = new Float32Array(n); for (let i = 0; i < n; i++) { const r = cari(i), d = hi[r] - lo[r]; w[i] = d > 0.01 ? (hi[r] - p[i * 3 + 1]) / d : 0; }
  g.setAttribute("kibar", new THREE.BufferAttribute(w, 1));
}
let debuObj = null;
function debuTiap(dt, c) {
  if (!c || !c.n) { if (debuObj) debuObj.visible = false; return; }
  if (!debuObj || debuObj.n !== c.n) {
    if (debuObj) { scene.remove(debuObj); debuObj.geometry.dispose(); }
    const g = new THREE.BufferGeometry(), a = new Float32Array(c.n * 3);
    for (let i = 0; i < c.n; i++) { a[i * 3] = camX + (Math.random() - 0.5) * 2 * c.r; a[i * 3 + 1] = camY - 1 + Math.random() * c.h; a[i * 3 + 2] = camZ + (Math.random() - 0.5) * 2 * c.r; }
    g.setAttribute("position", new THREE.BufferAttribute(a, 3));
    const t = new THREE.CanvasTexture(mkCanvas(32, 32, x => { const q = x.createRadialGradient(16, 16, 0, 16, 16, 16); q.addColorStop(0, "rgba(255,255,255,1)"); q.addColorStop(0.5, "rgba(255,255,255,0.45)"); q.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = q; x.fillRect(0, 0, 32, 32); }));
    debuObj = new THREE.Points(g, new THREE.PointsMaterial({ map: t, size: c.ukuran, transparent: true, opacity: c.op, depthWrite: false, color: c.warna }));
    debuObj.n = c.n; debuObj.t = 0; debuObj.frustumCulled = false; debuObj.renderOrder = 2; scene.add(debuObj);
  }
  const m = debuObj.material; m.size = c.ukuran; m.opacity = c.op; m.color.set(c.warna); debuObj.visible = true; debuObj.t += dt;
  const a = debuObj.geometry.attributes.position.array, r = c.r, T = debuObj.t;
  for (let i = 0, k = 0; i < a.length; i += 3, k++) {
    a[i] += (c.angin[0] + Math.sin(T * 1.3 + k) * 0.3) * dt; a[i + 2] += (c.angin[1] + Math.cos(T * 1.1 + k * 0.7) * 0.3) * dt; a[i + 1] += Math.sin(T * 0.8 + k * 0.37) * dt * 0.15;
    if (a[i] - camX > r) a[i] -= 2 * r; else if (a[i] - camX < -r) a[i] += 2 * r;
    if (a[i + 2] - camZ > r) a[i + 2] -= 2 * r; else if (a[i + 2] - camZ < -r) a[i + 2] += 2 * r;
    if (a[i + 1] - camY > c.h - 1) a[i + 1] -= c.h; else if (a[i + 1] - camY < -1) a[i + 1] += c.h;
  }
  debuObj.geometry.attributes.position.needsUpdate = true;
}
function buatDunia(M, tx) {
  const p = M.peta, W = p.W, H = p.H, asal = DUNIA[mapAktif], E = p.env || {}, hx = (v, a) => v === undefined ? a : typeof v === "string" ? parseInt(v.slice(1), 16) : v;      // E: langit, kabut & matahari khusus map (kalau ada)
  // ---------- data petak, tembok, barang, jalur ----------
  const d = { MAP_W: W, MAP_H: H, SPAWN_X: p.spawn[0], SPAWN_Y: p.spawn[1], SPAWN_ANGLE: E.sudut !== undefined ? E.sudut : Math.PI, LANGIT_Y: 9, MM: E.mm || 2.5, LAPIS: null, bayang: [E.bayang || 60, typeof MOBILE !== "undefined" && MOBILE ? 2048 : 3072], MONSTER_SPOTS: [], minimapCanvas: null, colliders: [] };
  const petak = fn => Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => fn(x, y)));
  d.HV = Array.from({ length: H + 1 }, (_, z) => Array.from({ length: W + 1 }, (_, x) => p.hv[z * (W + 1) + x] / 1000));
  d.isOpen = petak((x, y) => p.lantai[y][x] !== ".");
  d.propGrid = petak(() => []);
  d.segs = petak((x, y) => {
    if (!d.isOpen[y][x]) return [{ b: -5, t: p.tembok[y * W + x] / 10, type: "batu" }];
    if (p.atap[y][x] !== "1") return [];
    const b = Math.min(d.HV[y][x], d.HV[y][x + 1], d.HV[y + 1][x], d.HV[y + 1][x + 1]) + p.atapTinggi; return [{ b, t: b + 1.6, type: "batu" }];
  });
  d.ZONES = (x, z) => { const r = p.zona[Math.floor(z)], c = r ? r.charCodeAt(Math.floor(x)) - 65 : -1; return p.namaZona[c] || "-"; };
  d.walk = d.stand = d.edges = null;
  pakaiData(d);                                                // fungsi fisika & jalur memakai data peta aktif: pinjam sebentar
  for (const k of p.kotak) addCollider({ x0: k[0], x1: k[1], z0: k[2], z1: k[3], bottom: k[4], top: k[5] });
  const [kx, kz] = p.kotakSenjata; d.ARMORY_BOX = { x: kx, z: kz, half: 0.425, top: terrainHeight(kx, kz) + 0.6 };
  d.walk = d.stand = d.edges = petak(() => false);              // map ini memakai LAPIS (lantai bertingkat), bukan petak satu lantai
  d.LAPIS = LAPIS = buatLapis();
  // tempat muncul musuh: titik yang terhubung ke spawn, dipilih saling berjauhan
  const sx = p.spawn[0], sz = p.spawn[1], calon = []; computeFlowLapis(sx, sz, terrainHeight(sx, sz));
  const capai = new Set(), antre = [LAPIS.akhir]; capai.add(LAPIS.akhir); while (antre.length) for (const b of LAPIS.maju[antre.pop()]) if (!capai.has(b)) { capai.add(b); antre.push(b); }
  LAPIS.node.forEach((n, i) => {
    n.mati = LAPIS.jarak[i] >= INF || !capai.has(i); if (n.mati || Math.hypot(n.x - sx, n.z - sz) < 13) return;
    if (new Set(LAPIS.balik[i].map(k => LAPIS.node[k].petak)).size >= 6) calon.push([n.x, n.z, n.f, Math.hypot(n.x - sx, n.z - sz)]);
  });
  LAPIS.menara = p.menara.map(q => LAPIS.node.find(n => !n.mati && Math.abs(n.x - q[0]) < 0.3 && Math.abs(n.z - q[1]) < 0.3 && Math.abs(n.f - q[2]) < 0.2)).filter(Boolean).map(n => [n.x, n.z, n.f, 1]);      // puncak menara pengawas
  while (d.MONSTER_SPOTS.length < 48 && calon.length) {
    let b = calon[0]; for (const c of calon) if (c[3] > b[3]) b = c;
    if (b[3] < 4) break;
    d.MONSTER_SPOTS.push([b[0], b[1], b[2]]); for (const c of calon) c[3] = Math.min(c[3], Math.hypot(c[0] - b[0], c[1] - b[1]));
  }
  // peta kecil
  const wr = Object.assign({ p: [150, 141, 128], t: [158, 138, 104], u: [176, 164, 142], b: [116, 96, 80], r: [116, 130, 78], s: [84, 124, 140], a: [92, 90, 86], c: [150, 146, 138] }, p.warna || {});
  d.minimapCanvas = mkCanvas(W * MM, H * MM, m => {
    m.fillStyle = "#3d3b38"; m.fillRect(0, 0, W * MM, H * MM);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d.isOpen[y][x]) { const f = wr[p.lantai[y][x]], k = 0.82 + 0.16 * terrainHeight(x + 0.5, y + 0.5); m.fillStyle = "rgb(" + f.map(v => Math.min(255, v * k | 0)).join(",") + ")"; m.fillRect(x * MM, y * MM, MM + 0.5, MM + 0.5); }
    d.colliders.forEach((c, i) => { const f = p.kotak[i][6]; if (f === 2) return; m.fillStyle = f ? "#b39a76" : "#4a3626"; m.fillRect(c.x0 * MM, c.z0 * MM, (c.x1 - c.x0) * MM, (c.z1 - c.z0) * MM); });
    m.fillStyle = "#fff"; m.strokeStyle = "rgba(0,0,0,0.75)"; m.lineWidth = 2.5; m.font = "bold 8px sans-serif"; m.textAlign = "center"; p.label.forEach(l => { m.strokeText(l[0], l[1] * MM, l[2] * MM + 3); m.fillText(l[0], l[1] * MM, l[2] * MM + 3); });
  });
  pakaiData(asal);

  // ---------- bentuk 3D ----------
  const buf = k => { const s = atob(M[k]), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a.buffer; };
  const P = new Uint16Array(buf("P")), N = new Int8Array(buf("N")), U = new Uint16Array(buf("U")), C = new Uint8Array(buf("C")), I = new Uint16Array(buf("I"));
  const grup = d.grup = new THREE.Group(); grup.visible = false; scene.add(grup);
  const bahan = {}, mat = k => bahan[k] || (bahan[k] = k.startsWith("kit_") ? bahanDaun(tx[k]) : k.startsWith("air") ? bahanAir(tx[k], k) : k === "nyala" ? new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xffd9a8 }) : phong(tx[k] || null, { vertexColors: true, side: THREE.FrontSide, shadowSide: THREE.DoubleSide, normalMap: tx[k + "_n"] || null, normalScale: new THREE.Vector2(0.9, 0.9) }));
  const depan = phong(null, { vertexColors: true, side: THREE.FrontSide });
  const geo = M.chunks.map(c => {
    const [, , v0, n, i0, m, x, y, z, sx, sy, sz, us] = c, g = new THREE.BufferGeometry(), a = new Float32Array(n * 3), u = new Float32Array(n * 2), cl = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const j = (v0 + i) * 3, q = i * 3; a[q] = x + P[j] / 65535 * sx; a[q + 1] = y + P[j + 1] / 65535 * sy; a[q + 2] = z + P[j + 2] / 65535 * sz;
      for (let k = 0; k < 3; k++) { const w = C[j + k] / 255; cl[q + k] = w * w; }
      u[i * 2] = U[(v0 + i) * 2] * us; u[i * 2 + 1] = U[(v0 + i) * 2 + 1] * us;
    }
    g.setAttribute("position", new THREE.BufferAttribute(a, 3)); g.setAttribute("normal", new THREE.BufferAttribute(N.slice(v0 * 3, (v0 + n) * 3), 3, true));
    g.setAttribute("uv", new THREE.BufferAttribute(u, 2)); g.setAttribute("color", new THREE.BufferAttribute(cl, 3)); g.setIndex(new THREE.BufferAttribute(I.slice(i0, i0 + m), 1)); return g;
  });
  const putar = [], percik = [], kibarM = {}, tempelM = {};
  const matKibar = k => kibarM[k] || (kibarM[k] = (() => { const m = mat(k).clone(); m.side = THREE.DoubleSide; m.onBeforeCompile = s => { s.uniforms.uKibar = kibarU; s.uniforms.uKuat = kibarK; s.vertexShader = 'attribute float kibar;\nuniform float uKibar;\nuniform float uKuat;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += vec3(sin(uKibar * 2.3 + position.x * 1.7 + position.z * 1.1), 0.0, cos(uKibar * 1.9 + position.x * 1.2 + position.z * 1.6)) * 0.06 * uKuat * kibar;'); }; m.customProgramCacheKey = () => 'kibar'; return m; })());
  const matTempel = k => tempelM[k] || (tempelM[k] = (() => { const m = mat(k).clone(); m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -4; return m; })());
  // jenis potongan: 6 kipas (berputar), 7 kain (berkibar), 8 percikan (berkedip), 9 tempelan (coretan, tanpa bayangan)
  // jenis potongan: 0 bangunan, 1 latar (gunung), 2 hiasan kecil tanpa bayangan, 3 contoh untuk disalin (pinus)
  M.chunks.forEach((c, i) => {
    if (c[1] === 3) return;
    if (c[1] === 6) { const g = geo[i]; g.computeBoundingBox(); const b = g.boundingBox, px = (b.min.x + b.max.x) / 2, pz = (b.min.z + b.max.z) / 2; g.translate(-px, 0, -pz); const a = new THREE.Mesh(g, mat(c[0])); a.position.set(px, 0, pz); a.receiveShadow = true; putar.push(a); grup.add(a); return; }
    if (c[1] === 7) { kibarkan(geo[i]); const a = new THREE.Mesh(geo[i], matKibar(c[0])); a.matrixAutoUpdate = false; a.receiveShadow = true; a.frustumCulled = false; grup.add(a); return; }
    if (c[1] === 8) { const a = new THREE.Mesh(geo[i], mat(c[0])); a.matrixAutoUpdate = false; percik.push(a); grup.add(a); return; }
    if (c[1] === 9) { const a = new THREE.Mesh(geo[i], matTempel(c[0])); a.matrixAutoUpdate = false; a.receiveShadow = true; a.renderOrder = 1; grup.add(a); return; }
    if (c[1] >= 4) { const a = new THREE.Mesh(geo[i], mat(c[0])); a.matrixAutoUpdate = false; a.renderOrder = c[1] === 4 ? 1 : 0; grup.add(a); return; }      // air & bara
    const m = new THREE.Mesh(geo[i], c[1] === 2 && c[0] === "polos" ? depan : mat(c[0])); m.castShadow = c[1] === 0; m.receiveShadow = c[1] !== 1; m.matrixAutoUpdate = false; grup.add(m);
  });
  const kecil = []; grup.children.forEach((m, i) => { if (M.chunks[i][1] === 2) kecil.push(m); });                 // rumput & kerikil: hanya digambar kalau dekat
  // lukis kedalaman dulu supaya tembok yang tertutup tidak ikut dihitung cahayanya (+/-25% lebih cepat). GPU HP sudah melakukannya sendiri
  if (typeof MOBILE === "undefined" || !MOBILE) {
    const dm = new THREE.MeshBasicMaterial({ colorWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    M.chunks.forEach((c, i) => { if (c[1]) return; const m = new THREE.Mesh(geo[i], dm); m.renderOrder = -5; m.matrixAutoUpdate = false; grup.add(m); });
  }
  // pohon & semak: satu bentuk disalin, dikelompokkan per wilayah supaya yang di luar pandangan tidak digambar
  const O = new THREE.Object3D(), dalam = {}, pos = new THREE.Vector3();
  for (const [i, list, jenis] of M.inst) {
    const bag = {}, sel = jenis ? 24 : 70, k0 = M.chunks[i][0]; list.forEach(t => { const k = Math.floor(t[0] / sel) + "," + Math.floor(t[2] / sel); (bag[k] = bag[k] || []).push(t); });
    geo[i].computeBoundingSphere(); const bs = geo[i].boundingSphere;
    for (const k in bag) {
      const L = bag[k], gg = new THREE.BufferGeometry(), im = new THREE.InstancedMesh(gg, mat(k0), L.length), kotak = new THREE.Box3(); let skala = 0;
      for (const a in geo[i].attributes) gg.setAttribute(a, geo[i].attributes[a]); gg.setIndex(geo[i].index);
      L.forEach((t, q) => { O.position.set(t[0], t[1], t[2]); O.scale.set(t[3], t[4], t[3]); O.rotation.y = t[5]; O.updateMatrix(); im.setMatrixAt(q, O.matrix); kotak.expandByPoint(pos.set(t[0], t[1], t[2])); skala = Math.max(skala, t[3], t[4]); });
      gg.boundingSphere = kotak.getBoundingSphere(new THREE.Sphere()); gg.boundingSphere.radius += (bs.center.length() + bs.radius) * skala;
      im.receiveShadow = jenis > 0; im.castShadow = jenis === 1; im.matrixAutoUpdate = false;
      if (jenis === 1) im.customDepthMaterial = dalam[k0] || (dalam[k0] = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tx[k0], alphaTest: 0.5, side: THREE.DoubleSide }));
      if (jenis === 2) kecil.push(im); grup.add(im);
    }
  }
  for (const m of kecil) if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
  // jumlah lampu sama dengan Dessert (shader tidak perlu disusun ulang): 5 lampu ini pindah ke titik api terdekat dari pemain
  const lampu = p.lampu.slice(0, 5).map((q, i) => { const l = new THREE.PointLight(0xffa860, 0.9, 10, 1.5); l.position.set(q[0], q[1], q[2]); l.ke = i; grup.add(l); return l; }); let cekLampu = 0;
  d.tiap = dt => {
    kibarU.value += dt; kibarK.value = d.kibar || 1; for (const a of putar) a.rotation.y += dt * 5; for (const a of percik) a.visible = Math.random() < 0.4; debuTiap(dt, d.debu);
    if (bahan.air) bahan.air.map.offset.y = (bahan.air.map.offset.y - dt * 0.14) % 1; if (bahan.air_terjun) bahan.air_terjun.map.offset.y = (bahan.air_terjun.map.offset.y - dt * 0.9) % 1;
    if ((cekLampu -= dt) <= 0) {
      cekLampu = 0.3; for (const m of kecil) { const b = m.geometry.boundingSphere; m.visible = Math.hypot(b.center.x - camX, b.center.z - camZ) < b.radius + 22; }
      const dk = p.lampu.map((q, i) => [(q[0] - camX) ** 2 + (q[2] - camZ) ** 2, i]).sort((a, b) => a[0] - b[0]).slice(0, 5).map(a => a[1]), sisa = dk.filter(i => !lampu.some(l => l.ke === i));
      for (const l of lampu) if (!dk.includes(l.ke)) l.ke = sisa.pop();
    }
    for (const l of lampu) {
      const q = p.lampu[l.ke], sama = l.position.x === q[0] && l.position.z === q[2] && l.position.y === q[1];
      if (sama) l.intensity = Math.min(d.lampuKuat || 0.9, l.intensity + dt * 3); else if ((l.intensity -= dt * 3) <= 0) { l.intensity = 0; l.position.set(q[0], q[1], q[2]); }
    }
  };

  d.E = E; d.hx = hx; d.pusat = E.pusat || [44, 40]; terapkanCuaca(d, "siang");
  return d;
}
// daun & kulit pohon: daun tembus, dua sisi, dan cahayanya tidak dibalik di sisi belakang (supaya tidak gelap)
function bahanDaun(t) {
  const m = phong(t, { vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, shininess: 4 });
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0")); };
  return m;
}
function bahanAir(t, k) {
  const terjun = k === "air_terjun";
  return phong(t, { transparent: true, opacity: terjun ? 0.9 : 0.8, depthWrite: false, side: THREE.DoubleSide, shininess: 90, specular: terjun ? 0x111111 : 0x2c3438 });
}

// >>> MESIN MAP BESAR
// =====================================================================
//  MESIN MAP BESAR (Eastern Ukraine 2 x 2 km, Chernobyl 1 x 1 km; ukuran & tempat mulai dari M.peta).  Sumber: asset 3D/Map/Eastern Ukraine/eu_mesin.js, dipasang oleh pasang_ke_game.ps1.
//  Map lain memakai petak 1 unit; map ini terlalu besar untuk cara itu, jadi punya sendiri:
//  tinggi tanah dari jala tanah, kotak tabrakan yang boleh berputar, sinar cepat, jalur bot A*, benda disalin + versi jauh,
//  peluru yang terbang melengkung (gravitasi, hambatan udara, angin), dan tiga cuaca.
//  BESAR = data map besar yang aktif, null = map biasa. 1 unit = 1,8 meter.
// =====================================================================
const MTR = 1.8;
const CUACA_BESAR = [
  { id: "berawan", name: "SIANG BERAWAN", info: "Mendung gelap, tanah becek, angin sedang", langit: ["#3f4548", "#575e61", "#737a7a"], awan: 0.55, kabut: "#727979", dekat: 2, jauh: 400, hemi: ["#bcc6cc", "#665d50", 1.36], matahari: ["#f0ebe2", 0.34], arah: [-0.45, 0.8, 0.4], jenuh: 0.74, basah: 0.95, hujan: 0, angin: [2.5, 5.5], rapat: 1, lihat: 1, vm: 0.82, lampu: 1.3, senter: 1 },
  { id: "senja", name: "SENJA", info: "Gelap, kota hancur tanpa listrik: pakai senter [T]", langit: ["#14171f", "#262833", "#4a3e3d"], awan: 0.5, kabut: "#2b2a2f", dekat: 5, jauh: 300, hemi: ["#5d6880", "#2f2a26", 0.62], matahari: ["#e08a55", 0.32], arah: [-0.86, 0.2, 0.3], jenuh: 0.82, basah: 0.7, hujan: 0, angin: [1, 3], rapat: 1.02, lihat: 0.62, vm: 0.36, lampu: 2.4, senter: 2.1 },
  { id: "gerimis", name: "SIANG GERIMIS", info: "Hujan rintik, kabut tebal, angin kencang", langit: ["#4c5358", "#626a6e", "#788083"], awan: 0.35, kabut: "#7a8285", dekat: 6, jauh: 290, hemi: ["#c3cfd8", "#6a6256", 1.3], matahari: ["#e6ecf0", 0.25], arah: [-0.3, 0.9, 0.3], jenuh: 0.66, basah: 1, hujan: 1, angin: [4.5, 9], rapat: 1.05, lihat: 0.75, vm: 0.7, lampu: 1.5, senter: 1.2 }
];
// Chernobyl: siang harus terang seperti siang (permintaan user), hanya senja yang gelap; kabut di semua cuaca
const CUACA_CH = [
  { id: "berawan", name: "SIANG BERAWAN", info: "Terang, awan tipis, kabut di kejauhan", langit: ["#7f909b", "#a3adb1", "#c9ccc8"], awan: 0.6, kabut: "#aeb4b1", dekat: 1, jauh: 140, hemi: ["#dfe6e6", "#6d6654", 1], matahari: ["#fff0d2", 0.95], arah: [-0.45, 0.8, 0.4], jenuh: 0.8, basah: 1, hujan: 0, angin: [1.5, 4], rapat: 1, lihat: 0.72, vm: 1, lampu: 0.3, senter: 1 },
  { id: "senja", name: "SENJA", info: "Hampir gelap total, kota mati tanpa listrik: pakai senter [T]", langit: ["#08090d", "#101217", "#241b1a"], awan: 0.45, kabut: "#15161a", dekat: 1, jauh: 100, hemi: ["#4a5566", "#1d1a17", 0.62], matahari: ["#b8653a", 0.16], arah: [-0.86, 0.2, 0.3], jenuh: 0.72, basah: 0.9, hujan: 0, angin: [0.8, 2.5], rapat: 1.02, lihat: 0.45, vm: 0.27, lampu: 1.3, senter: 2.3 },
  { id: "gerimis", name: "SIANG GERIMIS", info: "Hujan, kabut tebal, jarak pandang pendek", langit: ["#5c686d", "#768084", "#929a9b"], awan: 0.4, kabut: "#858d8d", dekat: 0, jauh: 100, hemi: ["#c6d0d2", "#5a5546", 0.95], matahari: ["#e6eaea", 0.3], arah: [-0.3, 0.9, 0.3], jenuh: 0.62, basah: 1, hujan: 1, angin: [3, 7], rapat: 1.05, lihat: 0.5, vm: 0.8, lampu: 0.5, senter: 1.2 }
];
const mapBesar = id => id === "eastern-ukraine" || id === "fire-range" || id === "chernobyl", daftarCuaca = id => id === "chernobyl" ? CUACA_CH : mapBesar(id) ? CUACA_BESAR : CUACA;
// ---------------------------------------------------------------------
//  FIRE RANGE: sepetak 300 x 300 m dari Eastern Ukraine (ladang di tenggara gereja) untuk mencoba senjata.
//  Memakai dunia yang sama, hanya tempat mulai, pagar batas, dan sasarannya berbeda, jadi tidak menambah ukuran game.
// ---------------------------------------------------------------------
const latihan = () => mapAktif === "fire-range";
const TANGGA_LONCENG = [563.493, 485.738], ATAS_LONCENG = [563.446, 486.677, 12.422];      // tengah tangga putar gereja; tempat menembak di lantai lonceng (semua sasaran terlihat)
const dekatTangga = () => !latihan() || Math.hypot(pX - TANGGA_LONCENG[0], pY - TANGGA_LONCENG[1]) > 2.4 ? 0 : pFeet > 12.2 ? 2 : pFeet < 6 ? 1 : 0;      // 1 = di bawah (F = naik), 2 = di atas (F = turun)
function naikLonceng() { const n = dekatTangga(), k = n === 1 ? ATAS_LONCENG : tempatBebas(TANGGA_LONCENG[0], TANGGA_LONCENG[1], 4.5, 8); if (!k) return; pX = k[0]; pY = k[1]; pFeet = k[2]; pVY = 0; onGround = true; eyeY = pFeet + EYE; if (n === 1) { pAngle = 0.95; pPitch = -0.06; } sfx("click"); }
const ARENA_LATIHAN = { x0: 545, z0: 466, x1: 712, z1: 633, mulai: [579.6, 511], sudut: 0.86, lonceng: [564, 13.6, 486], sasaran: [[626.04, 540.95], [628.7, 600.51], [695.02, 608.35]] };      // unit game; sasaran 99, 184, 272 m dari tempat mulai; letaknya sudah diuji terlihat penuh dari ladang & lonceng
const LATIH = { tembak: 0, kena: 0 };
function buatFireRange(d) {
  const A = ARENA_LATIHAN, asalB = BESAR, g = new THREE.Group(), T = [], P = []; BESAR = d.BESAR; const S = [[A.x0, A.z0], [A.x1, A.z0], [A.x1, A.z1], [A.x0, A.z1]], n = 42;
  for (let s = 0; s < 4; s++) for (let i = 0; i < n; i++) { const a = S[s], b = S[(s + 1) % 4], x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n; T.push([x, tanahBesar(x, z), z]); }
  const o = new THREE.Object3D(), kotak = new THREE.BoxGeometry(1, 1, 1), tiang = new THREE.InstancedMesh(kotak, new THREE.MeshPhongMaterial({ color: 0xd8d8d2, shininess: 5 }), T.length), pita = new THREE.InstancedMesh(kotak, new THREE.MeshPhongMaterial({ color: 0xffffff, shininess: 5 }), T.length * 2), w = new THREE.Color();
  T.forEach((t, i) => {
    o.rotation.set(0, 0, 0); o.position.set(t[0], t[1] + 0.35, t[2]); o.scale.set(0.05, 0.8, 0.05); o.updateMatrix(); tiang.setMatrixAt(i, o.matrix); const u = T[(i + 1) % T.length];
    [0.4, 0.66].forEach((h, k) => { o.position.set((t[0] + u[0]) / 2, (t[1] + u[1]) / 2 + h, (t[2] + u[2]) / 2); o.scale.set(0.012, 0.045, Math.hypot(u[0] - t[0], u[1] - t[1], u[2] - t[2])); o.lookAt(u[0], u[1] + h, u[2]); o.updateMatrix(); pita.setMatrixAt(i * 2 + k, o.matrix); pita.setColorAt(i * 2 + k, w.set((i + k) % 2 ? 0xc62020 : 0xe8e8e2).convertSRGBToLinear()); });
  });
  tiang.frustumCulled = pita.frustumCulled = false; g.add(tiang, pita); g.visible = false; d.grup.add(g); d.BESAR.pagar = g; BESAR = asalB;
  return Object.assign({}, d, { SPAWN_X: A.mulai[0], SPAWN_Y: A.mulai[1], SPAWN_ANGLE: A.sudut, ARMORY_BOX: { x: -60, z: -60, half: 0.4, top: 0 }, arena: A });
}
const cuacaDipilih = id => { const D = daftarCuaca(id); return (D.find(c => c.id === cuaca) || D[0]).id; };

function b64Buf(s) { s = atob(s); const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a.buffer; }

// ---------------------------------------------------------------------
//  TINGGI TANAH: jala yang sama persis dengan yang digambar, ditambah bentuk parit & bungker
// ---------------------------------------------------------------------
const AIR_DASAR = -0.5;                        // sungai & rawa: dasar dibatasi setinggi pinggang supaya bisa diseberangi pelan-pelan
function buatTanah(M) {
  const n0 = M.tanah.n, R = new Uint8Array(b64Buf(M.tanah.R)), hq = new Uint16Array(b64Buf(M.tanah.h)), c = new Uint8Array(b64Buf(M.tanah.c)), k = new Int8Array(b64Buf(M.tanah.k)), off = new Uint32Array(n0 * n0);
  let t = 0; for (let i = 0; i < off.length; i++) { off[i] = t; t += (R[i] + 1) * (R[i] + 1); }
  const lihat = new Float32Array(t), alas = new Float32Array(t);
  for (let i = 0; i < t; i++) { lihat[i] = (hq[i] / 800 - 20) / MTR; alas[i] = lihat[i] + (c[i * 4 + 3] ? 2.7 / MTR : 0); }
  return { n0, R, off, lihat, alas, c, k, L: M.peta.LUAR || 500, A: (M.peta.UK || 2000) + (M.peta.LUAR || 500) };      // L pinggiran luar (m), A = ujung utara jala (m)
}
function tanahAlas(G, x, z) {                   // tinggi tanah tanpa galian parit
  const n0 = G.n0, X = clampV((x * MTR + G.L) / 20, 0, n0 - 0.0001), Y = clampV((G.A - z * MTR) / 20, 0, n0 - 0.0001), i = X | 0, j = Y | 0, q = j * n0 + i, n = G.R[q], A = G.alas;
  let u = (X - i) * n, v = (Y - j) * n; const a = Math.min(n - 1, u | 0), b = Math.min(n - 1, v | 0); u -= a; v -= b;
  const p = G.off[q] + b * (n + 1) + a, h0 = A[p], h3 = A[p + n + 2];
  return u >= v ? h0 + u * (A[p + 1] - h0) + v * (h3 - A[p + 1]) : h0 + v * (A[p + n + 1] - h0) + u * (h3 - A[p + n + 1]);
}
const smS = (x, a, b) => { x = clampV((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
function buatParit(P) {                         // ruas parit per sel 4 unit
  const sel = new Map(), ruas = [], J = 3.4;
  P.parit.forEach((L, id) => {
    let s = 0; const U = [0]; for (let i = 1; i < L.length; i++) U.push(s += Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
    const ujung = (a, b) => { const l = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [a[0] + (a[0] - b[0]) / l * 3, a[1] + (a[1] - b[1]) / l * 3]; }, n = L.length, D = [ujung(L[0], L[1]), ...L, ujung(L[n - 1], L[n - 2])], V = [-3, ...U, s + 3];      // ujung parit melandai keluar
    for (let i = 0; i + 1 < D.length; i++) {
      const r = { id, ax: D[i][0], az: D[i][1], bx: D[i + 1][0] - D[i][0], bz: D[i + 1][1] - D[i][1], u: V[i], du: V[i + 1] - V[i], L: s }; r.l2 = r.bx * r.bx + r.bz * r.bz || 1e-6; const k = ruas.push(r) - 1;
      for (let z = Math.floor((Math.min(r.az, r.az + r.bz) - J) / 4); z <= Math.floor((Math.max(r.az, r.az + r.bz) + J) / 4); z++) for (let x = Math.floor((Math.min(r.ax, r.ax + r.bx) - J) / 4); x <= Math.floor((Math.max(r.ax, r.ax + r.bx) + J) / 4); x++) { const q = z * 4096 + x; (sel.get(q) || sel.set(q, []).get(q)).push(k); }
    }
  });
  const dug = P.bungker.map(b => ({ x: b[0], y: b[1], z: b[2], c: Math.cos(b[3]), s: Math.sin(b[3]) }));
  for (const b of dug) for (let z = Math.floor((b.z - 3) / 4); z <= Math.floor((b.z + 3) / 4); z++) for (let x = Math.floor((b.x - 3) / 4); x <= Math.floor((b.x + 3) / 4); x++) { const q = z * 4096 + x; if (!sel.has(q)) sel.set(q, []); }
  return { sel, ruas, dug };
}
const TANGGUL = [[0.544, 0.04], [0.861, 0.5], [1.5, 0.55], [2.389, 0.16], [3.222, -0.22]];      // [jarak dari garis tengah, tinggi (m)]
function tinggiParit(B, x, z, h) {
  const P = B.parit, L = P.sel.get(Math.floor(z / 4) * 4096 + Math.floor(x / 4)); if (!L) return h;
  for (const b of P.dug) { const dx = x - b.x, dz = z - b.z, lx = Math.abs(dx * b.c + dz * b.s) * MTR, ly = (dx * b.s - dz * b.c) * MTR; if ((lx < 2.45 && ly > -2.15 && ly < 2.15) || (lx < 0.9 && ly > -4.4 && ly <= -2.1)) return b.y - 1.9 / MTR; }
  let dasar = 1e9, atas = 0; const T = tinggiParit.t; T.length = 0;
  for (const k of L) { const r = P.ruas[k], t = clampV(((x - r.ax) * r.bx + (z - r.az) * r.bz) / r.l2, 0, 1), ex = r.ax + r.bx * t, ez = r.az + r.bz * t, d = Math.hypot(x - ex, z - ez); let q = T.find(o => o.id === r.id); if (!q) T.push(q = { id: r.id, d: 1e9 }); if (d < q.d) { q.d = d; q.u = r.u + r.du * t; q.L = r.L; q.x = ex; q.z = ez; } }
  for (const q of T) {
    if (q.d > 3.2) continue; const u = q.u * MTR, S = q.L * MTR, nk = u < S / 2 ? smS(u, -5.4, 4) : smS(S - u, -5.4, 4);
    if (q.d < 0.544) { const f = tanahAlas(B.G, q.x, q.z) - (1.95 * nk - 0.05) / MTR, w = clampV((q.d - 0.4) / 0.144, 0, 1); dasar = Math.min(dasar, f + (h + 0.04 / MTR - f) * w); }
    else for (let i = 0; i < 4; i++) if (q.d < TANGGUL[i + 1][0]) { const A = TANGGUL[i], C = TANGGUL[i + 1], w = (q.d - A[0]) / (C[0] - A[0]); atas = Math.max(atas, (A[1] + (C[1] - A[1]) * w) * nk / MTR); break; }
  }
  return dasar < 1e8 ? dasar : h + atas;
}
tinggiParit.t = [];
function tanahBesar(x, z) { const h = tinggiParit(BESAR, x, z, tanahAlas(BESAR.G, x, z)); return h < AIR_DASAR ? AIR_DASAR : h; }

// ---------------------------------------------------------------------
//  KOTAK TABRAKAN (boleh berputar): 8 angka [x y z  hx hy hz  cos sin], dicari lewat sel 2 unit
// ---------------------------------------------------------------------
const SEL_K = 2;
function buatKotak(M) {
  const K = new Float32Array(b64Buf(M.tabrak.d)), J = new Uint8Array(b64Buf(M.tabrak.j)), nama = M.tabrak.nama, n = J.length, W = Math.ceil((M.peta.W + 1) / SEL_K), mulai = new Uint32Array(W * W + 1), tembus = new Uint8Array(n), tangga = [];
  const kisar = (i, f) => { const o = i * 8, c = Math.abs(K[o + 6]), s = Math.abs(K[o + 7]), ex = K[o + 3] * c + K[o + 5] * s, ez = K[o + 3] * s + K[o + 5] * c, a = clampV(Math.floor((K[o] - ex) / SEL_K), 0, W - 1), b = clampV(Math.floor((K[o] + ex) / SEL_K), 0, W - 1), c0 = clampV(Math.floor((K[o + 2] - ez) / SEL_K), 0, W - 1), d = clampV(Math.floor((K[o + 2] + ez) / SEL_K), 0, W - 1); for (let z = c0; z <= d; z++) for (let x = a; x <= b; x++) f(z * W + x); };
  for (let i = 0; i < n; i++) { const j = nama[J[i]]; tembus[i] = j === "kawat" ? 1 : 0; if (j === "tangga_tegak") { tangga.push(i); continue; } kisar(i, q => { mulai[q + 1]++; }); }
  for (let i = 0; i < W * W; i++) mulai[i + 1] += mulai[i];
  const isi = new Uint32Array(mulai[W * W]), p = mulai.slice(); for (let i = 0; i < n; i++) if (nama[J[i]] !== "tangga_tegak") kisar(i, q => { isi[p[q]++] = i; });
  return { K, J, nama, n, W, mulai, isi, tembus, tangga };
}
function kenaKotak(K, o, x, z, r) {             // lingkaran r menyentuh kotak?
  const dx = x - K[o], dz = z - K[o + 2], c = K[o + 6], s = K[o + 7], lx = Math.abs(dx * c + dz * s) - K[o + 3], lz = Math.abs(-dx * s + dz * c) - K[o + 5];
  if (lx >= r || lz >= r) return false; const a = lx > 0 ? lx : 0, b = lz > 0 ? lz : 0; return a * a + b * b < r * r;
}
const ARAH4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function blockedBesar(x, z, feet, r, H) {
  if (x - r < 2 || z - r < 2 || x + r >= BESAR.batas || z + r >= BESAR.batas) return true;
  const AR = BESAR.arena; if (AR && (x - r < AR.x0 || z - r < AR.z0 || x + r > AR.x1 || z + r > AR.z1)) return true;      // Fire Range: tidak bisa keluar pagar
  const lim = feet + STEP, LC = BESAR.lonceng; if (tanahBesar(x, z) > lim) return true; for (const q of ARAH4) if (tanahBesar(x + q[0] * r, z + q[1] * r) > lim) return true;      // tebing & dinding parit
  const B = BESAR.kotak, K = B.K, W = B.W, x0 = Math.floor((x - r) / SEL_K), x1 = Math.floor((x + r) / SEL_K), z0 = Math.floor((z - r) / SEL_K), z1 = Math.floor((z + r) / SEL_K);
  for (let c = z0; c <= z1; c++) for (let a = x0; a <= x1; a++) for (let q = c * W + a, i = B.mulai[q], e = B.mulai[q + 1]; i < e; i++) { const o = B.isi[i] * 8; if (K[o + 1] + K[o + 4] > lim && K[o + 1] - K[o + 4] < feet + H && kenaKotak(K, o, x, z, r) && !(LC && feet > 4.5 && feet < 12.4 && K[o + 1] - K[o + 4] > feet && K[o + 1] + K[o + 4] < 12.45 && (K[o + 4] < 0.04 || (feet > 10.6 && K[o + 4] < 0.1)) && Math.hypot(x - TANGGA_LONCENG[0], z - TANGGA_LONCENG[1]) < 0.75)) return true; }      // tangga putar lonceng gereja: badan tidak tertahan anak tangga di depan, kepala tidak terbentur tepi lantai di putaran terakhir
  return false;
}
function groundBesar(x, z, feet, r) {
  let g = tanahBesar(clampV(x, 0, BESAR.batas + 1), clampV(z, 0, BESAR.batas + 1)); const lim = feet + STEP + 0.001, B = BESAR.kotak, K = B.K, W = B.W, x0 = Math.max(0, Math.floor((x - r) / SEL_K)), x1 = Math.min(W - 1, Math.floor((x + r) / SEL_K)), z0 = Math.max(0, Math.floor((z - r) / SEL_K)), z1 = Math.min(W - 1, Math.floor((z + r) / SEL_K));
  for (let c = z0; c <= z1; c++) for (let a = x0; a <= x1; a++) for (let q = c * W + a, i = B.mulai[q], e = B.mulai[q + 1]; i < e; i++) { const o = B.isi[i] * 8, t = K[o + 1] + K[o + 4]; if (t <= lim && t > g && kenaKotak(K, o, x, z, r)) g = t; }
  return g;
}
// jarak sinar ke tanah / kotak pertama; Infinity kalau bebas sampai maxD
function rayBesar(ox, oy, oz, dx, dy, dz, maxD) {
  let best = maxD, kena = false;
  if (oy > 60 && dy >= 0) return Infinity;
  for (let t = 0.02; t <= maxD;) {              // tanah: langkah menurut jarak ke permukaan
    const y = oy + dy * t; if (y > 32 && dy >= 0) break; const h = y - tanahBesar(ox + dx * t, oz + dz * t);
    if (h <= 0) { let a = Math.max(0, t - 0.6), b = t; for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (oy + dy * m <= tanahBesar(ox + dx * m, oz + dz * m)) b = m; else a = m; } best = b; kena = true; break; }
    t += clampV(h * 0.55, 0.07, 5);
  }
  const B = BESAR.kotak, K = B.K, W = B.W; let cx = Math.floor(ox / SEL_K), cz = Math.floor(oz / SEL_K); const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, ix = Math.abs(dx) > 1e-9 ? 1 / dx : 1e18, iz = Math.abs(dz) > 1e-9 ? 1 / dz : 1e18, lx = Math.abs(ix) * SEL_K, lz = Math.abs(iz) * SEL_K;
  let tx = Math.abs(dx) > 1e-9 ? ((cx + (sx > 0 ? 1 : 0)) * SEL_K - ox) * ix : 1e18, tz = Math.abs(dz) > 1e-9 ? ((cz + (sz > 0 ? 1 : 0)) * SEL_K - oz) * iz : 1e18, t = 0;
  while (t <= best) {
    if (cx >= 0 && cz >= 0 && cx < W && cz < W) for (let q = cz * W + cx, i = B.mulai[q], e = B.mulai[q + 1]; i < e; i++) {
      const id = B.isi[i], o = id * 8; if (B.tembus[id]) continue; const px = ox - K[o], pz = oz - K[o + 2], c = K[o + 6], s = K[o + 7]; let a = 0, b = best;
      const sisi = (p, d, h) => { if (Math.abs(d) < 1e-9) return Math.abs(p) <= h; let u = (-h - p) / d, v = (h - p) / d; if (u > v) { const w = u; u = v; v = w; } if (u > a) a = u; if (v < b) b = v; return a <= b; };
      if (sisi(oy - K[o + 1], dy, K[o + 4]) && sisi(px * c + pz * s, dx * c + dz * s, K[o + 3]) && sisi(-px * s + pz * c, -dx * s + dz * c, K[o + 5]) && a < best) { best = Math.max(a, 0.01); kena = true; }
    }
    if (tx < tz) { t = tx; tx += lx; cx += sx; } else { t = tz; tz += lz; cz += sz; }
  }
  return kena ? best : Infinity;
}
const lambatAir = (x, z, f) => f < -0.12 && tanahAlas(BESAR.G, x, z) < -0.12 ? 0.55 : 1;       // berjalan di air
function tanggaTegak(dt) {                      // tangga besi (menara air, silo): tahan W untuk naik
  const B = BESAR.kotak, K = B.K;
  for (const i of B.tangga) { const o = i * 8; if (Math.abs(pX - K[o]) > 2 || !kenaKotak(K, o, pX, pY, 0.5) || pFeet > K[o + 1] + K[o + 4] + 0.05 || pFeet < K[o + 1] - K[o + 4] - 0.6) continue; if (keys["KeyW"] && pPitch > -0.5) { pFeet += 2.1 * dt; pVY = 0; onGround = false; return true; } if (!onGround) { pVY = Math.max(pVY, -1.6); } }
  return false;
}

// ---------------------------------------------------------------------
//  JALUR BOT: A* di petak 1 unit yang dihitung saat perlu, dicicil per tick supaya tidak tersendat
// ---------------------------------------------------------------------
function jalanBesar(x0, z0, f, x1, z1, r) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.28));
  for (let i = 1; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; if (blockedBesar(x, z, f, r, PH)) return null; const g = groundBesar(x, z, f, r); if (f - g > 0.55) return null; f = g; }
  return f;
}
const NAV = { antre: [], kerja: null };
function navMinta(e, x, z, f) { if (e.nvTunggu) return; e.nvTunggu = true; NAV.antre.push({ e, x, z, f, id: mapAktif }); }      // f = tinggi lantai tujuan (hanya di dalam gedung bertingkat): jalur harus berakhir di lantai itu
function navTik() {
  let sisa = 60; const t0 = performance.now();
  while (sisa > 0) {
    let J = NAV.kerja;
    if (!J) {
      if (!NAV.antre.length) return; J = NAV.antre.shift(); if (J.id !== mapAktif || J.e.state === AI_DEAD) { J.e.nvTunggu = false; continue; }
      const e = J.e; J.node = []; J.peta = new Map(); J.heap = []; J.n = 0; J.dekat = null; NAV.kerja = J; J.h = (x, z) => { const a = Math.abs(x - J.x), b = Math.abs(z - J.z); return (Math.max(a, b) + 0.414 * Math.min(a, b)) * 1.2; };
      const s = { x: e.x, z: e.y, f: e.feet, g: 0, h: J.h(e.x, e.y), dari: -1, tutup: false }; J.node.push(s); J.peta.set(navKunci(s.x, s.z, s.f), 0); navMasuk(J, 0);
    }
    if (performance.now() - t0 > 2.5) return;
    let akhir = null; const i = navAmbil(J);
    if (i < 0 || J.n > 1100) akhir = J.dekat;
    else {
      const a = J.node[i]; if (a.tutup) continue; a.tutup = true; J.n++; sisa--; if (!J.dekat || a.h < J.dekat.h) J.dekat = a;
      if (J.f === undefined ? a.h < 1.7 : a.h < 0.75 && Math.abs(a.f - J.f) < 0.5) akhir = a;
      else {
        const cx = Math.floor(a.x), cz = Math.floor(a.z);
        for (const [dx, dz] of NB) {
          const x = cx + dx + 0.5, z = cz + dz + 0.5, f = jalanBesar(a.x, a.z, a.f, x, z, 0.23); if (f === null) continue;
          const g = a.g + Math.hypot(x - a.x, z - a.z) * (f < -0.2 ? 2.2 : 1), k = navKunci(x, z, f), o = J.peta.get(k);
          if (o === undefined) { const m = J.node.push({ x, z, f, g, h: J.h(x, z), dari: i, tutup: false }) - 1; J.peta.set(k, m); navMasuk(J, m); } else if (!J.node[o].tutup && J.node[o].g > g + 0.01) { J.node[o].g = g; J.node[o].dari = i; navMasuk(J, o); }
        }
        continue;
      }
    }
    const P = []; let c = akhir; while (c && c.dari >= 0) { P.push([c.x, c.z, c.f]); c = J.node[c.dari]; }
    P.reverse(); J.e.nvTunggu = false; if (Math.hypot(J.e.x - J.node[0].x, J.e.y - J.node[0].z) > 6) { NAV.kerja = null; continue; } J.e.jalur = { p: P, i: 0, x: J.x, z: J.z, t: tik }; NAV.kerja = null;
  }
}
const navKunci = (x, z, f) => (Math.floor(x) * 1200 + Math.floor(z)) * 64 + Math.round((f + 3) / 0.9);
function navMasuk(J, m) { const H = J.heap, n = J.node[m], w = n.g + n.h; let i = H.push([w, m]) - 1; while (i > 0) { const p = (i - 1) >> 1; if (H[p][0] <= w) break; H[i] = H[p]; i = p; H[i] = [w, m]; } }
function navAmbil(J) { const H = J.heap; if (!H.length) return -1; const a = H[0][1], b = H.pop(); if (H.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= b[0]) break; H[i] = H[c]; i = c; } H[i] = b; } return a; }
// ---------------------------------------------------------------------
//  GEDUNG BERTINGKAT: tangga lantai i ada di ujung barat (i genap) atau timur (i ganjil), lihat ch_map/gedung.py
// ---------------------------------------------------------------------
const TGX = 11.45, TGB = -0.05, TGA = -3.15;     // letak tangga (unit, koordinat gedung): x, kaki tangga, puncak tangga
const keDunia = (g, x, y) => { const c = Math.cos(g.a), s = Math.sin(g.a); return [g.x + x * c + y * s, g.z + x * s - y * c]; };
const keGedung = (g, x, z) => { const c = Math.cos(g.a), s = Math.sin(g.a), a = x - g.x, b = z - g.z; return [a * c + b * s, a * s - b * c]; };
function gedungDi(x, z, f) {                     // { g, i: lantai, p: sisa tinggi 0..1 (di tangga), lx, ly } kalau di dalam / di atap gedung
  for (const g of BESAR.M.peta.gedung || []) { if (Math.abs(x - g.x) > 13 || Math.abs(z - g.z) > 13) continue; const [lx, ly] = keGedung(g, x, z); if (Math.abs(lx) > g.px + 0.05 || Math.abs(ly) > g.py + 0.05 || f < g.y - 0.12) continue; const t = (f - g.y) / g.t, i = Math.floor(t + 0.04); return { g, i: Math.min(i, g.l), p: Math.max(0, t - i), lx, ly }; }
  return null;
}
function ruteLantai(e, G) {                      // tujuan antara supaya bot naik / turun tangga: { x, y, feet, lurus }, null = langsung ke tujuan
  if (!BESAR.M.peta.gedung || G.feet === undefined) return null; const A = gedungDi(e.x, e.y, e.feet), T = gedungDi(G.x, G.y, G.feet); if (!A && !T) return null;
  const ke = T && (!A || A.g === T.g) ? T.i : 0;      // lantai tujuan; keluar gedung = lewat lantai dasar
  if (!A) { const P = [keDunia(T.g, 0, 0), keDunia(T.g, 0, -5), keDunia(T.g, 1, 5)], d = P.map(p => Math.hypot(p[0] - e.x, p[1] - e.y)), k = d[1] < d[2] ? 1 : 2; if (d[k] > 1.2 && Math.min(d[1], d[2]) > 1.2) return { x: P[k][0], y: P[k][1], feet: T.g.y - 0.25, lurus: false }; const m = keDunia(T.g, k === 1 ? 0 : 1, 0); return { x: m[0], y: m[1], feet: T.g.y, lurus: false, dalam: true }; }
  const tangga = i => { const s = i % 2 ? -1 : 1; return [[-TGX * s, TGB * s, A.g.y + i * A.g.t], [-TGX * s, TGA * s, A.g.y + (i + 1) * A.g.t]]; }, w = (q, lurus) => { const [x, y] = keDunia(A.g, q[0], q[1]); return { x, y, feet: q[2], lurus, dalam: true }; };
  const s = A.i % 2 ? -1 : 1, diTangga = A.p > 0.06 && Math.abs(A.lx + TGX * s) < 0.62;
  if (diTangga && T && T.g === A.g && T.i === A.i && T.p > 0.02 && Math.abs(T.lx - A.lx) < 0.7) return { x: G.x, y: G.y, feet: G.feet, lurus: true };      // sama-sama di tangga ini
  if (diTangga) return w(tangga(A.i)[ke > A.i ? 1 : 0], true);
  if (ke > A.i) { const q = tangga(A.i)[0]; return Math.hypot(A.lx - q[0], A.ly - q[1]) < 0.4 ? w(tangga(A.i)[1], true) : w(q, false); }
  if (ke < A.i) { const q = tangga(A.i - 1)[1]; return Math.hypot(A.lx - q[0], A.ly - q[1]) < 0.4 ? w(tangga(A.i - 1)[0], true) : w(q, false); }
  if (!T || T.g !== A.g) { const P = [[0, -5, 0], [1, 5, 0]].map(q => { const [x, y] = keDunia(A.g, q[0], q[1]); return { x, y, feet: A.g.y - 0.25, lurus: false }; }); return Math.hypot(P[0].x - G.x, P[0].y - G.y) < Math.hypot(P[1].x - G.x, P[1].y - G.y) ? P[0] : P[1]; }
  return { x: G.x, y: G.y, feet: G.feet, lurus: false, dalam: true };
}
// ---------- misi RAID (Army vs Insurgent di Chernobyl): bersihkan gedung[0] lantai demi lantai, lalu hancurkan radio di atap ----------
const RAID_JUMLAH = 11, RAID = { g: null, selesai: false, pesan: 0, dasar: false };
const raidAktif = () => !!BESAR && !!RAID.g && avi(), raidSisa = () => { let n = 0; for (const e of enemies) if (e.raid !== undefined && e.state !== AI_DEAD) n++; return n; };
function titikLantai(g, i) {                     // tempat berdiri kosong di lantai i (i = g.l: atap)
  const f = g.y + i * g.t; for (let t = 0; t < 120; t++) { const lorong = Math.random() < 0.25, [x, z] = keDunia(g, (Math.random() - 0.5) * 18, lorong ? 0 : (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 2)), h = groundBesar(x, z, f, 0.22); if (Math.abs(h - f) > 0.05 || blockedBesar(x, z, h, 0.27, PH)) continue; let n = 0; for (let k = 0; k < 8; k++) if (jalanBesar(x, z, h, x + Math.cos(k * 0.785) * 1.1, z + Math.sin(k * 0.785) * 1.1, 0.22) !== null) n++; if (n >= 3) return [x, z, h]; }
  const [x, z] = keDunia(g, (Math.random() - 0.5) * 12, 0); return [x, z, f];
}
function siapkanRaid(isi) {                      // sebagian Insurgent dipindah ke dalam gedung: satu per lantai, lebih banyak di puncak
  const P = BESAR && BESAR.M.peta.gedung; RAID.g = null; RAID.selesai = RAID.dasar = false; RAID.pesan = 0; if (!P || !P[0].radio) return isi;
  const g = RAID.g = P[0]; for (let k = 0; k < RAID_JUMLAH; k++) { const i = k < g.l ? k : k === g.l ? g.l : g.l - 1 - (k - g.l - 1) % 2 * 3, t = titikLantai(g, i); t[4] = i; isi.push(t); } return isi;
}
const dekatRadio = () => raidAktif() && !RAID.selesai && Math.abs(pFeet - RAID.g.radio[1]) < 0.6 && Math.hypot(pX - RAID.g.radio[0], pY - RAID.g.radio[2]) < 1.3;
function pakaiRadio() {                          // true = tombol F sudah dipakai untuk radio
  if (!dekatRadio()) return false; const n = raidSisa(); if (n) { slotMsg = "MASIH ADA " + n + " INSURGENT DI GEDUNG"; slotMsgT = 120; sfx("click"); return true; }
  RAID.selesai = true; RAID.pesan = 420; score += 1000; playerHP = 100; sfx("kill"); for (const k of loadout) if (WEAPONS[k].mags) WEAPONS[k].mags.push(WEAPONS[k].mag, WEAPONS[k].mag); for (const e of enemies) if (e.team === "army" && e.state !== AI_DEAD) e.hp = e.hpMax;
  for (const e of enemies) if (e.team === "ins" && e.state !== AI_DEAD) e.terlihat = 1e9;      // dokumen di meja radio: letak semua Insurgent tersisa muncul di peta
  slotMsg = "RAID SELESAI: NYAWA PENUH, +2 MAGAZEN, MUSUH TERSISA TERLIHAT DI PETA"; slotMsgT = 300; if (!jumlahHidup("ins")) menangAvi(); return true;
}
function menangAvi() { selesai(true, (raidAktif() ? "RAID " + RAID.g.n + " selesai sampai atap. " : "") + "Semua " + INS_JUMLAH + " Insurgent tumbang. FSB-1 yang selamat: " + jumlahHidup("army") + "/" + ARMY_BOT + "."); }
const raidTahan = e => { if (e.raid === undefined || !e.rumah) return false; const T = e.tgt; return !T || Math.abs(T.feet - e.rumah.feet) > 0.6 || Math.hypot(T.x - RAID.g.x, T.y - RAID.g.z) > 14; };      // penjaga gedung tidak meninggalkan lantainya
function hudRaid() {
  if (!raidAktif()) return; const g = RAID.g, D = gedungDi(pX, pY, pFeet), dalam = D && D.g === g, sisa = raidSisa(); let a, b;
  if (RAID.selesai) { a = "RAID SELESAI"; b = "Habisi sisa Insurgent: " + jumlahHidup("ins"); }
  else if (!dalam) { a = "MISI: RAID " + g.n; b = "Masuk gedung  |  " + Math.round(Math.hypot(pX - g.x, pY - g.z) * MTR) + " m  |  penjaga " + sisa; }
  else { const n = enemies.filter(e => e.raid === D.i && e.state !== AI_DEAD).length; a = D.i >= g.l ? "ATAP " + g.n : "LANTAI " + (D.i + 1) + " / " + g.l; b = D.i >= g.l && !sisa ? "Hancurkan radio markas" : n ? "Sisa di lantai ini: " + n + "  |  gedung: " + sisa : sisa ? "Bersih, naik terus  |  gedung: " + sisa : "Gedung bersih: naik ke atap"; if (!n && sisa) { const L = enemies.filter(e => e.raid !== undefined && e.state !== AI_DEAD).map(e => e.raid), m = Math.min(...L); if (m < D.i) b = "Masih ada musuh di lantai " + (m + 1); } }
  ctx.fillStyle = "rgba(10,12,16,0.55)"; ctx.fillRect(10, 37, 226, 30); ctx.fillStyle = RAID.selesai ? "#50dc78" : "#ff8a4a"; ctx.fillRect(10, 37, 3, 30); ctx.textAlign = "left"; ctx.font = "bold 11px Segoe UI, sans-serif"; ctx.fillText(a, 19, 49); ctx.font = "10px Segoe UI, sans-serif"; ctx.fillStyle = "#e6e8ee"; ctx.fillText(b, 19, 62);
  if (RAID.selesai || adsT > 0.5) return; const q = !dalam ? [g.x, g.y + (g.l + 1) * g.t, g.z] : D.i >= g.l ? [g.radio[0], g.radio[1] + 1, g.radio[2]] : null; if (!q) return;      // penanda gedung sasaran
  _lb.set(q[0], q[1], q[2]).project(cam); if (_lb.z > 1 || Math.abs(_lb.x) > 0.97 || Math.abs(_lb.y) > 0.8) return; const x = (_lb.x + 1) / 2 * VIEW_W, y = (1 - _lb.y) / 2 * VIEW_H; if (Math.hypot(x - VIEW_W / 2, y - VIEW_H / 2) < 60) return; ctx.fillStyle = "rgba(255,138,74,0.85)"; ctx.beginPath(); ctx.moveTo(x, y - 7); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 7); ctx.lineTo(x - 6, y); ctx.fill(); ctx.textAlign = "center"; ctx.font = "bold 9px Segoe UI, sans-serif"; ctx.fillText(dalam ? "RADIO" : "RAID " + Math.round(Math.hypot(pX - g.x, pY - g.z) * MTR) + " m", x, y - 11);
}

function gerakBesar(e, G, spd) {
  const RL = ruteLantai(e, G); if (RL) { if (RL.lurus) { const dx = RL.x - e.x, dz = RL.y - e.y, d = Math.hypot(dx, dz) || 1; e.jalur = null; e.nvT = 0; e.nvLurus = false; e.desired = Math.atan2(dz, dx); enemyStep(e, dx / d * Math.min(spd, d), dz / d * Math.min(spd, d)); return; } G = RL; }
  const dist = Math.hypot(G.x - e.x, G.y - e.y); let tx = G.x, tz = G.y;
  if (e.nvPeta !== mapAktif || e.nvT === undefined) { e.nvPeta = mapAktif; e.nvT = 0; e.nvLurus = false; e.jalur = null; e.nvTunggu = false; e.nvM = 0; e.nvPX = e.x; e.nvPZ = e.y; e.nvS = 0; }
  if (++e.nvM >= 50) {                          // tersangkut 50 tick: cari jalan baru; kalau tetap macet dan tidak terlihat, geser ke tempat bebas
    const diam = Math.hypot(e.x - e.nvPX, e.y - e.nvPZ) < 0.35; e.nvM = 0; e.nvPX = e.x; e.nvPZ = e.y;
    if (diam && dist > 1.5) { e.nvLurus = false; e.nvT = 40; e.jalur = null; if (++e.nvS >= 4 && !e.spotted && Math.hypot(e.x - pX, e.y - pY) > 14) { const q = tempatBebas(e.x, e.y, 1.5, 7); if (q) { e.x = q[0]; e.y = q[1]; e.feet = q[2]; } e.nvS = 0; } } else e.nvS = 0;
  }
  if (--e.nvT <= 0) {
    e.nvT = 14 + (Math.random() * 10 | 0); const j = Math.min(dist, 11), f = jalanBesar(e.x, e.y, e.feet, e.x + (G.x - e.x) / (dist || 1) * j, e.y + (G.y - e.y) / (dist || 1) * j, 0.22);
    e.nvLurus = f !== null && (dist > 11 || Math.abs(f - (G.feet || 0)) < 1.1 || dist < 2);
  }
  if (e.nvLurus) e.jalur = null;
  else {
    let q = e.jalur; if (q && (q.i >= q.p.length || Math.hypot(q.gx - G.x, q.gz - G.y) > (G.dalam ? 1 : 4) + dist * 0.2 || tik - q.t > 900)) q = e.jalur = null;
    if (!q && !e.nvTunggu) { const j = Math.min(dist, 42), k = j / (dist || 1); navMinta(e, e.x + (G.x - e.x) * k, e.y + (G.y - e.y) * k, G.dalam && k === 1 ? G.feet : undefined); }
    if (q) {
      if (q.gx === undefined) { q.gx = G.x; q.gz = G.y; }
      while (q.i < q.p.length && Math.hypot(q.p[q.i][0] - e.x, q.p[q.i][1] - e.y) < 0.3) q.i++;
      if (q.i < q.p.length) { tx = q.p[q.i][0]; tz = q.p[q.i][1]; } else { e.jalur = null; e.nvT = 0; }
    }
  }
  const dx = tx - e.x, dz = tz - e.y, dd = Math.hypot(dx, dz) || 1; spd *= lambatAir(e.x, e.y, e.feet); e.desired = Math.atan2(dz, dx); enemyStep(e, dx / dd * Math.min(spd, dd), dz / dd * Math.min(spd, dd));
}
function lurusBesar(e, x, z, gf) { if (Math.hypot(x - e.x, z - e.y) > 30) return false; const f = jalanBesar(e.x, e.y, e.feet, x, z, 0.2); return f !== null && (gf === undefined || Math.abs(f - gf) < 0.9); }
function bisaPijak(x, z) {                      // tempat kosong, kering, tidak terkurung
  if (x < 25 || z < 25 || x > BESAR.batas - 23 || z > BESAR.batas - 23) return null; const h = tanahAlas(BESAR.G, x, z); if (h < 0.15) return null;
  const f = groundBesar(x, z, tanahBesar(x, z), 0.22); if (blockedBesar(x, z, f, 0.26, PH)) return null; let n = 0; for (let i = 0; i < 8; i++) if (jalanBesar(x, z, f, x + Math.cos(i * 0.785) * 4, z + Math.sin(i * 0.785) * 4, 0.22) !== null) n++; return n >= 3 ? [x, z, f] : null;
}
function tempatBebas(x, z, r0, r1) { for (let i = 0; i < 60; i++) { const a = Math.random() * 6.283, r = r0 + Math.random() * (r1 - r0), q = bisaPijak(x + Math.cos(a) * r, z + Math.sin(a) * r); if (q) return q; } return null; }
// tempat mulai pemain: ujung jalan di tepi barat daya, seberang sungai. Tidak ada musuh muncul dalam AMAN_MULAI unit (432 m) dari sana, jadi pemain berjalan dulu sampai jembatan
// angka ini milik Eastern Ukraine; map besar lain mengisinya di M.peta (spawn, sudut, aman, berangkat)
const MULAI_BESAR = [30, 805], SUDUT_MULAI = -0.66, AMAN_MULAI = 240, BERANGKAT = 100;
const dariMulai = (x, z) => Math.hypot(x - BESAR.mulai[0], z - BESAR.mulai[1]);
const batasDm = () => Math.max(BESAR.kecil ? 135 : 200, BESAR.aman + 130 - dariMulai(pX, pY));      // Death Match: lebih jauh dari ini musuh muncul ulang; harus lebih besar dari jarak muncul di titikDmBesar
// Insurgent merata: map dibagi kotak-kotak sama besar, satu musuh per kotak. Kotak di dekat tempat mulai dikosongkan, musuhnya pindah ke celah paling kosong
function sebarBesar(n) {
  const k = Math.ceil(Math.sqrt(n)), W = BESAR.W - 90, s = W / k, C = [], out = [], AMAN_MULAI = BESAR.aman, R = BESAR.M.peta.gedung && BESAR.M.peta.gedung[0], bisa = (x, z) => R && Math.hypot(x - R.x, z - R.z) < 17 ? null : bisaPijak(x, z);      // gedung raid punya penjaga sendiri
  for (let i = 0; i < k * k; i++) C.push(i); for (let i = C.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [C[i], C[j]] = [C[j], C[i]]; } C.length = n; C.sort((a, b) => a - b);
  if (n < k * k) C.length = 0;                   // jumlahnya tidak pas kotak penuh: semua ditaruh satu per satu di celah paling kosong
  for (const c of C) { let q = null; for (let t = 0; t < 90 && !q; t++) { const l = 0.5 + (Math.random() - 0.5) * Math.min(1, 0.55 + t * 0.01), m = 0.5 + (Math.random() - 0.5) * Math.min(1, 0.55 + t * 0.01); q = bisa(45 + (c % k + l) * s, 45 + (Math.floor(c / k) + m) * s); if (q && dariMulai(q[0], q[1]) < AMAN_MULAI) q = null; } if (q) out.push(q); }
  for (let t = 0; out.length < n && t < 400; t++) { let b = null, bd = -1; for (let i = 0; i < 70; i++) { const x = 45 + Math.random() * W, z = 45 + Math.random() * W; if (dariMulai(x, z) < AMAN_MULAI) continue; let d = Math.min(x, z, BESAR.W - x, BESAR.W - z) * 1.5; for (const o of out) d = Math.min(d, Math.hypot(o[0] - x, o[1] - z)); if (d > bd) { const q = bisa(x, z); if (q) { bd = d; b = q; } } } if (b) out.push(b); }
  return out;
}
function titikDmBesar(e) {                      // Death Match: muncul di area berikutnya, 160 - 280 m di depan pemain, berjauhan satu sama lain, tidak di area tempat mulai
  if (BESAR.arena) { const s = BESAR.arena.sasaran[e.no % BESAR.arena.sasaran.length]; return [s[0], s[1], groundBesar(s[0], s[1], tanahBesar(s[0], s[1]), 0.22)]; }      // Fire Range: sasaran selalu di tempat yang sama
  const AMAN_MULAI = BESAR.aman, MULAI_BESAR = BESAR.mulai, renggang = BESAR.kecil ? 45 : 80, r0 = Math.max(BESAR.kecil ? 58 : 90, AMAN_MULAI + 5 - dariMulai(pX, pY)); let b = null;
  for (let t = 0; t < 80; t++) { const a = pAngle + (Math.random() - 0.5) * (t < 40 ? 3.4 : 6.283), r = r0 + Math.random() * 65, q = bisaPijak(pX + Math.cos(a) * r, pY + Math.sin(a) * r); if (!q || dariMulai(q[0], q[1]) < AMAN_MULAI || (t < 60 && enemies.some(o => o !== e && o.state !== AI_DEAD && Math.hypot(o.x - q[0], o.y - q[1]) < renggang))) continue; b = q; const vx = pX - q[0], vy = camY - q[2] - 0.9, vz = pY - q[1], d = Math.hypot(vx, vy, vz); if (rayBesar(q[0], q[2] + 0.9, q[1], vx / d, vy / d, vz / d, d - 0.2) < Infinity) break; }
  return b || tempatBebas(MULAI_BESAR[0], MULAI_BESAR[1], AMAN_MULAI, AMAN_MULAI + 120) || [BESAR.W / 2, BESAR.W / 2, tanahBesar(BESAR.W / 2, BESAR.W / 2)];
}
// tingkat kesulitan: jarak pandang & tembak lebih jauh di map besar, dikurangi cuaca
let _sul = null;
function sulitS() {
  const S = SULIT[sulit]; if (!BESAR) return S; const k = sulit + BESAR.cuaca.id + BESAR.cuaca.lihat; if (_sul && _sul.k === k) return _sul;
  const v = BESAR.cuaca.lihat, m = sulit === "hard"; return _sul = Object.assign({}, S, { k, lihat: (m ? 95 : 62) * v, jarak: (m ? 60 : 42) * v, turun: S.turun / 2.7, min: m ? 0.1 : 0.05, dengar: m ? 90 : 70, dengarAvi: m ? 90 : 70, buru: [1e9, 0], buruDm: m ? [1200, 2100] : [1800, 3000] });
}
// ---------- tiap Insurgent menjaga wilayahnya sendiri, supaya pemain bisa membersihkan satu area lalu pindah ke area lain ----------
const MAKS_KEJAR = 2, WILAYAH = 70, LUPA = 480;      // pengejar bersamaan; sejauh ini (unit, 126 m) dari rumahnya ia berhenti mengejar; lama kehilangan pandangan (tick) sebelum pulang
const aktifKejar = e => e.team === "ins" && e.raid === undefined && e.state !== AI_DEAD && e.state !== AI_PATROL;
const slotKejar = () => { let n = 0; for (const e of enemies) if (aktifKejar(e)) n++; return n < MAKS_KEJAR; };
const urutDekat = a => enemies.slice().sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y));
function pulangKeWilayah(e) { e.state = AI_PATROL; if (avi()) e.tgt = null; e.buru = false; e.apit = e.lindung = null; e.burstLeft = 0; e.heading = e.facing; e.patrolT = 40; e.restT = 0; e.pulangA = true; e.buruT = avi() ? 1e9 : acak(sulitS().buruDm); }
function jagaWilayah() {
  const K = enemies.filter(aktifKejar).sort((a, b) => Math.hypot(a.x - pX, a.y - pY) - Math.hypot(b.x - pX, b.y - pY));
  K.forEach((e, i) => { if (e.spotted || e.buru || !e.rumah) return; if (i >= MAKS_KEJAR || tik - e.lihatT > LUPA || Math.hypot(e.x - e.rumah.x, e.y - e.rumah.y) > WILAYAH) pulangKeWilayah(e); });
}
function patroliWilayah(e) {                     // true = sedang berjalan pulang ke wilayahnya
  const R = e.rumah; if (!R || e.team !== "ins") return false; const d = Math.hypot(e.x - R.x, e.y - R.y); if (d > 25) e.pulangA = true; else if (d < 8) e.pulangA = false;
  if (e.pulangA) gerakKe(e, R, 0.04); return !!e.pulangA;
}
const tandaiRumah = e => { e.rumah = { x: e.x, y: e.y, feet: e.feet }; e.pulangA = false; };

// ---------------------------------------------------------------------
//  PELURU: v = kecepatan awal (m/dtk), k = hambatan udara (1/m; dari koefisien balistik peluru asli)
// ---------------------------------------------------------------------
const BALISTIK = { ak47: [715, 0.00125], trax47: [715, 0.00125], ak12: [880, 0.00098], asval: [295, 0.00055], ar15: [900, 0.00112], hk416: [890, 0.00112], mcx: [850, 0.0011], ss1: [930, 0.00112], ss2: [920, 0.00112], ss3: [840, 0.00086], scarh: [800, 0.00086], komodo: [830, 0.00086], m7: [915, 0.00058], svd: [830, 0.00076], m39: [850, 0.0008] };
// KUAT_*: 1 = fisika asli. Dinaikkan supaya jatuh & geseran peluru terasa di jarak tembak game; garis bantu di teropong ikut menyesuaikan sendiri
const KUAT_GRAVITASI = 2.5, KUAT_ANGIN = 2, GRAV_M = 9.81 * KUAT_GRAVITASI, peluruB = [];
const nolS = id => BESAR.nolW[id] || (id === "asval" || id === "m17" ? 50 : 100);      // setelan jarak teropong per senjata (meter)
function jatuhPeluru(id, jarak, rapat) {        // peluru datar tanpa angin: [turun (m), waktu (dtk), kecepatan] di jarak (m)
  const [v0, k] = BALISTIK[id] || [800, 0.001]; let x = 0, y = 0, vx = v0, vy = 0, t = 0; const h = 0.004;
  while (x < jarak && t < 5) { const v = Math.hypot(vx, vy), a = k * rapat * v; vx -= a * vx * h; vy += (GRAV_M - a * vy) * h; x += vx * h; y += vy * h; t += h; } return [y, t, vx];
}
const sudutC = {};
function sudutJatuh(id, jarak) { const r = BESAR ? BESAR.cuaca.rapat : 1, k = id + jarak + "/" + r; return k in sudutC ? sudutC[k] : (sudutC[k] = Math.atan(jatuhPeluru(id, jarak, r)[0] / jarak)); }
function lepasPeluru() {
  const W = WEAPONS[curW], pB = pPitch + punch + sudutJatuh(W.id, nolS(W.id)), [v0, k] = BALISTIK[W.id] || [800, 0.001], c = Math.cos(pB);
  const p = { id: W.id, x: camX, y: camY, z: camZ, vx: Math.cos(pAngle) * c * v0, vy: Math.sin(pB) * v0, vz: Math.sin(pAngle) * c * v0, v0, k, t: 0, jr: 0, ax: camX, az: camZ, badan: W.dmgBody, kepala: W.dmgHead }; peluruB.push(p); LATIH.tembak++; if (majuPeluru(p, 1 / 60)) peluruB.pop();
}
function majuPeluru(p, dt) {                    // true = selesai
  const A = BESAR.angin, n = 4, h = dt / n, x0 = p.x, y0 = p.y, z0 = p.z; let habis = false;
  for (let i = 0; i < n && !habis; i++) {
    const rx = p.vx - A.x * KUAT_ANGIN, rz = p.vz - A.z * KUAT_ANGIN, v = Math.hypot(rx, p.vy, rz), a = p.k * BESAR.cuaca.rapat * v; p.vx -= a * rx * h; p.vy -= (a * p.vy + GRAV_M) * h; p.vz -= a * rz * h; p.t += h;
    let dx = p.vx * h / MTR, dy = p.vy * h / MTR, dz = p.vz * h / MTR; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    const wd = rayBesar(p.x, p.y, p.z, dx, dy, dz, l); let best = Infinity, T = null; for (const e of enemies) { if (e.state === AI_DEAD || e.team === "army") continue; const t = rayEnemy(e, p.x, p.y, p.z, dx, dy, dz, 0.2); if (t < best) { best = t; T = e; } }
    if (T && best <= l && best < wd) {
      const y = p.y + dy * best, head = y - T.feet >= 0.9 - T.low * 0.34, sisa = clampV(0.55 + 0.45 * Math.hypot(p.vx, p.vy, p.vz) / p.v0, 0.6, 1), jr = Math.hypot(T.x - p.ax, T.y - p.az) * MTR; hitMarkerTimer = 10; hitMarkerKill = false; sfx(head ? "headshot" : "hit");
      puffBesar(p.x + dx * best, y, p.z + dz * best, 1, 0.45, 0.35); segarkanPemain(); const dmg = head ? p.kepala : Math.round(p.badan * sisa); lukaiBot(T, dmg, PEMAIN, head); LATIH.kena++; BESAR.kena = { t: latihan() ? 180 : 100, jr, head, dmg }; habis = true; p.x += dx * best; p.y = y; p.z += dz * best;
    } else if (wd <= l) { p.x += dx * wd; p.y += dy * wd; p.z += dz * wd; const air = p.y < 0.02 && tanahAlas(BESAR.G, p.x, p.z) < 0; puffBesar(p.x - dx * 0.05, Math.max(p.y - dy * 0.05, air ? 0.05 : -9), p.z - dz * 0.05, air ? 0.8 : 0.62, air ? 0.85 : 0.52, air ? 0.9 : 0.4); habis = true; }
    else { p.x += dx * l; p.y += dy * l; p.z += dz * l; }
  }
  if (Math.hypot(p.x - camX, p.z - camZ) > 7) fireTracer(Math.hypot(x0 - camX, z0 - camZ) < 3 ? x0 + (p.x - x0) * 0.5 : x0, y0 + (p.y - y0) * (Math.hypot(x0 - camX, z0 - camZ) < 3 ? 0.5 : 0) - 0.03, Math.hypot(x0 - camX, z0 - camZ) < 3 ? z0 + (p.z - z0) * 0.5 : z0, p.x, p.y, p.z);
  return habis || p.t > 4 || p.x < -250 || p.z < -250 || p.x > BESAR.W + 249 || p.z > BESAR.W + 249;
}
function puffBesar(x, y, z, r, g, b) { spawnPuff(x, y, z, r, g, b); const p = puffs.reduce((a, q) => q.life >= a.life && q.position.x === x && q.position.z === z ? q : a, puffs[0]); p.besar = 1 + Math.hypot(x - camX, z - camZ) / 28; }      // percikan jauh dibesarkan supaya terlihat lewat teropong
function geserNol(a) { const id = WEAPONS[curW].id; BESAR.nolW[id] = clampV(nolS(id) + a * 50, 50, 600); BESAR.nolT = 150; sfx("click", { vol: 0.35 }); }
function tikBesar() {                           // tiap 1/60 detik
  navTik(); const A = BESAR.angin, t = A.t += 1 / 60, g = 1 + 0.28 * Math.sin(t * 0.43 + A.f) + 0.17 * Math.sin(t * 1.31 + A.f * 2) + 0.08 * Math.sin(t * 2.9); A.v = A.v0 * Math.max(0.25, g); A.a = A.a0 + 0.22 * Math.sin(t * 0.09 + A.f) + 0.08 * Math.sin(t * 0.37); A.x = Math.cos(A.a) * A.v; A.z = Math.sin(A.a) * A.v;
  for (let i = peluruB.length - 1; i >= 0; i--) if (majuPeluru(peluruB[i], 1 / 60)) peluruB.splice(i, 1);
  if (BESAR.kena && --BESAR.kena.t <= 0) BESAR.kena = null; if (BESAR.nolT > 0) BESAR.nolT--;
  if (!BESAR.berangkat) {                        // sebelum pemain meninggalkan tempat mulai (180 m), hitungan mundur berburu musuh ditahan
    if (dariMulai(pX, pY) > BESAR.jauhB) BESAR.berangkat = true;
    else for (const e of enemies) if (e.team === "ins") { if (e.buruA === undefined || e.buruT > e.buruA) e.buruA = e.buruT; else e.buruT = e.buruA; }
  }
  if (tik % 15 === 0) jagaWilayah();
  if (avi() && tik % 120 === 0 && jumlahHidup("ins") - (raidAktif() ? raidSisa() : 0) <= 2) for (const e of enemies) if (e.team === "ins" && e.raid === undefined && e.state === AI_PATROL && e.buruT > 120) e.buruT = 120;      // sisa sedikit: mereka yang datang
}
function mulaiBesar() {                         // awal pertandingan: angin baru, teropong disetel 100 m
  NAV.antre.length = 0; NAV.kerja = null; peluruB.length = 0; const c = BESAR.cuaca, a = Math.random() * 6.283; BESAR.angin = { t: 0, f: Math.random() * 9, v0: c.angin[0] + Math.random() * (c.angin[1] - c.angin[0]), a0: a, v: 0, a, x: 0, z: 0 }; BESAR.nolW = {}; BESAR.nolT = 0; BESAR.kena = null; BESAR.petaPenuh = false; BESAR.berangkat = false; for (const e of barak) { tandaiRumah(e); e.buruA = undefined; e.nvT = undefined; e.nvTunggu = false; e.jalur = null; } BESAR.segar = true; LATIH.tembak = LATIH.kena = 0;
}

// ---------------------------------------------------------------------
//  HUD: angin, setelan jarak teropong, garis bantu jatuh peluru, peta
// ---------------------------------------------------------------------
const ARAH_ANGIN = ["T", "TG", "S", "BD", "B", "BL", "U", "TL"];
function hudBesar() {
  const A = BESAR.angin, cx = VIEW_W / 2, cy = VIEW_H / 2, W = WEAPONS[curW]; if (!A) return;
  const x = MOBILE_B ? cx - 135 : cx, y = MOBILE_B ? 72 : 58, r = A.a - pAngle - Math.PI / 2; ctx.fillStyle = "rgba(10,12,16,0.42)"; ctx.fillRect(x - 62, y - 17, 124, 34);      // panah = arah dorongan angin dilihat dari pemain (atas = menjauh)
  ctx.save(); ctx.translate(x - 42, y); ctx.rotate(r); ctx.fillStyle = A.v > 6 ? "#ff9a5a" : A.v > 3 ? "#ffd266" : "#cfe6d8"; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(2, -7); ctx.lineTo(2, -2.5); ctx.lineTo(-11, -2.5); ctx.lineTo(-11, 2.5); ctx.lineTo(2, 2.5); ctx.lineTo(2, 7); ctx.fill(); ctx.restore();
  ctx.textAlign = "left"; ctx.font = "bold 9px Segoe UI, sans-serif"; ctx.fillStyle = "rgba(225,228,235,0.8)"; ctx.fillText("ANGIN KE " + ARAH_ANGIN[Math.round(((A.a % 6.2832) + 6.2832) % 6.2832 / 0.785398) % 8], x - 22, y - 4); ctx.font = "bold 13px Segoe UI, sans-serif"; ctx.fillStyle = "#fff"; ctx.fillText(A.v.toFixed(1) + " m/dtk", x - 22, y + 11);
  const bidik = adsT > 0.6;
  if (bidik || BESAR.nolT > 0) {
    const pB = pPitch + punch, c = Math.cos(pB); if (--BESAR.ukurT <= 0 || BESAR.ukurT === undefined) { BESAR.ukurT = 12; const f = [Math.cos(pAngle) * c, Math.sin(pB), Math.sin(pAngle) * c]; let d = rayBesar(camX, camY, camZ, ...f, BESAR.kabutJauh); for (const e of enemies) if (e.state !== AI_DEAD) d = Math.min(d, rayEnemy(e, camX, camY, camZ, ...f)); BESAR.ukur = d < Infinity ? d * MTR : 0; }
    const px = mataDekat(W.id) && bidik ? 16 : cx - 196, py = cy - 22; ctx.fillStyle = "rgba(10,12,16,0.5)"; ctx.fillRect(px - 6, py - 14, 108, 50); ctx.font = "bold 11px Segoe UI, sans-serif"; ctx.fillStyle = "#ffd266"; ctx.fillText("SETELAN " + nolS(W.id) + " m", px, py); ctx.fillStyle = "#fff"; ctx.fillText("JARAK " + (BESAR.ukur ? "± " + Math.round(BESAR.ukur / 10) * 10 + " m" : "---"), px, py + 15); ctx.font = "9px Segoe UI, sans-serif"; ctx.fillStyle = "rgba(225,228,235,0.75)"; ctx.fillText(typeof MOBILE !== "undefined" && MOBILE ? "ketuk angin: setel" : "roda mouse: setel", px, py + 29);
  }
  if (bidik) {                                  // garis bantu: titik jatuh peluru di 200, 300 ... meter dengan setelan sekarang (tanpa angin)
    const skala = VIEW_H / 2 / Math.tan(FOV_V * Math.PI / 360) * (W.scope || (W.adsZoom || ADS_ZOOM)) * (mataDekat(W.id) ? SV_DEKAT : 1), z0 = sudutJatuh(W.id, nolS(W.id)); ctx.font = "bold 9px Segoe UI, sans-serif"; let akhir = 1.5, kn = 1;
    for (let j = 100; j <= 600; j += 100) { const y = Math.tan(sudutJatuh(W.id, j) - z0) * skala; if (y < akhir + 3.4 || y > (mataDekat(W.id) ? 190 : W.scope ? 112 : 170)) continue; akhir = y;
      if (mataDekat(W.id)) { if (y < 6) continue; const a = cx + 9, l = 9 + j / 50; ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(a - 0.7, cy + y - 1.1, l + 1.4, 2.2); ctx.fillStyle = "rgba(255,232,140,0.95)"; ctx.fillRect(a, cy + y - 0.5, l, 1); ctx.textAlign = "left"; ctx.lineWidth = 2.4; ctx.strokeStyle = "rgba(0,0,0,0.75)"; ctx.strokeText(j / 100, a + l + 4, cy + y + 3.2); ctx.fillStyle = "#ffe88c"; ctx.fillText(j / 100, a + l + 4, cy + y + 3.2); ctx.lineWidth = 1; continue; }      // SVD: di kanan saja, sebelah kiri untuk pengukur jarak
      kn = -kn; const l = 7 + j / 60, tx = cx - kn * (l + 9); ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(cx - l - 0.7, cy + y - 1.1, l * 2 + 1.4, 2.2); ctx.fillStyle = "rgba(255,232,140,0.95)"; ctx.fillRect(cx - l, cy + y - 0.5, l * 2, 1); ctx.textAlign = "center"; ctx.lineWidth = 2.4; ctx.strokeStyle = "rgba(0,0,0,0.75)"; ctx.strokeText(j / 100, tx, cy + y + 3.2); ctx.fillStyle = "#ffe88c"; ctx.fillText(j / 100, tx, cy + y + 3.2); ctx.lineWidth = 1; }      // angka bergantian kanan-kiri supaya tidak bertumpuk
  }
  ctx.textAlign = "center"; if (BESAR.kena && (latihan() || BESAR.kena.jr > 60)) { ctx.globalAlpha = Math.min(1, BESAR.kena.t / 25); ctx.font = "bold 13px Segoe UI, sans-serif"; ctx.fillStyle = "#ffd266"; ctx.fillText(latihan() ? (BESAR.kena.head ? "KEPALA" : "BADAN") + "  -" + BESAR.kena.dmg + "  |  " + Math.round(BESAR.kena.jr) + " m" : "KENA " + Math.round(BESAR.kena.jr) + " m", cx, cy - 26); ctx.globalAlpha = 1; }
}
function petaBesar() {
  const P = BESAR.petaPenuh, AR = BESAR.arena, C = minimapCanvas, WP = BESAR.W, sk = C.width / WP, U = P ? 436 : MOBILE_B ? 100 : 132, J = P && !AR ? WP : 190, ox = P ? (VIEW_W - U) / 2 : 10, oy = P ? 56 : MOBILE_B ? 88 : VIEW_H - 46 - U, k = U / J, x0 = AR ? (AR.x0 + AR.x1 - J) / 2 : P ? 0 : clampV(pX - J / 2, 0, WP - J), z0 = AR ? (AR.z0 + AR.z1 - J) / 2 : P ? 0 : clampV(pY - J / 2, 0, WP - J), X = x => ox + (x - x0) * k, Z = z => oy + (z - z0) * k, ada = (x, z) => x >= x0 && z >= z0 && x <= x0 + J && z <= z0 + J;
  ctx.fillStyle = P ? "rgba(12,14,18,0.8)" : "rgba(20,22,30,0.25)"; ctx.fillRect(ox - 3, oy - 20, U + 6, U + 23); ctx.fillStyle = "#fff"; ctx.font = "bold 11px Segoe UI, sans-serif"; ctx.textAlign = "left"; ctx.fillText(P ? (AR ? "FIRE RANGE 300 x 300 m" : BESAR.M.peta.judul || "ZORYANE 2 x 2 km") + "   |   [N] tutup peta" : currentZone(), ox, oy - 7);
  ctx.globalAlpha = P ? 0.92 : 0.5; ctx.drawImage(C, x0 * sk, z0 * sk, J * sk, J * sk, ox, oy, U, U); ctx.globalAlpha = 1;
  if (!P) { ctx.font = "9px Segoe UI, sans-serif"; ctx.textAlign = "right"; ctx.fillStyle = "rgba(255,255,255,0.7)"; ctx.fillText(MOBILE_B ? "" : "[N] PETA", ox + U, oy - 7); }
  ctx.textAlign = "center"; ctx.font = "bold " + (P ? 9 : 8) + "px Segoe UI, sans-serif"; ctx.strokeStyle = "rgba(0,0,0,0.8)"; ctx.lineWidth = 2.5; for (const l of BESAR.M.peta.label) if (ada(l[1], l[2])) { ctx.strokeText(l[0], X(l[1]), Z(l[2])); ctx.fillStyle = "#f2efe4"; ctx.fillText(l[0], X(l[1]), Z(l[2])); }
  const titik = (x, z, w, r) => { if (!ada(x, z)) return; ctx.fillStyle = w; ctx.beginPath(); ctx.arc(X(x), Z(z), r, 0, 6.3); ctx.fill(); };
  if (raidAktif() && !RAID.selesai && ada(RAID.g.x, RAID.g.z)) { const g = RAID.g; ctx.save(); ctx.translate(X(g.x), Z(g.z)); ctx.rotate(g.a); ctx.fillStyle = "rgba(255,120,60,0.45)"; ctx.strokeStyle = "#ff8a4a"; ctx.lineWidth = 1.5; ctx.fillRect(-g.px * k, -g.py * k, g.px * 2 * k, g.py * 2 * k); ctx.strokeRect(-g.px * k, -g.py * k, g.px * 2 * k, g.py * 2 * k); ctx.restore(); ctx.textAlign = "center"; }
  if (AR) { ctx.strokeStyle = "rgba(255,80,70,0.9)"; ctx.lineWidth = P ? 2 : 1; ctx.strokeRect(X(AR.x0), Z(AR.z0), (AR.x1 - AR.x0) * k, (AR.z1 - AR.z0) * k); }
  if (!avi()) { if (ada(ARMORY_BOX.x, ARMORY_BOX.z)) { ctx.fillStyle = boxKills >= SWAP_KILLS ? "#39ff7a" : "#2f7a45"; ctx.fillRect(X(ARMORY_BOX.x) - 3, Z(ARMORY_BOX.z) - 3, 6, 6); } } else { for (const d of jatuhan) if (d.ammo > 0 || d.mags.length) titik(d.x, d.y, "#ffd24a", 1.6); for (const e of enemies) if (e.team === "army" && e.state !== AI_DEAD) titik(e.x, e.y, "#50dc78", 2.6); }
  for (const e of enemies) if (e.team === "ins" && (AR || (avi() ? e.terlihat > 0 : e.spotted)) && e.state !== AI_DEAD) titik(e.x, e.y, "#ff2d2d", 2.8);
  const px = X(pX), pz = Z(pY); ctx.fillStyle = "rgba(59,209,255,0.28)"; ctx.beginPath(); ctx.moveTo(px, pz); ctx.arc(px, pz, P ? 26 : 20, pAngle - 0.6, pAngle + 0.6); ctx.fill(); titik(pX, pY, "#3bd1ff", 3); ctx.lineWidth = 1;
}
const MOBILE_B = typeof MOBILE !== "undefined" && MOBILE;

// ---------------------------------------------------------------------
//  BAHAN: tanah campur 4 lapis dengan genangan, air, rumput bergoyang
// ---------------------------------------------------------------------
const uB = { langit: { value: new THREE.Color(0.4, 0.4, 0.4) }, basah: { value: 0.7 }, hujan: { value: 0 }, waktu: { value: 0 }, angin: { value: new THREE.Vector2(1, 0) }, derau: { value: null } };
const GLSL_AIR = "uniform vec3 uLangit; uniform float uBasah, uHujan, uWaktu; uniform sampler2D tDerau; varying vec3 vDunia;\n" +
  "vec3 pantul(vec3 warna, vec2 p, float k) { vec3 V = normalize(cameraPosition - vDunia); float r = texture2D(tDerau, p * 0.9 + uWaktu * vec2(0.021, 0.013)).r + texture2D(tDerau, p * 2.3 - uWaktu * vec2(0.03, 0.041)).r - 1.0; r += uHujan * (texture2D(tDerau, p * 7.0 + floor(uWaktu * 9.0) * vec2(0.37, 0.71)).r - 0.5) * 1.4; float f = 0.16 + 0.8 * pow(1.0 - clamp(V.y + r * 0.10, 0.0, 1.0), 3.0); return mix(warna * (1.0 - 0.35 * k), uLangit * (0.82 + r * 0.25), clamp(f * k, 0.0, 1.0)); }\n";
function bahanPantul(m, kode, awal) {           // tambah pantulan langit ke bahan
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uLangit: uB.langit, uBasah: uB.basah, uHujan: uB.hujan, uWaktu: uB.waktu, tDerau: uB.derau }, m.userData.u || {});
    s.vertexShader = "varying vec3 vDunia;\n" + (m.userData.vs || "") + s.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n vec4 wp_ = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n wp_ = instanceMatrix * wp_;\n#endif\n vDunia = (modelMatrix * wp_).xyz;" + (m.userData.vm || ""));
    s.fragmentShader = GLSL_AIR + (awal || "") + s.fragmentShader.replace("gl_FragColor = vec4( outgoingLight, diffuseColor.a );", kode + "\n gl_FragColor = vec4( outgoingLight, diffuseColor.a );"); if (m.userData.fs) s.fragmentShader = m.userData.fs(s.fragmentShader);
  };
  m.customProgramCacheKey = () => "pantul" + kode; return m;
}
function bahanTanah(tx) {
  const m = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x000000, shininess: 1 }); m.userData.vs = "attribute vec4 campur; varying vec4 vCampur;\n"; m.userData.vm = "\n vCampur = campur;";
  m.userData.u = { tR: { value: tx.tanah_rumput }, tRn: { value: tx.tanah_rumput_n }, tL: { value: tx.tanah_lumpur }, tLn: { value: tx.tanah_lumpur_n }, tG: { value: tx.tanah_ladang }, tD: { value: tx.tanah_daun } };
  m.userData.fs = f => f.replace("#include <map_fragment>", [
    "vec2 pm = vec2(vDunia.x, -vDunia.z) * 1.8; float dr = texture2D(tDerau, pm / 47.0).r * 0.6 + texture2D(tDerau, pm / 9.0).r * 0.4;",
    "vec3 cm = smoothstep(vec3(0.30), vec3(0.62), vCampur.rgb + dr * 0.9 - 0.45); float jh = clamp(length(vDunia - cameraPosition) / 90.0, 0.0, 1.0);",
    "vec3 a_ = pow(texture2D(tR, pm / 3.1).rgb, vec3(2.2)); a_ = mix(a_, pow(texture2D(tR, pm / 23.0).rgb, vec3(2.2)), 0.25 + 0.45 * jh);",
    "vec3 lm = pow(texture2D(tL, pm / 2.7).rgb, vec3(2.2)); lm = mix(lm, pow(texture2D(tL, pm / 19.0).rgb, vec3(2.2)), 0.25 + 0.4 * jh);",
    "a_ = mix(a_, pow(texture2D(tD, pm / 2.4).rgb, vec3(2.2)), cm.b); a_ = mix(a_, pow(texture2D(tG, pm / 3.6).rgb, vec3(2.2)), cm.g); a_ = mix(a_, lm, cm.r);",
    "float bsr = texture2D(tDerau, pm / 137.0).r; a_ *= mix(0.72, 1.38, bsr) * 3.4;",
    "float gen = smoothstep(0.55, 0.65, texture2D(tDerau, pm / 5.3 + 0.31).r * 0.62 + texture2D(tDerau, pm / 1.7).r * 0.18 + vCampur.r * 0.30 - 0.17 + uBasah * 0.10) * cm.r * smoothstep(0.35, 0.7, uBasah + vCampur.r * 0.3);",
    "a_ *= 1.0 - 0.28 * uBasah * cm.r; diffuseColor.rgb *= a_;"].join("\n"))
    .replace("#include <normal_fragment_maps>", "vec3 nt = mix(texture2D(tRn, pm / 3.1).xyz, texture2D(tLn, pm / 2.7).xyz, cm.r) * 2.0 - 1.0; nt.xy *= (1.0 - gen) * (1.0 - 0.7 * jh) * 1.1; normal = normalize(normal + (viewMatrix * vec4(nt.x, 0.0, -nt.y, 0.0)).xyz);");
  return bahanPantul(m, "outgoingLight = pantul(outgoingLight, pm * 0.25, max(gen, 0.10 * uBasah * cm.r));", "uniform sampler2D tR, tRn, tL, tLn, tG, tD; varying vec4 vCampur;\n");
}
function bahanRumput(t) {
  const m = new THREE.MeshPhongMaterial({ map: t, specular: 0x000000, shininess: 1, side: THREE.DoubleSide, alphaTest: 0.42, vertexColors: true });
  m.onBeforeCompile = s => {
    s.uniforms.uWaktu = uB.waktu; s.uniforms.uAngin = uB.angin; s.vertexShader = "uniform float uWaktu; uniform vec2 uAngin;\n" + s.vertexShader.replace("#include <project_vertex>", "vec4 mvPosition = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n mvPosition = instanceMatrix * mvPosition; float gy = uv.y * uv.y; mvPosition.xz += uAngin * gy * (0.012 + 0.014 * sin(uWaktu * 2.6 + mvPosition.x * 0.7 + mvPosition.z * 0.9) + 0.006 * sin(uWaktu * 6.1 + mvPosition.x * 2.1));\n#endif\n mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;");
    s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0"));
  };
  m.customProgramCacheKey = () => "rumput"; return m;
}
const JARAK_R = 58, JARAK_L1 = 62, JARAK_P1 = 42;      // unit: rumput, benda pindah ke versi jauh, pohon pindah ke versi jauh

function buatDuniaBesar(M, tx) {
  const p = M.peta, grup = new THREE.Group(); grup.visible = false; scene.add(grup); const hx = v => typeof v === "string" ? parseInt(v.slice(1), 16) : v;
  const eu = !p.nama, UK = p.UK || 2000, LR = p.LUAR || 500; if (eu) p.spawn = MULAI_BESAR.slice();      // eu: Eastern Ukraine (dan Fire Range)
  const B = { M, G: buatTanah(M), parit: buatParit(p), kotak: buatKotak(M), nolW: {}, nolT: 0, daftar: daftarCuaca(p.nama || "eastern-ukraine"), kabutJauh: 430, W: p.W, batas: p.W - 2, mulai: p.spawn, aman: p.aman || AMAN_MULAI, jauhB: p.berangkat || BERANGKAT, kecil: p.W < 800, lonceng: eu }; B.cuaca = B.daftar[0];
  const d = { BESAR: B, MAP_W: p.W, MAP_H: p.H, SPAWN_X: p.spawn[0], SPAWN_Y: p.spawn[1], SPAWN_ANGLE: eu ? SUDUT_MULAI : p.sudut, LANGIT_Y: 60, isOpen: null, HV: null, segs: null, colliders: [], propGrid: null, walk: null, stand: null, edges: null, MONSTER_SPOTS: [], MM: 1, LAPIS: null, bayang: [40, 1024], tanpaBayang: true, pusat: [p.spawn[0], p.spawn[1]], grup };
  d.ZONES = (x, z) => { let b = null, bd = 48; for (const l of p.label) { const q = Math.hypot(l[1] - x, l[2] - z); if (q < bd) { bd = q; b = l[0]; } } if (b) return b; for (const k in p.zona) { const r = p.zona[k]; if (x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]) return { PUSAT: "DESA ZORYANE", TIMUR: "KOLKHOZ", UTARA: "STEPA UTARA", BARAT: "TEPI SUNGAI", SELATAN: "JALAN SELATAN" }[k]; } return p.kosong || "LADANG"; };
  const asal = DUNIA[mapAktif], asalB = BESAR; BESAR = B;
  // kotak senjata hijau di dekat tempat mulai
  { let q = null; for (let r = 2; r < 9 && !q; r += 0.7) for (let a = 0; a < 6.2 && !q; a += 0.5) { const x = p.spawn[0] + Math.cos(a) * r, z = p.spawn[1] + Math.sin(a) * r, f = tanahBesar(x, z); if (!blockedBesar(x, z, f, 0.7, 1)) q = [x, z, f]; } q = q || [p.spawn[0] + 3, p.spawn[1], tanahBesar(p.spawn[0] + 3, p.spawn[1])]; d.ARMORY_BOX = { x: q[0], z: q[1], half: 0.425, top: q[2] + 0.6 }; const m = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.6, 0.85), phong(T.crateGreen, {})); m.position.set(q[0], q[2] + 0.3, q[1]); grup.add(m);
    const o = B.kotak, n = o.n; const K = new Float32Array(o.K.length + 8); K.set(o.K); K.set([q[0], q[2] + 0.3, q[1], 0.425, 0.3, 0.425, 1, 0], n * 8); o.K = K; const sel = new Set(); for (const a of [-0.42, 0.42]) for (const b of [-0.42, 0.42]) sel.add(Math.floor((q[1] + b) / SEL_K) * o.W + Math.floor((q[0] + a) / SEL_K)); const mul = new Uint32Array(o.mulai.length), isi = []; let j = 0; for (let i = 0; i < o.W * o.W; i++) { mul[i] = j; for (let e = o.mulai[i]; e < o.mulai[i + 1]; e++) { isi.push(o.isi[e]); j++; } if (sel.has(i)) { isi.push(n); j++; } } mul[o.W * o.W] = j; o.mulai = mul; o.isi = Uint32Array.from(isi); const tb = new Uint8Array(n + 1); tb.set(o.tembus); o.tembus = tb; o.n = n + 1; }

  // ---------- derau untuk campuran tanah & air ----------
  uB.derau.value = new THREE.CanvasTexture(mkCanvas(256, 256, x => { const im = x.createImageData(256, 256), a = new Float32Array(65536); for (let o = 0, s = 8, w = 0.5; o < 5; o++, s *= 2, w *= 0.55) { const g = Float32Array.from({ length: s * s }, () => rnd()); for (let y = 0; y < 256; y++) for (let i = 0; i < 256; i++) { const u = i * s / 256, v = y * s / 256, X = u | 0, Y = v | 0, f = u - X, k = v - Y, F = f * f * (3 - 2 * f), H = k * k * (3 - 2 * k), X1 = (X + 1) % s, Y1 = (Y + 1) % s; a[y * 256 + i] += w * ((g[Y * s + X] * (1 - F) + g[Y * s + X1] * F) * (1 - H) + (g[Y1 * s + X] * (1 - F) + g[Y1 * s + X1] * F) * H); } } let lo = 9, hi = -9; for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); } for (let i = 0; i < 65536; i++) { const v = (a[i] - lo) / (hi - lo) * 255; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; } x.putImageData(im, 0, 0); }));
  uB.derau.value.wrapS = uB.derau.value.wrapT = THREE.RepeatWrapping;

  // ---------- tanah: potongan 100 m ----------
  const G = B.G, matT = bahanTanah(tx), tanah = [], NT = G.n0 / 5, NRP = UK / 100;
  for (let tj = 0; tj < NT; tj++) for (let ti = 0; ti < NT; ti++) {
    let nv = 0; const cel = []; for (let b = 0; b < 5; b++) for (let a = 0; a < 5; a++) { const q = (tj * 5 + b) * G.n0 + ti * 5 + a; cel.push([ti * 5 + a, tj * 5 + b, q, G.R[q], nv]); nv += (G.R[q] + 1) ** 2; }
    const P = new Float32Array(nv * 3), N = new Int8Array(nv * 3), C = new Uint8Array(nv * 4), I0 = [];
    for (const [ci, cj, q, n, v0] of cel) {
      const o = G.off[q]; for (let b = 0, k = 0; b <= n; b++) for (let a = 0; a <= n; a++, k++) { const v = v0 + k, s = o + k, nx = G.k[s * 2] / 127, ny = G.k[s * 2 + 1] / 127; P[v * 3] = (ci * 20 - LR + a * 20 / n) / MTR; P[v * 3 + 1] = G.lihat[s]; P[v * 3 + 2] = (UK + LR - cj * 20 - b * 20 / n) / MTR; N[v * 3] = G.k[s * 2]; N[v * 3 + 1] = Math.sqrt(Math.max(0.01, 1 - nx * nx - ny * ny)) * 127; N[v * 3 + 2] = -G.k[s * 2 + 1]; C.set(G.c.subarray(s * 4, s * 4 + 4), v * 4); }
      const susun = (I, l) => { for (let b = 0; b < n; b += l) for (let a = 0; a < n; a += l) { const i = v0 + b * (n + 1) + a, e = i + l, f = i + l * (n + 1), g = f + l; I.push(i, e, g, i, g, f); } }; susun(I0, 1);
    }
    const at = { position: new THREE.BufferAttribute(P, 3), normal: new THREE.BufferAttribute(N, 3, true), campur: new THREE.BufferAttribute(C, 4, true) }, buat = I => { const g = new THREE.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(new THREE.BufferAttribute(nv > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1)); return g; };
    const g0 = buat(I0); g0.computeBoundingSphere(); const m = new THREE.Mesh(g0, matT); m.matrixAutoUpdate = false; m.renderOrder = 0.5; grup.add(m); const s = g0.boundingSphere; tanah.push([m, s.center.x, s.center.z, s.radius]);      // renderOrder 0.5 = sesudah bangunan: tanah yang tertutup tidak dihitung
  }
  // ---------- potongan mesh ----------
  const bf = {}; for (const [k, A] of [["P", Uint16Array], ["N", Int8Array], ["U", Uint16Array], ["C", Uint8Array], ["I", Uint16Array]]) { bf[k] = new A(b64Buf(M[k])); M[k] = null; }
  const geo = M.chunks.map(c => {
    const [, v0, n, i0, m, x, y, z, sx, sy, sz, us] = c, g = new THREE.BufferGeometry(), a = new Float32Array(n * 3), u = new Float32Array(n * 2), cl = new Uint8Array(n * 3);
    for (let i = 0; i < n; i++) { const j = (v0 + i) * 3, q = i * 3; a[q] = x + bf.P[j] / 65535 * sx; a[q + 1] = y + bf.P[j + 1] / 65535 * sy; a[q + 2] = z + bf.P[j + 2] / 65535 * sz; for (let k = 0; k < 3; k++) { const w = bf.C[j + k] / 255; cl[q + k] = w * w * 255; } if (!bf.N[j] && !bf.N[j + 1] && !bf.N[j + 2]) bf.N[j + 1] = 127; u[i * 2] = bf.U[(v0 + i) * 2] * us; u[i * 2 + 1] = bf.U[(v0 + i) * 2 + 1] * us; }
    g.setAttribute("position", new THREE.BufferAttribute(a, 3)); g.setAttribute("normal", new THREE.BufferAttribute(bf.N.slice(v0 * 3, (v0 + n) * 3), 3, true)); g.setAttribute("uv", new THREE.BufferAttribute(u, 2)); g.setAttribute("color", new THREE.BufferAttribute(cl, 3, true)); g.setIndex(new THREE.BufferAttribute(bf.I.slice(i0, i0 + m), 1)); return g;
  });
  const bahan = {}, KILAP = /^(besi|cat_|seng|rambu)/, TEMPEL = /^kit_(noda|genangan|daun_gugur|jalan)/, TERANG = 2.1;
  const mat = k => bahan[k] || (bahan[k] = (() => {
    if (k === "nyala") return new THREE.MeshBasicMaterial({ color: 0xffa450 });
    if (k === "air") return bahanPantul(new THREE.MeshPhongMaterial({ color: 0x2b2c20, specular: 0x000000, transparent: true, opacity: 0.93, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), "outgoingLight = pantul(outgoingLight, vDunia.xz * 0.22, 1.0);");
    if (k === "kit_asap") return new THREE.MeshBasicMaterial({ map: tx[k], transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.8 });
    if (TEMPEL.test(k)) { const j = k.startsWith("kit_jalan"), m = new THREE.MeshPhongMaterial({ map: tx[k], normalMap: tx[k === "kit_jalan_aspal" ? "kit_jalan_aspal_n" : k + "_n"] || null, vertexColors: true, color: new THREE.Color().setScalar(j ? TERANG : 1.5), specular: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: j ? -2 : -4, polygonOffsetUnits: j ? -4 : -10 }); return bahanPantul(m, k === "kit_genangan" ? "outgoingLight = pantul(outgoingLight, vDunia.xz * 0.45, 1.0);" : j ? "float bj = smoothstep(0.62, 0.74, texture2D(tDerau, vDunia.xz * 0.31).r * 0.8 + texture2D(tDerau, vDunia.xz * 0.07).r * 0.3 - 0.12 + uBasah * 0.12); outgoingLight = pantul(outgoingLight * (1.0 - 0.25 * uBasah), vDunia.xz * 0.45, max(bj * step(0.3, uBasah), 0.16 * uBasah));" : "outgoingLight *= 1.0;"); }
    if (/birch/.test(k) && !k.startsWith("kit_")) return phong(tx[k], { vertexColors: true, color: new THREE.Color().setScalar(0.8), side: THREE.DoubleSide, normalMap: tx[k + "_n"] || null });
    if (k.startsWith("kit_")) { const m = bahanDaun(tx[k]); m.color.setScalar(eu ? 1.9 : 1.3); m.alphaTest = 0.4; return m; }
    return phong(tx[k] || null, { vertexColors: true, color: new THREE.Color().setScalar(k === "polos" ? 1.3 : TERANG), side: THREE.DoubleSide, normalMap: tx[k + "_n"] || null, normalScale: new THREE.Vector2(0.9, 0.9), specular: KILAP.test(k) ? 0x20211f : 0x080808, shininess: KILAP.test(k) ? 24 : 8 });
  })());
  const urut = k => k.startsWith("kit_jalan") ? 1 : k === "air" ? 2 : TEMPEL.test(k) ? 3 : k === "kit_asap" ? 6 : 0;
  // benda tunggal
  const unik = []; for (const [nm, L] of M.unik) for (const i of L) { const k = M.chunks[i][0], m = new THREE.Mesh(geo[i], mat(k)); m.matrixAutoUpdate = false; m.renderOrder = urut(k); geo[i].computeBoundingSphere(); const s = geo[i].boundingSphere; grup.add(m); unik.push([m, s.center.x, s.center.z, s.radius, /^Kabel/.test(nm) ? 150 : /^Asap/.test(nm) ? 900 : 1e9]); }
  // benda yang disalin: matriks dihitung sekali, tiap kali kamera berpindah hanya yang terlihat dimasukkan ke daftar gambar
  const IN = new Float32Array(b64Buf(M.inst)), nI = IN.length / 10, MTX = new Float32Array(nI * 16), O = new THREE.Object3D(), PX = new Float32Array(nI), PY = new Float32Array(nI), PZ = new Float32Array(nI), PR_ = new Float32Array(nI), latar = new Uint8Array(nI), kit = [];
  for (let i = 0; i < nI; i++) { const o = i * 10; O.position.set(IN[o], IN[o + 1], IN[o + 2]); O.quaternion.set(IN[o + 3], IN[o + 4], IN[o + 5], IN[o + 6]); O.scale.set(IN[o + 7], IN[o + 8], Math.abs(IN[o + 9])); latar[i] = IN[o + 9] < 0 ? 1 : 0; O.updateMatrix(); MTX.set(O.matrix.elements, i * 16); PX[i] = IN[o]; PY[i] = IN[o + 1]; PZ[i] = IN[o + 2]; PR_[i] = Math.max(IN[o + 7], IN[o + 8], Math.abs(IN[o + 9])); }
  M.inst = null;
  // lapisan 2 = dilihat kamera utama, lapisan 1 = hanya lewat teropong (daftar sendiri: kerucut sempit, jarak lebih jauh, bentuk lebih halus)
  const salinan = (L, n, lapis) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16); a.setUsage(THREE.DynamicDrawUsage); const ms = L.map(i => { const k = M.chunks[i][0], m = new THREE.InstancedMesh(geo[i], mat(k), 0); m.instanceMatrix = a; m.count = 0; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.renderOrder = urut(k); m.layers.set(lapis); grup.add(m); return m; }); return { a, ms, n: 0 }; };
  for (const [nm, jn, uk, dekat, jauh, i0, n, jari] of M.kit) kit.push({ nm, jn, uk, i0, n, jari, d: salinan(dekat, n, 2), j: jauh.length ? salinan(jauh, n, 2) : null, td: salinan(dekat, n, 1), tj: jauh.length ? salinan(jauh, n, 1) : null });
  // ---------- rumput: hanya di sekitar pemain ----------
  const RD = new Uint16Array(b64Buf(M.rumput.d)), RO = [0]; M.rumput.n.forEach(n => RO.push(RO[RO.length - 1] + n)); M.rumput.d = null;
  const RJ = [["kit_rumput", 13, 0.95, 1.5, 2.6, "#b9b19a"], ["kit_rumput_hijau", 13, 0.72, 1.35, 2.6, "#a9b093"], ["kit_gandum", 14, 1.3, 1.4, 2.7, "#b8ab92"], ["kit_alang", 6, 2.7, 1.9, 1.7, "#b3a68c"], ["kit_bunga_matahari", 6, 2.1, 2.0, 2.8, "#a79c88"]].map(([k, n, t, w, r, wr], q) => {
    const P = [], N = [], U = [], C = [], I = [], cw = new THREE.Color(wr); let s = 7 + q * 13; const acak_ = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) { const a = acak_() * 6.283, l = Math.sqrt(acak_()) * r, x = Math.cos(a) * l, z = Math.sin(a) * l, b = acak_() * 3.1416, h = t * (0.75 + acak_() * 0.45), g = w * (0.8 + acak_() * 0.4) / 2, v = i * 4, m = 0.75 + acak_() * 0.4; for (const [e, f] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push((x + Math.cos(b) * g * e) / MTR, (f * h - 0.08) / MTR, (z + Math.sin(b) * g * e) / MTR); N.push(0, 1, 0); U.push(e > 0 ? 1 : 0, f); const c = m * (0.45 + 0.55 * f); C.push(cw.r * c, cw.g * c, cw.b * c); } I.push(v, v + 1, v + 2, v, v + 2, v + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
    const m = new THREE.InstancedMesh(g, bahanRumput(tx[k]), MOBILE_B ? 900 : 2600); m.material.color.setScalar(eu ? 2.6 : 1.9); m.count = 0; m.frustumCulled = false; m.matrixAutoUpdate = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); grup.add(m); return m;
  });
  for (const k of ["kit_rumput", "kit_rumput_hijau", "kit_gandum", "kit_alang", "kit_bunga_matahari", "kit_genangan"]) if (tx[k]) tx[k].wrapS = tx[k].wrapT = THREE.ClampToEdgeWrapping;
  let rX = -999, rZ = -999; const jrR = MOBILE_B ? 34 : JARAK_R;
  function isiRumput() {
    rX = camX; rZ = camZ; const c = [0, 0, 0, 0, 0], i0 = Math.max(0, Math.floor((rX - jrR) * MTR / 100)), i1 = Math.min(NRP - 1, Math.floor((rX + jrR) * MTR / 100)), j0 = Math.max(0, Math.floor((UK - (rZ + jrR) * MTR) / 100)), j1 = Math.min(NRP - 1, Math.floor((UK - (rZ - jrR) * MTR) / 100));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let q = RO[j * NRP + i], e = RO[j * NRP + i + 1]; q < e; q++) {
      const x = (i * 100 + RD[q * 4] / 655) / MTR, z = (UK - j * 100 - RD[q * 4 + 1] / 655) / MTR, l = Math.hypot(x - rX, z - rZ); if (l > jrR) continue; const k = RD[q * 4 + 2] >> 8, m = RJ[k]; if (c[k] >= m.instanceMatrix.count) continue;
      const s = (RD[q * 4 + 2] & 255) / 100 * clampV((jrR - l) / 8, 0.15, 1), r = RD[q * 4 + 3] / 10000, a = m.instanceMatrix.array, o = c[k]++ * 16, cs = Math.cos(r) * s, sn = Math.sin(r) * s, dl = 1.2, y = tanahAlas(G, x, z), sx = (tanahAlas(G, x + dl, z) - tanahAlas(G, x - dl, z)) / (2 * dl), sz = (tanahAlas(G, x, z + dl) - tanahAlas(G, x, z - dl)) / (2 * dl);
      a[o] = cs; a[o + 1] = cs * sx - sn * sz; a[o + 2] = -sn; a[o + 3] = 0; a[o + 4] = 0; a[o + 5] = s; a[o + 6] = 0; a[o + 7] = 0; a[o + 8] = sn; a[o + 9] = sn * sx + cs * sz; a[o + 10] = cs; a[o + 11] = 0; a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;      // rumpun mengikuti kemiringan tanah
    }
    RJ.forEach((m, k) => { m.count = c[k]; m.visible = c[k] > 0; m.instanceMatrix.updateRange.count = c[k] * 16; m.instanceMatrix.needsUpdate = true; });
  }
  // ---------- api di bangkai kendaraan & drum: cahaya saat senja ----------
  const api = [], tApi = new THREE.CanvasTexture(mkCanvas(64, 128, (x, w, h) => { for (let i = 0; i < 70; i++) { const t = rnd(), y = h * (0.92 - t * 0.8), r = 15 * (1 - t) + 2, X = w / 2 + (rnd() - 0.5) * 22 * (1 - t), g = x.createRadialGradient(X, y, 0, X, y, r); g.addColorStop(0, "rgba(255," + (215 - t * 130 | 0) + "," + (120 - t * 100 | 0) + ",0.32)"); g.addColorStop(1, "rgba(255,70,0,0)"); x.fillStyle = g; x.fillRect(0, 0, w, h); } })); tApi.encoding = THREE.sRGBEncoding;
  const mApi = new THREE.SpriteMaterial({ map: tApi, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }); mApi.color.setScalar(1.4);
  if (eu) for (const k of kit) if (/^(BTR_Hangus|KamAZ_Hangus|Lada_Hangus|BMP_Hangus|Rumah_Hangus)$/.test(k.nm)) for (let i = k.i0; i < k.i0 + k.n; i++) if ((i * 7) % 5 < (k.nm === "Rumah_Hangus" ? 3 : 4)) { const s = new THREE.Sprite(mApi), y = PY[i] + (k.nm === "Rumah_Hangus" ? 0.35 : 0.75); s.position.set(PX[i], y + 0.35, PZ[i]); grup.add(s); api.push({ s, x: PX[i], y: y + 0.6, z: PZ[i], f: rnd() * 9 }); }
  const titikL = [...p.lampu.map(q => ({ x: q[0], y: q[1], z: q[2], f: 0, k: 0.8 })), ...api], lampu = [0, 1, 2, 3, 4].map(() => { const l = new THREE.PointLight(0xff9440, 0, 14, 1.4); l.position.set(0, -50, 0); grup.add(l); return l; }); B.api = api;
  // ---------- hujan ----------
  const nH = MOBILE_B ? 500 : 1300, hP = new Float32Array(nH * 6), hS = new Float32Array(nH * 3), hg = new THREE.BufferGeometry(); for (let i = 0; i < nH; i++) { hS[i * 3] = Math.random() * 26 - 13; hS[i * 3 + 1] = Math.random() * 12; hS[i * 3 + 2] = Math.random() * 26 - 13; } hg.setAttribute("position", new THREE.BufferAttribute(hP, 3)); const hujan = new THREE.LineSegments(hg, new THREE.LineBasicMaterial({ color: 0xaab6bc, transparent: true, opacity: 0.34, depthWrite: false })); hujan.frustumCulled = false; hujan.visible = false; hujan.renderOrder = 7; grup.add(hujan);
  function hujanTiap(dt) {
    const A = BESAR.angin || { x: 0, z: 0 }, wx = A.x / MTR, wz = A.z / MTR, v = 7.5; let i = 0;
    for (; i < nH; i++) { const o = i * 3, q = i * 6; let x = hS[o] + wx * dt, y = hS[o + 1] - v * dt * (0.85 + (i % 7) * 0.05), z = hS[o + 2] + wz * dt; const cx = camX, cz = camZ; if (y < 0) y += 12; let rx = x - cx, rz = z - cz; rx -= Math.round(rx / 26) * 26; rz -= Math.round(rz / 26) * 26; x = cx + rx; z = cz + rz; hS[o] = x; hS[o + 1] = y; hS[o + 2] = z; const Y = camY - 4 + y, p_ = 0.05; hP[q] = x; hP[q + 1] = Y; hP[q + 2] = z; hP[q + 3] = x - wx * p_; hP[q + 4] = Y + v * p_; hP[q + 5] = z - wz * p_; }
    hg.attributes.position.needsUpdate = true;
  }
  // ---------- pilih yang digambar ----------
  let uX = -999, uZ = -999, uY = -999, uA = 0, uB_ = -1; const daftar = (S, i) => { S.a.array.set(MTX.subarray(i * 16, i * 16 + 16), S.n++ * 16); };
  function pilih() {
    const teropong = !!WEAPONS[curW].scope && adsT > 0.3, fx = Math.cos(pAngle), fz = Math.sin(pAngle), jauhB = B.kabutJauh, hp = MOBILE_B ? 0.6 : 1, hemat = teropong ? 0.5 : 1, kerucut = Math.cos(ssScopeCam.fov * Math.PI / 360 + 0.07); uX = camX; uZ = camZ; uA = pAngle; uB_ = teropong ? 1 : 0; uY = camY;
    for (const t of tanah) t[0].visible = Math.hypot(t[1] - camX, t[2] - camZ) - t[3] < jauhB;
    for (const u of unik) { const l = Math.hypot(u[1] - camX, u[2] - camZ); u[0].visible = l - u[3] < Math.min(jauhB, u[4]); }
    for (const k of kit) {
      const D = k.d, J = k.j, TD = k.td, TJ = k.tj; D.n = TD.n = 0; if (J) J.n = TJ.n = 0; const b = k.jn === 1 ? jauhB : k.jn === 2 ? 75 * hp : k.jn === 3 ? 12 : Math.max(26, k.uk * 58) * hp, l1 = (k.jn === 1 ? JARAK_P1 : Math.max(16, Math.min(JARAK_L1, k.uk * 11))) * hp;
      for (let i = k.i0, e = k.i0 + k.n; i < e; i++) {
        if (k.jn === 3 && (PY[i] > camY + 1.7 || PY[i] < camY - 3.2)) continue;      // perabot gedung: hanya lantai yang sama & satu di bawahnya
        const dx = PX[i] - camX, dz = PZ[i] - camZ, r = k.jari * PR_[i], d2 = dx * dx + dz * dz, m = b * (teropong ? 2.2 : 1) + r; if (d2 > m * m || d2 > (jauhB + r) * (jauhB + r)) continue; const l = Math.sqrt(d2), s = dx * fx + dz * fz; if (l > r + 3 && s < l * 0.56 - r * 1.3) continue;
        if (teropong && s > l * kerucut - r) daftar(J && (latar[i] || l > l1 * 2 + r * 0.5) ? TJ : TD, i);
        if (l > b * (k.jn === 1 ? 1 : hemat) + r) continue; if (J && (latar[i] || l > l1 * hemat + r * 0.5)) daftar(J, i); else daftar(D, i);
      }
      for (const S of J ? [D, J, TD, TJ] : [D, TD]) { const ada = S.n > 0; for (const m of S.ms) { m.visible = ada; m.count = S.n; } if (ada) { S.a.updateRange.count = S.n * 16; S.a.needsUpdate = true; } }
    }
  }
  let cek = 0, atap = 1, silau = 1, silauK = 1; B.pilih = pilih;
  d.tiap = dt => {
    if (BESAR !== B) return; if (!B.angin) mulaiBesar(); const A = B.angin; uB.waktu.value += dt; uB.angin.value.set(A.x, A.z).multiplyScalar(1); const c = B.cuaca;
    let dA = Math.abs(wrapAngle(pAngle - uA)); if (B.segar || dA > (uB_ ? 0.04 : 0.09) || Math.hypot(camX - uX, camZ - uZ) > 1.6 || Math.abs(camY - uY) > 0.7 || (WEAPONS[curW].scope && adsT > 0.3 ? 1 : 0) !== uB_) { B.segar = false; pilih(); }
    if (Math.hypot(camX - rX, camZ - rZ) > 5) isiRumput();
    hujan.visible = c.hujan > 0 && atap > 0; if (hujan.visible && dt > 0) hujanTiap(dt);
    const t = uB.waktu.value; for (const a of api) { const l = Math.hypot(a.x - camX, a.z - camZ); a.s.visible = l < B.kabutJauh * 0.7; if (a.s.visible) { const g = 1 + 0.16 * Math.sin(t * 11 + a.f) + 0.1 * Math.sin(t * 23 + a.f * 3); a.s.scale.set(0.95 * (2 - g), 1.5 * g, 1); } }
    if ((cek -= dt) <= 0) { cek = 0.35; const u = titikL.slice().sort((a, b) => (a.x - camX) ** 2 + (a.z - camZ) ** 2 + 9 * (a.y - camY) ** 2 - (b.x - camX) ** 2 - (b.z - camZ) ** 2 - 9 * (b.y - camY) ** 2); lampu.forEach((l, i) => { l.ke = u[i]; l.position.set(u[i].x, u[i].y, u[i].z); }); atap = c.hujan && rayBesar(camX, camY, camZ, 0, 1, 0, 8) < Infinity ? 0 : 1; }
    if (kuLampu.visible && lampuAsal.k) { if (tik % 6 === 0) { const q = Math.cos(pPitch), r = rayBesar(camX, camY, camZ, Math.cos(pAngle) * q, Math.sin(pPitch), Math.sin(pAngle) * q, 12); silauK = clampV(r / 11, 0.16, 1); } silau += (silauK - silau) * Math.min(1, dt * 10); kuLampu.intensity = lampuAsal.k[0] * c.senter * silau; }      // tembok dekat: senter diredam supaya tidak silau
    for (const l of lampu) if (l.ke) l.intensity = c.lampu * (l.ke.k || 1) * (1 + 0.14 * Math.sin(t * 13 + l.ke.f) + 0.1 * Math.sin(t * 27 + l.ke.f));
    suaraAlam(dt > 0 && isRunning ? 0.010 + A.v * 0.0045 : 0, dt > 0 && isRunning ? c.hujan * (atap ? 0.05 : 0.022) : 0);
  };
  // ---------- peta ----------
  d.minimapCanvas = mkCanvas(eu ? 1111 : 1024, eu ? 1111 : 1024, m => {
    if (!eu) m.scale(1024 / p.W, 1024 / p.W); const n = Math.floor(p.W / 3), im = m.createImageData(n, n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = x * 3 + 1.5, Z = y * 3 + 1.5, h = tanahAlas(G, X, Z), g = (tanahAlas(G, X - 3, Z) - h) * 0.16 + (h - tanahAlas(G, X, Z + 3)) * -0.16 + 1, o = (y * n + x) * 4, a = h < 0 ? [70, 88, 96] : [112 * g, 108 * g, 78 * g]; im.data[o] = a[0]; im.data[o + 1] = a[1]; im.data[o + 2] = a[2]; im.data[o + 3] = 255; }
    const k = mkCanvas(n, n, q => q.putImageData(im, 0, 0)); m.imageSmoothingEnabled = true; m.drawImage(k, 0, 0, p.W, p.W);
    m.fillStyle = "rgba(52,64,40,0.75)"; for (const k of kit) if (k.jn === 1) for (let i = k.i0; i < k.i0 + k.n; i++) m.fillRect(PX[i] - 1.2, PZ[i] - 1.2, 2.4, 2.4);
    m.lineJoin = m.lineCap = "round"; const garis = (L, w, c) => { m.strokeStyle = c; m.lineWidth = w; m.beginPath(); L.forEach((q, i) => i ? m.lineTo(q[0], q[1]) : m.moveTo(q[0], q[1])); m.stroke(); }; for (const j of p.jalan) garis(j.g, j.l + 1, j.a ? "#c9c4b4" : "#8f7d5c"); for (const L of p.parit) garis(L, 2.4, "#3a2c1c");
    const K = B.kotak; m.fillStyle = "#33271d"; for (let i = 0; i < K.n; i++) { const o = i * 8, a = K.K[o + 3], b = K.K[o + 5], j = K.nama[K.J[i]]; if (j === "pohon" || (a * b < 0.25 && Math.max(a, b) < 1.4)) continue; m.save(); m.translate(K.K[o], K.K[o + 2]); m.rotate(Math.atan2(K.K[o + 7], K.K[o + 6])); m.fillRect(-a - 0.4, -b - 0.4, a * 2 + 0.8, b * 2 + 0.8); m.restore(); }
  });
  BESAR = asalB; d.E = {}; d.hx = hx; terapkanCuaca(d, "berawan"); return d;
}

// ---------------------------------------------------------------------
//  CUACA & SUARA ALAM
// ---------------------------------------------------------------------
function cuacaBesar(d, mode) {
  const B = d.BESAR, c = B.daftar.find(q => q.id === mode) || B.daftar[0], hx = s => parseInt(s.slice(1), 16); B.cuaca = c; B.kabutJauh = c.jauh * (MOBILE_B ? 0.6 : 1); B.angin = null; _sul = null; d.cuacaSimpan = d.cuacaSimpan || {};
  if (!d.cuacaSimpan[c.id]) {
    // langit mendung: gumpalan awan dari derau bertingkat, memudar ke warna kabut di cakrawala
    const W = 512, H = 256, P = c.langit.map(s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16))), F = [1, 3, 5].map(i => parseInt(c.kabut.slice(i, i + 2), 16)), T2 = [], S = []; for (let o = 0; o < 5; o++) { const s = 6 << o; S.push(s); T2.push(Float32Array.from({ length: s * s }, () => rnd())); }
    const der = (u, v) => { let a = 0, w = 0.5; for (let o = 0; o < 5; o++) { const s = S[o], x = u * s, y = v * s, X = Math.floor(x), Y = Math.floor(y), f = x - X, g = y - Y, e = f * f * (3 - 2 * f), h = g * g * (3 - 2 * g), G = T2[o], A = (i, j) => G[((j % s) + s) % s * s + ((i % s) + s) % s]; a += w * ((A(X, Y) * (1 - e) + A(X + 1, Y) * e) * (1 - h) + (A(X, Y + 1) * (1 - e) + A(X + 1, Y + 1) * e) * h); w *= 0.55; } return a; };
    const t = new THREE.CanvasTexture(mkCanvas(W, H, x => { const im = x.createImageData(W, H); for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) { const lt = y / H, e = Math.max(0, 0.5 - lt) * Math.PI, pr = 0.35 / Math.max(0.12, Math.tan(Math.max(e, 0.03)) + 0.12), az = i / W * 6.2832, n = der(0.5 + Math.cos(az) * pr * 0.42, 0.5 + Math.sin(az) * pr * 0.42), k = clampV((n - 0.36) * 2.6, 0, 1), m = Math.pow(clampV(1 - e / 0.5, 0, 1), 2.2), mt = c.id === "senja" ? Math.max(0, Math.cos(az - 3.5)) ** 3 * Math.exp(-((e - 0.07) ** 2) / 0.012) * 0.75 : 0, o = (y * W + i) * 4; for (let q = 0; q < 3; q++) { let v = P[0][q] + (P[1][q] - P[0][q]) * k; v += (P[2][q] - v) * k * k * c.awan; v += (F[q] - v) * m; v += ([190, 98, 52][q] - v) * mt * 0.62; im.data[o + q] = v; } im.data[o + 3] = 255; } x.putImageData(im, 0, 0); })); t.encoding = THREE.sRGBEncoding; t.wrapS = THREE.RepeatWrapping;
    const f = new THREE.Fog(0xffffff, c.dekat, B.kabutJauh); f.color.set(c.kabut); if (!B.kecil) f.color.convertSRGBToLinear();      // three r128 mencampur kabut SESUDAH warna dikodekan: Chernobyl memakai warna apa adanya supaya benda jauh melebur ke langit (Eastern Ukraine sudah disetel dengan cara lama)
    d.cuacaSimpan[c.id] = { langit: t, kabut: f, arah: new THREE.Vector3(...c.arah).normalize(), matahari: [hx(c.matahari[0]), c.matahari[1]], hemi: [hx(c.hemi[0]), hx(c.hemi[1]), c.hemi[2]] };
  }
  Object.assign(d, d.cuacaSimpan[c.id]); d.lampuKuat = c.lampu; d.kibar = 1; d.cuaca = c.id; uB.langit.value.set(c.langit[1]).convertSRGBToLinear().multiplyScalar(1.15); uB.basah.value = c.basah; uB.hujan.value = c.hujan;
}
const cahayaVM = { ada: null }, lampuAsal = { k: null };
// SVD: badan teropong menutup seluruh layar, jadi dunia di belakangnya tidak perlu digambar (dua kali lebih cepat)
const mataDekat = id => id === "svd" || id === "m39";      // teropong yang lensanya memenuhi layar
const tertutupTeropong = () => BESAR && adsT > 0.985 && punch < 0.004 && intip === 0 && WEAPONS[curW].id === "svd" && WEAPONS[curW].scope;
function pasangBesar(d) {                       // dipanggil pasangMap: setelan kamera, bayangan, lampu yang berbeda untuk map besar
  const b = !!d.BESAR; sun.castShadow = !d.tanpaBayang; cam.near = ssScopeCam.near = b ? 0.09 : 0.05; cam.far = ssScopeCam.far = b ? 760 : 400; cam.updateProjectionMatrix(); sunGlow.visible = !b;
  cam.layers.enable(2); ssScopeCam.layers.enable(1); { const N = b && !MOBILE_B ? 576 : MOBILE_B ? 512 : 768; if (ssScopeRT.width !== N) ssScopeRT.setSize(N, N); }
  if (!cahayaVM.ada) { cahayaVM.ada = []; vmScene.children.forEach(o => { if (o.isLight && o !== vmFlashLight) cahayaVM.ada.push([o, o.intensity]); }); lampuAsal.k = [kuLampu.intensity, kuLampu.distance, kuLampu.angle]; }
  const c = b ? d.BESAR.cuaca : null; for (const [o, i] of cahayaVM.ada) o.intensity = i * (c ? c.vm : 1); kuLampu.intensity = lampuAsal.k[0] * (c ? c.senter : 1); kuLampu.distance = b ? 60 : lampuAsal.k[1]; kuLampu.angle = b ? 0.4 : lampuAsal.k[2];
  renderer.domElement.style.filter = c ? "saturate(" + c.jenuh + ") contrast(1.05)" : "";      // warna pudar ala Stalker
  if (b) { d.BESAR.arena = d.arena || null; if (d.BESAR.pagar) d.BESAR.pagar.visible = !!d.arena; d.BESAR.angin = null; d.BESAR.segar = true; } else { suaraAlam(0, 0); peluruB.length = 0; } for (const q of puffs) q.besar = 1;
}
let alam = null;
function suaraAlam(angin, hujan) {              // desir angin + rintik hujan (derau disaring)
  if (!AC || !auNoise) return; if (!alam || alam.AC !== AC) { if (!angin && !hujan) return; const buat = (tp, f, q) => { const s = AC.createBufferSource(), l = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = auNoise; s.loop = true; l.type = tp; l.frequency.value = f; l.Q.value = q; g.gain.value = 0; s.connect(l); l.connect(g); g.connect(auMaster); s.start(); return [g, l]; }; alam = { AC, a: buat("bandpass", 260, 0.5), h: buat("highpass", 1900, 0.3), va: -1, vh: -1 }; }
  if (Math.abs(alam.va - angin) > 0.002 || (angin === 0 && alam.va !== 0)) { alam.va = angin; alam.a[0].gain.setTargetAtTime(angin * 3, AC.currentTime, 0.4); alam.a[1].frequency.setTargetAtTime(190 + angin * 2600, AC.currentTime, 0.5); } if (alam.vh !== hujan) { alam.vh = hujan; alam.h[0].gain.setTargetAtTime(hujan, AC.currentTime, 0.5); }
}
// <<< MESIN MAP BESAR

// ---------------------------------------------------------------------
//  AUDIO  (WebAudio prosedural - tidak butuh file suara)
// ---------------------------------------------------------------------
let AC = null, auMaster = null, auNoise = null, auMuted = false;
let auJauh = null, auBus = null, auUji = null, auSuara = [], auJam = { t: -1, w: 0, n: 0 };      // auJauh = jalur suara bot, terpisah dari suara pemain
let auBank = {}, auAuto = false, auAutoSrc = null, auAutoGain = null, auLastShot = 0;
function audioInit() {
  if (AC) { if (AC.state !== "running") AC.resume().catch(() => {}); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    auSuara = []; auJam = { t: -1, w: 0, n: 0 }; ar15PrevShot = mcPrevShot = s3PrevShot = m7PrevShot = svPrevShot = m39PrevShot = null;
    const batas = AC.createDynamicsCompressor(); batas.threshold.value = -4; batas.knee.value = 3; batas.ratio.value = 16; batas.attack.value = 0.002; batas.release.value = 0.08; batas.connect(AC.destination);
    auMaster = AC.createGain(); auMaster.gain.value = auMuted ? 0 : 0.8; auMaster.connect(batas);
    const comp = AC.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 8; comp.release.value = 0.12; comp.connect(auMaster);      // hanya menekan suara bot: ramainya tembakan bot tidak ikut meredam senjata pemain
    auJauh = AC.createGain(); auJauh.gain.value = 0.8; auJauh.connect(comp); auBus = auMaster;
    auUji = AC.createAnalyser(); auUji.fftSize = 32; batas.connect(auUji);
    AC.onstatechange = () => { if (AC && AC.state !== "running" && !document.hidden) AC.resume().catch(() => {}); };      // perangkat suara berganti / diputus sistem
    auNoise = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
    const d = auNoise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    if (typeof AUDIO_BANK !== "undefined") for (const k in AUDIO_BANK) if (!auBank[k]) {      // sample asli AK47 (dipotong dari file mp3)
      const bin = atob(AUDIO_BANK[k]), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      AC.decodeAudioData(u.buffer, (b) => { auBank[k] = b; }, () => {});
    }
  } catch (e) { AC = null; }
}
// mesin suara yang macet (jam berhenti, keluaran rusak, atau ditutup sistem) dibuat ulang
function audioSehat() {
  if (AC.state === "closed") { AC = null; audioInit(); return !!AC; }
  if (AC.state !== "running") { AC.resume().catch(() => {}); return false; }                 // jangan menumpuk suara di jam yang berhenti
  const w = performance.now(), J = auJam;
  if (AC.currentTime !== J.t) { J.t = AC.currentTime; J.w = w; } else if (w - J.w > 1500) return audioUlang();
  if (w - J.n > 500) { J.n = w; const d = new Float32Array(32); auUji.getFloatTimeDomainData(d); if (!d.every(isFinite)) return audioUlang(); }
  return true;
}
function audioUlang() { const lama = AC; AC = null; lama.onstatechange = null; lama.close().catch(() => {}); audioInit(); return !!AC; }
for (const ev of ["pointerdown", "keydown"]) document.addEventListener(ev, () => { if (AC && AC.state !== "running") AC.resume().catch(() => {}); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && AC && AC.state !== "running") AC.resume().catch(() => {}); });
// jatah suara bot: yang paling pelan mengalah, supaya mesin suara tidak kewalahan. Suara pemain tidak pernah dibuang
const AU_JATAH = { tembak: 9, lain: 8 }, AU_TEMBAK = /shot$/;
function auJatah(name, vol, t) {
  for (let i = auSuara.length - 1; i >= 0; i--) if (auSuara[i].habis < AC.currentTime) { auSuara[i].akhir.disconnect(); auSuara.splice(i, 1); }      // suara selesai dilepas dari mesin
  if (auBus !== auJauh) return true;
  const jenis = AU_TEMBAK.test(name) ? "tembak" : "lain", A = auSuara.filter(s => s.jenis === jenis && s.sibuk > t); if (A.length < AU_JATAH[jenis]) return true;
  const p = A.reduce((a, b) => b.vol < a.vol ? b : a); if (p.vol >= vol) return false;
  p.g.gain.cancelScheduledValues(t); p.g.gain.setTargetAtTime(0.0001, t, 0.015); p.sibuk = 0; p.habis = t + 0.15; return true;
}
function audioToggleMute() { auMuted = !auMuted; if (auMaster) auMaster.gain.value = auMuted ? 0 : 0.8; }
function auOut(vol, pan, lp) {
  const g = AC.createGain(); g.gain.value = vol; let last = g;
  if (lp) { const f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lp; g.connect(f); last = f; }
  if (pan && AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); last.connect(p); last = p; }
  last.connect(auBus);
  const S = auKini, bot = auBus === auJauh, jenis = !bot ? "" : AU_TEMBAK.test(S.name) ? "tembak" : "lain", s = { g, akhir: last, vol, jenis, sibuk: S.t + 0.3, habis: S.t + (bot ? 1 : 4) };
  if (bot) g.gain.setTargetAtTime(0.0001, S.t + 0.4, 0.09);                                 // ekor suara bot dipendekkan
  auSuara.push(s); return g;
}
function auNoiseB(out, t, dur, o) {
  const s = AC.createBufferSource(); s.buffer = auNoise; s.loop = true;
  const f = AC.createBiquadFilter(); f.type = o.type || "lowpass"; f.Q.value = o.q || 0.7;
  f.frequency.setValueAtTime(o.f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1 || o.f0), t + dur);
  const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.gain || 0.5, t + (o.atk || 0.002)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.03);
}
function auTone(out, t, dur, f0, f1, gain, type) {
  const o = AC.createOscillator(); o.type = type || "sine"; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = AC.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02);
}
// o: vol, pan, dist (untuk meredam suara jauh), delay (detik)
const AU_MAP = { magout: "magout", magdrop: "magdrop", magin: "magin", boltback: "boltback", boltfwd: "boltfwd",
  pmagout: "magout", pmagin: "magin", pslide: "boltfwd",
  armagout: "magout", armagin: "magin", archback: "boltback", archfwd: "boltfwd" };   // hanya reload yang pakai sample; tembakan = suara buatan
const AU_RATE = { pmagout: 1.4, pmagin: 1.35, pslide: 1.55,      // sample AK dipercepat -> bunyi logam pistol yang lebih kecil
  armagout: 1.12, armagin: 1.1, archback: 1.18, archfwd: 1.15 };  // AR-15: magazen polimer & charging handle lebih ringan dari AK
let ar15PrevShot = null, avPrevShot = null, mcPrevShot = null, s3PrevShot = null, m7PrevShot = null, svPrevShot = null, m39PrevShot = null, auKini = null;
function sfx(name, o) {
  if (!AC || auMuted || !audioSehat()) return;
  o = o || {}; const t = AC.currentTime + 0.005 + (o.delay || 0);
  const vol = o.vol === undefined ? 1 : o.vol, lp = o.dist ? Math.max(1100, 9000 / (1 + o.dist * 0.2)) : 0;
  if (!isFinite(vol + (o.pan || 0) + (o.dist || 0))) return;
  auBus = o.dist === undefined ? auMaster : auJauh; auKini = { name, t }; if (!auJatah(name, vol, t)) return;
  if (AU_MAP[name] && auBank[AU_MAP[name]]) {
    const s = AC.createBufferSource(); s.buffer = auBank[AU_MAP[name]]; s.playbackRate.value = (AU_RATE[name] || 1) * (1 + (Math.random() - 0.5) * 0.05);
    s.connect(auOut(vol, o.pan || 0, lp)); s.start(t); return;
  }
  if (name === "shot" && auBank.akshot) {   // tembakan AK-47 pemain: sample asli "AK-47 Single Shot.mp4"
    const s = AC.createBufferSource(); s.buffer = auBank.akshot; s.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - 0.5) * 0.06);
    s.connect(auOut(vol * 0.95, o.pan || 0, lp)); s.start(t, 0.05); return;   // lewati 0.05 dtk hening di awal
  }
  if (name === "ss3shot" && auBank.ss3shot) {   // SS3 7.62x51: rekaman senapan asli (The Free Firearm Sound Library, CC0) disetel lebih rendah, tebal & bergema
    const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = auBank.ss3shot; s.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - 0.5) * 0.04);
    const out = auOut(vol * 1.15, o.pan || 0, lp); s.connect(g); g.connect(out); s.start(t);
    if (o.dist) return;                                                                                    // tembakan musuh: jangan memadamkan gema tembakan pemain
    if (s3PrevShot) { s3PrevShot.gain.cancelScheduledValues(t); s3PrevShot.gain.setTargetAtTime(0.0001, t, 0.045); }   // gema lama dipadamkan supaya otomatis tidak menumpuk
    s3PrevShot = g; auNoiseB(out, t + 0.034, 0.05, { type: "bandpass", f0: 2500, f1: 1400, q: 2, gain: 0.15 }); return;   // bolt carrier menghantam belakang
  }
  if (name === "m39shot" && auBank.m39shot) {   // M39 EBR 7.62x51: gaya senapan DMR game modern (letupan padat, dentuman rendah, bunyi logam, gema panjang). Olahan sendiri dari rekaman CC0, lihat olah_m39.py
    const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = auBank.m39shot; s.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - 0.5) * 0.035);
    s.connect(g); g.connect(auOut(vol * (o.dist ? 0.8 : 0.95), o.pan || 0, lp)); s.start(t);
    if (!o.dist) { if (m39PrevShot) { m39PrevShot.gain.cancelScheduledValues(t); m39PrevShot.gain.setTargetAtTime(0.0001, t, 0.06); } m39PrevShot = g; } return;
  }
  if (name === "svdshot" && auBank.svdshot) {   // SVD Dragunov 7.62x54R: kering & mentah gaya simulasi militer, sengaja beda dari M39 (retakan pendek, nada tengah, pantulan tamparan). Olahan sendiri dari rekaman CC0, lihat olah_svd.py
    const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = auBank.svdshot; s.playbackRate.value = 1 + (Math.random() - 0.5) * 0.035;
    s.connect(g); g.connect(auOut(vol * (o.dist ? 0.85 : 1.0), o.pan || 0, lp)); s.start(t);
    if (!o.dist) { if (svPrevShot) { svPrevShot.gain.cancelScheduledValues(t); svPrevShot.gain.setTargetAtTime(0.0001, t, 0.06); } svPrevShot = g; }
    return;
  }
  if (name === "m7shot" && auBank.m7shot) {   // SIG Sauer M7 + peredam: tembakan AR-15 asli (Free Firearm Sound Library, CC0) diolah jadi berperedam: crack pendek, letupan teredam, tanpa gema
    const s = AC.createBufferSource(), g = AC.createGain(), r = Math.random(); s.buffer = auBank.m7shot; s.playbackRate.value = (o.rate || 1) * (0.94 + (r - 0.5) * 0.05);   // 6.8x51 sedikit lebih berat dari 5.56
    const out = auOut(vol * (o.dist ? 0.42 : 0.55), o.pan || 0, lp); s.connect(g); g.connect(out); s.start(t);
    if (!o.dist) { if (m7PrevShot) { m7PrevShot.gain.cancelScheduledValues(t); m7PrevShot.gain.setTargetAtTime(0.0001, t, 0.025); } m7PrevShot = g; }
    auNoiseB(out, t + 0.024, 0.045, { type: "bandpass", f0: 3400, f1: 1900, q: 2.2, gain: o.dist ? 0.08 : 0.26 });   // bolt carrier menghantam belakang: terdengar jelas karena letupan teredam
    auTone(out, t + 0.026, 0.03, 1900 + r * 200, 1100, o.dist ? 0.04 : 0.11, "square");
    auNoiseB(out, t + 0.058, 0.035, { type: "bandpass", f0: 2600, f1: 1600, q: 2.5, gain: o.dist ? 0.05 : 0.15 });   // bolt kembali mengunci
    if (!o.dist) { auNoiseB(out, t + 0.085, 0.30, { type: "bandpass", f0: 2100, f1: 480, q: 0.6, gain: 0.050, atk: 0.030 }); auNoiseB(out, t + 0.21, 0.34, { type: "bandpass", f0: 1100, f1: 320, q: 0.6, gain: 0.024, atk: 0.060 }); }      // gema retakan peluru memantul dari tembok
    return;
  }
  if (name === "ar15shot" && auBank.ar15shot) {   // AR-15 5.56 + peredam: rekaman AR-15 asli (Free Firearm Sound Library, CC0) diolah: retakan peluru tajam, letupan teredam & pendek, desis gas
    const s = AC.createBufferSource(), g = AC.createGain(), r = Math.random(); s.buffer = auBank.ar15shot; s.playbackRate.value = (o.rate || 1) * (1 + (r - 0.5) * 0.05);
    const out = auOut(vol * (o.dist ? 0.40 : 0.52), o.pan || 0, lp); s.connect(g); g.connect(out); s.start(t);
    if (!o.dist) { if (ar15PrevShot) { ar15PrevShot.gain.cancelScheduledValues(t); ar15PrevShot.gain.setTargetAtTime(0.0001, t, 0.020); } ar15PrevShot = g; }
    auNoiseB(out, t + 0.022, 0.040, { type: "bandpass", f0: 3900, f1: 2300, q: 2.2, gain: o.dist ? 0.07 : 0.28 });   // bolt carrier menghantam buffer: jelas terdengar karena letupan teredam
    auTone(out, t + 0.024, 0.028, 2250 + r * 200, 1300, o.dist ? 0.03 : 0.10, "square");
    auNoiseB(out, t + 0.052, 0.032, { type: "bandpass", f0: 3000, f1: 1900, q: 2.5, gain: o.dist ? 0.05 : 0.17 });   // bolt kembali mengunci
    if (!o.dist) { auNoiseB(out, t + 0.085, 0.30, { type: "bandpass", f0: 2100, f1: 480, q: 0.6, gain: 0.050, atk: 0.030 }); auNoiseB(out, t + 0.21, 0.34, { type: "bandpass", f0: 1100, f1: 320, q: 0.6, gain: 0.024, atk: 0.060 }); }      // gema retakan peluru memantul dari tembok
    return;
  }
  if (name === "valshot" && auBank.valshot) {   // AS VAL 9x39 subsonik + peredam terpadu: tanpa retakan peluru, letupan gelap & pendek; bunyi bolt jadi jelas
    const s = AC.createBufferSource(), g = AC.createGain(), r = Math.random(); s.buffer = auBank.valshot; s.playbackRate.value = 1 + (r - 0.5) * 0.05;
    const out = auOut(vol * (o.dist ? 0.36 : 0.50), o.pan || 0, lp); s.connect(g); g.connect(out); s.start(t);
    if (!o.dist) { if (avPrevShot) { avPrevShot.gain.cancelScheduledValues(t); avPrevShot.gain.setTargetAtTime(0.0001, t, 0.016); } avPrevShot = g; }
    auNoiseB(out, t + 0.020, 0.034, { type: "bandpass", f0: 2900, f1: 1700, q: 2.2, gain: o.dist ? 0.06 : 0.26 });   // bolt carrier menghantam belakang
    auTone(out, t + 0.021, 0.026, 1700 + r * 180, 1000, o.dist ? 0.03 : 0.08, "square");
    auNoiseB(out, t + 0.043, 0.028, { type: "bandpass", f0: 2300, f1: 1500, q: 2.5, gain: o.dist ? 0.04 : 0.16 });   // bolt maju & mengunci
    return;
  }
  if (name === "mcshot" && auBank.mcshot) {   // MCX Spear-LT: potongan tembakan dari "Sample Single Shot.mp4"
    const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = auBank.mcshot; s.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - 0.5) * 0.04);
    if (o.dist) { s.connect(g); g.connect(auOut(vol * 0.62, o.pan || 0, lp)); s.start(t); return; }      // tembakan musuh: jangan memadamkan gema tembakan pemain
    if (mcPrevShot) { mcPrevShot.gain.cancelScheduledValues(t); mcPrevShot.gain.setTargetAtTime(0.0001, t, 0.030); }   // gema tembakan lama dipadamkan supaya otomatis tidak menumpuk
    mcPrevShot = g; s.connect(g); g.connect(auOut(vol * 0.62, o.pan || 0, lp)); s.start(t); return;
  }
  if (name === "ssshot" && auBank.ssshot) {   // SS2 5.56: rekaman senapan asli (The Free Firearm Sound Library, CC0) yang disetel ulang
    const s = AC.createBufferSource(); s.buffer = auBank.ssshot; s.playbackRate.value = (o.rate || 1) * (1 + (Math.random() - 0.5) * 0.05);
    const out = auOut(vol * 1.1, o.pan || 0, lp); s.connect(out); s.start(t);
    auNoiseB(out, t + 0.030, 0.04, { type: "bandpass", f0: 3000, f1: 1700, q: 2, gain: 0.16 });   // bolt carrier menghantam belakang
    return;
  }
  if (name === "ar15shot" || name === "hkshot" || name === "ssshot" || name === "mcshot" || name === "ss3shot") {   // hkshot = sama, tetapi tanpa peredam: lebih terang & keras
    const hk = name !== "ar15shot";
      // AR-15 5.56 + peredam: sample tembakan dipercepat & diredam + retakan tajam + bunyi mekanik bolt
    const out = auOut(vol, o.pan || 0, lp), r = Math.random();
    if (auBank.akshot) {
      const s = AC.createBufferSource(); s.buffer = auBank.akshot; s.playbackRate.value = (hk ? 1.14 : 1.22) + (r - 0.5) * 0.05;
      const f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = hk ? 7500 : 2600; f.Q.value = 0.6;
      const g = AC.createGain(); g.gain.value = hk ? 0.85 : 0.62; s.connect(f); f.connect(g); g.connect(out); s.start(t, 0.05);
    } else {
      auNoiseB(out, t, 0.22, { type: "lowpass", f0: 2600, f1: 220, q: 0.9, gain: 0.8, atk: 0.001 }); auTone(out, t, 0.1, 210, 60, 0.6, "sine");
    }
    auNoiseB(out, t, 0.028, { type: "highpass", f0: 5200, f1: 3000, gain: 0.45 });              // retakan supersonik 5.56
    auTone(out, t + 0.028, 0.035, 2100 + r * 200, 1200, 0.16, "square");                       // bolt carrier menghantam
    auNoiseB(out, t + 0.026, 0.05, { type: "bandpass", f0: 3200, f1: 1800, q: 2, gain: 0.32 });
    auNoiseB(out, t + 0.06, 0.04, { type: "bandpass", f0: 2400, f1: 1500, q: 2.5, gain: 0.18 });  // bolt kembali mengunci
    return;
  }
  const out = auOut(vol, o.pan || 0, lp), r = Math.random();
  switch (name) {
    case "shot": case "eshot": {
      const big = name === "shot" ? 1 : 0.8;
      auNoiseB(out, t, 0.07, { type: "highpass", f0: 2600, f1: 1400, gain: 0.7 * big });
      auNoiseB(out, t, 0.30, { type: "lowpass", f0: 2400, f1: 170, q: 1, gain: 1.0 * big, atk: 0.001 });
      auTone(out, t, 0.16, 180 + r * 20, 42, 0.95 * big, "sine");
      auNoiseB(out, t + 0.03, 0.55, { type: "bandpass", f0: 900, f1: 280, q: 0.5, gain: 0.16, atk: 0.02 });
      break;
    }
    case "pshot": {   // 9mm: retakan tajam, dentum lebih pendek & tinggi dari AK
      auNoiseB(out, t, 0.04, { type: "highpass", f0: 4800, f1: 2600, gain: 1.0 });
      auNoiseB(out, t, 0.19, { type: "lowpass", f0: 5200, f1: 300, q: 0.9, gain: 0.95, atk: 0.0006 });
      auTone(out, t, 0.08, 330 + r * 40, 75, 0.6, "sine");
      auTone(out, t, 0.02, 1700, 700, 0.2, "square");
      auNoiseB(out, t + 0.02, 0.42, { type: "bandpass", f0: 1500, f1: 420, q: 0.6, gain: 0.14, atk: 0.012 });
      auNoiseB(out, t + 0.09, 0.35, { type: "lowpass", f0: 900, f1: 200, gain: 0.07, atk: 0.03 });
      break;
    }
    case "pbrass":
      auTone(out, t, 0.06, 5200 + r * 700, 4100, 0.09, "triangle"); auTone(out, t + 0.06, 0.05, 6100 + r * 500, 4900, 0.05, "triangle"); break;
    case "draw":
      auNoiseB(out, t, 0.12, { type: "bandpass", f0: 800, f1: 1900, q: 0.8, gain: 0.22, atk: 0.03 }); auTone(out, t + 0.1, 0.04, 2500, 1500, 0.12, "square");
      auNoiseB(out, t + 0.1, 0.04, { type: "highpass", f0: 3000, gain: 0.25 }); break;
    case "click":
      auNoiseB(out, t, 0.03, { type: "highpass", f0: 3500, f1: 2500, gain: 0.5 }); auTone(out, t, 0.04, 1800, 900, 0.25, "square"); break;
    case "pmagout": case "pmagin": case "pslide":
      auNoiseB(out, t, 0.05, { type: "highpass", f0: 3200, f1: 2200, gain: 0.5 }); auTone(out, t, 0.06, 1300, 600, 0.25, "square"); break;
    case "magout":
      auTone(out, t, 0.05, 1100, 450, 0.22, "square"); auNoiseB(out, t + 0.02, 0.12, { type: "bandpass", f0: 1800, f1: 900, q: 2, gain: 0.35 }); break;
    case "magdrop":
      auNoiseB(out, t, 0.14, { type: "lowpass", f0: 700, f1: 160, gain: 0.7 }); auTone(out, t, 0.1, 150, 60, 0.5, "sine");
      auNoiseB(out, t + 0.09, 0.05, { type: "highpass", f0: 2500, gain: 0.25 }); break;
    case "magin":
      auNoiseB(out, t, 0.04, { type: "bandpass", f0: 2200, q: 3, gain: 0.45 }); auTone(out, t, 0.05, 800, 500, 0.2, "square");
      auNoiseB(out, t + 0.07, 0.07, { type: "lowpass", f0: 1800, f1: 400, gain: 0.7 }); auTone(out, t + 0.07, 0.08, 260, 110, 0.45, "triangle"); break;
    case "boltback":
      auNoiseB(out, t, 0.16, { type: "bandpass", f0: 1500, f1: 2600, q: 1.5, gain: 0.3, atk: 0.03 }); auTone(out, t + 0.14, 0.05, 700, 400, 0.25, "square"); break;
    case "boltfwd":
      auNoiseB(out, t, 0.06, { type: "highpass", f0: 2800, f1: 1800, gain: 0.55 }); auTone(out, t, 0.09, 320, 90, 0.6, "triangle");
      auNoiseB(out, t, 0.1, { type: "lowpass", f0: 1500, f1: 300, gain: 0.6 }); break;
    case "brass":
      auTone(out, t, 0.09, 3400 + r * 600, 2600, 0.12, "triangle"); auTone(out, t + 0.07, 0.07, 4200 + r * 500, 3200, 0.07, "triangle"); break;
    case "hit": auTone(out, t, 0.06, 1500, 1300, 0.16, "sine"); auNoiseB(out, t, 0.05, { type: "lowpass", f0: 900, gain: 0.25 }); break;
    case "headshot": auTone(out, t, 0.14, 2300, 2000, 0.2, "sine"); auTone(out, t, 0.06, 1200, 900, 0.2, "triangle"); auNoiseB(out, t, 0.06, { type: "highpass", f0: 2500, gain: 0.3 }); break;
    case "kill": auTone(out, t, 0.18, 120, 50, 0.6, "sine"); auNoiseB(out, t, 0.2, { type: "lowpass", f0: 600, f1: 150, gain: 0.6 }); break;
    case "bodyfall": auNoiseB(out, t, 0.22, { type: "lowpass", f0: 450, f1: 90, gain: 0.9 }); auTone(out, t, 0.18, 90, 40, 0.5, "sine"); break;
    case "hurt":
      auNoiseB(out, t, 0.16, { type: "lowpass", f0: 700, f1: 200, gain: 0.8 }); auTone(out, t, 0.2, 110, 55, 0.6, "sawtooth"); break;
    case "step":
      auNoiseB(out, t, 0.08, { type: "lowpass", f0: 650 + r * 350, f1: 220, gain: 0.5, atk: 0.004 }); auNoiseB(out, t, 0.04, { type: "highpass", f0: 2200, gain: 0.08 }); break;
    case "land": auNoiseB(out, t, 0.14, { type: "lowpass", f0: 600, f1: 150, gain: 0.8 }); auTone(out, t, 0.1, 100, 50, 0.35, "sine"); break;
  }
}
function playerShotSound() { sfx("shot"); }
function stopAuto() {}
function audioTick() {}
// suara di dunia: pan & redaman berdasarkan posisi relatif pemain
function sfxAt(name, x, z, vol) {
  const dx = x - pX, dz = z - pY, dist = Math.hypot(dx, dz);
  if (dist > (name === "step" ? 16 : BESAR ? 190 : 60)) return;
  const rel = wrapAngle(Math.atan2(dz, dx) - pAngle);
  const behind = Math.abs(rel) > 1.57 ? 0.8 : 1;
  sfx(name, { vol: (vol === undefined ? 1 : vol) * behind / (1 + dist * 0.1), pan: Math.sin(rel) * 0.9, dist });
}

// ---------------------------------------------------------------------
//  VIEWMODEL: AK 3D prosedural (model + tekstur dibuat lewat kode)
//  Dirender di scene terpisah di atas dunia supaya tidak tembus tembok.
//  Koordinat model: origin = tengah receiver, depan = -Z, atas = +Y, kanan = +X
// ---------------------------------------------------------------------
const vmScene = new THREE.Scene();
const vmCam = new THREE.PerspectiveCamera(54, VIEW_W / VIEW_H, 0.01, 6);
vmScene.add(new THREE.AmbientLight(0xffffff, 0.5));
vmScene.add(new THREE.HemisphereLight(0xfff4de, 0x5d5040, 0.8));
const vmSunL = new THREE.DirectionalLight(0xfff0d0, 1.0); vmSunL.position.set(-0.6, 1.0, 0.5); vmScene.add(vmSunL);
const vmRimL = new THREE.DirectionalLight(0x9fb8ff, 0.3); vmRimL.position.set(0.7, 0.2, -0.4); vmScene.add(vmRimL);
const vmFlashLight = new THREE.PointLight(0xffa640, 0, 1.8); vmScene.add(vmFlashLight);

let _vs = 1234;
function vr() { _vs = (_vs + 0x6D2B79F5) | 0; let t = Math.imul(_vs ^ (_vs >>> 15), 1 | _vs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

function ctex(w, h, fn) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; fn(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = MAX_ANISO; return t;
}
function rr(x, x0, y0, w, h, r) {
  x.beginPath(); x.moveTo(x0 + r, y0); x.arcTo(x0 + w, y0, x0 + w, y0 + h, r); x.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
  x.arcTo(x0, y0 + h, x0, y0, r); x.arcTo(x0, y0, x0 + w, y0, r); x.closePath();
}

// ---------- noise & pixel helpers (HD) ----------
function hash2d(ix, iy, s) { let h = (ix * 374761393 + iy * 668265263 + s * 982451653) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vn(x, y, s) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash2d(ix, iy, s), b = hash2d(ix + 1, iy, s), c = hash2d(ix, iy + 1, s), d = hash2d(ix + 1, iy + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm2(x, y, s, o) { let a = 0, amp = 0.5, f = 1; for (let i = 0; i < o; i++) { a += amp * vn(x * f, y * f, s + i * 7); amp *= 0.5; f *= 2; } return a; }
function pixfill(x, w, h, fn) {
  const im = x.createImageData(w, h), d = im.data, o = [0, 0, 0]; let k = 0;
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) { fn(px, py, o); d[k++] = o[0]; d[k++] = o[1]; d[k++] = o[2]; d[k++] = 255; }
  x.putImageData(im, 0, 0);
}
function mkc(w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
function ctexC(c, aniso) { const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy()); return t; }
function ctex(w, h, fn) { const c = mkc(w, h); fn(c.getContext("2d"), w, h); return ctexC(c); }
function rr(x, x0, y0, w, h, r) {
  x.beginPath(); x.moveTo(x0 + r, y0); x.arcTo(x0 + w, y0, x0 + w, y0 + h, r); x.arcTo(x0 + w, y0 + h, x0, y0 + h, r);
  x.arcTo(x0, y0 + h, x0, y0, r); x.arcTo(x0, y0, x0 + w, y0, r); x.closePath();
}

// ---------- baja: parkerized / blued, berbutir, bekas pakai ----------
function steelPix(x, w, h, seed, wear) {
  pixfill(x, w, h, (px, py, o) => {
    const v = py / h;
    const m = 44 + 26 * Math.pow(1 - v, 2.6)
      + (vn(px * 0.9, py * 0.9, seed) - 0.5) * 7
      + (fbm2(px * 0.010, py * 0.5, seed + 3, 3) - 0.5) * 12
      + (fbm2(px * 0.004, py * 0.006, seed + 9, 4) - 0.5) * 24;
    let wr = 0;
    if (wear) {
      const e = Math.min(px, w - 1 - px, py, h - 1 - py), wn = fbm2(px * 0.02, py * 0.02, seed + 21, 3);
      wr = Math.max(0, (wn - 0.44) * 3.4) * Math.max(0, 1 - e / (h * 0.13)) + Math.max(0, (fbm2(px * 0.006, py * 0.006, seed + 30, 3) - 0.60) * 3.2) * 0.55 + Math.max(0, (fbm2(px * 0.05, py * 0.05, seed + 40, 2) - 0.66) * 3) * 0.5;
    }
    o[0] = m * 0.93 + wr * 125; o[1] = m * 1.02 + wr * 128; o[2] = m * 1.14 + wr * 133;
  });
}
function steelWear(x, w, h) {
  x.strokeStyle = "rgba(175,180,186,0.35)"; x.lineWidth = 2; x.strokeRect(1, 1, w - 2, h - 2);
  for (let i = 0; i < w / 7; i++) {
    x.strokeStyle = "rgba(195,200,206," + (0.04 + vr() * 0.16).toFixed(2) + ")"; x.lineWidth = 0.4 + vr() * 0.9;
    const a = vr() * w, b = vr() * h; x.beginPath(); x.moveTo(a, b); x.lineTo(a + (vr() - 0.5) * 60, b + (vr() - 0.5) * 8); x.stroke();
  }
  for (let i = 0; i < w / 14; i++) {
    const onTop = vr() < 0.5, px = vr() * w, py = onTop ? vr() * 9 : h - vr() * 9;
    x.fillStyle = "rgba(168,174,180," + (0.2 + vr() * 0.4).toFixed(2) + ")"; x.fillRect(px, py, 3 + vr() * 16, 1 + vr() * 2.5);
  }
}
function recess(x, x0, y0, w, h, r, inner) {
  rr(x, x0 - 2, y0 - 2, w + 4, h + 4, r + 2); x.fillStyle = "rgba(165,175,186,0.42)"; x.fill();
  rr(x, x0, y0, w, h, r); x.fillStyle = inner || "#040506"; x.fill(); x.strokeStyle = "rgba(0,0,0,0.9)"; x.lineWidth = 2; x.stroke();
}
function emboss(x, x0, y0, w, h, r) {
  rr(x, x0, y0, w, h, r); x.fillStyle = "rgba(255,255,255,0.06)"; x.fill();
  x.strokeStyle = "rgba(0,0,0,0.8)"; x.lineWidth = 3; x.stroke();
  rr(x, x0 + 2, y0 + 2, w, h, r); x.strokeStyle = "rgba(170,180,195,0.34)"; x.lineWidth = 1.5; x.stroke();
}
function rivet(x, cx, cy, r) {
  const g = x.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 0, cx, cy, r);
  g.addColorStop(0, "#b3bcc6"); g.addColorStop(0.6, "#4f5a65"); g.addColorStop(1, "#171c23");
  x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 6.3); x.fill(); x.strokeStyle = "rgba(0,0,0,.65)"; x.lineWidth = 1; x.stroke();
}
function stamp(x, txt, px, py, size, a) {
  x.font = "bold " + size + "px monospace"; x.fillStyle = "rgba(0,0,0,0.55)"; x.fillText(txt, px + 1, py + 1);
  x.fillStyle = "rgba(190,196,204," + (a || 0.5) + ")"; x.fillText(txt, px, py);
}
function arsenalMark(x, cx, cy, s) {
  x.strokeStyle = "rgba(190,196,204,0.55)"; x.lineWidth = 1.6;
  x.beginPath(); x.arc(cx, cy, s, 0, 6.3); x.stroke();
  x.beginPath(); x.moveTo(cx, cy - s * 0.7); x.lineTo(cx + s * 0.62, cy + s * 0.45); x.lineTo(cx - s * 0.62, cy + s * 0.45); x.closePath(); x.stroke();
  x.beginPath(); x.moveTo(cx - s * 0.3, cy + s * 0.1); x.lineTo(cx + s * 0.3, cy + s * 0.1); x.stroke();
}
function recvTex(right) {
  return ctex(2048, 448, (x, W, H) => {
    steelPix(x, W, H, right ? 1 : 2, true);
    x.save(); x.scale(2, 2); const w = 1024, h = 224;
    x.fillStyle = "rgba(0,0,0,0.6)"; x.fillRect(0, h * 0.2, w, 3); x.fillStyle = "rgba(150,160,175,0.28)"; x.fillRect(0, h * 0.2 + 3, w, 2);
    if (right) {
      recess(x, 175, 58, 430, 66, 10);
      const g = x.createLinearGradient(0, 66, 0, 118); g.addColorStop(0, "#a3acb7"); g.addColorStop(0.5, "#5e6873"); g.addColorStop(1, "#2a3139");
      x.fillStyle = g; x.fillRect(195, 68, 340, 46);
      for (let i = 0; i < 340; i += 2) { x.fillStyle = "rgba(255,255,255," + (vr() * 0.05).toFixed(3) + ")"; x.fillRect(195 + i, 68, 1, 46); }
      x.fillStyle = "#06080b"; x.fillRect(340, 84, 150, 14);
      x.fillStyle = "rgba(0,0,0,0.5)"; for (let i = 0; i < 7; i++) x.fillRect(215 + i * 18, 70, 3, 42);
      rr(x, 90, 142, 540, 34, 7);
      const g2 = x.createLinearGradient(0, 142, 0, 176); g2.addColorStop(0, "#74808c"); g2.addColorStop(1, "#303842");
      x.fillStyle = g2; x.fill(); x.strokeStyle = "rgba(0,0,0,0.85)"; x.lineWidth = 2; x.stroke();
      x.fillStyle = "rgba(0,0,0,0.6)"; for (let i = 0; i < 4; i++) x.fillRect(110 + i * 14, 148, 4, 22);
      emboss(x, 620, 150, 300, 56, 24);
      [[900, 60], [950, 60], [900, 130], [950, 130], [55, 60], [55, 170], [40, 115]].forEach(p => rivet(x, p[0], p[1], 7));
      rr(x, 700, 62, 150, 44, 8); x.strokeStyle = "rgba(0,0,0,0.6)"; x.lineWidth = 2; x.stroke();
      arsenalMark(x, 880, 188, 13); stamp(x, "7.62x39", 640, 214, 14, 0.45);
      stamp(x, "A", 128, 160, 16, 0.55); stamp(x, "R", 560, 160, 12, 0.45);
    } else {
      emboss(x, 40, 70, 210, 112, 40);
      recess(x, 300, 92, 390, 36, 18);
      recess(x, 720, 66, 150, 66, 8);
      x.fillStyle = "rgba(0,0,0,0.55)"; x.fillRect(0, h * 0.55, w, 2); x.fillStyle = "rgba(160,170,182,0.2)"; x.fillRect(0, h * 0.55 + 2, w, 2);
      emboss(x, 380, 158, 360, 52, 22);
      emboss(x, 470, 64, 200, 70, 10); emboss(x, 300, 40, 90, 46, 8);
      [[40, 45], [110, 45], [40, 200], [110, 200], [930, 60], [980, 60], [930, 170], [980, 170], [300, 190], [490, 84], [650, 84], [490, 114], [650, 114], [320, 63], [370, 63]].forEach(p => rivet(x, p[0], p[1], 7));
      stamp(x, "AK-47", 760, 168, 20, 0.6); stamp(x, "N 4917 2306", 740, 196, 15, 0.5); arsenalMark(x, 940, 196, 12);
    }
    steelWear(x, w, h);
    x.restore();
  });
}
function steelGen(w, h) { return ctex(w, h, (x, ww, hh) => { steelPix(x, ww, hh, 5, true); const k = ww / 256; x.save(); x.scale(k, k); steelWear(x, 256, hh / k); x.restore(); }); }

// ---------- kayu: serat, pori, pernis, bekas pakai ----------
function woodBase() {
  const W = 2048, H = 512, c = mkc(W, H), x = c.getContext("2d");
  pixfill(x, W, H, (px, py, o) => {
    const warp = fbm2(px * 0.0035, py * 0.012, 31, 3) * 14 + (vn(px * 0.0007, py * 0.004, 32) - 0.5) * 36;
    const ring = py * 0.55 + warp;
    const s1 = 0.5 + 0.5 * Math.sin(ring * 0.22), s2 = 0.5 + 0.5 * Math.sin(ring * 1.7 + vn(px * 0.01, py * 0.02, 33) * 6);
    let t = 0.42 + (s1 - 0.5) * 0.30 + (s2 - 0.5) * 0.05 + (fbm2(px * 0.01, py * 0.12, 34, 3) - 0.5) * 0.4;
    t += (fbm2(px * 0.002, py * 0.004, 36, 4) - 0.5) * 0.35;
    if (vn(px * 0.3, py * 1.2, 35) > 0.84) t -= 0.2;
    t = Math.max(0, Math.min(1, t));
    const sh = 0.9 + 0.2 * (1 - Math.abs(py / H - 0.35) * 1.3);
    const d = Math.max(0, (fbm2(px * 0.008, py * 0.016, 60, 4) - 0.52) * 3.2), d2 = Math.max(0, (fbm2(px * 0.03, py * 0.05, 61, 3) - 0.62) * 3);
    const k = Math.max(0, 1 - d * 1.1 - d2 * 0.6);
    o[0] = (125 + t * 85) * sh * k + 14; o[1] = (62 + t * 52) * sh * k + 9; o[2] = (16 + t * 20) * sh * k + 5;
  });
  x.lineCap = "round";
  for (let i = 0; i < 260; i++) {
    x.strokeStyle = vr() < 0.55 ? "rgba(30,16,6," + (0.06 + vr() * 0.2).toFixed(2) + ")" : "rgba(235,200,140," + (0.05 + vr() * 0.14).toFixed(2) + ")";
    x.lineWidth = 0.5 + vr() * 1.2; const a = vr() * W, b = vr() * H; x.beginPath(); x.moveTo(a, b); x.lineTo(a + (vr() - 0.5) * 90, b + (vr() - 0.5) * 16); x.stroke();
  }
  for (let i = 0; i < 46; i++) {   // lecet dan penyok kecil
    const a = vr() * W, b = vr() * H, r = 4 + vr() * 12;
    x.fillStyle = "rgba(20,10,4," + (0.1 + vr() * 0.2).toFixed(2) + ")"; x.beginPath(); x.ellipse(a, b, r, r * 0.5, vr() * 3, 0, 6.3); x.fill();
    x.strokeStyle = "rgba(240,210,150,0.18)"; x.lineWidth = 1.2; x.beginPath(); x.ellipse(a, b + 1.5, r, r * 0.5, 0, 0.2, 2.9); x.stroke();
  }
  return c;
}
let _woodBaseC = null;
function woodTex(ventStart, ventEnd) {
  if (!_woodBaseC) _woodBaseC = woodBase();
  const c = mkc(2048, 512), x = c.getContext("2d"); x.drawImage(_woodBaseC, 0, 0);
  const w = 2048, h = 512;
  if (ventStart !== undefined) {
    for (let row = 0; row < 2; row++) for (let i = 0; i < 4; i++) {
      const span = (ventEnd - ventStart) * w / 4, x0 = ventStart * w + i * span + 20, y0 = 200 + row * 120;
      rr(x, x0 - 6, y0 - 6, span - 28 + 12, 76, 34); x.fillStyle = "rgba(255,225,160,0.16)"; x.fill();
      rr(x, x0, y0, span - 28, 64, 30); x.fillStyle = "#0c0703"; x.fill();
      rr(x, x0 + 6, y0 + 6, span - 40, 22, 11); x.fillStyle = "rgba(0,0,0,0.5)"; x.fill();
    }
  } else {
    rr(x, w * 0.18, 120, w * 0.64, 270, 120); x.fillStyle = "rgba(25,12,4,0.30)"; x.fill();
    for (let i = 0; i < 9; i++) { x.fillStyle = "rgba(20,10,4,0.10)"; rr(x, w * 0.2 + i * 6, 130 + i * 6, w * 0.6 - i * 12, 250 - i * 12, 110); x.fill(); }
  }
  x.strokeStyle = "rgba(15,8,3,0.6)"; x.lineWidth = 8; x.strokeRect(0, 0, w, h);
  return ctexC(c);
}
// ---------- grip bakelit plum ----------
function gripTex() {
  return ctex(512, 1024, (x, w, h) => {
    pixfill(x, w, h, (px, py, o) => {
      const n = (fbm2(px * 0.03, py * 0.03, 41, 4) - 0.5) * 30 + (vn(px * 0.9, py * 0.9, 42) - 0.5) * 12;
      o[0] = 66 + n; o[1] = 33 + n * 0.55; o[2] = 36 + n * 0.6;
    });
    x.lineCap = "round"; const st = 34;
    for (let i = -h; i < w + h; i += st) {
      x.strokeStyle = "rgba(10,3,4,0.55)"; x.lineWidth = 5; x.beginPath(); x.moveTo(i, 0); x.lineTo(i + h, h); x.stroke();
      x.beginPath(); x.moveTo(i, h); x.lineTo(i + h, 0); x.stroke();
      x.strokeStyle = "rgba(210,150,140,0.16)"; x.lineWidth = 2; x.beginPath(); x.moveTo(i + 4, 0); x.lineTo(i + h + 4, h); x.stroke();
      x.beginPath(); x.moveTo(i + 4, h); x.lineTo(i + h + 4, 0); x.stroke();
    }
    for (let i = 0; i < 300; i++) { x.fillStyle = "rgba(0,0,0," + (vr() * 0.2).toFixed(2) + ")"; x.beginPath(); x.arc(vr() * w, vr() * h, 1 + vr() * 3, 0, 6.3); x.fill(); }
  });
}
// ---------- magazen logam: baja dicetak berusuk, aus ----------
function bakeTex() {
  return ctex(512, 512, (x, W, H) => {
    steelPix(x, W, H, 71, true);
    const ribs = 6, x0 = 40, step = (W - 80) / ribs;
    for (let i = 0; i < ribs; i++) {
      const cx = x0 + step * (i + 0.5), rw = step * 0.62;
      let g = x.createLinearGradient(cx - rw / 2, 0, cx + rw / 2, 0);
      g.addColorStop(0, "rgba(0,0,0,0.55)"); g.addColorStop(0.18, "rgba(150,158,168,0.30)"); g.addColorStop(0.5, "rgba(95,102,112,0.20)"); g.addColorStop(0.85, "rgba(0,0,0,0.30)"); g.addColorStop(1, "rgba(0,0,0,0.6)");
      x.fillStyle = g; x.fillRect(cx - rw / 2, 14, rw, H - 28);
      x.strokeStyle = "rgba(205,212,220,0.35)"; x.lineWidth = 2; x.beginPath(); x.moveTo(cx - rw / 2 + 4, 14); x.lineTo(cx - rw / 2 + 4, H - 14); x.stroke();
    }
    x.fillStyle = "rgba(0,0,0,0.55)"; x.fillRect(0, 0, W, 10); x.fillRect(0, H - 10, W, 10);
    x.fillStyle = "rgba(180,188,198,0.3)"; x.fillRect(0, 10, W, 3);
    for (let i = 0; i < 90; i++) { x.strokeStyle = "rgba(205,210,216," + (0.1 + vr() * 0.35).toFixed(2) + ")"; x.lineWidth = 0.6 + vr() * 1.4; const a = vr() * W, b = vr() * H; x.beginPath(); x.moveTo(a, b); x.lineTo(a + (vr() - 0.5) * 20, b + (vr() - 0.5) * 80); x.stroke(); }
    for (let i = 0; i < 60; i++) { x.fillStyle = "rgba(185,192,200," + (0.15 + vr() * 0.35).toFixed(2) + ")"; x.fillRect(vr() * W, vr() * H, 2 + vr() * 6, 1 + vr() * 3); }
  });
}

function clothTex(c1, c2) {
  return ctex(64, 64, (x, w, h) => {
    x.fillStyle = c1; x.fillRect(0, 0, w, h);
    x.strokeStyle = c2; x.lineWidth = 1;
    for (let i = -h; i < w; i += 4) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + h, h); x.stroke(); }
    for (let i = 0; i < 200; i++) { x.fillStyle = "rgba(0,0,0," + (vr() * 0.18).toFixed(2) + ")"; x.fillRect(vr() * w, vr() * h, 2, 2); }
  });
}
function flashTex() {
  return ctex(128, 128, (x, w, h) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,235,1)"); g.addColorStop(0.2, "rgba(255,225,140,0.95)"); g.addColorStop(0.55, "rgba(255,150,40,0.35)"); g.addColorStop(1, "rgba(255,120,0,0)");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = "rgba(255,235,170,0.9)";
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4 + (k % 2 ? 0.1 : 0), len = k % 2 ? 40 : 62;
      x.beginPath(); x.moveTo(64 + Math.cos(a + 1.57) * 5, 64 + Math.sin(a + 1.57) * 5); x.lineTo(64 + Math.cos(a) * len, 64 + Math.sin(a) * len); x.lineTo(64 + Math.cos(a - 1.57) * 5, 64 + Math.sin(a - 1.57) * 5); x.fill();
    }
  });
}

// ---------- material ----------
const PH_ = (o) => new THREE.MeshPhongMaterial(o);
const _tR = recvTex(true), _tL = recvTex(false), _tS = steelGen(1024, 1024), _tSL = steelGen(2048, 2048);
const _tW = woodTex(), _tWU1 = woodTex(0.5, 0.97), _tWU2 = woodTex(0.03, 0.5), _tG = gripTex(), _tB = bakeTex();
const mSteelR = PH_({ map: _tR, specular: 0x66717d, shininess: 55 });
const mSteelL = PH_({ map: _tL, specular: 0x66717d, shininess: 55 });
const mSteel = PH_({ map: _tS, specular: 0x66717d, shininess: 55 });
const mSteelLong = PH_({ map: _tSL, specular: 0x4a525c, shininess: 38 });
const mDark = PH_({ color: 0x14181d, specular: 0x333b44, shininess: 30 });
const mBlack = PH_({ color: 0x050607, specular: 0x111111, shininess: 10 });
const mWoodLowerR = PH_({ map: _tW, bumpMap: _tW, bumpScale: 0.2, specular: 0x3a2e1c, shininess: 24 });
const mWoodLowerL = mWoodLowerR;
const mWoodUpR = PH_({ map: _tWU1, bumpMap: _tWU1, bumpScale: 0.2, specular: 0x3a2e1c, shininess: 24 });
const mWoodUpL = PH_({ map: _tWU2, bumpMap: _tWU2, bumpScale: 0.2, specular: 0x3a2e1c, shininess: 24 });
const mWoodTop = mWoodLowerR;
const mGrip = PH_({ map: _tG, bumpMap: _tG, bumpScale: 2.0, specular: 0x3a2a2a, shininess: 28 });
const mBake = PH_({ map: _tB, specular: 0x8a929c, shininess: 55 });
const mBrass = PH_({ color: 0xc9a13a, specular: 0xffe9a0, shininess: 70 });
const mGlove = PH_({ map: clothTex("#1d1e21", "#2c2e33"), specular: 0x111111, shininess: 8 });
const mGloveHi = PH_({ color: 0x2c2d31, specular: 0x222222, shininess: 12 });
const mSleeve = PH_({ map: clothTex("#2a303b", "#303845"), specular: 0x0a0a0a, shininess: 4 });
const mPad = PH_({ color: 0x1d2024, specular: 0x222222, shininess: 8 });

// ---------- helper geometri ----------
function vmesh(geo, mat, parent, x, y, z, rx, ry, rz) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.rotation.set(rx || 0, ry || 0, rz || 0); parent.add(m); return m;
}
const vb = (w, h, d, mat, parent, x, y, z, rx, ry, rz) => vmesh(new THREE.BoxGeometry(w, h, d), mat, parent, x, y, z, rx, ry, rz);
function vcyl(r1, r2, len, mat, parent, x, y, z, seg, open) {
  const g = new THREE.CylinderGeometry(r1, r2, len, seg || 24, 1, !!open); g.rotateX(Math.PI / 2); return vmesh(g, mat, parent, x, y, z);
}
function vcylX(r, len, mat, parent, x, y, z, seg) {
  const g = new THREE.CylinderGeometry(r, r, len, seg || 18); g.rotateZ(Math.PI / 2); return vmesh(g, mat, parent, x, y, z);
}
function vcylY(r, len, mat, parent, x, y, z, seg) { return vmesh(new THREE.CylinderGeometry(r, r, len, seg || 18), mat, parent, x, y, z); }
// kotak dengan tepi membulat (UV & grup material BoxGeometry tetap)
function rbox(w, h, d, r) {
  const g = new THREE.BoxGeometry(w, h, d, 4, 4, 4), p = g.attributes.position, nn = g.attributes.normal;
  const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
  const mp = (q, hf, hi) => { const a = Math.abs(q); return Math.sign(q) * (a > hf * 0.99 ? hf : a > hf * 0.01 ? hi : 0); };
  const cl = (q, m) => Math.max(-m, Math.min(m, q));
  for (let i = 0; i < p.count; i++) {
    const x = mp(p.getX(i), w / 2, hx), y = mp(p.getY(i), h / 2, hy), z = mp(p.getZ(i), d / 2, hz);
    const cx = cl(x, hx), cy = cl(y, hy), cz = cl(z, hz), dx = x - cx, dy = y - cy, dz = z - cz, l = Math.hypot(dx, dy, dz);
    if (l > 1e-9) { const ux = dx / l, uy = dy / l, uz = dz / l; p.setXYZ(i, cx + ux * r, cy + uy * r, cz + uz * r); nn.setXYZ(i, ux, uy, uz); }
    else p.setXYZ(i, x, y, z);
  }
  return g;
}
const rb = (w, h, d, r, mat, parent, x, y, z, rx, ry, rz) => vmesh(rbox(w, h, d, r), mat, parent, x, y, z, rx, ry, rz);
// ekstrusi profil samping (z,y) sepanjang X, UV planar
function sideExtrude(pts, width, bev, uvf) {
  const sh = new THREE.Shape(); pts.forEach((p, i) => i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]));
  const g = new THREE.ExtrudeGeometry(sh, { depth: width - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 8 });
  g.rotateY(-Math.PI / 2); g.translate(width / 2 - bev, 0, 0);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) { const t = uvf(p.getZ(i), p.getY(i), p.getX(i)); uv.setXY(i, t[0], t[1]); }
  g.computeVertexNormals(); return g;
}

// ---------- AK-47 VINTAGE (dari AK47_Vintage.fbx, diringankan 165 rb -> 35 rb segitiga, tekstur di-bake) ----------
const gunRoot = new THREE.Group(); vmScene.add(gunRoot);
const gun = new THREE.Group(); gunRoot.add(gun);
const AK_OFF = new THREE.Vector3(0, -0.022, -0.045);                  // menaruh grip di titik yang sama dengan senapan lain
const AK_EYE_Y = 0.0518 + AK_OFF.y;                                   // garis bidik pejera besi
const MAG0 = new THREE.Vector3(0, -0.030, 0.0).add(AK_OFF);
const magG = new THREE.Group(); magG.position.copy(MAG0); gun.add(magG);
const boltG = new THREE.Group(); gun.add(boltG);                      // bolt carrier + tuas kokang kanan
{
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = AKMODEL.n, S = AKMODEL.S, Pq = dec(AKMODEL.P, Int16Array), Nq = dec(AKMODEL.N, Int8Array), Uq = dec(AKMODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aU = new THREE.BufferAttribute(uv, 2);
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = AKTEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mAK = PH_({ map: tex("akbase", true), specularMap: tex("akspec", false), specular: 0x6a675f, shininess: 34 });
  const add = (key, parent) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", aP); g.setAttribute("normal", aN); g.setAttribute("uv", aU);
    g.setIndex(new THREE.BufferAttribute(dec(AKMODEL[key], Uint16Array), 1));
    const m = new THREE.Mesh(g, mAK); m.position.copy(AK_OFF).sub(parent.position); m.frustumCulled = false; parent.add(m);
  };
  add("IB", gun); add("IM", magG); add("IT", boltG);
}

// ---------- tangan kanan (di grip) ----------
const rhG = new THREE.Group(); rhG.position.set(0, -0.073, 0.019);   // cetakan, disalin akArms()
const gripZ = (y) => 0.085 + (-0.035 - y) * 0.389;
vb(0.022, 0.078, 0.052, mGlove, rhG, 0.030, -0.075, gripZ(-0.075) + 0.018, -0.37, 0, 0);
vb(0.052, 0.040, 0.030, mGlove, rhG, 0.010, -0.052, gripZ(-0.052) + 0.040, -0.3, 0, 0);
vb(0.040, 0.014, 0.022, mGloveHi, rhG, 0.010, -0.028, gripZ(-0.028) + 0.042, -0.3, 0, 0);
[-0.066, -0.085, -0.104].forEach((y) => {
  vb(0.074, 0.014, 0.015, mGlove, rhG, 0.004, y, gripZ(y) - 0.027, -0.37, 0, 0);
  vb(0.014, 0.0145, 0.015, mGloveHi, rhG, -0.034, y, gripZ(y) - 0.028, -0.37, 0, 0);
});
vb(0.013, 0.014, 0.060, mGlove, rhG, -0.027, -0.040, 0.093, 0.15, 0, 0);      // jempol
vb(0.011, 0.012, 0.018, mGloveHi, rhG, -0.027, -0.034, 0.062, 0.15, 0, 0);
{
  const fa = new THREE.Group(); fa.position.set(0.032, -0.110, 0.150); fa.rotation.order = "YXZ";
  const d = new THREE.Vector3(0.20, -0.30, 0.75).normalize(); fa.rotation.y = Math.atan2(d.x, d.z); fa.rotation.x = -Math.asin(d.y);
  vb(0.064, 0.064, 0.070, mGlove, fa, 0, 0, 0.035);
  vb(0.062, 0.062, 0.500, mSleeve, fa, 0, 0, 0.320);
  rhG.add(fa);
}

// ---------- tangan kiri (di handguard) ----------
const lhand = new THREE.Group();   // cetakan
rb(0.056, 0.022, 0.078, 0.007, mGlove, lhand, -0.003, -0.004, 0.002);          // telapak di bawah handguard
rb(0.042, 0.012, 0.030, 0.004, mGloveHi, lhand, -0.003, -0.012, 0.046);          // bantalan pergelangan
[[-0.027, 1.0], [-0.0105, 1.1], [0.006, 1.08], [0.0225, 0.82]].forEach(([zz, L]) => {   // 4 jari melingkar ke sisi kanan handguard
  rb(0.034, 0.015, 0.0155, 0.005, mGlove, lhand, 0.020, -0.005, zz);               // ruas bawah (di bawah handguard)
  rb(0.016, 0.034 * L, 0.0155, 0.005, mGlove, lhand, 0.0315, 0.0105 * L, zz);        // ruas tegak (sisi kanan)
  rb(0.016, 0.011, 0.0150, 0.004, mGloveHi, lhand, 0.0275, 0.0275 * L + 0.003, zz);  // ujung jari menekuk
});
rb(0.020, 0.032, 0.038, 0.006, mGlove, lhand, -0.026, 0.006, 0.030, 0.0, 0, 0.1);   // pangkal jempol
rb(0.016, 0.016, 0.054, 0.005, mGlove, lhand, -0.030, 0.019, -0.012, 0.12, 0, 0);    // jempol di sisi kiri
rb(0.014, 0.013, 0.020, 0.004, mGloveHi, lhand, -0.030, 0.022, -0.046, 0.12, 0, 0);
const lfa = new THREE.Group(); lfa.rotation.order = "YXZ";
vb(0.066, 0.058, 0.070, mGlove, lfa, 0, 0, 0.035);
vb(0.064, 0.064, 0.520, mSleeve, lfa, 0, 0, 0.330);

// ---------- muzzle flash ----------
const flashTexture = flashTex();
const vmFlash = new THREE.Group(); vmFlash.position.set(0, AK_OFF.y, -0.515); gun.add(vmFlash);
const flashA = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
flashA.scale.set(0.20, 0.20, 1); vmFlash.add(flashA);
const flashB = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 }));
flashB.scale.set(0.34, 0.34, 1); vmFlash.add(flashB);
vmFlash.visible = false;

// ---------- selongsong peluru & magazen jatuh ----------
const brassPool = [];
for (let i = 0; i < 6; i++) {
  const m = vcylY(0.0058, 0.040, mBrass, vmScene, 0, 0, 0, 10); m.visible = false; m.life = 0; m.vel = new THREE.Vector3(); m.spin = new THREE.Vector3(); brassPool.push(m);
}
const droppedMags = [];

// ---------- animasi ----------
function kf(t, a) {
  if (t <= a[0][0]) return a[0][1];
  for (let i = 1; i < a.length; i++) if (t <= a[i][0]) { const p = a[i - 1], q = a[i]; let u = (t - p[0]) / (q[0] - p[0]); u = u * u * (3 - 2 * u); return p[1] + (q[1] - p[1]) * u; }
  return a[a.length - 1][1];
}
const ADS = { x: 0.0, y: -AK_EYE_Y, z: -0.30, ry: 0.0, rx: 0.0 };     // mata sejajar takik belakang & pin depan
const VM_BASE = { x: 0.118, y: -0.132, z: -0.52, ry: 0.08, rx: 0.03 };
let vmPh = 0, vmBobAmp = 0, vmAir = 0, vmSwayX = 0, vmSwayY = 0, vmLastAng = null, vmLastPitch = 0, vmClock = 0;
let vmWasFiring = false, vmKickYaw = 0;
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _e1 = new THREE.Euler();

function vmSpawnBrass(R) {
  const s = brassPool.find(b => b.life <= 0) || brassPool[0];
  R.root.updateMatrixWorld(true);
  s.position.fromArray(R.brass); R.gun.localToWorld(s.position);
  s.vel.set(0.9 + vr() * 0.7, 0.9 + vr() * 0.5, 0.2 + vr() * 0.5); s.spin.set(vr() * 20, vr() * 20, vr() * 20);
  s.life = 0.9; s.visible = true;
}

// =====================================================================
//  PISTOL M17 (MHS) - model prosedural Three.js, warna coyote tan
//  Origin = sumbu laras. depan = -Z, atas = +Y, kanan = +X. Satuan meter.
// =====================================================================
function tanPix(x, w, h, seed, base, grime) {
  pixfill(x, w, h, (px, py, o) => {
    const n = (fbm2(px * 0.03, py * 0.03, seed, 4) - 0.5) * 12 + (vn(px * 0.9, py * 0.9, seed + 5) - 0.5) * 7;
    const g = Math.max(0, (fbm2(px * 0.008, py * 0.01, seed + 9, 3) - 0.52) * 2.4) * 34 * grime;
    o[0] = base[0] + n - g; o[1] = base[1] + n * 0.92 - g * 0.95; o[2] = base[2] + n * 0.8 - g * 0.85;
  });
}
const _tPSl = ctex(512, 512, (x, w, h) => {      // slide: cerakote halus + lecet terang
  tanPix(x, w, h, 81, [150, 120, 89], 1);
  for (let i = 0; i < 80; i++) { x.strokeStyle = "rgba(232,208,172," + (0.05 + vr() * 0.16).toFixed(2) + ")"; x.lineWidth = 0.5 + vr(); const a = vr() * w, b = vr() * h; x.beginPath(); x.moveTo(a, b); x.lineTo(a + (vr() - 0.5) * 40, b + (vr() - 0.5) * 6); x.stroke(); }
  x.strokeStyle = "rgba(228,204,170,0.35)"; x.lineWidth = 4; x.strokeRect(2, 2, w - 4, h - 4);
});
const _tPFr = ctex(512, 512, (x, w, h) => { tanPix(x, w, h, 83, [140, 111, 82], 1); });
const _tPGr = ctex(512, 512, (x, w, h) => {      // tekstur stipple grip polimer
  tanPix(x, w, h, 87, [134, 106, 78], 0.6);
  for (let i = 0; i < 16000; i++) {
    const d = vr() < 0.5;
    x.fillStyle = d ? "rgba(62,44,26," + (0.25 + vr() * 0.3).toFixed(2) + ")" : "rgba(222,198,164," + (0.15 + vr() * 0.25).toFixed(2) + ")";
    x.beginPath(); x.arc(vr() * w, vr() * h, 0.9 + vr() * 1.6, 0, 6.3); x.fill();
  }
});
const mTanSlide = PH_({ map: _tPSl, specular: 0x3d3428, shininess: 24 });
const mTanFrame = PH_({ map: _tPFr, specular: 0x2a2219, shininess: 14 });
const mTanGrip = PH_({ map: _tPGr, bumpMap: _tPGr, bumpScale: 3.0, specular: 0x1c1610, shininess: 6 });
const mTanDark = PH_({ color: 0x5a4632, specular: 0x111111, shininess: 6 });
const mPBlack = PH_({ color: 0x1b1c1e, specular: 0x4a4d52, shininess: 40 });
const mPBarrel = PH_({ color: 0x45484c, specular: 0xa0a6ae, shininess: 75 });
const mTrit = PH_({ color: 0xb8ff8a, emissive: 0x3c9a22, specular: 0x000000 });

const pisRoot = new THREE.Group(); pisRoot.visible = false; vmScene.add(pisRoot);
const pis = new THREE.Group(); pisRoot.add(pis);
const pslideG = new THREE.Group(); pis.add(pslideG);
const PGRIP_P = new THREE.Vector3(0, -0.027, 0.024), PGRIP_RX = -0.30;
const pgripG = new THREE.Group(); pgripG.position.copy(PGRIP_P); pgripG.rotation.x = PGRIP_RX; pis.add(pgripG);
const MAGP0_Y = -0.004;
const pmagG = new THREE.Group(); pmagG.position.y = MAGP0_Y; pgripG.add(pmagG);
{
  // ----- slide -----
  rb(0.0255, 0.031, 0.196, 0.0045, mTanSlide, pslideG, 0, 0.0045, -0.052);
  rb(0.0215, 0.006, 0.188, 0.002, mTanSlide, pslideG, 0, 0.0185, -0.054);             // bahu atas slide (flat top)
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 8; i++) vb(0.0014, 0.021, 0.0017, mTanDark, pslideG, sx * 0.0124, 0.006, 0.013 + i * 0.0037, 0.22, 0, 0);   // gerigi belakang
    for (let i = 0; i < 6; i++) vb(0.0014, 0.017, 0.0017, mTanDark, pslideG, sx * 0.0124, 0.007, -0.141 + i * 0.0037, 0.22, 0, 0);  // gerigi depan
  }
  vb(0.0155, 0.0012, 0.037, mPBlack, pslideG, 0.003, 0.0207, -0.009);                 // lubang ejeksi (atas)
  vb(0.0013, 0.0115, 0.037, mPBlack, pslideG, 0.0125, 0.0145, -0.009);                // lubang ejeksi (sisi kanan)
  vb(0.0105, 0.0014, 0.030, mPBarrel, pslideG, 0.0012, 0.0214, -0.010);               // hood laras terlihat
  // pejera (night sight tritium)
  vb(0.0215, 0.0065, 0.0075, mPBlack, pslideG, 0, 0.0245, 0.038);
  [-1, 1].forEach(sx => {
    vb(0.0072, 0.0045, 0.0075, mPBlack, pslideG, sx * 0.0072, 0.0298, 0.038);
    vb(0.0022, 0.0022, 0.0008, mTrit, pslideG, sx * 0.0072, 0.0285, 0.0419);
  });
  vb(0.0038, 0.0095, 0.006, mPBlack, pslideG, 0, 0.0245, -0.140);
  vb(0.0022, 0.0022, 0.0008, mTrit, pslideG, 0, 0.0268, -0.1368);
  // moncong laras
  vcyl(0.0058, 0.0058, 0.006, mPBarrel, pslideG, 0, 0, -0.1515, 20);
  vcyl(0.0034, 0.0034, 0.0064, mBlack, pslideG, 0, 0, -0.1518, 14);

  // ----- frame -----
  rb(0.0245, 0.0155, 0.104, 0.003, mTanFrame, pis, 0, -0.0185, -0.097);              // dust cover
  for (let i = 0; i < 3; i++) vb(0.0228, 0.0026, 0.0055, mTanDark, pis, 0, -0.0262, -0.134 + i * 0.0118);  // slot rail
  vcyl(0.0034, 0.0034, 0.004, mPBarrel, pis, 0, -0.0165, -0.1495, 12);               // guide rod
  rb(0.0255, 0.016, 0.092, 0.003, mTanFrame, pis, 0, -0.0185, 0.0);
  rb(0.0245, 0.009, 0.026, 0.0035, mTanFrame, pis, 0, -0.0225, 0.050, -0.25, 0, 0);   // beavertail
  rb(0.011, 0.035, 0.0065, 0.002, mTanFrame, pis, 0, -0.040, -0.064, -0.12, 0, 0);    // trigger guard depan
  rb(0.011, 0.0055, 0.072, 0.002, mTanFrame, pis, 0, -0.0568, -0.029);               // trigger guard bawah
  rb(0.0055, 0.021, 0.0055, 0.002, mPBlack, pis, 0, -0.0365, -0.033, 0.3, 0, 0);      // pelatuk
  vb(0.0026, 0.0045, 0.024, mPBlack, pis, -0.0137, -0.0135, -0.030);                 // slide catch (kiri)
  vb(0.0026, 0.007, 0.009, mPBlack, pis, -0.0137, -0.0175, -0.066);                  // takedown lever
  [-1, 1].forEach(sx => vb(0.0034, 0.005, 0.016, mPBlack, pis, sx * 0.0142, -0.0165, 0.034));   // manual safety ambidextrous
  vb(0.0032, 0.008, 0.009, mTanDark, pis, -0.0141, -0.039, 0.006);                   // tombol pelepas magazen

  // ----- grip module (miring ~17 derajat) -----
  rb(0.0285, 0.098, 0.044, 0.0085, mTanFrame, pgripG, 0, -0.049, 0.0);
  [-1, 1].forEach(sx => rb(0.0024, 0.066, 0.032, 0.001, mTanGrip, pgripG, sx * 0.0143, -0.052, 0.001));
  rb(0.022, 0.062, 0.0024, 0.001, mTanGrip, pgripG, 0, -0.054, -0.0222);
  rb(0.022, 0.062, 0.0024, 0.001, mTanGrip, pgripG, 0, -0.054, 0.0222);
  vb(0.021, 0.0012, 0.031, mBlack, pgripG, 0, -0.0996, 0.002);                       // rongga magwell

  // ----- magazen 17 butir -----
  vb(0.021, 0.096, 0.031, mPBlack, pmagG, 0, -0.050, 0.002);
  rb(0.0275, 0.0095, 0.044, 0.003, mTanFrame, pmagG, 0, -0.1045, 0.0);               // base plate
  vcyl(0.0045, 0.0045, 0.018, mBrass, pmagG, 0, 0.0005, 0.004, 12);                  // peluru teratas

  // ----- tangan kanan (menggenggam grip) -----
  rb(0.014, 0.072, 0.050, 0.006, mGlove, pgripG, 0.0215, -0.052, 0.006);             // telapak sisi kanan
  rb(0.046, 0.034, 0.022, 0.007, mGlove, pgripG, 0.009, -0.020, 0.033);              // selaput jempol di beavertail
  rb(0.040, 0.044, 0.018, 0.007, mGlove, pgripG, 0.010, -0.064, 0.032);              // pangkal telapak
  [-0.039, -0.058, -0.077].forEach(y => {                                           // jari tengah/manis/kelingking
    rb(0.046, 0.016, 0.016, 0.005, mGlove, pgripG, 0.004, y, -0.0305);
    rb(0.012, 0.015, 0.022, 0.005, mGloveHi, pgripG, -0.020, y, -0.020);
  });
  rb(0.011, 0.011, 0.040, 0.0045, mGlove, pis, 0.0178, -0.031, -0.018, 0, -0.10, 0);  // telunjuk di sisi frame
  rb(0.010, 0.010, 0.016, 0.0042, mGloveHi, pis, 0.009, -0.035, -0.037, 0, -0.95, 0); // ujung telunjuk di pelatuk
  rb(0.016, 0.020, 0.030, 0.006, mGlove, pis, -0.017, -0.026, 0.028);                // pangkal jempol kanan
  rb(0.012, 0.012, 0.046, 0.0045, mGlove, pis, -0.0195, -0.0205, -0.010);            // jempol kanan (thumbs forward)
  {
    const fa = new THREE.Group(); fa.position.set(0.012, -0.086, 0.082); fa.rotation.order = "YXZ";
    const d = new THREE.Vector3(0.30, -0.42, 0.85).normalize(); fa.rotation.y = Math.atan2(d.x, d.z); fa.rotation.x = -Math.asin(d.y);
    vb(0.056, 0.056, 0.060, mGlove, fa, 0, 0, 0.030);
    vb(0.060, 0.060, 0.480, mSleeve, fa, 0, 0, 0.290);
    pis.add(fa);
  }
}
// ----- tangan kiri (support hand, dianimasikan saat reload) -----
const plh = new THREE.Group(); pisRoot.add(plh);
const PLH_REST = new THREE.Vector3(-0.026, -0.084, 0.034), PLH_POUCH = new THREE.Vector3(-0.11, -0.34, 0.12);
rb(0.013, 0.068, 0.056, 0.006, mGlove, plh, 0, 0, -0.004);                           // telapak di sisi kiri grip
rb(0.018, 0.030, 0.030, 0.007, mGlove, plh, 0.002, 0.034, -0.020);                   // pangkal jempol
rb(0.0125, 0.0125, 0.046, 0.0045, mGlove, plh, 0.007, 0.046, -0.050, 0.30, 0, 0);     // jempol kiri ke depan
[0.016, -0.001, -0.018, -0.034].forEach((y, i) => {                                 // 4 jari membungkus jari kanan
  rb(0.054, 0.0155, 0.016, 0.005, mGlove, plh, 0.028, y, -0.038);
  rb(0.012, 0.015, 0.024 - i * 0.002, 0.005, mGloveHi, plh, 0.058, y, -0.026);
});
rb(0.040, 0.040, 0.034, 0.008, mGlove, plh, -0.010, -0.030, 0.026);                  // pergelangan
const plfa = new THREE.Group(); plfa.rotation.order = "YXZ"; pisRoot.add(plfa);
vb(0.056, 0.054, 0.060, mGlove, plfa, 0, 0, 0.030);
vb(0.062, 0.062, 0.500, mSleeve, plfa, 0, 0, 0.300);
plh.position.copy(PLH_REST); plh.rotation.x = PGRIP_RX;

// ----- muzzle flash & selongsong 9mm -----
const pvmFlash = new THREE.Group(); pvmFlash.position.set(0, 0, -0.166); pis.add(pvmFlash);
const pflashA = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
pflashA.scale.set(0.10, 0.10, 1); pvmFlash.add(pflashA);
const pflashB = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5 }));
pflashB.scale.set(0.17, 0.17, 1); pvmFlash.add(pflashB);
pvmFlash.visible = false;
const pBrassPool = [];
for (let i = 0; i < 6; i++) {
  const m = vcylY(0.0048, 0.019, mBrass, vmScene, 0, 0, 0, 10); m.visible = false; m.life = 0; m.vel = new THREE.Vector3(); m.spin = new THREE.Vector3(); pBrassPool.push(m);
}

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
// =====================================================================
//  AR-15 TACTICAL 5.56 + LPVO + peredam - dari AR15_Tactical.fbx, diringankan 792 rb -> 42 rb segitiga, tekstur di-bake
//  Memakai STANDAR KOKANG AR (lihat ARL & arVM). Lensa & reticle teropong dibuat di dekat AR_RIG.
//  Origin = atas magwell di sumbu laras. depan = -Z, atas = +Y, kanan = +X. Satuan meter.
// =====================================================================
const arRoot = new THREE.Group(); arRoot.visible = false; vmScene.add(arRoot);
const ar = new THREE.Group(); arRoot.add(ar);
const AR_MAG0 = new THREE.Vector3(0, -0.087, 0.0);                    // bawaan arRigStd (dipakai HK416)
const AR_MAGAX = new THREE.Vector3(0, -0.986, -0.165).normalize();   // sumbu magazen (miring ke depan)
const AR15_OFF = new THREE.Vector3(0, 0, -0.025);                     // menaruh grip di titik yang sama dengan senapan AR lain
const AR15_MAG0 = new THREE.Vector3(0, -0.0817, 0.0395 + AR15_OFF.z);
const arMagG = new THREE.Group(); arMagG.position.copy(AR15_MAG0); ar.add(arMagG);
const arChG = new THREE.Group(), arBoltG = new THREE.Group(); ar.add(arChG, arBoltG);       // charging handle & bolt carrier (ditarik ke +Z)
const arCoverG = new THREE.Group(); arCoverG.position.set(0.0190, -0.0019, 0.0049 + AR15_OFF.z); ar.add(arCoverG);   // engsel penutup jendela
const arCoverIn = new THREE.Group(); arCoverIn.rotation.z = Math.PI; arCoverG.add(arCoverIn);                       // model dibuat dalam posisi terbuka, awal permainan tertutup
{
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = ARMODEL.n, S = ARMODEL.S, Pq = dec(ARMODEL.P, Int16Array), Nq = dec(ARMODEL.N, Int8Array), Uq = dec(ARMODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aU = new THREE.BufferAttribute(uv, 2);
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = ARTEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mAR = PH_({ map: tex("ar15base", true), specularMap: tex("ar15spec", false), specular: 0x6a6c70, shininess: 32 });
  const add = (key, parent, at) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", aP); g.setAttribute("normal", aN); g.setAttribute("uv", aU);
    g.setIndex(new THREE.BufferAttribute(dec(ARMODEL[key], Uint16Array), 1));
    const m = new THREE.Mesh(g, mAR); m.position.copy(AR15_OFF).sub(at || parent.position); m.frustumCulled = false; parent.add(m);
  };
  add("IB", ar); add("IM", arMagG); add("IT", arBoltG); add("IC", arChG); add("ID", arCoverIn, arCoverG.position);
}
// ----- reticle holografik EOTech EXPS2 "0-reticle": lingkaran 68 MOA + 4 tick + titik 1 MOA -----
const arReticle = (function () {
  const t = ctex(256, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    x.strokeStyle = "rgba(255,40,30,1)"; x.fillStyle = "rgba(255,40,30,1)"; x.shadowColor = "rgba(255,30,20,0.9)"; x.shadowBlur = 6;
    const c = w / 2, R = 72;
    x.lineWidth = 5; x.beginPath(); x.arc(c, c, R, 0, Math.PI * 2); x.stroke();
    x.lineWidth = 5; x.lineCap = "butt";
    x.beginPath(); x.moveTo(c, c - R - 16); x.lineTo(c, c - R + 8); x.stroke();   // tick atas
    x.beginPath(); x.moveTo(c, c + R - 8); x.lineTo(c, c + R + 16); x.stroke();   // tick bawah
    x.beginPath(); x.moveTo(c - R - 16, c); x.lineTo(c - R + 8, c); x.stroke();   // tick kiri
    x.beginPath(); x.moveTo(c + R - 8, c); x.lineTo(c + R + 16, c); x.stroke();   // tick kanan
    x.beginPath(); x.arc(c, c, 4.5, 0, Math.PI * 2); x.fill();                     // titik tengah 1 MOA
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.023, 0.023), new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  m.renderOrder = 5; return m;             // cetakan: dipakai HK416, Komodo G7, SS3
})();

// ----- tangan kanan di pistol grip -----
const AR_GRIP_P = new THREE.Vector3(0, -0.061, 0.129), AR_GRIP_RX = -0.342;
const arRH = new THREE.Group(); ar.add(arRH);
{
  const rh = new THREE.Group(); rh.position.copy(AR_GRIP_P); rh.rotation.x = AR_GRIP_RX; arRH.add(rh);
  rb(0.015, 0.080, 0.054, 0.006, mGlove, rh, 0.024, -0.050, 0.004);                 // telapak sisi kanan grip
  rb(0.050, 0.036, 0.024, 0.008, mGlove, rh, 0.010, -0.016, 0.036);                 // selaput jempol di belakang grip
  rb(0.044, 0.046, 0.020, 0.008, mGlove, rh, 0.010, -0.064, 0.036);                 // pangkal telapak
  [-0.036, -0.056, -0.076].forEach(y => {                                          // jari tengah/manis/kelingking
    rb(0.050, 0.017, 0.017, 0.005, mGlove, rh, 0.004, y, -0.034);
    rb(0.013, 0.016, 0.024, 0.005, mGloveHi, rh, -0.022, y, -0.022);
  });
  rb(0.014, 0.014, 0.050, 0.005, mGlove, rh, -0.018, -0.004, 0.012, 0.25, 0, 0);    // jempol melingkar di sisi kiri
  rb(0.012, 0.012, 0.044, 0.0045, mGlove, arRH, 0.017, -0.074, 0.108, 0, -0.12, 0);   // telunjuk di sisi kanan
  rb(0.011, 0.011, 0.018, 0.0042, mGloveHi, arRH, 0.008, -0.081, 0.087, 0, -0.9, 0);  // ujung telunjuk di pelatuk
  const fa = new THREE.Group(); fa.position.set(0.016, -0.150, 0.180); fa.rotation.order = "YXZ";
  const d = new THREE.Vector3(0.26, -0.40, 0.88).normalize(); fa.rotation.y = Math.atan2(d.x, d.z); fa.rotation.x = -Math.asin(d.y);
  vb(0.060, 0.060, 0.064, mGlove, fa, 0, 0, 0.032);
  vb(0.064, 0.064, 0.500, mSleeve, fa, 0, 0, 0.300);
  arRH.add(fa);
}
// ----- tangan kiri menggenggam vertical foregrip (dianimasikan saat reload) -----
const arlh = new THREE.Group(); arRoot.add(arlh);
const AR_LH_REST = new THREE.Vector3(0, -0.092, -0.178), AR_LH_POUCH = new THREE.Vector3(-0.12, -0.36, -0.02);
const AR_LH_CH = new THREE.Vector3(-0.004, 0.036, 0.185);                          // posisi tangan saat menjepit charging handle
rb(0.015, 0.078, 0.052, 0.006, mGlove, arlh, -0.028, 0.0, 0.004);                   // telapak di sisi kiri grip
[0.026, 0.008, -0.010, -0.028].forEach((y, i) => {                                   // 4 jari melingkar dari depan ke sisi kanan
  rb(0.052, 0.016, 0.017, 0.005, mGlove, arlh, -0.004, y, -0.029);
  rb(0.016, 0.015, 0.026 - i * 0.002, 0.005, mGloveHi, arlh, 0.026, y, -0.015);
});
rb(0.034, 0.030, 0.024, 0.008, mGlove, arlh, -0.016, 0.026, 0.026);                 // pangkal jempol di belakang
rb(0.046, 0.014, 0.015, 0.005, mGlove, arlh, 0.008, 0.040, 0.028);                  // jempol melingkar di atas belakang grip
rb(0.042, 0.044, 0.036, 0.008, mGlove, arlh, -0.024, -0.026, 0.030);                // pergelangan / punggung tangan
const arlfa = new THREE.Group(); arlfa.rotation.order = "YXZ"; arRoot.add(arlfa);
vb(0.058, 0.056, 0.064, mGlove, arlfa, 0, 0, 0.032);
vb(0.064, 0.064, 0.520, mSleeve, arlfa, 0, 0, 0.310);
arlh.position.copy(AR_LH_REST);

// ----- muzzle flash kecil (peredam) -----
const arFlash = new THREE.Group(); arFlash.position.set(0, 0, -0.482); ar.add(arFlash);
const arFlashA = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexture, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 }));
arFlashA.scale.set(0.09, 0.09, 1); arFlash.add(arFlashA); arFlash.visible = false;


// =====================================================================
//  HK416 D (FDE) - dari HK416.fbx, diringankan 240 rb -> 49 rb segitiga, tekstur di-bake (warna + AO + aus tepi)
//  Memakai animasi tembak / bidik / reload yang sama dengan AR-15 (lihat arVM & ARL).
//  Titik asal & sumbu sama dengan AR-15. Satuan meter.
// =====================================================================
const hkRoot = new THREE.Group(); hkRoot.visible = false; vmScene.add(hkRoot);
const hk = new THREE.Group(); hkRoot.add(hk);
const HK_EYE_Y = 0.0862;                                              // tinggi pusat jendela sight di atas sumbu laras
const HK_HINGE = new THREE.Vector3(0.0115, 0.0538, 0);                // engsel dudukan magnifier
const hkMagG = new THREE.Group(); hkMagG.position.copy(AR_MAG0); hk.add(hkMagG);
const hkChG = new THREE.Group(); hk.add(hkChG);                       // charging handle
const hkBoltG = new THREE.Group(); hk.add(hkBoltG);                   // bolt carrier (terlihat di ejection port)
const hkFlipG = new THREE.Group(); hkFlipG.position.copy(HK_HINGE); hk.add(hkFlipG);   // magnifier, dilipat ke kanan saat membidik
{
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = HKMODEL.n, S = HKMODEL.S, Pq = dec(HKMODEL.P, Int16Array), Nq = dec(HKMODEL.N, Int8Array), Uq = dec(HKMODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aU = new THREE.BufferAttribute(uv, 2);
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = HKTEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mHK = PH_({ map: tex("hkbase", true), specularMap: tex("hkspec", false), specular: 0x6a675f, shininess: 34 });
  const add = (key, parent) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", aP); g.setAttribute("normal", aN); g.setAttribute("uv", aU);
    g.setIndex(new THREE.BufferAttribute(dec(HKMODEL[key], Uint16Array), 1));
    const m = new THREE.Mesh(g, mHK); m.position.copy(parent.position).negate(); m.frustumCulled = false; parent.add(m);
  };
  add("IB", hk); add("IM", hkMagG); add("IC", hkChG); add("IT", hkBoltG); add("IF", hkFlipG);
}
const hkReticle = arReticle.clone(); hkReticle.position.set(0, HK_EYE_Y, 0.004); hkReticle.scale.setScalar(0.78); hk.add(hkReticle);
{
  const g = new THREE.Mesh(new THREE.PlaneGeometry(0.0295, 0.0228), new THREE.MeshBasicMaterial({ color: 0x4f8a86, transparent: true, opacity: 0.10, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  g.position.set(0, HK_EYE_Y, 0.001); hk.add(g);
}
const hkFlash = arFlash.clone(true); hkFlash.position.set(0, 0, -0.485); hk.add(hkFlash);

const HK_ADS = { x: 0, y: -HK_EYE_Y, z: -0.115, ry: 0.0, rx: 0.0 };   // sedikit lebih dekat: jendela sight tampak sebesar AR-15

// =====================================================================
//  STANDAR KOKANG AR - dipakai SEMUA senapan keluarga AR-15 / HK416 (AR-15, HK416, MCX Spear-LT, dan model berikutnya)
//  Reload biasa  : miring -> magazen lepas jatuh -> tangan kiri ambil magazen baru -> pasang & tepuk -> handguard.
//  Magazen kosong: bolt terkunci di belakang; setelah magazen masuk, tangan KIRI menjepit charging handle di belakang
//                  receiver, tarik penuh, lepas (slingshot) -> bolt maju.
//  Waktu dalam tick 0..ARL.T (biasa) atau 0..ARL.TE (kosong); lama sebenarnya = WEAPONS.reloadT / reloadEmptyT.
//  Senapan AR baru: 1) tambah id di isARType  2) buat rig dengan arRigStd({...})  3) daftarkan di AR_RIGS & VM_ROOT.
//  Rincian: asset 3D/Bahan/STANDAR KOKANG AR.md
// =====================================================================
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
// rig standar. Wajib: root, gun, mag, ch, flash, reticle, ads, shot, rest, chHand, magHold, brass.
// Opsional: mag0 (titik pegang magazen), bolt + travel, rh (geser tangan kanan), under (tangan menopang dari bawah handguard, tanpa foregrip),
//           flip (magnifier), cover + coverOpen (penutup jendela), glass (kaca gelap ACOG). Tangan dibuat otomatis kalau lh/lfa tidak diisi.
function arRigStd(o) {
  const R = Object.assign({ mag0: AR_MAG0, bolt: null, travel: HK_BOLT_TRAVEL, flip: null, cover: null, coverT: 0, glass: null, under: null, flashA: o.flash.children[0], flashS: 0.17, flashL: 1.8 }, o);
  if (!R.lh) {
    const h = arRH.clone(true); if (o.rh) h.position.copy(o.rh); o.gun.add(h);
    R.lh = arlh.clone(true); R.lfa = arlfa.clone(true); o.root.add(R.lh, R.lfa);
  }
  if (o.under) { R.lu = lhand.clone(true); o.root.add(R.lu); }
  return R;
}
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

// =====================================================================
//  TRAX47 - dari Trax47.fbx, diringankan 263 rb -> 41 rb segitiga, tekstur di-bake (warna + AO + aus tepi)
//  Memakai pose, animasi tembak, suara & STANDAR KOKANG AK (lihat AKS & akVM).
//  Geseran TX_OFF menaruh magazen, grip & gagang kokang di titik yang sama dengan AK-47. Satuan meter.
// =====================================================================
const txRoot = new THREE.Group(); txRoot.visible = false; vmScene.add(txRoot);
const tx = new THREE.Group(); txRoot.add(tx);
const TX_OFF = new THREE.Vector3(0, -0.022, -0.045);
const TX_EYE_Y = 0.0883 + TX_OFF.y;                                   // tinggi titik merah Aimpoint
const TX_MAG0 = new THREE.Vector3(0, -0.0377, 0.0).add(TX_OFF);
const txMagG = new THREE.Group(); txMagG.position.copy(TX_MAG0); tx.add(txMagG);
const txBoltG = new THREE.Group(); tx.add(txBoltG);                   // bolt carrier + gagang kokang (sisi kanan)
{
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = TXMODEL.n, S = TXMODEL.S, Pq = dec(TXMODEL.P, Int16Array), Nq = dec(TXMODEL.N, Int8Array), Uq = dec(TXMODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aU = new THREE.BufferAttribute(uv, 2);
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = TXTEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mTX = PH_({ map: tex("txbase", true), specularMap: tex("txspec", false), specular: 0x6a675f, shininess: 34 });
  const add = (key, parent) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", aP); g.setAttribute("normal", aN); g.setAttribute("uv", aU);
    g.setIndex(new THREE.BufferAttribute(dec(TXMODEL[key], Uint16Array), 1));
    const m = new THREE.Mesh(g, mTX); m.position.copy(TX_OFF).sub(parent === tx ? tx.position : parent.position); m.frustumCulled = false; parent.add(m);
  };
  add("IB", tx); add("IM", txMagG); add("IT", txBoltG);
}
// titik merah Aimpoint (2 MOA, dengan pendar tipis)
const txReticle = (function () {
  const t = ctex(64, 64, (x) => {
    x.clearRect(0, 0, 64, 64);
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 30);
    g.addColorStop(0, "rgba(255,90,70,1)"); g.addColorStop(0.28, "rgba(255,40,30,1)"); g.addColorStop(0.42, "rgba(255,30,20,0.35)"); g.addColorStop(1, "rgba(255,20,10,0)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.0042, 0.0042), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  m.position.set(0, TX_EYE_Y, TX_OFF.z - 0.010); m.renderOrder = 5; tx.add(m); return m;
})();
{ // kaca optik: pantulan kehijauan tipis
  const g = new THREE.Mesh(new THREE.CircleGeometry(0.0125, 28), new THREE.MeshBasicMaterial({ color: 0x4f8a86, transparent: true, opacity: 0.10, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  g.position.set(0, TX_EYE_Y, TX_OFF.z - 0.018); tx.add(g);
}
const txFlash = vmFlash.clone(true); txFlash.position.set(0, TX_OFF.y, -0.500); tx.add(txFlash);
txFlash.children.forEach(s => { s.material = s.material.clone(); });

const TX_ADS = { x: 0.0, y: -TX_EYE_Y, z: -0.125, ry: 0.0, rx: 0.0 };    // mata sejajar titik merah Aimpoint

// =====================================================================
//  SS2-V1 + ACOG 4x32 - dari SS2.fbx, diringankan 251 rb -> 41 rb segitiga, tekstur di-bake
//  Memakai STANDAR KOKANG SS (tuas kokang di KANAN, ditarik tangan kanan): lihat SSL & ssVM. Satuan meter.
// =====================================================================
const ssRoot = new THREE.Group(); ssRoot.visible = false; vmScene.add(ssRoot);
const ss = new THREE.Group(); ssRoot.add(ss);
const SS_OFF = new THREE.Vector3(0, 0, -0.034);                       // menaruh grip di titik yang sama dengan AR-15
const SS_EYE_Y = 0.08736, SS_LENS_Z = 0.1905 + SS_OFF.z, SS_LENS_R = 0.0146;
const SS_MAG0 = new THREE.Vector3(0, -0.0754, 0.0374 + SS_OFF.z), SS_TRAVEL = 0.0962;
const ssMagG = new THREE.Group(); ssMagG.position.copy(SS_MAG0); ss.add(ssMagG);
const ssBoltG = new THREE.Group(); ss.add(ssBoltG);                   // bolt carrier + tuas kokang kanan
{
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = SSMODEL.n, S = SSMODEL.S, Pq = dec(SSMODEL.P, Int16Array), Nq = dec(SSMODEL.N, Int8Array), Uq = dec(SSMODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aU = new THREE.BufferAttribute(uv, 2);
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = SSTEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mSS = PH_({ map: tex("ssbase", true), specularMap: tex("ssspec", false), specular: 0x6a675f, shininess: 34 });
  const add = (key, parent) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", aP); g.setAttribute("normal", aN); g.setAttribute("uv", aU);
    g.setIndex(new THREE.BufferAttribute(dec(SSMODEL[key], Uint16Array), 1));
    const m = new THREE.Mesh(g, mSS); m.position.copy(SS_OFF); if (parent !== ss) m.position.sub(parent.position); m.frustumCulled = false; parent.add(m);
  };
  add("IB", ss); add("IM", ssMagG); add("IT", ssBoltG);
}
// ----- lensa ACOG: dunia dirender ulang dengan pembesaran WEAPONS.scope ke ssScopeRT -----
const ssScopeRT = (function () {
  const N = MOBILE ? 512 : 768, o = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, encoding: THREE.sRGBEncoding };
  if (THREE.WebGLMultisampleRenderTarget && renderer.capabilities.isWebGL2) return new THREE.WebGLMultisampleRenderTarget(N, N, o);
  const r = new THREE.WebGLRenderTarget(N, N, o); if ("samples" in r) r.samples = 4; return r;
})();
const ssScopeCam = new THREE.PerspectiveCamera(8, 1, 0.05, 400);
const ssLens = new THREE.Mesh(new THREE.CircleGeometry(SS_LENS_R, 48), new THREE.MeshBasicMaterial({ map: ssScopeRT.texture, fog: false, toneMapped: false }));
ssLens.position.set(0, SS_EYE_Y, SS_LENS_Z); ss.add(ssLens);
const ssReticle = (function () {      // chevron merah + garis & skala hitam 4/6/8, pinggir gelap seperti referensi
  const t = ctex(1024, 1024, (x) => {
    const c = 512, R = 448, k = R / 385;
    x.clearRect(0, 0, 1024, 1024); x.translate(c, c);
    const ln = (a, b, d, e, w) => { x.lineWidth = w; x.beginPath(); x.moveTo(a * k, b * k); x.lineTo(d * k, e * k); x.stroke(); };
    x.strokeStyle = x.fillStyle = "#050505";
    for (const s of [-1, 1]) {
      ln(65 * s, 0, 400 * s, 0, 5); ln(65 * s, -20, 65 * s, 20, 5); ln(196 * s, -24, 196 * s, 24, 5);
      for (const u of [97, 130, 163]) ln(u * s, -11, u * s, 11, 4);
    }
    ln(0, 46, 0, 400, 5);
    for (const [v, h] of [[53, 10], [85, 18], [115, 12], [152, 18], [195, 12], [240, 18]]) ln(-h, v, h, v, 4.5);
    x.font = "bold 36px Segoe UI, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
    for (const [s, v] of [["4", 85], ["6", 152], ["8", 240]]) x.fillText(s, 37 * k, v * k);
    x.strokeStyle = x.fillStyle = "#ff1526"; x.shadowColor = "rgba(255,20,30,0.8)"; x.shadowBlur = 8; x.lineWidth = 10; x.lineJoin = "miter";
    x.beginPath(); x.moveTo(-27 * k, 38 * k); x.lineTo(0, 2); x.lineTo(27 * k, 38 * k); x.stroke();
    x.beginPath(); x.arc(0, 36 * k, 7, 0, 6.3); x.fill();
    x.shadowBlur = 0;
    const g = x.createRadialGradient(0, 0, R * 0.95, 0, 0, R * 1.03); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,1)");
    x.fillStyle = g; x.fillRect(-c, -c, 1024, 1024);
  });
  const m = new THREE.Mesh(new THREE.CircleGeometry(SS_LENS_R, 48), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
  m.position.set(0, SS_EYE_Y, SS_LENS_Z + 0.0004); m.renderOrder = 5; ss.add(m); return m;
})();
const ssGlass = new THREE.Mesh(new THREE.CircleGeometry(SS_LENS_R, 48), new THREE.MeshBasicMaterial({ color: 0x060d0d, transparent: true, depthWrite: false, fog: false }));   // kaca gelap saat tidak membidik
ssGlass.position.set(0, SS_EYE_Y, SS_LENS_Z + 0.0002); ss.add(ssGlass);
const SS_BASE = { x: 0.12, y: -0.130, z: -0.47, ry: 0.07, rx: 0.03 };
const SS_ADS = { x: 0, y: -SS_EYE_Y, z: -0.056 - SS_LENS_Z, ry: 0, rx: 0 };   // mata 5,6 cm di belakang lensa
function renderScope() {
  const W = WEAPONS[curW], on = W.scope && adsT > 0.25;
  ssLens.material.color.setScalar(on ? clampV((adsT - 0.25) * 1.6, 0, 1) : 0.0);
  if (!on) return;
  const f = SS_LENS_R / 0.056 / Math.tan(vmCam.fov * Math.PI / 360) * Math.tan(FOV_V * Math.PI / 360);   // sudut lensa pada pandangan 1x
  ssScopeCam.fov = 2 * Math.atan(f / W.scope) * 180 / Math.PI; ssScopeCam.updateProjectionMatrix();
  ssScopeCam.position.copy(cam.position); ssScopeCam.rotation.copy(cam.rotation);
  renderer.setRenderTarget(ssScopeRT); renderer.render(scene, ssScopeCam); renderer.setRenderTarget(null);
}

// ----- tangan kanan: menggenggam grip, pindah ke tuas kokang di tahap 3 -----
const ssRH = new THREE.Group(); ssRH.rotation.order = "ZYX"; ss.add(ssRH);
const SS_RH0 = new THREE.Vector3(0.008, -0.099, 0.145);               // pusat kepalan saat di grip
const ssRfa = new THREE.Group(); ssRfa.rotation.order = "YXZ"; ssRoot.add(ssRfa);
{
  const h = arRH.clone(true), fa = h.children[h.children.length - 1]; h.remove(fa);
  h.position.set(0, 0.006, 0).sub(SS_RH0); ssRH.add(h);
  while (fa.children.length) ssRfa.add(fa.children[0]);
}
// ----- tangan kiri: A = menopang handguard dari bawah, B = menggenggam magazen dari kiri -----
const ssLA = lhand.clone(true), ssLB = new THREE.Group(), ssLfa = lfa.clone(true); ssRoot.add(ssLA, ssLB, ssLfa);
rb(0.015, 0.072, 0.066, 0.006, mGlove, ssLB, -0.0195, 0, 0.002);                    // telapak di sisi kiri magazen
[0.027, 0.009, -0.009, -0.027].forEach(y => {                                       // 4 jari lewat depan ke sisi kanan
  rb(0.046, 0.0165, 0.016, 0.005, mGlove, ssLB, -0.002, y, -0.043);
  rb(0.014, 0.0155, 0.030, 0.005, mGloveHi, ssLB, 0.0185, y, -0.030);
});
rb(0.026, 0.032, 0.030, 0.008, mGlove, ssLB, -0.018, 0.022, 0.038);                 // pangkal jempol
rb(0.042, 0.016, 0.016, 0.005, mGlove, ssLB, 0.002, 0.032, 0.044);                  // jempol di belakang
rb(0.042, 0.048, 0.040, 0.008, mGlove, ssLB, -0.032, -0.012, 0.030);                // pergelangan
const ssFlash = arFlash.clone(true); ssFlash.position.set(0, 0, -0.530); ss.add(ssFlash);

const SS_REST = new THREE.Vector3(0.001, -0.037, -0.165);              // telapak di bawah handguard
const SS_HANDLE = new THREE.Vector3(0.062, 0.030, -0.0241);            // kepalan di tuas kokang (sisi kanan, di bawah dudukan ACOG)
const SS_LELBOW = new THREE.Vector3(-0.30, -0.46, 0.02), SS_RELBOW = new THREE.Vector3(0.27, -0.46, 0.10), SS_RELBOW2 = new THREE.Vector3(0.46, -0.34, -0.22), _ssElb = new THREE.Vector3();   // siku, relatif kamera (2 = saat mengokang: lewat di balik popor)
// =====================================================================
//  STANDAR KOKANG SS - dipakai SEMUA senapan keluarga Pindad SS2 / SS3 (SS2-V1, SS3, dan model berikutnya)
//  Meniru foto "SS2 Step Kokang": senapan diangkat miring (sisi kiri terlihat) ->
//  tahap 1 (0-30) tangan kiri mencabut magazen lama -> tahap 2 (30-48) magazen baru masuk & ditepuk ->
//  tahap 3 (50-82) tangan kiri menopang depan, tangan KANAN lepas dari grip, menarik tuas kokang kanan, lepas -> grip.
//  Waktu dalam tick 0..SSL.T; lama sebenarnya = WEAPONS.reloadT (animasi & suara ikut menyesuaikan).
//  Senapan SS baru: 1) tambah id di isSSType  2) buat rig dengan ssRigStd({...})  3) daftarkan di SS_RIGS & VM_ROOT.
//  Rincian: asset 3D/Bahan/STANDAR KOKANG SS.md
// =====================================================================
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
const _sa = new THREE.Vector3(), _sb = new THREE.Vector3();
// rig standar. Wajib: root, gun, mag, mag0, bolt (carrier + tuas kanan), travel, handle, rest, flash, reticle, ads, shot, brass.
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
// =====================================================================
//  STANDAR INSPECTION - dipakai keluarga AK (AKS) dan keluarga SS (SSL): tombol [I], stik PS5 = L3
//  Meniru video "AK Family inspection": sisi kiri -> dibalik (magazen ke atas, sisi kanan) -> laras ke atas,
//  tangan kiri mencabut magazen & melihat peluru -> jempol kiri menarik tuas kanan, isi receiver dilihat -> magazen dipasang -> siap.
//  Waktu dalam tick 0..INSP.T (60 tick = 1 detik). Tembak / bidik / reload / ganti senjata langsung membatalkan.
//  Letak = titik poros senapan (INSP.pivot) dalam ruang kamera (meter), sudut dalam derajat.
//  Rincian: asset 3D/Bahan/STANDAR INSPECTION.md
// =====================================================================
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
//  sisi kiri, magazen dicabut & peluru dilihat -> magazen diketuk 2x -> dipasang & ditepuk -> tangan kiri menahan magazen,
//  tangan KANAN menarik charging handle sebagian -> peluru di kamar dilihat dari lubang selongsong -> dilepas -> siap.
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
const HAND_NOL = new THREE.Vector3(), INSP_Y = new THREE.Vector3(0, 1, 0);
function inspElbow(base, kiri) {         // siku ikut pose inspection (ruang kamera)
  if (inspK <= 0) return base;
  const t = inspT, w = kf(t, INSP.w) * inspK;
  if (!kiri) return _inE.copy(base).lerp(INSP_RELB, w);
  return _inE2.copy(base).lerp(INSP_LELB, w).lerp(INSP_LELB2, kf(t, INSP.side) * inspK);
}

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

// =====================================================================
//  STANDAR KOKANG AK (lama) - sekarang hanya SVD; AK-47, TRAX47, AK-12, AS VAL memakai KOKANG AK TAKTIS (lihat AKD di bawah)
//  Meniru video referensi: angkat miring (sisi kiri terlihat) -> cabut magazen -> pasang magazen ->
//  tangan KIRI lewat atas, jempol mengait tuas kanan -> tarik sambil senapan turun -> muncul dari kiri bawah -> siap.
//  Waktu dalam tick 0..AKS.T; lama sebenarnya = WEAPONS.reloadT (animasi & suara ikut menyesuaikan).
//  Senapan AK baru: 1) tambah id di isAKType  2) buat rig dengan akRigStd({...})  3) daftarkan di AK_RIGS & VM_ROOT.
// =====================================================================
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
//  KOKANG AK TAKTIS - AK-47 Vintage, TRAX47, AK-12, AS VAL (SVD tetap memakai AKS di atas)
//  Meniru video "Delta Force - Hawk Ops, AK-12": senapan diputar (magazen ke kiri) -> tangan kiri menyapu magazen lama sampai terlempar ->
//  magazen baru dikungkit masuk & ditekan -> tangan kiri kembali ke handguard, senapan diputar balik -> tangan KANAN lepas dari grip,
//  menarik tuas kokang dari atas, lepas -> grip -> siap.
//  Tick 0..AKD.T = waktu asli video (60 tick = 1 detik); lama sebenarnya = WEAPONS.reloadT (animasi & suara ikut menyesuaikan).
//  Dipakai rig yang bertanda taktis: true. Rincian: asset 3D/Bahan/STANDAR KOKANG AK.md
// =====================================================================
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

// =====================================================================
//  SIG MCX SPEAR-LT + ACOG 4x32 - dari MCX_Spear_LT.fbx, diringankan 295 rb -> 43 rb segitiga, tekstur di-bake
//  Memakai STANDAR KOKANG AR (lihat ARL & arVM); lensa ACOG sama dengan SS2. Satuan meter.
// =====================================================================
const mcRoot = new THREE.Group(); mcRoot.visible = false; vmScene.add(mcRoot);
const mc = new THREE.Group(); mcRoot.add(mc);
const MC_OFF = new THREE.Vector3(0, 0, -0.010);                       // menaruh grip di titik yang sama dengan AR-15
const MC_EYE_Y = 0.08075, MC_LENS_Z = 0.1506 + MC_OFF.z, MC_LENS_K = 0.0137 / SS_LENS_R;
const MC_MAG0 = new THREE.Vector3(0, -0.087, 0.0232 + MC_OFF.z);
const mcMagG = new THREE.Group(); mcMagG.position.copy(MC_MAG0); mc.add(mcMagG);
const mcBoltG = new THREE.Group(), mcChG = new THREE.Group(); mc.add(mcBoltG, mcChG);       // bolt carrier, charging handle
const mcCoverG = new THREE.Group(); mcCoverG.position.set(0.0169, -0.0081, -0.0086 + MC_OFF.z); mc.add(mcCoverG);   // engsel penutup jendela
{
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = MCMODEL.n, S = MCMODEL.S, Pq = dec(MCMODEL.P, Int16Array), Nq = dec(MCMODEL.N, Int8Array), Uq = dec(MCMODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aU = new THREE.BufferAttribute(uv, 2);
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = MCTEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mMC = PH_({ map: tex("mcbase", true), specularMap: tex("mcspec", false), specular: 0x6a675f, shininess: 34 });
  const add = (key, parent) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", aP); g.setAttribute("normal", aN); g.setAttribute("uv", aU);
    g.setIndex(new THREE.BufferAttribute(dec(MCMODEL[key], Uint16Array), 1));
    const m = new THREE.Mesh(g, mMC); m.position.copy(MC_OFF).sub(parent.position); m.frustumCulled = false; parent.add(m);
  };
  add("IB", mc); add("IM", mcMagG); add("IT", mcBoltG); add("IC", mcChG); add("ID", mcCoverG);
}
// lensa, reticle & kaca gelap: salinan milik SS2 (material & gambar pembesaran yang sama)
const [mcLens, mcReticle, mcGlass] = [ssLens, ssReticle, ssGlass].map((s, i) => {
  const m = s.clone(); m.position.set(0, MC_EYE_Y, MC_LENS_Z + [0, 0.0004, 0.0002][i]); m.scale.setScalar(MC_LENS_K); mc.add(m); return m;
});
const mcFlash = arFlash.clone(true); mcFlash.position.set(0, 0, -0.478); mc.add(mcFlash);
const MC_ADS = { x: 0, y: -MC_EYE_Y, z: -0.056 * MC_LENS_K - MC_LENS_Z, ry: 0, rx: 0 };   // ukuran lensa di layar sama dengan SS2

// =====================================================================
//  KOMODO G7 (7.62x51) + EOTech - dari Komodo_G7.fbx, diringankan 213 rb -> 36 rb segitiga, tekstur di-bake
//  Memakai STANDAR KOKANG AR (lihat ARL & arVM), reticle holosight sama dengan HK416, suara tembakan sama dengan MCX Spear-LT.
// =====================================================================
const kmRoot = new THREE.Group(); kmRoot.visible = false; vmScene.add(kmRoot);
const km = new THREE.Group(); kmRoot.add(km);
const KM_OFF = new THREE.Vector3(0, 0, -0.038);                       // menaruh grip di titik yang sama dengan AR-15
const KM_EYE_Y = 0.0785, KM_WIN_Z = 0.0464 + KM_OFF.z;                // pusat jendela sight, kaca depan
const KM_MAG0 = new THREE.Vector3(0, -0.0794, 0.0571 + KM_OFF.z);
const kmMagG = new THREE.Group(); kmMagG.position.copy(KM_MAG0); km.add(kmMagG);
const kmBoltG = new THREE.Group(), kmChG = new THREE.Group(); km.add(kmBoltG, kmChG);       // bolt carrier, charging handle
const kmCoverG = new THREE.Group(); kmCoverG.position.set(0.0218, -0.0059, 0.0227 + KM_OFF.z); km.add(kmCoverG);   // engsel penutup jendela
const kmCoverIn = new THREE.Group(); kmCoverIn.rotation.z = Math.PI; kmCoverG.add(kmCoverIn);                             // model dibuat dalam posisi terbuka, awal permainan tertutup
{
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = KMMODEL.n, S = KMMODEL.S, Pq = dec(KMMODEL.P, Int16Array), Nq = dec(KMMODEL.N, Int8Array), Uq = dec(KMMODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aU = new THREE.BufferAttribute(uv, 2);
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = KMTEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mKM = PH_({ map: tex("kmbase", true), specularMap: tex("kmspec", false), specular: 0x6a675f, shininess: 32 });
  const add = (key, parent, at) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", aP); g.setAttribute("normal", aN); g.setAttribute("uv", aU);
    g.setIndex(new THREE.BufferAttribute(dec(KMMODEL[key], Uint16Array), 1));
    const m = new THREE.Mesh(g, mKM); m.position.copy(KM_OFF).sub(at || parent.position); m.frustumCulled = false; parent.add(m);
  };
  add("IB", km); add("IM", kmMagG); add("IT", kmBoltG); add("IC", kmChG); add("ID", kmCoverIn, kmCoverG.position);
}
const kmReticle = arReticle.clone(); kmReticle.position.set(0, KM_EYE_Y, KM_WIN_Z + 0.003); kmReticle.scale.setScalar(0.78); km.add(kmReticle);
{
  const g = new THREE.Mesh(new THREE.PlaneGeometry(0.0290, 0.0214), new THREE.MeshBasicMaterial({ color: 0x4f8a86, transparent: true, opacity: 0.10, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  g.position.set(0, KM_EYE_Y, KM_WIN_Z); km.add(g);
}
const kmFlash = arFlash.clone(true); kmFlash.position.set(0, 0, -0.535); km.add(kmFlash);
const KM_ADS = { x: 0, y: -KM_EYE_Y, z: -0.119 - KM_WIN_Z, ry: 0, rx: 0 };   // mata 12 cm di belakang jendela, sama dengan HK416
const KM_RIG = arRigStd({ root: kmRoot, gun: km, mag: kmMagG, mag0: KM_MAG0, ch: kmChG, bolt: kmBoltG, travel: 0.0903, cover: kmCoverG, coverOpen: -Math.PI, flash: kmFlash, reticle: kmReticle, ads: KM_ADS, shot: "mcshot",
  rest: new THREE.Vector3(0, -0.072, -0.201), chHand: new THREE.Vector3(-0.004, 0.025, 0.172), magHold: 0.070, brass: [0.030, 0.004, 0.028], rh: new THREE.Vector3(0, 0.006, 0.006) });

// =====================================================================
//  SIG SAUER M7 (6.8x51) + LPVO + red dot + peredam - dari Sig_Sauer_M7.fbx, diringankan 306 rb -> 40 rb segitiga, tekstur di-bake
//  Memakai STANDAR KOKANG AR (lihat ARL & arVM), suara tembakan sama dengan MCX Spear-LT, reticle meniru foto referensi.
// =====================================================================
const m7Root = new THREE.Group(); m7Root.visible = false; vmScene.add(m7Root);
const m7 = new THREE.Group(); m7Root.add(m7);
const M7_OFF = new THREE.Vector3(0, 0, -0.025);                       // menaruh grip di titik yang sama dengan AR-15
const M7_EYE_Y = 0.0847, M7_LENS_Z = 0.1981 + M7_OFF.z, M7_LENS_K = 0.0175 / SS_LENS_R;
const M7_MAG0 = new THREE.Vector3(0, -0.0817, 0.0395 + M7_OFF.z);
const m7MagG = new THREE.Group(); m7MagG.position.copy(M7_MAG0); m7.add(m7MagG);
const m7BoltG = new THREE.Group(), m7ChG = new THREE.Group(); m7.add(m7BoltG, m7ChG);       // bolt carrier, charging handle
const m7CoverG = new THREE.Group(); m7CoverG.position.set(0.0219, -0.0059, 0.0049 + M7_OFF.z); m7.add(m7CoverG);   // engsel penutup jendela
const m7CoverIn = new THREE.Group(); m7CoverIn.rotation.z = Math.PI; m7CoverG.add(m7CoverIn);                    // model dibuat dalam posisi terbuka, awal permainan tertutup
{
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = M7MODEL.n, S = M7MODEL.S, Pq = dec(M7MODEL.P, Int16Array), Nq = dec(M7MODEL.N, Int8Array), Uq = dec(M7MODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aU = new THREE.BufferAttribute(uv, 2);
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = M7TEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mM7 = PH_({ map: tex("m7base", true), specularMap: tex("m7spec", false), specular: 0x6a675f, shininess: 32 });
  const add = (key, parent, at) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", aP); g.setAttribute("normal", aN); g.setAttribute("uv", aU);
    g.setIndex(new THREE.BufferAttribute(dec(M7MODEL[key], Uint16Array), 1));
    const m = new THREE.Mesh(g, mM7); m.position.copy(M7_OFF).sub(at || parent.position); m.frustumCulled = false; parent.add(m);
  };
  add("IB", m7); add("IM", m7MagG); add("IT", m7BoltG); add("IC", m7ChG); add("ID", m7CoverIn, m7CoverG.position);
}
const [m7Lens, m7Reticle, m7Glass] = [ssLens, ssReticle, ssGlass].map((s, i) => {
  const m = s.clone(); if (i) m.material = s.material.clone(); m.position.set(0, M7_EYE_Y, M7_LENS_Z + [0, 0.0004, 0.0002][i]); m.scale.setScalar(M7_LENS_K); m7.add(m); return m;
});
m7Reticle.material.map = ctex(1024, 1024, (x) => {      // tapal kuda merah + titik, garis skala hitam, seperti foto referensi
  const c = 512, R = 448;
  x.clearRect(0, 0, 1024, 1024); x.translate(c, c);
  const ln = (a, b, d, e, w) => { x.lineWidth = w; x.beginPath(); x.moveTo(a * R, b * R); x.lineTo(d * R, e * R); x.stroke(); };
  x.strokeStyle = "#050505";
  for (const s of [-1, 1]) { ln(0.325 * s, 0, 0.79 * s, 0, 4); for (const [u, h] of [[0.325, 0.055], [0.475, 0.035], [0.63, 0.053], [0.79, 0.045]]) ln(u * s, -h, u * s, h, 5); }
  ln(0, 0.25, 0, 0.625, 5); ln(-0.045, 0.625, 0.045, 0.625, 5);
  x.strokeStyle = x.fillStyle = "#ff3426"; x.shadowColor = "rgba(255,40,30,0.7)"; x.shadowBlur = 6;
  x.lineWidth = 0.038 * R; x.beginPath(); x.arc(0, 0, 0.2 * R, Math.PI * 0.75, Math.PI * 2.25); x.stroke();
  x.beginPath(); x.arc(0, 0, 0.02 * R, 0, 6.3); x.fill();
  x.fillRect(-0.06 * R, 0.225 * R, 0.12 * R, 0.022 * R);
  x.font = "bold 19px Segoe UI, sans-serif"; x.textBaseline = "middle"; x.textAlign = "center"; x.fillText("6.8", 0, 0.185 * R);
  for (const [v, n] of [[0.345, "4"], [0.46, "6"]]) { ln(-0.125, v, -0.02, v, 5); ln(0.02, v, 0.125, v, 5); x.textAlign = "left"; x.fillText(n, 0.145 * R, v * R); }
  x.shadowBlur = 0;
  const g = x.createRadialGradient(0, 0, R * 0.95, 0, 0, R * 1.03); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,1)");
  x.fillStyle = g; x.fillRect(-c, -c, 1024, 1024);
});
{ // kaca red dot di atas teropong: pantulan hijau-merah + titik merah
  const t = ctex(256, 256, (x) => {
    x.clearRect(0, 0, 256, 256);
    const g = x.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, "rgba(20,95,85,0.50)"); g.addColorStop(0.5, "rgba(120,50,45,0.34)"); g.addColorStop(1, "rgba(215,20,20,0.55)");
    x.fillStyle = g; x.fillRect(0, 0, 256, 256);
    x.globalCompositeOperation = "destination-out"; x.fillStyle = "rgba(0,0,0,0.62)"; x.beginPath(); x.moveTo(14, 246); x.lineTo(14, 120); x.quadraticCurveTo(24, 58, 128, 54); x.quadraticCurveTo(232, 58, 242, 120); x.lineTo(242, 246); x.fill();
    x.globalCompositeOperation = "source-over"; const r = x.createRadialGradient(128, 212, 2, 128, 212, 52); r.addColorStop(0, "rgba(255,40,30,0.75)"); r.addColorStop(1, "rgba(255,40,30,0)"); x.fillStyle = r; x.fillRect(60, 150, 136, 106);
    x.fillStyle = "#ffd8d0"; x.beginPath(); x.ellipse(128, 212, 7, 5, 0, 0, 6.3); x.fill();
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.0222, 0.0216), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  m.position.set(0, 0.1240, 0.0405 + M7_OFF.z); m7.add(m);
}
const m7Flash = arFlash.clone(true); m7Flash.children.forEach(s => { s.material = s.material.clone(); }); m7Flash.position.set(0, 0, -0.487); m7.add(m7Flash);
const M7_ADS = { x: 0, y: -M7_EYE_Y, z: -0.056 * M7_LENS_K - M7_LENS_Z, ry: 0, rx: 0 };   // ukuran lensa di layar sama dengan SS2
const M7_RIG = arRigStd({ root: m7Root, gun: m7, mag: m7MagG, mag0: M7_MAG0, ch: m7ChG, bolt: m7BoltG, travel: 0.0901, cover: m7CoverG, coverOpen: -Math.PI, flash: m7Flash, flashS: 0.10, flashL: 1.0, reticle: m7Reticle, glass: m7Glass, ads: M7_ADS, shot: "m7shot",
  hold: "Handguard_Firm", under: new THREE.Vector3(0.001, -0.036, -0.165), rest: new THREE.Vector3(0.001, -0.036, -0.165), chHand: new THREE.Vector3(-0.004, 0.040, 0.184), magHold: 0.075, brass: [0.030, 0.004, 0.0225], rh: new THREE.Vector3(0, 0.006, 0.006) });
// ----- daftar rig keluarga AR -----
const AR15_EYE_Y = 0.0764, AR15_LENS_Z = 0.1750 + AR15_OFF.z, AR15_LENS_K = 0.0164 / SS_LENS_R;      // sumbu teropong & lensa okuler
const [arLens, ar15Reticle, arGlass] = [ssLens, ssReticle, ssGlass].map((s, i) => {
  const m = s.clone(); if (i) m.material = s.material.clone(); m.position.set(0, AR15_EYE_Y, AR15_LENS_Z + [0, 0.0004, 0.0002][i]); m.scale.setScalar(AR15_LENS_K); ar.add(m); return m;
});
ar15Reticle.material.map = ctex(1024, 1024, (x) => {      // tapal kuda merah + titik, tiang tebal kiri/kanan/bawah & skala tipis, seperti foto referensi
  const c = 512, R = 448;
  x.clearRect(0, 0, 1024, 1024); x.translate(c, c);
  const ln = (a, b, d, e, w) => { x.lineWidth = w; x.beginPath(); x.moveTo(a * R, b * R); x.lineTo(d * R, e * R); x.stroke(); };
  x.strokeStyle = "#050505";
  for (const s of [-1, 1]) { ln(0.62 * s, 0, 1.02 * s, 0, 15); ln(0.21 * s, 0, 0.62 * s, 0, 4); for (const u of [0.28, 0.365, 0.45, 0.535]) ln(u * s, -0.045, u * s, 0.045, 5); }
  ln(0, 0.62, 0, 1.02, 15); ln(0, 0.18, 0, 0.62, 4);
  for (const [v, h] of [[0.28, 0.125], [0.365, 0.07], [0.475, 0.04]]) ln(-h, v, h, v, 5);
  x.strokeStyle = x.fillStyle = "#ff3426"; x.shadowColor = "rgba(255,40,30,0.7)"; x.shadowBlur = 6;
  x.lineWidth = 0.032 * R; x.beginPath(); x.arc(0, 0, 0.15 * R, Math.PI * 0.75, Math.PI * 2.25); x.stroke();
  x.beginPath(); x.arc(0, 0, 0.02 * R, 0, 6.3); x.fill();
  x.shadowBlur = 0;
  const g = x.createRadialGradient(0, 0, R * 0.95, 0, 0, R * 1.03); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,1)");
  x.fillStyle = g; x.fillRect(-c, -c, 1024, 1024);
});
const AR_ADS = { x: 0, y: -AR15_EYE_Y, z: -0.056 * AR15_LENS_K - AR15_LENS_Z, ry: 0, rx: 0 };   // ukuran lensa di layar sama dengan SS2
const AR_RIG = arRigStd({ root: arRoot, gun: ar, mag: arMagG, mag0: AR15_MAG0, ch: arChG, bolt: arBoltG, travel: 0.0901, cover: arCoverG, coverOpen: -Math.PI, lh: arlh, lfa: arlfa, flash: arFlash, flashA: arFlashA, reticle: ar15Reticle, glass: arGlass, ads: AR_ADS, shot: "ar15shot",
  hold: "Handguard_Firm", under: new THREE.Vector3(0.001, -0.036, -0.185), rest: new THREE.Vector3(0.001, -0.036, -0.185), chHand: new THREE.Vector3(-0.004, 0.034, 0.166), magHold: 0.075, brass: [0.030, 0.004, 0.0180], rh: new THREE.Vector3(0, 0.006, 0.006), flashS: 0.09, flashL: 1.0 });
const HK_RIG = arRigStd({ root: hkRoot, gun: hk, mag: hkMagG, ch: hkChG, bolt: hkBoltG, flip: hkFlipG, flash: hkFlash, reticle: hkReticle, ads: HK_ADS, shot: "hkshot",
  rest: new THREE.Vector3(0, -0.084, -0.168), chHand: new THREE.Vector3(-0.004, 0.034, 0.172), magHold: 0.095, brass: [0.022, 0.004, 0.010], rh: new THREE.Vector3(0, 0.003, -0.006) });
const MC_RIG = arRigStd({ root: mcRoot, gun: mc, mag: mcMagG, mag0: MC_MAG0, ch: mcChG, bolt: mcBoltG, travel: 0.0855, cover: mcCoverG, coverOpen: -2.7, flash: mcFlash, reticle: mcReticle, glass: mcGlass, ads: MC_ADS, shot: "mcshot",
  hold: "Handguard_Firm", under: new THREE.Vector3(0.001, -0.035, -0.190), rest: new THREE.Vector3(0.001, -0.035, -0.190), chHand: new THREE.Vector3(-0.004, 0.030, 0.150), magHold: 0.075, brass: [0.030, 0.004, 0.018], rh: new THREE.Vector3(0, 0.010, 0.006) });
const AR_RIGS = { ar15: AR_RIG, hk416: HK_RIG, mcx: MC_RIG, komodo: KM_RIG, m7: M7_RIG };

// =====================================================================
//  TANGAN TAKTIS - dari Tangan_Taktis.fbx (kerangka penuh: lengan bawah, pergelangan, 5 jari x 3 sendi)
//  Dipakai SEMUA senjata. Tiap frame senjata memberi sasaran: handTo(tangan, pose, letak, putaran, bobot),
//  lalu handEnd(...) menggerakkan kerangkanya. Pose baru: tambah di HAND_POSE.
//  Perhitungan dalam ruang tangan kiri; tangan kanan memakai model yang sama, dicerminkan terhadap sumbu X.
//  TANGAN_BARU = false mengembalikan tangan kotak yang lama.
// =====================================================================
const TANGAN_BARU = true;
const HAND_CFG = {"fingers":{"Index":[[0.033,0.09,0.0],[0.045,0.027,0.0185],4],"Middle":[[0.0115,0.0945,0.002],[0.0495,0.031,0.0195],0],"Ring":[[-0.01,0.0905,0.001],[0.0455,0.029,0.019],-4],"Pinky":[[-0.03,0.082,-0.003],[0.035,0.0215,0.017],-10]},"thumb":[[0.021,0.019,-0.009],[0.044,0.0345,0.0235]],"rest":{"Index":[16,28,18],"Middle":[18,30,18],"Ring":[20,30,18],"Pinky":[22,30,18],"Thumb":[[0.66,0.68,-0.36],[0.62,-0.25,0.72],14,14]}};
const HAND_POSE = {      // [arah tangan 3x3, letak terhadap jangkar, sudut jari] dihitung dengan menutup jari sampai menyentuh benda
  Vertical_Grip: {"R":[[0.0,-0.37461,-0.92718],[0.9703,0.22431,-0.09063],[0.24192,-0.89964,0.36348]],"p":[-0.00651,-0.02432,0.07323],"f":{"Index":[55.5,68.8,47.0,1],"Middle":[61.0,75.2,51.1,0],"Ring":[60.5,74.0,50.8,-1.5],"Pinky":[55.0,67.7,46.6,-4],"Thumb":[[0.58,0.3,-0.76],[0.35,-1,-0.1],38.0,6.0]}},
  Pistol_Grip: {"R":[[0.0,-0.34202,-0.93969],[0.99452,0.09822,-0.03575],[0.10453,-0.93454,0.34015]],"p":[-0.00886,-0.04821,0.0703],"f":{"Index":[34,34,22,2],"Middle":[61.5,75.7,51.1,0],"Ring":[59.5,73.4,49.6,-1.5],"Pinky":[52.0,64.2,43.6,-4],"Thumb":[[0.58,0.3,-0.76],[0.35,-1,-0.1],17.0,70.0]}},
  Pistol_Grip_2H: {"R":[[0.0,-0.34202,-0.93969],[0.99939,0.03279,-0.01194],[0.0349,-0.93912,0.34181]],"p":[-0.00886,-0.05141,0.07199],"f":{"Index":[34,34,22,2],"Middle":[61.5,75.7,50.8,0],"Ring":[59.0,72.9,48.9,-1.5],"Pinky":[50.0,61.9,42.9,-4],"Thumb":[[0.34,0.55,-0.76],[0.45,-0.8,-0.35],30,22]}},
  Fist_Handle: {"R":[[0.0,-0.34202,-0.93969],[0.99452,0.09822,-0.03575],[0.10453,-0.93454,0.34015]],"p":[-0.00886,-0.04821,0.0703],"f":{"Index":[62.5,76.3,51.5,1],"Middle":[65.5,80.3,54.1,0],"Ring":[64.0,78.0,53.0,-1.5],"Pinky":[56.5,70.0,47.0,-4],"Thumb":[[0.58,0.3,-0.76],[0.35,-1,-0.1],52.0,14.0]}},
  Handguard: {"R":[[-0.59376,0.78801,-0.16276],[0.26436,0.0,-0.96442],[-0.75998,-0.61566,-0.20832]],"p":[-0.05593,-0.01044,0.03749],"f":{"Index":[20,66,44,5],"Middle":[25.0,80,45],"Ring":[50.5,63.1,42.5],"Pinky":[52.0,64.8,44.8],"Thumb":[[0.8,0.55,-0.1],[0.3,-0.35,0.85],35.0,1.0]}},
  Handguard_Firm: {"R":[[-0.58615,0.76604,-0.26382],[0.41043,0.0,-0.91189],[-0.69855,-0.64279,-0.31441]],"p":[-0.06511,-0.01787,0.03395],"f":{"Index":[-2.5,67.5,50],"Middle":[43,60.1,42],"Ring":[47.5,64.7,44.6],"Pinky":[48,65.2,46.1],"Thumb":[[0.439,0.628,-0.643],[0.75,-0.35,0.55],0,0]}},
  Magazine: {"R":[[0.0,-0.06976,-0.99756],[0.99452,0.10427,-0.00729],[0.10453,-0.9921,0.06937]],"p":[-0.02505,-0.00596,0.0627],"f":{"Index":[41.0,85.5,50],"Middle":[59.0,89.0,50],"Ring":[54.5,86.7,50],"Pinky":[33.5,72.3,49.2],"Thumb":[[0.62,0.6,-0.5],[0.6,-0.3,0.7],0.0,0.0]}},
  Charging_Handle: {"R":[[0.75472,0.62259,-0.20683],[0.16868,0.1205,0.97828],[0.63399,-0.77322,-0.01408]],"p":[-0.10871,0.03436,0.05688],"f":{"Index":[46,62,34,2],"Middle":[50,66,36,0],"Ring":[62,80,45,-2],"Pinky":[68,84,45,-5],"Thumb":[[0.5,0.78,-0.45],[0.78,-0.1,0.5],18,22]}},
  AK_Hook: {"R":[[0.0,0.13917,-0.99027],[0.99027,0.13782,0.01937],[0.13917,-0.98063,-0.13782]],"p":[-0.08845,-0.02138,0.02263],"f":{"Index":[58,78,45,1],"Middle":[62,82,48,0],"Ring":[66,84,48,-1.5],"Pinky":[70,84,48,-4],"Thumb":[[0.42,0.34,-0.86],[0.85,-0.2,0.35],22,48]}},
  Pistol_Support: {"R":[[0.0,0.0,-1.0],[0.97815,0.20791,0.0],[0.20791,-0.97815,0.0]],"p":[-0.035,-0.06581,0.04886],"f":{"Index":[42.0,54.5,38.4,1],"Middle":[49.0,60.8,42.1,0],"Ring":[47.0,59.1,41.0,-1.5],"Pinky":[41.0,51.6,35.4,-4],"Thumb":[[0.3,0.94,-0.12],[0.8,-0.2,0.55],4,4]}},
  Mag_Thumb: {"R":[[0.0,-0.06976,-0.99756],[0.99452,0.10427,-0.00729],[0.10453,-0.9921,0.06937]],"p":[-0.02505,-0.00596,0.0627],"f":{"Index":[41.0,85.5,50],"Middle":[59.0,89.0,50],"Ring":[54.5,86.7,50],"Pinky":[33.5,72.3,49.2],"Thumb":[[0.8,-0.65,-0.1],[0.2,-0.3,0.9],0,0]}},      // magazen digenggam, jempol lepas mengait tuas (inspection)
  Palm_Open: {"R":[[1,0,0],[0,1,0],[0,0,1]],"p":[0,-0.072,0.021],"f":{"Index":[14,20,14,4],"Middle":[14,22,16,0],"Ring":[16,24,16,-4],"Pinky":[20,26,16,-9],"Thumb":[[0.80,0.58,-0.16],[0.45,-0.35,0.82],8,10]}},      // telapak terbuka menghadap ke atas, menopang senapan (inspection); jangkar = titik sentuh di telapak
  Mag_Swat: {"R":[[0.0,-0.06976,-0.99756],[0.99452,0.10427,-0.00729],[0.10453,-0.9921,0.06937]],"p":[0,0,0.06],"f":{"Index":[22,30,18,4],"Middle":[26,34,20,0],"Ring":[30,36,22,-4],"Pinky":[34,38,22,-9],"Thumb":[[0.93,0.32,-0.18],[0.3,-0.3,0.9],8,6]}},      // telapak terbuka menyapu magazen, jempol di tuas pelepas (kokang AK taktis)
  AK_Rack: {"R":[[0.5804,0.801,0.1466],[0.0,-0.18,0.9836],[0.8143,-0.571,-0.1045]],"p":[-0.103,0.0396,0.0182],"f":{"Index":[34,52,34,1],"Middle":[42,58,38,0],"Ring":[50,64,42,-2],"Pinky":[56,68,42,-5],"Thumb":[[0.55,0.80,-0.2],[0.75,-0.3,0.55],10,14]}},      // telapak menghadap bawah, telunjuk & jempol menjepit tuas kokang (kokang AK taktis)
  Reach: {"R":[[0.0,-0.06976,-0.99756],[0.99452,0.10427,-0.00729],[0.10453,-0.9921,0.06937]],"p":[0,0,0.06],"f":{"Index":[18,26,14,5],"Middle":[22,30,16,0],"Ring":[26,32,18,-4],"Pinky":[30,34,18,-9],"Thumb":[[0.66,0.68,-0.36],[0.62,-0.25,0.72],14,14]}},
};
const HAND_BONES = ["Forearm", "Hand"]; for (const n of ["Index", "Middle", "Ring", "Pinky", "Thumb"]) for (let i = 1; i < 4; i++) HAND_BONES.push(n + "_" + i);
const _hX = new THREE.Vector3(1, 0, 0), _hZ = new THREE.Vector3(0, 0, 1), _hDn = new THREE.Vector3(0, -1, 0);
const _hp = new THREE.Vector3(), _hq = new THREE.Quaternion(), _hq2 = new THREE.Quaternion(), _hm = new THREE.Matrix4(), _hm2 = new THREE.Matrix4(), _hMir = new THREE.Matrix4().makeScale(-1, 1, 1), _hOne = new THREE.Vector3(1, 1, 1);
const HAND_Q0 = new THREE.Quaternion();
function handThumbQ(d, n) {              // putaran pangkal jempol dari arah ruas & arah kuku
  const y = new THREE.Vector3(...d).normalize(), z = new THREE.Vector3(...n); z.addScaledVector(y, -z.dot(y)).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
}
function handAngles(f) {                 // derajat -> [4 jari x (3 tekuk + renggang), 2 tekuk jempol] radian + putaran jempol
  const a = [], r = Math.PI / 180;
  for (const n of ["Index", "Middle", "Ring", "Pinky"]) { const v = f[n]; a.push(v[0] * r, v[1] * r, v[2] * r, (v.length > 3 ? v[3] : HAND_CFG.fingers[n][2]) * r); }
  a.push(f.Thumb[2] * r, f.Thumb[3] * r); return { a, t: handThumbQ(f.Thumb[0], f.Thumb[1]) };
}
for (const k in HAND_POSE) {
  const P = HAND_POSE[k], R = P.R; Object.assign(P, handAngles(P.f)); P.v = new THREE.Vector3(...P.p);
  P.q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().set(R[0][0], R[0][1], R[0][2], 0, R[1][0], R[1][1], R[1][2], 0, R[2][0], R[2][1], R[2][2], 0, 0, 0, 0, 1));
}
inspTipCalc();
const HANDS = (function () {
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = HANDMODEL.n, S = HANDMODEL.S, Pq = dec(HANDMODEL.P, Int16Array), Nq = dec(HANDMODEL.N, Int8Array), Uq = dec(HANDMODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(dec(HANDMODEL.SI, Uint8Array), 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(dec(HANDMODEL.SW, Uint8Array), 4, true));
  g.setIndex(new THREE.BufferAttribute(dec(HANDMODEL.I, Uint16Array), 1));
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image(); im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = HANDTEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 8, renderer.capabilities.getMaxAnisotropy()); if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mat = PH_({ map: tex("color", true), normalMap: tex("hand_n", false), specularMap: tex("handspec", false), specular: 0x5a554c, shininess: 22 }); mat.skinning = true;
  return [1, -1].map((side) => {
    const m = new THREE.SkinnedMesh(g, mat), bones = {}, list = HAND_BONES.map((b) => { const o = new THREE.Bone(); o.name = b; bones[b] = o; return o; });
    m.add(bones.Forearm, bones.Hand);
    for (const f in HAND_CFG.fingers) { const c = HAND_CFG.fingers[f]; bones[f + "_1"].position.set(...c[0]); bones.Hand.add(bones[f + "_1"]); for (const i of [1, 2]) { bones[f + "_" + (i + 1)].position.set(0, c[1][i - 1], 0); bones[f + "_" + i].add(bones[f + "_" + (i + 1)]); } }
    { const c = HAND_CFG.thumb; bones.Thumb_1.position.set(...c[0]); bones.Hand.add(bones.Thumb_1); for (const i of [1, 2]) { bones["Thumb_" + (i + 1)].position.set(0, c[1][i - 1], 0); bones["Thumb_" + i].add(bones["Thumb_" + (i + 1)]); } }
    const H = { side, mesh: m, bones, pos: new THREE.Vector3(), q: new THREE.Quaternion(), a: new Array(18).fill(0), t: new THREE.Quaternion() };
    const r = handAngles(HAND_CFG.rest); H.a = r.a.slice(); H.t.copy(r.t); handCurl(H); m.updateMatrixWorld(true);
    m.bind(new THREE.Skeleton(list)); m.matrixAutoUpdate = false; m.frustumCulled = false; m.visible = TANGAN_BARU; vmScene.add(m); return H;
  });
})();
const HAND_L = HANDS[0], HAND_R = HANDS[1];
if (TANGAN_BARU) mGlove.visible = mGloveHi.visible = mSleeve.visible = false;
function handCurl(H) {
  const B = H.bones, a = H.a;
  ["Index", "Middle", "Ring", "Pinky"].forEach((n, i) => {
    B[n + "_1"].quaternion.setFromAxisAngle(_hZ, -a[i * 4 + 3]).multiply(_hq2.setFromAxisAngle(_hX, -a[i * 4]));
    B[n + "_2"].quaternion.setFromAxisAngle(_hX, -a[i * 4 + 1]); B[n + "_3"].quaternion.setFromAxisAngle(_hX, -a[i * 4 + 2]);
  });
  B.Thumb_1.quaternion.copy(H.t); B.Thumb_2.quaternion.setFromAxisAngle(_hX, -a[16]); B.Thumb_3.quaternion.setFromAxisAngle(_hX, -a[17]);
}
// arahkan tangan ke pose pada jangkar (letak & putaran dalam ruang root senjata); w = bobot campuran 0..1
function handTo(H, pose, pos, quat, w) {
  if (w !== undefined && w < 0.001) return;
  const P = HAND_POSE[pose], s = H.side; _hq.copy(quat || HAND_Q0); _hp.copy(pos); if (s < 0) { _hp.x *= -1; _hq.y *= -1; _hq.z *= -1; }
  _hp.add(_hm3v.copy(P.v).applyQuaternion(_hq)); _hq.multiply(P.q);
  if (w === undefined || w >= 0.999) { H.pos.copy(_hp); H.q.copy(_hq); H.t.copy(P.t); for (let i = 0; i < 18; i++) H.a[i] = P.a[i]; }
  else { H.pos.lerp(_hp, w); H.q.slerp(_hq, w); H.t.slerp(P.t, w); for (let i = 0; i < 18; i++) H.a[i] += (P.a[i] - H.a[i]) * w; }
}
const _hm3v = new THREE.Vector3(), _hv = new THREE.Vector3();
// elbow: titik siku dalam ruang root (atau ruang kamera bila cam = true)
function handEnd(H, root, elbow, cam) {
  if (!TANGAN_BARU) return; if (lipOn) { const ka = kuLipKanan(KU_SENJATA[WEAPONS[curW].id]); if (ka && H === HAND_R) kuLipatTanganKanan(H); else if (!ka && H === HAND_L) kuLipatTangan(H); }
  root.updateMatrixWorld(true); _hv.copy(elbow); if (lariK > 0) { if (!cam) root.localToWorld(_hv); _hv.lerp(H === HAND_L ? LARI.sikuL : LARI.sikuR, lariHalus()); root.worldToLocal(_hv); } else if (cam) root.worldToLocal(_hv); if (H.side < 0) _hv.x *= -1;
  _hv.sub(H.pos).normalize().applyQuaternion(_hq.copy(H.q).invert());                     // arah siku dilihat dari tangan
  const c = Math.acos(clampV(-_hv.y, -1, 1)), mx = 0.95;                                  // pergelangan menekuk paling jauh ~55 derajat
  _hq.setFromUnitVectors(_hDn, _hv); if (c > mx) _hq.copy(HAND_Q0).slerp(_hq2.setFromUnitVectors(_hDn, _hv), mx / c);
  H.bones.Forearm.quaternion.copy(_hq); handCurl(H);
  _hm.compose(H.pos, H.q, _hOne); if (H.side < 0) _hm.premultiply(_hMir);
  H.mesh.matrix.multiplyMatrices(root.matrixWorld, _hm); H.mesh.matrixWorldNeedsUpdate = true;
}
const _ha = new THREE.Vector3(), _hb = new THREE.Quaternion(), _hc = new THREE.Vector3(), _he = new THREE.Euler();
const hRX = (x) => _hb.setFromEuler(_he.set(x, 0, 0));

// ----- keluarga AR: foregrip / handguard -> kantong -> magazen -> charging handle -----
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
// ----- keluarga AK: handguard -> magazen -> tuas kanan lewat atas -> handguard -----
function akHands(R, M, grab, rack, back, hook, lElbow) {
  const pegang = R.hold || "Handguard"; handTo(HAND_L, pegang, R.rest);
  if (isReloading) {
    handTo(HAND_L, "Magazine", _ha.set(0, -0.085, -0.016).applyEuler(M.rotation).add(M.position), _hb.setFromEuler(M.rotation), grab);
    handTo(HAND_L, "AK_Hook", hook, null, rack); const a = Math.sin(rack * Math.PI); HAND_L.pos.x -= a * 0.055; HAND_L.pos.y += a * 0.02;
    handTo(HAND_L, pegang, R.rest, null, back);
  } else inspPalm(R), handTo(HAND_L, "Magazine", _ha.set(0, -0.085, -0.016).applyEuler(M.rotation).add(M.position), _hb.setFromEuler(M.rotation), grab), inspThumb(_ha, _hb);      // inspection
  handEnd(HAND_L, R.root, inspElbow(lElbow, true), true);
  _ha.set(0, -0.108, 0.102).add(R.hand || R.rh); handTo(HAND_R, "Pistol_Grip", _ha, hRX(-0.37)); handEnd(HAND_R, R.root, inspElbow(AK_RELBOW, false), true);
}
// ----- keluarga SS2/SS3: kiri handguard / foregrip -> magazen; kanan grip -> tuas kokang -> grip. t = waktu SSL -----
const _ssRel = new THREE.Vector3(0, -0.4, 0.1);
function ssHands(R, grab, hr, rElbow, t) {
  const M = R.mag;
  handTo(HAND_L, R.hold, R.rest); inspPalm(R);
  handTo(HAND_L, "Magazine", _ha.copy(R.magGrip).applyEuler(M.rotation).add(M.position), _hb.setFromEuler(M.rotation), grab);
  inspThumb(_ha, _hb);
  if (t > 12 && t <= 24) _ssRel.copy(HAND_L.pos); else if (t > 24 && t < 32) { const k = (t - 24) / 8; HAND_L.pos.lerpVectors(_ssRel, HAND_L.pos, k * k * (3 - 2 * k)); }   // magazen lama dilepas: tangan turun halus ke kantong, tidak melompat
  handEnd(HAND_L, R.root, inspElbow(SS_LELBOW, true), true);
  _ha.set(0, 0.006, 0).sub(SS_RH0).add(AR_GRIP_P).applyEuler(R.rh.rotation).add(R.rh.position); _hb.setFromEuler(R.rh.rotation).multiply(_hq2.setFromAxisAngle(_hX, AR_GRIP_RX));
  handTo(HAND_R, "Pistol_Grip", _ha, _hb); handTo(HAND_R, "Fist_Handle", _ha, _hb, hr); handEnd(HAND_R, R.root, inspElbow(rElbow, false), true);
}
// ----- pistol: kiri membungkus tangan kanan -> kantong -> magazen -----
const HAND_P_E = new THREE.Vector3(-0.30, -0.36, 0.45);
function pisHands(mY, away, onMag) {
  hRX(PGRIP_RX); handTo(HAND_L, "Pistol_Support", PGRIP_P, _hb); handTo(HAND_L, "Reach", PLH_POUCH, null, away);
  _ha.set(0, mY - 0.120, 0.002).applyQuaternion(hRX(PGRIP_RX)).add(PGRIP_P); handTo(HAND_L, "Magazine", _ha, _hb, onMag); handEnd(HAND_L, pisRoot, HAND_P_E);
  handTo(HAND_R, "Pistol_Grip_2H", PGRIP_P, hRX(PGRIP_RX)); handEnd(HAND_R, pisRoot, _hc.set(0.22, -0.42, 0.50));
}

// =====================================================================
//  SS3 (7.62x51) + holosight - dari SS3.fbx, diringankan 282 rb -> 39 rb segitiga, tekstur di-bake
//  Memakai STANDAR KOKANG SS (lihat SSL & ssVM). Satuan meter.
// =====================================================================
const s3Root = new THREE.Group(); s3Root.visible = false; vmScene.add(s3Root);
const s3 = new THREE.Group(); s3Root.add(s3);
const S3_OFF = new THREE.Vector3(0, 0, -0.068);                       // menaruh grip di titik yang sama dengan AR-15
const S3_EYE_Y = 0.0932, S3_WIN_Z = 0.1338 + S3_OFF.z;                // pusat jendela holosight
const S3_MAG0 = new THREE.Vector3(0, -0.0704, 0.0704 + S3_OFF.z);
const s3MagG = new THREE.Group(); s3MagG.position.copy(S3_MAG0); s3.add(s3MagG);
const s3BoltG = new THREE.Group(), s3ChG = new THREE.Group(); s3.add(s3BoltG, s3ChG);       // bolt carrier + tuas kanan, tuas kiri
{
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = S3MODEL.n, S = S3MODEL.S, Pq = dec(S3MODEL.P, Int16Array), Nq = dec(S3MODEL.N, Int8Array), Uq = dec(S3MODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aU = new THREE.BufferAttribute(uv, 2);
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = S3TEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mS3 = PH_({ map: tex("s3base", true), specularMap: tex("s3spec", false), specular: 0x6a675f, shininess: 34 });
  const add = (key, parent) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", aP); g.setAttribute("normal", aN); g.setAttribute("uv", aU);
    g.setIndex(new THREE.BufferAttribute(dec(S3MODEL[key], Uint16Array), 1));
    const m = new THREE.Mesh(g, mS3); m.position.copy(S3_OFF).sub(parent === s3 ? s3.position : parent.position); m.frustumCulled = false; parent.add(m);
  };
  add("IB", s3); add("IM", s3MagG); add("IT", s3BoltG); add("IC", s3ChG);
}
const s3Reticle = arReticle.clone(); s3Reticle.material = arReticle.material.clone(); s3Reticle.position.set(0, S3_EYE_Y, S3_WIN_Z); s3Reticle.scale.setScalar(0.82); s3.add(s3Reticle);
{
  const g = new THREE.Mesh(new THREE.PlaneGeometry(0.0310, 0.0236), new THREE.MeshBasicMaterial({ color: 0x4f8a86, transparent: true, opacity: 0.10, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  g.position.set(0, S3_EYE_Y, S3_WIN_Z - 0.003); s3.add(g);
}
const s3Flash = arFlash.clone(true); s3Flash.children.forEach(s => { s.material = s.material.clone(); }); s3Flash.position.set(0, 0, -0.580); s3.add(s3Flash);
const S3_ADS = { x: 0, y: -S3_EYE_Y, z: -0.119 - S3_WIN_Z, ry: 0, rx: 0 };   // mata 12 cm di belakang jendela, sama dengan HK416

// ----- daftar rig keluarga SS2 / SS3 -----
const S3_RIG = ssRigStd({ root: s3Root, gun: s3, mag: s3MagG, mag0: S3_MAG0, bolt: s3BoltG, ch: s3ChG, travel: 0.094, flash: s3Flash, flashS: 0.21, reticle: s3Reticle, ads: S3_ADS, shot: "ss3shot",
  hold: "Vertical_Grip", rest: new THREE.Vector3(0, -0.080, -0.2236), inspRest: new THREE.Vector3(0, -0.045, -0.30), handle: new THREE.Vector3(0.066, 0.023, -0.024), magGrip: new THREE.Vector3(0, -0.054, -0.004), grip: new THREE.Vector3(0, 0, 0), brass: [0.030, 0.0128, 0.0112] });

// =====================================================================
//  SCAR-H / MK 17 (7.62x51) + optik 4x - dari SCAR-H.fbx, diringankan 240 rb -> 40 rb segitiga, tekstur di-bake
//  Memakai STANDAR KOKANG SS (lihat SSL & ssVM). Tuas kokang kanan & kiri menyatu dengan bolt carrier: bergerak saat dikokang & tiap tembakan.
// =====================================================================
const scRoot = new THREE.Group(); scRoot.visible = false; vmScene.add(scRoot);
const scG = new THREE.Group(); scRoot.add(scG);
const SC_OFF = new THREE.Vector3(0, 0, -0.014);                       // menaruh grip di titik yang sama dengan AR-15
const SC_EYE_Y = 0.0928, SC_LENS_Z = 0.1618 + SC_OFF.z, SC_LENS_K = 0.0194 / SS_LENS_R;
const SC_MAG0 = new THREE.Vector3(0, -0.0812, 0.0136 + SC_OFF.z);
const scMagG = new THREE.Group(); scMagG.position.copy(SC_MAG0); scG.add(scMagG);
const scBoltG = new THREE.Group(); scG.add(scBoltG);                  // bolt carrier + tuas kokang
{
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = SCMODEL.n, S = SCMODEL.S, Pq = dec(SCMODEL.P, Int16Array), Nq = dec(SCMODEL.N, Int8Array), Uq = dec(SCMODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aU = new THREE.BufferAttribute(uv, 2);
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = SCTEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mSC = PH_({ map: tex("scbase", true), specularMap: tex("scspec", false), specular: 0x6a675f, shininess: 30 });
  const add = (key, parent) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", aP); g.setAttribute("normal", aN); g.setAttribute("uv", aU);
    g.setIndex(new THREE.BufferAttribute(dec(SCMODEL[key], Uint16Array), 1));
    const m = new THREE.Mesh(g, mSC); m.position.copy(SC_OFF).sub(parent.position); m.frustumCulled = false; parent.add(m);
  };
  add("IB", scG); add("IM", scMagG); add("IT", scBoltG);
}
const [scLens, scReticle, scGlass] = [ssLens, ssReticle, ssGlass].map((s, i) => {
  const m = s.clone(); if (i) m.material = s.material.clone(); m.position.set(0, SC_EYE_Y, SC_LENS_Z + [0, 0.0004, 0.0002][i]); m.scale.setScalar(SC_LENS_K); scG.add(m); return m;
});
const scFlash = arFlash.clone(true); scFlash.children.forEach(s => { s.material = s.material.clone(); }); scFlash.position.set(0, 0, -0.500); scG.add(scFlash);
const SC_ADS = { x: 0, y: -SC_EYE_Y, z: -0.056 * SC_LENS_K - SC_LENS_Z, ry: 0, rx: 0 };   // ukuran lensa di layar sama dengan SS2
const SC_RIG = ssRigStd({ root: scRoot, gun: scG, mag: scMagG, mag0: SC_MAG0, bolt: scBoltG, travel: 0.100, flash: scFlash, flashS: 0.21, reticle: scReticle, glass: scGlass, ads: SC_ADS, shot: "ss3shot",
  hold: "Vertical_Grip", rest: new THREE.Vector3(0, -0.078, -0.1692), inspRest: new THREE.Vector3(0, -0.045, -0.25), inspPort: [-0.04, 0.06, -0.36], inspSpin: 28, inspTilt: 0.95, handle: new THREE.Vector3(0.070, 0.040, -0.103), magGrip: new THREE.Vector3(0, -0.046, -0.002), grip: new THREE.Vector3(0, -0.010, 0), brass: [0.030, 0.002, 0.0036] });

// =====================================================================
//  SS1-V1 (5.56x45) + pejera besi - dari SS1.blend, diringankan 475 rb -> 37 rb segitiga, tekstur di-bake
//  Memakai STANDAR KOKANG SS (lihat SSL & ssVM). Tuas kokang kanan menyatu dengan bolt carrier: bergerak saat dikokang & tiap tembakan.
// =====================================================================
const s1Root = new THREE.Group(); s1Root.visible = false; vmScene.add(s1Root);
const s1G = new THREE.Group(); s1Root.add(s1G);
const S1_OFF = new THREE.Vector3(0, 0, 0.036);                        // menaruh grip di titik yang sama dengan AR-15
const S1_EYE_Y = 0.05755, S1_PEEP_Z = 0.1203 + S1_OFF.z;              // garis bidik; lubang pisir belakang
const S1_MAG0 = new THREE.Vector3(0, -0.0883, -0.0389 + S1_OFF.z);
const s1MagG = new THREE.Group(); s1MagG.position.copy(S1_MAG0); s1G.add(s1MagG);
const s1BoltG = new THREE.Group(); s1G.add(s1BoltG);                  // bolt carrier + tuas kokang kanan
{
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = S1MODEL.n, S = S1MODEL.S, Pq = dec(S1MODEL.P, Int16Array), Nq = dec(S1MODEL.N, Int8Array), Uq = dec(S1MODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aU = new THREE.BufferAttribute(uv, 2);
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = S1TEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mS1 = PH_({ map: tex("s1base", true), specularMap: tex("s1spec", false), specular: 0x6a675f, shininess: 32 });
  const add = (key, parent) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", aP); g.setAttribute("normal", aN); g.setAttribute("uv", aU);
    g.setIndex(new THREE.BufferAttribute(dec(S1MODEL[key], Uint16Array), 1));
    const m = new THREE.Mesh(g, mS1); m.position.copy(S1_OFF).sub(parent.position); m.frustumCulled = false; parent.add(m);
  };
  add("IB", s1G); add("IM", s1MagG); add("IT", s1BoltG);
}
const s1Flash = arFlash.clone(true); s1Flash.children.forEach(s => { s.material = s.material.clone(); }); s1Flash.position.set(0, 0, -0.565); s1G.add(s1Flash);
const S1_ADS = { x: 0, y: -S1_EYE_Y, z: -0.060 - S1_PEEP_Z, ry: 0, rx: 0 };   // mata 6 cm di belakang lubang pisir
const S1_RIG = ssRigStd({ root: s1Root, gun: s1G, mag: s1MagG, mag0: S1_MAG0, bolt: s1BoltG, travel: 0.1134, flash: s1Flash, reticle: { material: {} }, ads: S1_ADS, shot: "ss3shot",   // pejera besi: tanpa reticle
  rest: new THREE.Vector3(0.001, -0.037, -0.165), handle: new THREE.Vector3(0.056, 0.029, -0.029), magGrip: new THREE.Vector3(0, -0.056, -0.009), brass: [0.030, 0.016, -0.020] });
const SS_RIGS = { ss1: S1_RIG, ss2: SS_RIG, ss3: S3_RIG, scarh: SC_RIG };

// =====================================================================
//  SVD DRAGUNOV (7.62x54R) + teropong PSO-1 4x24 - dari SVD_Dragunov.blend, diringankan 138 rb -> 31 rb segitiga,
//  tekstur di-bake (kayu foto Poly Haven + goresan baja). Keluarga AK: STANDAR KOKANG AK (AKS & akVM). Semi otomatis, magazen 10.
//  Lensa PSO-1 memakai lensa teropong SS2 (pembesaran WEAPONS.scope); reticle meniru gambar referensi (chevron + rangefinder).
// =====================================================================
const svRoot = new THREE.Group(); svRoot.visible = false; vmScene.add(svRoot);
const sv = new THREE.Group(); svRoot.add(sv);
const SV_OFF = new THREE.Vector3(0, -0.0156, -0.028);                 // pelatuk di titik yang sama dengan AK-47
const SV_EYE_Y = 0.0766 + SV_OFF.y, SV_LENS_Z = 0.1809 + SV_OFF.z, SV_LENS_K = 0.0158 / SS_LENS_R;   // sumbu optik 7,7 cm di atas laras, lensa okuler
const SV_MAG0 = new THREE.Vector3(0, -0.0266, -0.0553).add(SV_OFF);
const svMagG = new THREE.Group(); svMagG.position.copy(SV_MAG0); sv.add(svMagG);
const svBoltG = new THREE.Group(); sv.add(svBoltG);                   // bolt carrier + tuas kokang kanan
{
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = SVDMODEL.n, S = SVDMODEL.S, Pq = dec(SVDMODEL.P, Int16Array), Nq = dec(SVDMODEL.N, Int8Array), Uq = dec(SVDMODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aU = new THREE.BufferAttribute(uv, 2);
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = SVDTEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mSV = PH_({ map: tex("svbase", true), specularMap: tex("svspec", false), specular: 0x6a675f, shininess: 30 });
  const add = (key, parent) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", aP); g.setAttribute("normal", aN); g.setAttribute("uv", aU);
    g.setIndex(new THREE.BufferAttribute(dec(SVDMODEL[key], Uint16Array), 1));
    const m = new THREE.Mesh(g, mSV); m.position.copy(SV_OFF).sub(parent === sv ? sv.position : parent.position); m.frustumCulled = false; parent.add(m);
  };
  add("IB", sv); add("IM", svMagG); add("IT", svBoltG);
}
const [svLens, svReticle, svGlass] = [ssLens, ssReticle, ssGlass].map((s, i) => {
  const m = s.clone(); if (i) m.material = s.material.clone(); m.position.set(0, SV_EYE_Y, SV_LENS_Z + [0, 0.0004, 0.0002][i]); m.scale.setScalar(SV_LENS_K); sv.add(m); return m;
});
// reticle PSO-1 berskala benar: semua ukuran dalam mil (1 mil = 1 m di jarak 1000 m), dihitung dari sudut lensa, jadi ikut benar kalau WEAPONS.scope diubah.
// Pengukur jarak: telapak kaki di garis datar bawah, puncak kepala menyentuh lengkungan di angka jarak (2 = 200 m). TINGGI_SASARAN = tinggi musuh di game (sepatu sampai helm, terukur 1,95 m)
const TINGGI_SASARAN = 1.95, SV_MATA = 0.034, SV_DEKAT = 0.056 / SV_MATA;      // SV_MATA: jarak mata ke lensa; makin kecil makin besar lensa di layar
svReticle.material.map = ctex(1024, 1024, (x) => {
  const c = 512, R = 496, u = c / (1000 * SS_LENS_R / 0.056 / Math.tan(vmCam.fov * Math.PI / 360) * Math.tan(FOV_V * Math.PI / 360) / WEAPONS.find(w => w.id === "svd").scope);      // piksel per mil
  x.clearRect(0, 0, 1024, 1024); x.translate(c, c);
  const ln = (a, b, d, e, w) => { x.lineWidth = w; x.beginPath(); x.moveTo(a * u, b * u); x.lineTo(d * u, e * u); x.stroke(); };
  x.strokeStyle = x.fillStyle = "#060606"; x.lineCap = "butt";
  for (const s of [-1, 1]) ln(12.5 * s, 0, 47 * s, 0, 5);                       // garis tebal kiri-kanan
  for (let k = -10; k <= 10; k++) if (k) ln(k, 0, k, k % 5 === 0 ? -1.7 : -0.9, k % 5 === 0 ? 3.4 : 2.4);      // skala samping: 1 garis = 1 mil
  x.font = "bold 25px Segoe UI, sans-serif"; x.textAlign = "center"; x.textBaseline = "bottom";
  for (const s of [-1, 1]) x.fillText("10", 10 * s * u, -1.9 * u);
  ln(0, 16.5, 0, 47, 5);                                                        // garis tegak bawah
  const dasar = 21, px = d => -4.6 - 12 * Math.log(d / 1.5), py = d => dasar - TINGGI_SASARAN * 10 / d;      // d = ratusan meter
  ln(px(10) - 1.5, dasar, -3, dasar, 3.2);                                    // garis kaki
  x.lineWidth = 3.2; x.beginPath(); for (let i = 0; i <= 60; i++) { const d = 1.5 * Math.pow(10 / 1.5, i / 60); i ? x.lineTo(px(d) * u, py(d) * u) : x.moveTo(px(d) * u, py(d) * u); } x.stroke();
  x.textAlign = "right"; x.textBaseline = "bottom";
  for (const d of [1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 9, 10]) {
    const besar = d === 1.5 || d === 3 || d % 2 === 0; ln(px(d), py(d), px(d), py(d) - (besar ? 1.1 : 0.6), 2.4); x.font = "bold " + (d <= 4 ? 27 : 23) + "px Segoe UI, sans-serif"; if (d > 4) x.textAlign = "center"; if (besar) x.fillText(d, (px(d) - (d > 4 ? 0 : 0.35)) * u, (py(d) - (d > 4 ? 1.2 : 0.1)) * u);
  }
  x.font = "bold 23px Segoe UI, sans-serif"; x.textAlign = "center"; x.textBaseline = "top"; x.fillText("1.7", -16 * u, (dasar + 0.4) * u);
  x.strokeStyle = "#ff2a18"; x.shadowColor = "rgba(255,40,20,0.85)"; x.shadowBlur = 7; x.lineJoin = "miter";
  for (const [dy, a, w] of [[0, 1.3, 5.5], [4, 0.9, 4.5], [8, 0.9, 4.5], [12.5, 0.9, 4.5]]) {
    x.lineWidth = w; x.beginPath(); x.moveTo(-a * u, (dy + a * 1.2) * u); x.lineTo(0, dy * u); x.lineTo(a * u, (dy + a * 1.2) * u); x.stroke();
  }
  x.shadowBlur = 0;
  const g = x.createRadialGradient(0, 0, R * 0.93, 0, 0, R * 1.03); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,1)");
  x.fillStyle = g; x.fillRect(-c, -c, 1024, 1024);
});
const svFlash = vmFlash.clone(true); svFlash.position.set(0, SV_OFF.y, -0.819 + SV_OFF.z); sv.add(svFlash);
svFlash.children.forEach(s => { s.material = s.material.clone(); });
const SV_ADS = { x: 0, y: -SV_EYE_Y, z: -SV_MATA * SV_LENS_K - SV_LENS_Z, ry: 0, rx: 0 };   // mata lebih dekat dari SS2: lensa tampak lebih besar (WEAPONS.scope 6,6 -> tampak 11x)
const SV_RIG = akRigStd({ root: svRoot, gun: sv, mag: svMagG, mag0: SV_MAG0, bolt: svBoltG, travel: 0.0877, flash: svFlash, reticle: svReticle, glass: svGlass, ads: SV_ADS, base: { x: 0.128, y: -0.146, z: -0.52, ry: 0.08, rx: 0.03 }, relOff: new THREE.Vector3(0.03, -0.03, -0.12),
  handle: new THREE.Vector3(0.028, 0.0059, -0.1229).add(SV_OFF), top: 0.030, rest: new THREE.Vector3(0, -0.040, -0.265),
  rh: new THREE.Vector3(0, 0.065, -0.012), hand: new THREE.Vector3(0, 0.039, -0.010), finger: [0.020, -0.071, 0.072], brass: [0.035, 0.0, -0.100] });   // grip SVD 1,3 cm lebih tinggi dari AK
AK_RIGS.svd = SV_RIG;

// =====================================================================
//  M39 EBR (7.62x51) + teropong Schmidt & Bender PM II 3-12x50 - dari M39_EBR.blend, diringankan 92 rb -> 32 rb segitiga, tekstur di-bake
//  Memakai STANDAR KOKANG SS seperti SCAR-H (SSL & ssVM): tuas kokang kanan menyatu dengan batang operasi, bergerak saat dikokang & tiap tembakan.
//  Semi otomatis, magazen 20, suara sendiri (m39shot). Menggantikan pistol M17 di layar pilih senjata.
// =====================================================================
const m39Root = new THREE.Group(); m39Root.visible = false; vmScene.add(m39Root);
const m39G = new THREE.Group(); m39Root.add(m39G);
const M39_EYE_Y = 0.0711, M39_LENS_Z = 0.1465, M39_LENS_K = 0.0249 / SS_LENS_R;      // sumbu teropong & lensa okuler
const M39_MAG0 = new THREE.Vector3(0, -0.0812, -0.0440);
const m39MagG = new THREE.Group(); m39MagG.position.copy(M39_MAG0); m39G.add(m39MagG);
const m39BoltG = new THREE.Group(); m39G.add(m39BoltG);              // bolt + batang operasi + tuas kokang kanan
{
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = M39MODEL.n, S = M39MODEL.S, Pq = dec(M39MODEL.P, Int16Array), Nq = dec(M39MODEL.N, Int8Array), Uq = dec(M39MODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aU = new THREE.BufferAttribute(uv, 2);
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = M39TEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mM39 = PH_({ map: tex("m39base", true), specularMap: tex("m39spec", false), specular: 0x6a675f, shininess: 30 });
  const add = (key, parent) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", aP); g.setAttribute("normal", aN); g.setAttribute("uv", aU);
    g.setIndex(new THREE.BufferAttribute(dec(M39MODEL[key], Uint16Array), 1));
    const m = new THREE.Mesh(g, mM39); if (parent !== m39G) m.position.sub(parent.position); m.frustumCulled = false; parent.add(m);
  };
  add("IB", m39G); add("IM", m39MagG); add("IT", m39BoltG);
}
const [m39Lens, m39Reticle, m39Glass] = [ssLens, ssReticle, ssGlass].map((s, i) => {
  const m = s.clone(); if (i) m.material = s.material.clone(); m.position.set(0, M39_EYE_Y, M39_LENS_Z + [0, 0.0004, 0.0002][i]); m.scale.setScalar(M39_LENS_K); m39G.add(m); return m;
});
// reticle P4L Gen II dari gambar referensi. Satu satuan angka (1, 2, 4 ... 10) = M39_MIL mil sungguhan, supaya reticle memenuhi lensa seperti di gambar.
const M39_MIL = 4;
m39Reticle.material.map = ctex(1024, 1024, (x) => {
  const c = 512, R = 496, u = M39_MIL * c / (1000 * SS_LENS_R / 0.056 / Math.tan(vmCam.fov * Math.PI / 360) * Math.tan(FOV_V * Math.PI / 360) / WEAPONS.find(w => w.id === "m39").scope);      // piksel per satuan
  x.clearRect(0, 0, 1024, 1024); x.translate(c, c); x.strokeStyle = x.fillStyle = "#050505"; x.lineCap = "butt";
  const ln = (a, b, d, e, w) => { x.lineWidth = w; x.beginPath(); x.moveTo(a * u, b * u); x.lineTo(d * u, e * u); x.stroke(); };
  for (let q = 0; q < 4; q++) {                                                  // empat lengan: garis halus, skala, tiang tebal di tepi
    x.save(); x.rotate(q * Math.PI / 2); ln(1.15, 0, 10.6, 0, 2.2); x.fillRect(10.5 * u, -8, R, 16); x.beginPath(); x.moveTo(10.0 * u, 0); x.lineTo(10.5 * u, -8); x.lineTo(10.5 * u, 8); x.fill();
    for (let k = 1.5; k <= 10; k += 0.5) ln(k, -(k % 1 ? 0.13 : k % 2 ? 0.22 : 0.30), k, k % 1 ? 0.13 : k % 2 ? 0.22 : 0.30, 2);
    for (let k = 9.2; k < 10; k += 0.2) ln(k, -0.10, k, 0.10, 1.6);
    x.restore();
  }
  x.font = "bold 21px Segoe UI, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
  for (const k of [2, 4, 6, 8, 10]) { for (const s of [-1, 1]) x.fillText(k, k * s * u, 0.78 * u); x.fillText(k, -0.72 * u, -k * u); if (k > 6) x.fillText(k, -0.72 * u, k * u); }
  for (const [y, n] of [[2, 3], [3, 4], [4, 5], [5, 6], [6, 7]]) {                // baris titik di bawah pusat: koreksi angin
    for (let k = 1; k <= n * 2; k++) for (const s of [-1, 1]) { x.beginPath(); x.arc(k * 0.5 * s * u, y * u, k % 2 ? 1.7 : 2.7, 0, 6.3); x.fill(); }
    x.font = "bold 15px Segoe UI, sans-serif"; if (y % 2 === 0) x.fillText(y, -(n + 0.55) * u, y * u);
  }
  for (const s of [-1, 1]) {                                                    // lengkung pengukur di kiri & kanan bawah
    x.lineWidth = 2; x.beginPath(); for (let i = 0; i <= 24; i++) { const f = i / 24, a = s * (5.2 + 3.6 * f), b = 7.6 - 4.4 * Math.sqrt(f); i ? x.lineTo(a * u, b * u) : x.moveTo(a * u, b * u); } x.stroke();
    for (const f of [0.1, 0.3, 0.5, 0.75, 1]) { const a = s * (5.2 + 3.6 * f), b = 7.6 - 4.4 * Math.sqrt(f); ln(a, b, a, b + 0.35, 2); }
  }
  x.strokeStyle = x.fillStyle = "#ff2015"; x.shadowColor = "rgba(255,30,15,0.95)"; x.shadowBlur = 9;      // pusat menyala merah
  for (let q = 0; q < 4; q++) { x.save(); x.rotate(q * Math.PI / 2); ln(0.32, 0, 1.12, 0, 3.6); ln(0.72, -0.16, 0.72, 0.16, 2.6); x.restore(); }
  x.beginPath(); x.arc(0, 0, 3.6, 0, 6.3); x.fill(); x.shadowBlur = 0;
  const g = x.createRadialGradient(0, 0, R * 0.93, 0, 0, R * 1.03); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,1)");
  x.fillStyle = g; x.fillRect(-c, -c, 1024, 1024);
});
const m39Flash = arFlash.clone(true); m39Flash.children.forEach(s => { s.material = s.material.clone(); }); m39Flash.position.set(0, 0, -0.678); m39G.add(m39Flash);
const M39_ADS = { x: 0, y: -M39_EYE_Y, z: -SV_MATA * M39_LENS_K - M39_LENS_Z, ry: 0, rx: 0 };   // mata sedekat SVD: lensa besar di layar (WEAPONS.scope 6 -> tampak 10x)
SS_RIGS.m39 = ssRigStd({ root: m39Root, gun: m39G, mag: m39MagG, mag0: M39_MAG0, bolt: m39BoltG, travel: 0.090, flash: m39Flash, flashS: 0.20, reticle: m39Reticle, glass: m39Glass, ads: M39_ADS, shot: "m39shot",
  rest: new THREE.Vector3(0, -0.066, -0.205), handle: new THREE.Vector3(0.056, 0.000, -0.044), magGrip: new THREE.Vector3(0, -0.046, -0.002), grip: new THREE.Vector3(0, 0, 0), brass: [0.024, 0.008, -0.024] });

// =====================================================================
//  AK-12 TACTICAL (5.45x39) + holosight - dari AK12_Tactical.fbx, diringankan 827 rb -> 41 rb segitiga, tekstur di-bake
//  Keluarga AK: STANDAR KOKANG AK (AKS & akVM), suara sama dengan TRAX47. A12_OFF menaruh pelatuk & tuas kokang di titik AK-47.
// =====================================================================
const a12Root = new THREE.Group(); a12Root.visible = false; vmScene.add(a12Root);
const a12 = new THREE.Group(); a12Root.add(a12);
const A12_OFF = new THREE.Vector3(0, -0.0251, -0.0441);
const A12_EYE_Y = 0.0961 + A12_OFF.y, A12_WIN_Z = 0.0699 + A12_OFF.z;    // sumbu holosight, bidang reticle
const A12_MAG0 = new THREE.Vector3(0, -0.0270, -0.0008).add(A12_OFF);
const a12MagG = new THREE.Group(); a12MagG.position.copy(A12_MAG0); a12.add(a12MagG);
const a12BoltG = new THREE.Group(); a12.add(a12BoltG);                   // bolt carrier + piston + tuas kokang kanan
{
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = AK12MODEL.n, S = AK12MODEL.S, Pq = dec(AK12MODEL.P, Int16Array), Nq = dec(AK12MODEL.N, Int8Array), Uq = dec(AK12MODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aU = new THREE.BufferAttribute(uv, 2);
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = AK12TEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mA12 = PH_({ map: tex("ak12base", true), specularMap: tex("ak12spec", false), specular: 0x6a675f, shininess: 34 });
  const add = (key, parent) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", aP); g.setAttribute("normal", aN); g.setAttribute("uv", aU);
    g.setIndex(new THREE.BufferAttribute(dec(AK12MODEL[key], Uint16Array), 1));
    const m = new THREE.Mesh(g, mA12); m.position.copy(A12_OFF).sub(parent === a12 ? a12.position : parent.position); m.frustumCulled = false; parent.add(m);
  };
  add("IB", a12); add("IM", a12MagG); add("IT", a12BoltG);
}
const a12Reticle = arReticle.clone(); a12Reticle.material = arReticle.material.clone(); a12Reticle.position.set(0, A12_EYE_Y, A12_WIN_Z); a12Reticle.scale.setScalar(0.80); a12.add(a12Reticle);
a12Reticle.material.map = ctex(512, 512, (x) => {         // cincin merah 12 ruas, 4 tick, titik tengah + tanda jatuh peluru di bawahnya
  const c = 256, R = 144; x.clearRect(0, 0, 512, 512); x.translate(c, c);
  x.strokeStyle = x.fillStyle = "rgba(255,40,30,1)"; x.shadowColor = "rgba(255,30,20,0.9)"; x.shadowBlur = 10; x.lineWidth = 10;
  for (let i = 0; i < 12; i++) { const a = (i + 0.09) * Math.PI / 6; x.beginPath(); x.arc(0, 0, R, a, a + Math.PI / 6 * 0.82); x.stroke(); }
  for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(0, -R - 32); x.lineTo(0, -R + 14); x.stroke(); x.rotate(Math.PI / 2); }
  x.beginPath(); x.arc(0, 0, 9, 0, 6.3); x.fill();
  x.lineWidth = 5; for (const [y, w] of [[36, 15], [62, 11], [88, 7]]) { x.beginPath(); x.moveTo(-w, y); x.lineTo(w, y); x.stroke(); }
});
const a12Flash = vmFlash.clone(true); a12Flash.position.set(0, A12_OFF.y, -0.500); a12.add(a12Flash);
a12Flash.children.forEach(s => { s.material = s.material.clone(); });
const A12_ADS = { x: 0, y: -A12_EYE_Y, z: -0.108 - A12_WIN_Z, ry: 0, rx: 0 };
const A12_RIG = akRigStd({ root: a12Root, gun: a12, mag: a12MagG, mag0: A12_MAG0, bolt: a12BoltG, travel: 0.0889, flash: a12Flash, reticle: a12Reticle, ads: A12_ADS,
  handle: new THREE.Vector3(0.030, 0.0160, -0.0380).add(A12_OFF), top: 0.034, rest: new THREE.Vector3(0, -0.052, -0.215),
  rh: new THREE.Vector3(0, 0.026, 0.002), finger: [0.023, -0.080, 0.070], brass: [0.035, 0.0, -0.055] });
AK_RIGS.ak12 = A12_RIG; A12_RIG.taktis = true;

// =====================================================================
//  AS VAL TACTICAL (9x39, peredam terpadu) + holosight - dari ASVAL_Tactical.fbx, diringankan 757 rb -> 44 rb segitiga, tekstur di-bake
//  Keluarga AK: STANDAR KOKANG AK (AKS & akVM), suara sendiri (valshot). AV_OFF menaruh pelatuk & tuas kokang di titik AK-47.
// =====================================================================
const avRoot = new THREE.Group(); avRoot.visible = false; vmScene.add(avRoot);
const av = new THREE.Group(); avRoot.add(av);
const AV_OFF = new THREE.Vector3(0, -0.0156, -0.0418);
const AV_EYE_Y = 0.0859 + AV_OFF.y, AV_WIN_Z = 0.0699 + AV_OFF.z;    // sumbu holosight, bidang reticle
const AV_MAG0 = new THREE.Vector3(0, -0.0357, 0.0042).add(AV_OFF);
const avMagG = new THREE.Group(); avMagG.position.copy(AV_MAG0); av.add(avMagG);
const avBoltG = new THREE.Group(); av.add(avBoltG);                   // bolt carrier + piston + tuas kokang kanan
{
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = AVMODEL.n, S = AVMODEL.S, Pq = dec(AVMODEL.P, Int16Array), Nq = dec(AVMODEL.N, Int8Array), Uq = dec(AVMODEL.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aU = new THREE.BufferAttribute(uv, 2);
  const tex = (key, srgb) => {
    const t = new THREE.Texture(), im = new Image();
    im.onload = () => { t.image = im; t.needsUpdate = true; };
    im.src = AVTEX[key]; t.anisotropy = Math.min(MOBILE ? 4 : 16, renderer.capabilities.getMaxAnisotropy());
    if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  };
  const mAV = PH_({ map: tex("avbase", true), specularMap: tex("avspec", false), specular: 0x6a675f, shininess: 34 });
  const add = (key, parent) => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", aP); g.setAttribute("normal", aN); g.setAttribute("uv", aU);
    g.setIndex(new THREE.BufferAttribute(dec(AVMODEL[key], Uint16Array), 1));
    const m = new THREE.Mesh(g, mAV); m.position.copy(AV_OFF).sub(parent === av ? av.position : parent.position); m.frustumCulled = false; parent.add(m);
  };
  add("IB", av); add("IM", avMagG); add("IT", avBoltG);
}
const avReticle = arReticle.clone(); avReticle.material = arReticle.material.clone(); avReticle.position.set(0, AV_EYE_Y, AV_WIN_Z); avReticle.scale.setScalar(0.80); av.add(avReticle);
avReticle.material.map = ctex(512, 512, (x) => {         // cincin merah 12 ruas, 4 tick, titik tengah + tanda jatuh peluru di bawahnya
  const c = 256, R = 144; x.clearRect(0, 0, 512, 512); x.translate(c, c);
  x.strokeStyle = x.fillStyle = "rgba(255,40,30,1)"; x.shadowColor = "rgba(255,30,20,0.9)"; x.shadowBlur = 10; x.lineWidth = 10;
  for (let i = 0; i < 12; i++) { const a = (i + 0.09) * Math.PI / 6; x.beginPath(); x.arc(0, 0, R, a, a + Math.PI / 6 * 0.82); x.stroke(); }
  for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(0, -R - 32); x.lineTo(0, -R + 14); x.stroke(); x.rotate(Math.PI / 2); }
  x.beginPath(); x.arc(0, 0, 9, 0, 6.3); x.fill();
  x.lineWidth = 5; for (const [y, w] of [[36, 15], [62, 11], [88, 7]]) { x.beginPath(); x.moveTo(-w, y); x.lineTo(w, y); x.stroke(); }
});
const avFlash = vmFlash.clone(true); avFlash.position.set(0, AV_OFF.y, -0.510); av.add(avFlash);
avFlash.children.forEach(s => { s.material = s.material.clone(); });
const AV_ADS = { x: 0, y: -AV_EYE_Y, z: -0.108 - AV_WIN_Z, ry: 0, rx: 0 };
const AV_RIG = akRigStd({ root: avRoot, gun: av, mag: avMagG, mag0: AV_MAG0, bolt: avBoltG, travel: 0.0889, flash: avFlash, reticle: avReticle, ads: AV_ADS,
  handle: new THREE.Vector3(0.030, 0.0030, -0.0391).add(AV_OFF), top: 0.034, rest: new THREE.Vector3(0, -0.050, -0.122),
  rh: new THREE.Vector3(0, 0.026, 0.002), finger: [0.023, -0.080, 0.070], brass: [0.035, 0.0, -0.055], flashK: 0.42, flashN: 1 });
AK_RIGS.asval = AV_RIG; AV_RIG.taktis = true;

const VM_ROOT = { ak47: gunRoot, m17: pisRoot, m39: m39Root, ar15: arRoot, hk416: hkRoot, trax47: txRoot, ss2: ssRoot, mcx: mcRoot, ss3: s3Root, scarh: scRoot, komodo: kmRoot, m7: m7Root, svd: svRoot, ak12: a12Root, asval: avRoot, ss1: s1Root };   // model tiap senjata
// =====================================================================
//  KUSTOMISASI SENJATA: optik, laser, grip depan, senter, peredam
//  Bagian asli tiap senjata sudah dipisah di MODEL.G (asset 3D/Bahan/KUSTOMISASI SENJATA/pisah_aksesori.py).
//  Senjata tanpa bagian itu meminjam dari senjata lain (KU_OPTIK, KU_LASER, ...), digeser ke rel senjata penerima.
//  Aturan: AK-47, SVD, M17 dan SS1 tidak punya rel -> terkunci. AS VAL hanya optik. SS2 hanya punya rel atas -> optik + peredam.
//  Popor: 5 model dari buat_popor.py (POPORMODEL); popor asli dipisah oleh pisah_popor.py. AK-47 hanya popornya yang bisa diganti.
//  Rincian: asset 3D/Bahan/KUSTOMISASI SENJATA/BACA DULU.md
// =====================================================================
const KU_NAMA = { popor: "POPOR", optik: "OPTIK", laser: "LASER", grip: "GRIP DEPAN", senter: "SENTER", peredam: "PEREDAM" };
// Berat: angka pabrik / penjual produk sejenis (Aimpoint T-2, EOTech EXPS3 + G33, OKP-7, ACOG TA31, SpecterDR, Razor 1-6 + mount, PEQ-15, Scout M600,
// Magpul RVG / AFG2 / MBUS Pro, SureFire RC2, peredam M7). Hanya XM157 yang belum ada angka resmi: perkiraan. Sumber: BACA DULU.md
// dari = senjata pemilik model, z = tengah dudukan pada pemilik, kg = berat dengan dudukan, zoom = pembesaran teropong
const KU_OPTIK = {
  besi:    { nama: "PEJERA BESI", info: "1x, paling ringan", kg: 0.094 },
  reddot:  { nama: "RED DOT", info: "1x, titik merah", kg: 0.130, dari: "trax47", z: -0.035 },
  holo:    { nama: "HOLOSIGHT", info: "1x, cincin + titik", kg: 0.318, dari: "ss3", z: 0.055 },
  okp:     { nama: "HOLOSIGHT RUSIA", info: "1x, jendela lebar", kg: 0.343, dari: "ak12", z: -0.012 },
  acog:    { nama: "ACOG 4x", info: "4x, chevron merah", kg: 0.298, dari: "ss2", z: 0.044, zoom: 4 },
  elcan:   { nama: "ELCAN 4x", info: "4x, lensa lebar", kg: 0.66, dari: "scarh", z: 0.064, zoom: 4 },
  lpvo:    { nama: "LPVO 4x", info: "4x, tapal kuda", kg: 0.775, dari: "ar15", z: 0.033, zoom: 4 },
  xm157:   { nama: "SMART SCOPE 4x", info: "4x + red dot atas", kg: 0.85, dari: "m7", z: 0.045, zoom: 4 }
};
const KU_LASER = { tanpa: { nama: "TANPA", info: "", kg: 0 }, merah: { nama: "LASER MERAH", info: "titik merah di sasaran", kg: 0.213, warna: 0xff2418 }, hijau: { nama: "LASER HIJAU", info: "lebih jelas di siang hari", kg: 0.213, warna: 0x2bff4a } };
// kendali = perkiraan game (bukan rumus): seberapa besar bidikan naik dibanding grip tegak
const KU_GRIP = { tanpa: { nama: "TANPA", info: "paling ringan", kg: 0, kendali: 1.15 }, tegak: { nama: "GRIP TEGAK", info: "paling stabil", kg: 0.074, kendali: 1.0 }, miring: { nama: "GRIP MIRING", info: "ringan, cukup stabil", kg: 0.072, kendali: 1.06 } };
const KU_SENTER = { tanpa: { nama: "TANPA", info: "", kg: 0 }, ada: { nama: "SENTER", info: "terangi ruang gelap", kg: 0.147 } };
const KU_PEREDAM = { tanpa: { nama: "TANPA", info: "keras, terdengar jauh", kg: 0 }, ada: { nama: "PEREDAM", info: "musuh sulit mendengar", kg: 0.45 } };
// popor: kg = angka pabrik / penjual (CTR, PRS, SIG tipis, PT-1); kayu, AKMS & popor asli = perkiraan. Popor asli: kgPopor di KU_SENJATA
// kendali = moncong naik, stabil = goyang saat membidik (perkiraan game). Terlipat: tidak menempel di bahu, dikali KU_LIPAT
const KU_POPOR = {
  asli:    { nama: "POPOR ASLI", info: "", kendali: 1, stabil: 1 },
  akms:    { nama: "LIPAT BAWAH AKMS", info: "baja, bisa dilipat", kg: 0.70, kendali: 1.12, stabil: 1.08, lipat: true },
  zenitco: { nama: "ZENITCO LIPAT", info: "teleskopik, bisa dilipat", kg: 0.544, kendali: 0.96, stabil: 0.95, lipat: true },
  ctr:     { nama: "KOLAPS RINGAN", info: "model CTR, serba bisa", kg: 0.249, kendali: 1.03, stabil: 1 },
  prs:     { nama: "PRESISI", info: "model PRS, paling stabil", kg: 0.788, kendali: 0.88, stabil: 0.72 },
  samping: { nama: "LIPAT SAMPING", info: "tipis, bisa dilipat", kg: 0.341, kendali: 1.08, stabil: 1.05, lipat: true }
};
const KU_LIPAT = { kendali: 1.5, stabil: 1.6 };
const KU_PILIHAN = { popor: KU_POPOR, optik: KU_OPTIK, laser: KU_LASER, grip: KU_GRIP, senter: KU_SENTER, peredam: KU_PEREDAM };
const KU_KUNCI = { ak47: "AK-47 klasik tidak punya rel: hanya popornya yang bisa diganti.", svd: "SVD memakai dudukan samping khusus PSO-1, tidak punya rel.", m39: "M39 EBR memakai rel khusus untuk teropong PM II 3-12x50: satu paket, tidak bisa diganti.", ss1: "SS1 klasik tidak punya rel. Popornya bisa dilipat saat main." };
// peluru: massa g, mesiu g (sama dengan DATABASE SENJATA)
const KU_PELURU = { "7.62x39": [7.9, 1.6], "5.45x39": [3.62, 1.45], "9x39": [16.2, 0.55], "5.56x45": [4, 1.69], "7.62x51": [9.5, 2.98], "6.8x51": [8.7, 2.9] };
// rel = tinggi puncak rel atas, bwh = sisi bawah handguard, zD / zS = letak optik 1x / teropong, bes = [z belakang, z depan] pejera besi,
// mul = [z pangkal moncong, z ujung], as = tinggi sumbu laras, tnp = tangan kiri tanpa grip, kg = berat kosong + magazen penuh TANPA aksesori, mag = bagian magazen penuhnya,
// gas = faktor gas tanpa peredam (1.75 biasa, 0.9 muzzle brake), hitam = aksesori pinjaman dibuat hitam
// popor = { pilihan: [tinggi, letak z, warna polimer] }, kgPopor = berat popor asli (sudah termasuk di kg)
const KU_HITAM = 0x030303;
const KU_SENJATA = {
  ak47:   { g: gun, D: AKMODEL, R: AK_RIG, polos: true, pejera: true, hanya: ["popor"], popor: { akms: [-0.0270, 0.1440, KU_HITAM] }, kgPopor: 0.50, namaPopor: ["KAYU KLASIK", "paling jinak, tidak bisa dilipat"],
            kal: "7.62x39", v: 715, mag: 0.819, kg: 4.29, gas: 1.75, bawaan: { optik: "besi", laser: "tanpa", grip: "tanpa", senter: "tanpa", peredam: "tanpa" } },
  // engsel = popor asli bisa dilipat ke KANAN: poros (mm, ruang senjata), sudut minus = ke kanan, geser = popor merapat di luar receiver, pegang = titik pegang tangan kanan di atas popor [x, y, jarak di belakang engsel]
  ss1:    { g: s1G, D: S1MODEL, R: S1_RIG, polos: true, pejera: true, hanya: ["popor"], popor: {}, kgPopor: 0.50, namaPopor: ["POPOR ASLI", "bisa dilipat"], engsel: { pegang: [0, 9, 110], lipat: [9, 0, 204.5], sumbu: "y", sudut: -177, geser: 0.010 },
            kal: "5.56x45", v: 900, mag: 0.619, kg: 4.63, gas: 1.75, bawaan: { optik: "besi", laser: "tanpa", grip: "tanpa", senter: "tanpa", peredam: "tanpa" } },
  ar15:   { popor: { ctr: [0, 0.2250, 0x1c120c], prs: [0, 0.1960, 0x1c120c] }, kgPopor: 0.33, g: ar, D: ARMODEL, R: AR_RIG, rel: 0.0366, bwh: -0.0255, zD: 0.020, zS: 0.033, bes: [0.120, -0.312], mul: [-0.340, -0.404], as: 0, zG: -0.190, pinjamMoncong: true, tnp: [0.001, -0.036, -0.185],
            kal: "5.56x45", v: 880, mag: 0.489, kg: 3.409, gas: 1.75, kgPeredam: 0.482, bunyi: ["ssshot", 1.05], senyap: ["ar15shot", 1], bawaan: { optik: "lpvo", laser: "merah", grip: "miring", senter: "ada", peredam: "ada" } },
  hk416:  { popor: { ctr: [0, 0.2430, 0x2a1e11], prs: [0, 0.1980, 0x2a1e11] }, kgPopor: 0.35, g: hk, D: HKMODEL, R: HK_RIG, rel: 0.0374, bwh: -0.0331, zD: 0.020, zS: 0.030, bes: [0.125, -0.268], mul: [-0.404, -0.470], as: 0, zG: -0.168, tnp: [0.001, -0.043, -0.190],
            kal: "5.56x45", v: 880, mag: 0.489, kg: 3.979, gas: 1.75, kgPeredam: 0.482, bunyi: ["hkshot", 1], senyap: ["ar15shot", 0.98], bawaan: { optik: "holo", laser: "merah", grip: "tegak", senter: "ada", peredam: "tanpa" }, nama: { holo: ["HOLOSIGHT + MAGNIFIER", "1x, magnifier dilipat", 0.618] } },
  trax47: { popor: { zenitco: [-0.0370, 0.1660, 0x402a13] }, kgPopor: 0.35, g: tx, D: TXMODEL, R: TX_RIG, rel: 0.0270, bwh: -0.0500, zD: -0.010, zS: 0.012, bes: [0.092, -0.062], mul: [-0.414, -0.486], as: -0.022, zG: -0.205, tnp: [0, -0.052, -0.215], pose: "Handguard",
            kal: "7.62x39", v: 715, mag: 0.739, kg: 4.209, gas: 1.75, kgPeredam: 0.595, besar: true, bunyi: ["shot", 1], senyap: ["m7shot", 1.02], bawaan: { optik: "reddot", laser: "merah", grip: "tanpa", senter: "ada", peredam: "tanpa" } },
  ss2:    { popor: {}, kgPopor: 0.50, namaPopor: ["POPOR ASLI", "bisa dilipat"], engsel: { pegang: [0, 7, 110], lipat: [17.5, 0, 199.5], sumbu: "y", sudut: -178, geser: 0.008 }, g: ss, D: SSMODEL, R: SS_RIG, rel: 0.0451, bwh: -0.0300, zD: 0.040, zS: 0.044, bes: null, mul: [-0.457, -0.523], as: 0, hitam: true, tnp: [0.001, -0.037, -0.165], hanya: ["optik", "peredam"], pejera: [0.0505, 0.150],
            kal: "5.56x45", v: 900, mag: 0.619, kg: 4.019, gas: 1.75, kgPeredam: 0.482, bunyi: ["ssshot", 1], senyap: ["ar15shot", 1.05], bawaan: { optik: "acog", laser: "tanpa", grip: "tanpa", senter: "tanpa", peredam: "tanpa" } },
  mcx:    { popor: { samping: [0.0040, 0.2075, 0x281a0f] }, kgPopor: 0.40, g: mc, D: MCMODEL, R: MC_RIG, rel: 0.0413, bwh: -0.0270, zD: 0.025, zS: 0.035, bes: [0.105, -0.352], mul: [-0.404, -0.466], as: 0, zG: -0.215, tnp: [0.001, -0.035, -0.190], zL: -0.285, gS: [0, 0.0040, -0.030],
            kal: "5.56x45", v: 850, mag: 0.489, kg: 3.259, gas: 1.75, kgPeredam: 0.482, bunyi: ["mcshot", 1], senyap: ["ar15shot", 0.95], bawaan: { optik: "acog", laser: "tanpa", grip: "tanpa", senter: "tanpa", peredam: "tanpa" } },
  scarh:  { popor: {}, kgPopor: 0.50, namaPopor: ["POPOR ASLI", "bisa dilipat"], engsel: { pegang: [0, 30, 110], lipat: [19, 0, 207], sumbu: "y", sudut: -180, geser: 0.006, turun: 0.004 }, g: scG, D: SCMODEL, R: SC_RIG, rel: 0.0513, bwh: -0.0302, zD: 0.055, zS: 0.064, bes: [0.150, -0.118], mul: [-0.417, -0.489], as: 0, zG: -0.169, tnp: [0.001, -0.040, -0.190],
            kal: "7.62x51", v: 800, mag: 0.734, kg: 4.314, gas: 1.75, kgPeredam: 0.595, besar: true, bunyi: ["ss3shot", 1], senyap: ["m7shot", 0.93], bawaan: { optik: "elcan", laser: "merah", grip: "tegak", senter: "ada", peredam: "tanpa" } },
  komodo: { popor: { ctr: [0, 0.2600, KU_HITAM], prs: [0, 0.2020, KU_HITAM] }, kgPopor: 0.35, g: km, D: KMMODEL, R: KM_RIG, rel: 0.0319, bwh: -0.0283, zD: 0.012, zS: 0.030, bes: [0.118, -0.325], mul: [-0.463, -0.531], as: 0, zG: -0.206, hitam: true, tnp: [0.001, -0.038, -0.210], zL: -0.245, gS: [0, -0.0047, -0.010],
            kal: "7.62x51", v: 800, mag: 0.684, kg: 4.784, gas: 1.75, kgPeredam: 0.595, besar: true, bunyi: ["mcshot", 0.92], senyap: ["m7shot", 0.97], bawaan: { optik: "holo", laser: "tanpa", grip: "tegak", senter: "tanpa", peredam: "tanpa" } },
  m7:     { popor: { samping: [0.0060, 0.2270, 0x22150c] }, kgPopor: 0.40, g: m7, D: M7MODEL, R: M7_RIG, rel: 0.0463, bwh: -0.0255, zD: 0.035, zS: 0.045, bes: [0.135, -0.284], mul: [-0.336, -0.400], as: 0, zG: -0.180, pinjamMoncong: true, tnp: [0.001, -0.036, -0.165],
            kal: "6.8x51", v: 915, mag: 0.660, kg: 4.460, gas: 1.75, kgPeredam: 0.662, besar: true, bunyi: ["ss3shot", 1.06], senyap: ["m7shot", 1], bawaan: { optik: "xm157", laser: "merah", grip: "miring", senter: "ada", peredam: "ada" } },
  ss3:    { g: s3, D: S3MODEL, R: S3_RIG, rel: 0.0427, bwh: -0.0377, zD: 0.055, zS: 0.050, bes: [0.125, -0.302], mul: [-0.487, -0.564], as: 0, zG: -0.224, hitam: true, tnp: [0.001, -0.047, -0.235], zL: -0.225, gS: [0.005, 0.0050, -0.010],
            kal: "7.62x51", v: 830, mag: 0.734, kg: 6.034, gas: 0.9, kgPeredam: 0.595, besar: true, bunyi: ["ss3shot", 1], senyap: ["m7shot", 0.90], bawaan: { optik: "holo", laser: "tanpa", grip: "tegak", senter: "tanpa", peredam: "tanpa" } },
  ak12:   { popor: { zenitco: [-0.0370, 0.1700, KU_HITAM] }, kgPopor: 0.45, g: a12, D: AK12MODEL, R: A12_RIG, rel: 0.0205, bwh: -0.0445, zD: -0.012, zS: 0.010, bes: [0.034, -0.088], mul: [-0.421, -0.499], as: A12_OFF.y, zG: -0.210, hitam: true, tnp: [0, -0.052, -0.215], pose: "Handguard", zL: -0.165,
            kal: "5.45x39", v: 880, mag: 0.571, kg: 3.871, gas: 0.9, kgPeredam: 0.482, bunyi: ["shot", 1], senyap: ["ar15shot", 1.09], bawaan: { optik: "okp", laser: "tanpa", grip: "miring", senter: "ada", peredam: "tanpa" } },
  // sudut plus = ke KIRI. tali = tali sandang: [ikatan depan, ikatan di popor] (mm), ditarik mengikuti popor
  asval:  { popor: {}, kgPopor: 0.45, namaPopor: ["POPOR ASLI", "bisa dilipat"], engsel: { lipat: [-19.7, 0, 148], sumbu: "y", sudut: 178, geser: -0.004, tali: [[0, -60, -205], [0, -76, 350]] }, g: av, D: AVMODEL, R: AV_RIG, rel: 0.0229, zD: -0.012, zS: 0.008, bes: [0.088, -0.072], hitam: true, hanya: ["optik"],
            kal: "9x39", v: 290, mag: 0.940, kg: 3.740, gas: 1.0, kgPeredam: 0, bunyi: ["valshot", 1], senyap: ["valshot", 1], bawaan: { optik: "okp", laser: "tanpa", grip: "tanpa", senter: "tanpa", peredam: "ada" } }
};
for (const id in KU_SENJATA) {          // pisahkan bagian asli dari badan (tanpa menambah segitiga)
  const S = KU_SENJATA[id], G = S.D.G, R = S.R, total = Math.max(...Object.values(G).map(q => q[0] + q[1]));
  const m = S.g.children.find(c => c.isMesh && c.geometry.index && c.geometry.index.count === total), I = m.geometry.index.array, A = m.geometry.attributes;
  S.bag = {};
  for (const n in G) {
    if (n === "badan") continue; const g = new THREE.BufferGeometry(); for (const k in A) g.setAttribute(k, A[k]);
    g.setIndex(new THREE.BufferAttribute(I.slice(G[n][0], G[n][0] + G[n][1]), 1)); g.computeBoundingBox = kuKotak;
    const o = new THREE.Mesh(g, m.material), gr = S.bag[n] = new THREE.Group(); o.position.copy(m.position); o.frustumCulled = false; gr.add(o); S.g.add(gr);
  }
  const b = m.geometry; b.setIndex(new THREE.BufferAttribute(I.slice(0, G.badan[1]), 1)); b.computeBoundingBox = kuKotak; b.boundingBox = null;
  if (S.engsel) {                        // popor asli digantung pada engselnya
    const P = S.bag.popor, o = P.children[0], lipat = new THREE.Group(); lipat.position.fromArray(S.engsel.lipat).multiplyScalar(0.001); o.position.sub(lipat.position); lipat.add(o); P.add(lipat);
    P.userData = { Q: S.engsel, lipat, mesh: o, x0: lipat.position.x };
  }
  S.pin = {}; S.bawaan.popor = "asli"; S.lipat = false; S.lipatK = 0; S.cfg = Object.assign({}, S.bawaan); if (S.polos) { S.asli = { rest: R.rest }; continue; }
  if (R.reticle.isObject3D) R.reticle.name = "ku-reticle"; if (R.glass) R.glass.name = "ku-kaca";
  for (const c of S.g.children.slice()) if ((c.isMesh && c.material.isMeshBasicMaterial) || (id === "hk416" && c === hkFlipG)) S.bag.optik.add(c);      // lensa, reticle, pantulan kaca, magnifier
  S.asli = { ads: R.ads || TX_ADS, reticle: R.reticle, glass: R.glass || null, rest: R.rest, under: R.under || null, hold: R.hold, flash: R.flash.position.clone(), flashS: R.flashS, flashL: R.flashL, flashK: R.flashK, flashN: R.flashN };
}
for (const id in VM_ROOT) {             // badan senjata padat: sisi dalam ikut digambar, celah kecil tidak lagi tembus pandang. Optik tidak, supaya bidikan tidak terhalang
  let m = null; VM_ROOT[id].traverse(o => { if (o.isMesh && !o.isSkinnedMesh && o.geometry.index && !o.material.transparent && (!m || o.geometry.index.count > m.geometry.index.count)) m = o; });
  if (id !== "m17" && m) { m.material = m.material.clone(); m.material.side = THREE.DoubleSide; }
}
function kuKotak() {                    // kotak batas menurut segitiga yang dipakai saja (titiknya dipakai bersama)
  const P = this.attributes.position, I = this.index.array, b = this.boundingBox = new THREE.Box3(); b.makeEmpty();
  for (let i = 0; i < I.length; i++) b.expandByPoint(_kuV.fromBufferAttribute(P, I[i]));
}
const _kuV = new THREE.Vector3();
const kuHitamM = new Map();
function kuHitam(m) {                   // salinan material: warna pasir dibuat hitam, detail teksturnya tetap
  if (m.isMeshBasicMaterial) return m; let h = kuHitamM.get(m); if (h) return h;
  h = m.clone(); h.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n  diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.30, 0.59, 0.11)) * 0.13 + 0.004);"); };
  h.customProgramCacheKey = () => "ku-hitam"; kuHitamM.set(m, h); return h;
}
function kuPinjam(id, kunci, dari, bag, dx, dy, dz, hitam) {        // salin bagian senjata lain; dibuat sekali, lalu disimpan
  const S = KU_SENJATA[id]; if (S.pin[kunci]) return S.pin[kunci];
  const c = KU_SENJATA[dari].bag[bag].clone(true); c.position.set(dx, dy, dz); c.visible = true;
  if (hitam) c.traverse(o => { if (o.isMesh) o.material = kuHitam(o.material); });
  S.g.add(c); return S.pin[kunci] = c;
}
const KU_TINGGI = 0.038;                // garis bidik pejera besi di atas rel
const kuBesi = new THREE.MeshStandardMaterial({ color: 0x0d0e0f, roughness: 0.62, metalness: 0.35 });
function kuPejera(id) {
  const S = KU_SENJATA[id]; if (S.pin.besi) return S.pin.besi;
  const P = new THREE.Group(), r = S.rel, y = r + KU_TINGGI, [zb, zf] = S.bes; S.g.add(P); S.pin.besi = P;
  for (const z of [zb, zf]) { rb(0.026, 0.008, 0.026, 0.002, kuBesi, P, 0, r + 0.0015, z); rb(0.030, 0.0045, 0.012, 0.0015, kuBesi, P, 0, r - 0.001, z); }
  // belakang: tiang + cincin lubang pisir + pelindung
  rb(0.0075, 0.024, 0.005, 0.0012, kuBesi, P, 0, r + 0.0165, zb); for (const s of [-1, 1]) rb(0.0022, 0.012, 0.008, 0.0008, kuBesi, P, s * 0.0085, r + 0.0105, zb);
  const cin = new THREE.Mesh(new THREE.TorusGeometry(0.0066, 0.0013, 10, 32), kuBesi); cin.position.set(0, y, zb); P.add(cin);
  // depan: tiang bidik di tengah dua sayap
  for (const s of [-1, 1]) { rb(0.0026, 0.026, 0.011, 0.001, kuBesi, P, s * 0.0092, r + 0.018, zf, 0, 0, s * -0.10); rb(0.0026, 0.010, 0.009, 0.001, kuBesi, P, s * 0.0092, y + 0.0015, zf, 0, 0, s * 0.35); }
  rb(0.0070, KU_TINGGI - 0.010, 0.006, 0.001, kuBesi, P, 0, r + (KU_TINGGI - 0.010) / 2, zf); vb(0.0020, 0.012, 0.0020, kuBesi, P, 0, y - 0.006, zf);
  const t = new THREE.Mesh(new THREE.SphereGeometry(0.00085, 8, 6), new THREE.MeshBasicMaterial({ color: 0xf2f2e6, fog: false })); t.position.set(0, y - 0.0012, zf + 0.0013); P.add(t);
  return P;
}
function kuMoncong(id) {                // AR-15 & M7 tanpa peredam: ujung laras + flash hider (dari HK416)
  const S = KU_SENJATA[id]; if (S.pin.moncong) return S.pin.moncong;
  const dz = S.mul[0] - KU_SENJATA.hk416.mul[0], c = kuPinjam(id, "moncong", "hk416", "moncong", 0, S.as, dz, true);
  const l = new THREE.Mesh(new THREE.CylinderGeometry(0.0078, 0.0078, 0.060, 24), mDark); l.rotation.x = Math.PI / 2; l.position.set(0, 0, S.mul[0] + 0.024 - dz); c.add(l); return c;
}
// ----- popor buatan: tiap popor = bagian tetap + bagian yang berputar di engsel (+ pelat bahu AKMS) -----
const kuBintik = ctex(128, 128, x => { const d = x.createImageData(128, 128); for (let i = 0; i < d.data.length; i += 4) { const v = 118 + Math.random() * 20 | 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); });
kuBintik.wrapS = kuBintik.wrapT = THREE.RepeatWrapping;
const kuPoporM = {};
function kuPoporBahan(m, warna) {        // 0 polimer, 1 logam hitam, 2 karet, 3 baja. Warna titik = bayangan celah (AO)
  const k = m + "-" + (m ? 0 : warna); if (kuPoporM[k]) return kuPoporM[k];
  const o = [{ color: warna, specular: warna === KU_HITAM ? 0x0c0c0d : 0x14110e, shininess: 14 }, { color: 0x040405, specular: 0x24262a, shininess: 34 }, { color: 0x020202, specular: 0x070707, shininess: 6 }, { color: 0x111214, specular: 0x60636a, shininess: 55 }][m];
  return kuPoporM[k] = PH_(Object.assign({ vertexColors: true, bumpMap: kuBintik, bumpScale: m === 1 || m === 3 ? 0.00012 : 0.0003 }, o));
}
const kuPoporG = {};
function kuPoporGeo(k) {                 // urai POPORMODEL sekali, dipakai bersama semua senjata
  if (kuPoporG[k]) return kuPoporG[k];
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); }, S = POPORMODEL[k].S;
  return kuPoporG[k] = POPORMODEL[k].L.map(L => {
    const P = dec(L.P, Int16Array), N = dec(L.N, Int8Array), C = dec(L.C, Uint8Array), n = C.length, p = new Float32Array(n * 3), q = new Float32Array(n * 3), c = new Float32Array(n * 3), u = new Float32Array(n * 2);
    for (let i = 0; i < n * 3; i++) { p[i] = P[i] * S; q[i] = N[i] / 127; c[i] = Math.pow(C[i / 3 | 0] / 255, 1.5); }
    for (let i = 0; i < n; i++) { const a = Math.abs(q[i * 3]), b = Math.abs(q[i * 3 + 1]), d = Math.abs(q[i * 3 + 2]), s = 22; if (a >= b && a >= d) { u[i * 2] = p[i * 3 + 2] * s; u[i * 2 + 1] = p[i * 3 + 1] * s; } else if (b >= d) { u[i * 2] = p[i * 3 + 2] * s; u[i * 2 + 1] = p[i * 3] * s; } else { u[i * 2] = p[i * 3] * s; u[i * 2 + 1] = p[i * 3 + 1] * s; } }
    const g = new THREE.BufferGeometry(); for (const [m, a, w] of [["position", p, 3], ["normal", q, 3], ["color", c, 3], ["uv", u, 2]]) g.setAttribute(m, new THREE.BufferAttribute(a, w)); g.setIndex(new THREE.BufferAttribute(dec(L.I, Uint16Array), 1)); return { b: L.b, m: L.m, g };
  });
}
function kuPopor(id, k) {                // pasang popor buatan pada satu senjata (dibuat sekali, lalu disimpan)
  const S = KU_SENJATA[id], kunci = "popor-" + k; if (k === "asli") return S.bag.popor; if (S.pin[kunci]) return S.pin[kunci];
  const [y, z, warna] = S.popor[k], Q = POPORMODEL[k].poros, P = new THREE.Group(), lipat = new THREE.Group(), plat = new THREE.Group(), v = a => new THREE.Vector3(...(a || [0, 0, 0])).multiplyScalar(0.001);
  const a = v(Q && Q.lipat), b = v(Q && Q.plat); P.position.set(0, y, z); P.add(lipat); lipat.position.copy(a); lipat.add(plat); plat.position.copy(b).sub(a);
  for (const L of kuPoporGeo(k)) { const m = new THREE.Mesh(L.g, kuPoporBahan(L.m, warna)); m.frustumCulled = false; if (L.b === "tetap") P.add(m); else if (L.b === "plat") { m.position.copy(b).negate(); plat.add(m); } else { m.position.copy(a).negate(); lipat.add(m); } }
  P.userData = { Q, lipat, plat, plat0: plat.position.clone() }; S.g.add(P); return S.pin[kunci] = P;
}
const kuPoporLipat = (S, k) => k === "asli" ? !!S.engsel : !!KU_POPOR[k].lipat, kuBisaLipat = id => { const S = KU_SENJATA[id]; return !!S && kuPoporLipat(S, S.cfg.popor); };
function kuLipatPose(id, f) {            // f = 0 terbuka .. 1 terlipat
  const S = KU_SENJATA[id]; S.lipatK = f; if (!kuBisaLipat(id)) return; const U = kuPopor(id, S.cfg.popor).userData, r = Math.PI / 180;
  if (U.Q.geser) { U.lipat.position.x = U.x0 + U.Q.geser * f; U.lipat.position.y = -(U.Q.turun || 0) * f; }
  if (U.Q.tali && S.bag.tali) {          // tali sandang: ujung depan tetap, ujung belakang ikut popor (ditarik miring, tanpa menghitung ulang titiknya)
    const [a, b] = U.Q.tali, w = U.Q.sudut * r * f, d = [b[0] - U.Q.lipat[0], b[2] - U.Q.lipat[2]], ex = U.lipat.position.x * 1000 + d[0] * Math.cos(w) - d[1] * Math.sin(w), ez = U.Q.lipat[2] + d[0] * Math.sin(w) + d[1] * Math.cos(w), L = b[2] - a[2], G = S.bag.tali, ky = 1 + 0.15 * f;
    const sx = (ex - a[0]) / L, sy = (b[1] - a[1]) * (1 - ky) / L, sz = (ez - a[2]) / L; G.matrixAutoUpdate = false; G.matrix.set(1, 0, sx, -sx * a[2] / 1000, 0, ky, sy, (a[1] * (1 - ky) - sy * a[2]) / 1000, 0, 0, sz, a[2] * (1 - sz) / 1000, 0, 0, 0, 1); G.matrixWorldNeedsUpdate = true;
  }
  if (U.Q.sumbu === "y") U.lipat.rotation.y = -U.Q.sudut * r * f; else { U.lipat.rotation.x = U.Q.sudut * r * f; const p = f * f * (3 - 2 * f); U.plat.rotation.x = -U.Q.sudutPlat * r * p; U.plat.position.copy(U.plat0); U.plat.position.z += 0.045 * p; }
}
const kuUkurC = {};
function kuUkurPopor(id, k) {            // titik berat, sebaran & ujung popor (z ruang senjata), dari luas permukaannya
  const c = id + k; if (kuUkurC[c]) return kuUkurC[c]; const S = KU_SENJATA[id], E = k === "asli" && S.engsel, L = E ? [[S.bag.popor.userData.mesh.geometry, S.bag.popor.userData.mesh.position.z + E.lipat[2] / 1000]] : k === "asli" ? S.bag.popor.children.map(o => [o.geometry, o.position.z]) : kuPoporGeo(k).map(o => [o.g, S.popor[k][1]]);
  const v = [0, 1, 2].map(() => new THREE.Vector3()), e = new THREE.Vector3(), f = new THREE.Vector3(); let A = 0, s1 = 0, s2 = 0, ujung = -1;
  for (const [g, dz] of L) { const p = g.attributes.position, I = g.index.array; for (let i = 0; i < I.length; i += 3) { for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(p, I[i + j]); const z = (v[0].z + v[1].z + v[2].z) / 3 + dz, a = e.subVectors(v[1], v[0]).cross(f.subVectors(v[2], v[0])).length(); A += a; s1 += a * z; s2 += a * z * z; ujung = Math.max(ujung, z); } }
  const z = s1 / A; return kuUkurC[c] = { z, k2: s2 / A - z * z, ujung, engsel: k === "asli" ? (E ? E.lipat[2] / 1000 : 0) : S.popor[k][1] + (POPORMODEL[k].poros ? POPORMODEL[k].poros.lipat[2] / 1000 : 0) };
}
const kuNama = (id, bag, k) => { const S = KU_SENJATA[id]; if (bag === "popor" && k === "asli") return { nama: (S.namaPopor || ["POPOR ASLI"])[0], info: (S.namaPopor || ["", ""])[1], kg: S.kgPopor || 0 }; const n = S.nama && bag === "optik" && S.nama[k]; return n ? { nama: n[0], info: n[1], kg: n[2] } : KU_PILIHAN[bag][k]; };
const kuBisa = (id, bag) => !!KU_SENJATA[id] && (bag === "popor" ? !!KU_SENJATA[id].popor : !KU_SENJATA[id].hanya || KU_SENJATA[id].hanya.includes(bag));
function kuKg(id, bag, k) { const S = KU_SENJATA[id]; if (bag === "peredam") return k === "ada" ? S.kgPeredam : 0; if (bag === "optik" && k === "besi" && S.pejera) return 0; return kuNama(id, bag, k).kg; }
// ----- titik berat: sigma(m z) / sigma(m) sepanjang laras. z = posisi tiap bagian dari model 3D-nya (meter, minus = moncong) -----
const KU_POLOS = { svd: { kg: 4.52, mag: 0.47 }, m39: { kg: 7.53, mag: 0.734, ujung: -0.66, geser: 0.07 } };      // senjata terkunci: berat siap tembak; geser = titik berat badan digeser ke belakang (M39: handguard aluminium tipis, berat di receiver & teropong)
const kuRig = (id) => AR_RIGS[id] || AK_RIGS[id] || SS_RIGS[id], kuBadanC = {}, kuPusatC = {};
const kuGripZ = (id) => { const R = kuRig(id); return AK_RIGS[id] ? 0.102 + (R.hand || R.rh).z : AR_GRIP_P.z + (AR_RIGS[id] && R.rh ? R.rh.z : 0); };
function kuBadan(id) {                   // badan kosong: titik berat & sebaran dari luas permukaan modelnya (perkiraan), plus ujung popor & tengah magazen
  if (kuBadanC[id]) return kuBadanC[id];
  const R = kuRig(id), S = KU_SENJATA[id], gz = kuGripZ(id), buang = new Set([R.mag, R.flash]); if (S) for (const o of [...Object.values(S.bag), ...Object.values(S.pin)]) buang.add(o);
  const inv = new THREE.Matrix4(), m = new THREE.Matrix4(), v = [0, 1, 2].map(() => new THREE.Vector3()), e = new THREE.Vector3(), f = new THREE.Vector3(); R.root.updateMatrixWorld(true); inv.copy(R.root.matrixWorld).invert();
  let A = 0, s1 = 0, s2 = 0, popor = -1, mz = 0, mn = 0;
  const jalan = (o, mag) => {
    if (!mag && buang.has(o)) return;
    if (o.isMesh && !o.material.isMeshBasicMaterial && ![mGlove, mGloveHi, mSleeve].includes(o.material)) {
      const p = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : p.count; m.multiplyMatrices(inv, o.matrixWorld);
      for (let i = 0; i + 2 < n; i += 3) {
        for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(m);
        const z = (v[0].z + v[1].z + v[2].z) / 3, a = e.subVectors(v[1], v[0]).cross(f.subVectors(v[2], v[0])).length() * (!mag && z > gz + 0.05 ? 0.45 : 1);      // popor polimer / kayu lebih ringan dari receiver & laras
        if (mag) { mz += a * z; mn += a; } else { A += a; s1 += a * z; s2 += a * z * z; popor = Math.max(popor, z); }
      }
    }
    for (const c of o.children) jalan(c, mag);
  };
  jalan(R.root, false); jalan(R.mag, true); const z = s1 / A; return kuBadanC[id] = { z, k2: s2 / A - z * z, popor, magZ: mn ? mz / mn : z };
}
function kuPusat(id, bag) {              // tengah kotak satu bagian asli (z)
  const k = id + bag; if (k in kuPusatC) return kuPusatC[k]; const o = KU_SENJATA[id].bag[bag].children[0], b = new THREE.Box3(); kuKotak.call(o.geometry); b.copy(o.geometry.boundingBox); return kuPusatC[k] = (b.min.z + b.max.z) / 2 + o.position.z;
}
function kuLetak(id, bag, k) {           // z titik berat satu aksesori terpasang; pinjaman: letak pada pemiliknya + geseran
  const S = KU_SENJATA[id], B = S.bag;
  if (bag === "optik") { if (k === S.bawaan.optik) return kuPusat(id, "optik"); if (k === "besi") return S.bes ? (S.bes[0] + S.bes[1]) / 2 : 0; const O = KU_OPTIK[k]; return kuPusat(O.dari, "optik") + (O.zoom ? S.zS : S.zD) - O.z; }
  if (bag === "laser") return B.laser ? kuPusat(id, "laser") : kuPusat("scarh", "laser") + S.zL + 0.199;
  if (bag === "senter") return B.senter ? kuPusat(id, "senter") : kuPusat("ar15", "senter") + S.gS[2];
  if (bag === "grip") return k === S.bawaan.grip && B.grip ? kuPusat(id, "grip") : S.zG;
  return B.peredam ? kuPusat(id, "peredam") : kuPusat(S.besar ? "m7" : "ar15", "peredam") + S.mul[0] + 0.004 + (S.besar ? 0.318 : 0.331);
}
// I = inersia terhadap bahu (kg m2), depan = momen yang ditahan tangan kiri terhadap grip belakang (N m), cg = titik berat di depan grip belakang (m)
function kuSeimbang(id, cfg) {
  const S = KU_SENJATA[id], P = S || KU_POLOS[id], b = kuBadan(id), L = [[P.kg - P.mag - (S && S.popor ? S.kgPopor : 0), b.z + (P.geser || 0), b.k2], [P.mag, b.magZ, 0.002]]; let bahu = b.popor;
  if (S && S.popor) {                    // popor: berat di belakang grip. Terlipat: beratnya pindah ke depan engsel, senjata hanya ditahan kedua tangan (poros dekat grip)
    const u = kuUkurPopor(id, cfg.popor), lipat = S.lipat && cfg === S.cfg && kuPoporLipat(S, cfg.popor); L.push([kuKg(id, "popor", cfg.popor), lipat ? 2 * u.engsel - u.z : u.z, u.k2]); bahu = lipat ? kuGripZ(id) + 0.10 : u.ujung;
  }
  if (S) for (const n in KU_PILIHAN) { if (n === "popor") continue; const kg = kuKg(id, n, cfg[n]); if (kg) L.push([kg, kuLetak(id, n, cfg[n]), 0.001]); }
  let M = 0, s = 0, I = 0; for (const [m, z, k2] of L) { M += m; s += m * z; I += m * (k2 + (z - bahu) * (z - bahu)); }
  const z = s / M, cg = kuGripZ(id) - z; return { M, z, cg, I, k2: I / M, depan: M * 9.81 * cg };
}
const KU_ACUAN = { I: 1.2, depan: 8.5 };      // acuan handling 1,0 (kira-kira senapan 5 kg biasa)
function kuHandling(B, kendali) {        // turunan titik berat ke rasa pegangan (skala game)
  return { cepat: clampV(Math.sqrt(KU_ACUAN.I / B.I), 0.7, 1.3), goyang: clampV(B.depan / KU_ACUAN.depan, 0.3, 2.2) * kendali };
}
// berat & recoil satu susunan: p = m_peluru v + faktor_gas m_mesiu v,  v_mundur = p / M,  E = 1/2 M v_mundur^2  (sama dengan hitung_recoil.py)
// moncong naik = E x kendali grip x (k0^2 / k^2): berat di depan memperbesar jari-jari inersia k, jadi moncong lebih sulit terangkat
function kuHitung(id, cfg) {
  const S = KU_SENJATA[id], [mp, mc] = KU_PELURU[S.kal], diam = cfg.peredam === "ada", B = kuSeimbang(id, cfg), B0 = kuSeimbang(id, S.bawaan), M = B.M;
  const p = (mp + mc * (diam ? 1.0 : S.gas)) * S.v / 1000, v = p / M, g = KU_GRIP[cfg.grip].kendali, Q = KU_POPOR[cfg.popor], lipat = S.lipat && cfg === S.cfg && kuPoporLipat(S, cfg.popor), qk = Q.kendali * (lipat ? KU_LIPAT.kendali : 1), qs = Q.stabil * (lipat ? KU_LIPAT.stabil : 1);
  return Object.assign({ M, v, E: M * v * v / 2, B, kendali: g / KU_GRIP[S.bawaan.grip].kendali * qk * (lipat ? Math.min(1.25, B0.k2 / B.k2) : B0.k2 / B.k2), dengar: id === "asval" ? 0.35 : diam ? 0.5 : 1, zoom: KU_OPTIK[cfg.optik].zoom || 1 }, kuHandling(B, g * qs));
}
function kuTerapkan(id, cfg) {          // pasang susunan aksesori pada model, bidikan, tangan, semburan api, fisika & suara
  const S = KU_SENJATA[id]; if (!S) return; const B = S.bag, R = S.R, A = S.asli, W = WEAPONS.find(w => w.id === id);
  for (const b in KU_PILIHAN) if (!kuBisa(id, b) || !KU_PILIHAN[b][cfg[b]] || (b === "popor" && cfg.popor !== "asli" && !S.popor[cfg.popor])) cfg[b] = S.bawaan[b];
  if (cfg.popor !== S.cfg.popor) S.lipat = false; S.cfg = cfg; for (const k in S.pin) S.pin[k].visible = false; for (const k in B) B[k].visible = false;
  const pasang = (g) => { g.visible = true; return g; };
  if (S.popor) { pasang(cfg.popor === "asli" ? B.popor : kuPopor(id, cfg.popor)); kuLipatPose(id, S.lipat ? 1 : 0); }
  if (S.polos) { R.rest = cfg.popor === "akms" && S.lipat ? new THREE.Vector3(0, 0, KU_REST_AKMS).add(A.rest) : A.rest; kuAngka(id); return; }
  // ----- optik -----
  const O = KU_OPTIK[cfg.optik], asli = cfg.optik === S.bawaan.optik; let ads = A.ads, ret = A.reticle, kaca = A.glass;
  if (asli) pasang(B.optik);
  else if (cfg.optik === "besi") {
    if (S.bes) pasang(kuPejera(id)); const y = S.pejera ? S.pejera[0] : S.rel + KU_TINGGI, z = S.pejera ? S.pejera[1] : S.bes[0];
    ads = { x: 0, y: -y, z: -0.115 - z, ry: 0, rx: 0 }; ret = { material: {} }; kaca = null;
  } else {
    const D = KU_SENJATA[O.dari], dy = S.rel - D.rel, dz = (O.zoom ? S.zS : S.zD) - O.z, g = pasang(kuPinjam(id, "optik-" + cfg.optik, O.dari, "optik", 0, dy, dz, S.hitam && O.zoom && cfg.optik !== "acog"));
    ads = { x: 0, y: D.asli.ads.y - dy, z: D.asli.ads.z - dz, ry: 0, rx: 0 }; ret = g.getObjectByName("ku-reticle"); kaca = g.getObjectByName("ku-kaca") || null;
  }
  R.ads = ads; R.reticle = ret; R.glass = kaca; if (O.zoom) { W.scope = O.zoom; W.adsZoom = 1.15; } else { delete W.scope; delete W.adsZoom; }
  if (B.pejera && cfg.optik !== "besi") pasang(B.pejera); if (B.tali) pasang(B.tali);
  // ----- laser & senter -----
  if (cfg.laser !== "tanpa") { if (B.laser) pasang(B.laser); else { const D = KU_SENJATA.scarh; pasang(kuPinjam(id, "laser", "scarh", "laser", 0, S.rel - D.rel, S.zL + 0.199, S.hitam)); } }
  if (cfg.senter === "ada") pasang(B.senter || kuPinjam(id, "senter", "ar15", "senter", S.gS[0], S.gS[1], S.gS[2], S.hitam));
  // ----- grip & tangan kiri -----
  if (S.zG !== undefined || id === "ss2") {
    let anch = new THREE.Vector3(...S.tnp), pose = S.pose || "Handguard_Firm", tegak = false;
    if (cfg.grip === S.bawaan.grip) { if (B.grip) pasang(B.grip); anch = A.under || A.rest; pose = A.hold || pose; tegak = cfg.grip === "tegak"; }
    else if (cfg.grip === "tegak") {
      const d = S.hitam ? "komodo" : "hk416", D = KU_SENJATA[d], dy = S.bwh - D.bwh, dz = S.zG - D.zG; pasang(kuPinjam(id, "tegak", d, "grip", 0, dy, dz, false));
      anch = D.asli.rest.clone(); anch.y += dy; anch.z += dz; tegak = true;
    } else if (cfg.grip === "miring") { const d = S.hitam ? "ak12" : "ar15", D = KU_SENJATA[d]; pasang(kuPinjam(id, "miring", d, "grip", 0, S.bwh - D.bwh, S.zG - D.zG, false)); }
    if (tegak) pose = "Vertical_Grip"; R.rest = anch; R.hold = pose; if (AR_RIGS[id]) { R.under = tegak ? null : anch; if (R.lu) R.lu.visible = false; }
  }
  // ----- peredam & moncong -----
  const diam = cfg.peredam === "ada", ubah = cfg.peredam !== S.bawaan.peredam; R.flash.position.copy(A.flash); for (const k of ["flashS", "flashL", "flashK", "flashN"]) R[k] = A[k];
  if (S.mul) {
    if (diam) {
      if (B.peredam) pasang(B.peredam);
      else { const d = S.besar ? "m7" : "ar15", rd = S.besar ? -0.318 : -0.331, g = pasang(kuPinjam(id, "peredam", d, "peredam", 0, S.as, S.mul[0] + 0.004 - rd, S.besar)); R.flash.position.set(0, S.as, (S.besar ? -0.483 : -0.476) + g.position.z - 0.006); }
    } else if (B.moncong) pasang(B.moncong); else { pasang(kuMoncong(id)); R.flash.position.set(0, S.as, S.mul[1] - 0.012); }
  }
  if (ubah) { if (diam) { R.flashS = 0.09; R.flashL = 1.0; R.flashK = 0.42; R.flashN = 1; } else { R.flashS = S.besar ? 0.21 : 0.17; R.flashL = 1.8; } }
  kuAngka(id);
}
const KU_REST_AKMS = -0.05;            // AKMS terlipat: pelat bahu ada di bawah handguard, tangan kiri maju sedikit
function kuAngka(id) {                   // ----- angka & suara -----
  const S = KU_SENJATA[id], cfg = S.cfg, W = WEAPONS.find(w => w.id === id), diam = cfg.peredam === "ada", H = kuHitung(id, cfg); Object.assign(FISIKA[id], { v: H.v, E: H.E, kendali: H.kendali }); W.adsCepat = H.cepat; W.goyang = H.goyang;
  delete thumbs[id]; delete IKON[id]; if (S.polos) return;
  W.senyap = H.dengar; W.bunyi = diam ? S.senyap : S.bunyi; W.laser = cfg.laser === "tanpa" ? 0 : KU_LASER[cfg.laser].warna; W.senter = cfg.senter === "ada";
  if (WEAPONS[curW].id === id) adsT = 0;
}
const KU_SIMPAN = "bunker-strike-kustom";
function kuSimpan() { try { const o = {}; for (const id in KU_SENJATA) o[id] = KU_SENJATA[id].cfg; localStorage.setItem(KU_SIMPAN, JSON.stringify(o)); } catch (_) {} }
function kuMuat() { let o = {}; try { o = JSON.parse(localStorage.getItem(KU_SIMPAN) || "{}") || {}; } catch (_) {} for (const id in KU_SENJATA) kuTerapkan(id, Object.assign({}, KU_SENJATA[id].bawaan, o[id]));
  for (const id in KU_POLOS) { const W = WEAPONS.find(w => w.id === id), H = kuHandling(kuSeimbang(id), 1.15); W.adsCepat = H.cepat; W.goyang = H.goyang; }
}

// ---------- laser & senter di dunia ----------
const kuTitik = new THREE.Sprite(new THREE.SpriteMaterial({ map: ctex(64, 64, x => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 31); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.20, "rgba(255,255,255,0.95)"); g.addColorStop(0.34, "rgba(255,255,255,0.38)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }), color: 0xff2418, transparent: true, depthWrite: false, fog: false }));
kuTitik.visible = false; scene.add(kuTitik);
const kuLampu = new THREE.SpotLight(0xfff3dc, 2.6, 26, 0.36, 0.55, 1.2); kuLampu.visible = false; scene.add(kuLampu, kuLampu.target);
let kuGoyX = 0, kuGoyY = 0, kuGoyT = 0;
function kuGoyang(dt) {                  // bidikan bergoyang pelan saat membidik: makin berat ke depan makin besar, jongkok setengahnya. Rata-ratanya nol, tidak menggeser bidikan
  const W = WEAPONS[curW], a = 0.0009 * (W.goyang || 1) * adsT * (crouching ? 0.5 : 1); kuGoyT += dt;
  const x = (Math.sin(kuGoyT * 1.3) + 0.45 * Math.sin(kuGoyT * 2.9 + 1)) * a, y = (Math.sin(kuGoyT * 1.9 + 2) + 0.4 * Math.sin(kuGoyT * 3.7)) * a;
  pAngle += x - kuGoyX; pPitch = clampV(pPitch + y - kuGoyY, -1.45, 1.45); kuGoyX = x; kuGoyY = y;
}
let kuLaserOn = true, kuSenterOn = false;
function kuTombolSenter() { if (!WEAPONS[curW].senter) return; kuSenterOn = !kuSenterOn; sfx("click", { vol: 0.5 }); }
function kuTombolLaser() { if (!WEAPONS[curW].laser) return; kuLaserOn = !kuLaserOn; sfx("click", { vol: 0.5 }); }
// ----- lipat / buka popor saat main: [O], hanya keyboard (tidak ada tombolnya di HP). LIPAT_T tick: tangan kiri ke popor -> ayun -> kembali -----
const LIPAT_T = 54, LIP = { w: [[0, 0], [14, 1], [38, 1], [54, 0]], f: [[14, 0], [32, 1]], tangan: [[2, 0], [13, 1], [35, 1], [51, 0]] };
// popor yang melipat ke KANAN: tangan kanan lepas dari grip -> pegang popor dekat engsel -> ayun -> kembali ke grip. Tangan kiri tetap di depan
const LIP_KA = { T: 38, w: [[0, 0], [9, 1], [25, 1], [38, 0]], f: [[9, 0], [25, 1]], tangan: [[1, 0], [9, 1], [25, 1], [36, 0]] };
const kuLipKanan = S => S.cfg.popor === "asli" && !!S.engsel && S.engsel.sudut < 0;
let lipOn = false, lipT = 0;
function kuTombolLipat() {
  const id = WEAPONS[curW].id, S = KU_SENJATA[id]; if (!isRunning || document.documentElement.classList.contains("mobile") || lipOn || swapT > 0 || medT > 0 || isReloading || isFiring || inspOn || !kuBisaLipat(id)) return;
  lipOn = true; lipT = 0; S.lipat = !S.lipat; sfx("draw", { vol: 0.35 });
}
function kuLipatTick() {
  if (!lipOn) return; lipT++; const ka = kuLipKanan(KU_SENJATA[WEAPONS[curW].id]); if (lipT === (ka ? 9 : 13)) sfx("click", { vol: 0.6 }); if (lipT === (ka ? 25 : 32)) sfx("armagin", { vol: 0.55 });
  if (lipT >= (ka ? LIP_KA.T : LIPAT_T)) { lipOn = false; const id = WEAPONS[curW].id; kuTerapkan(id, KU_SENJATA[id].cfg); }
}
function kuLipatBatal() { lipOn = false; for (const id in KU_SENJATA) if (KU_SENJATA[id].lipat) { KU_SENJATA[id].lipat = false; kuTerapkan(id, KU_SENJATA[id].cfg); } }      // awal pertandingan: semua popor terbuka
const kuLipT = () => clampV(lipT - 1 + renderAlpha, 0, LIPAT_T);
function kuLipatTangan(H) {              // tangan kiri memegang ujung popor dan ikut ayunannya (ruang root senjata)
  const id = WEAPONS[curW].id, S = KU_SENJATA[id], asli = S.cfg.popor === "asli", w = kf(kuLipT(), LIP.tangan); if (w <= 0) return;
  const P = kuPopor(id, S.cfg.popor), U = P.userData, bawah = U.Q.sumbu === "x", u = kuUkurPopor(id, S.cfg.popor); P.updateMatrixWorld(true);
  _lipV.set(0, bawah ? -0.036 : -0.030, u.ujung - (asli ? 0 : S.popor[S.cfg.popor][1]) - (bawah ? 0.03 : 0.035)).sub(U.lipat.position); U.lipat.localToWorld(_lipV); VM_ROOT[id].worldToLocal(_lipV);
  if (bawah) _lipV.y -= 0.018; else _lipV.x -= 0.020;
  handTo(H, bawah ? "Handguard" : "Magazine", _lipV, null, w);
}
const _lipV = new THREE.Vector3(), _lipQ = new THREE.Quaternion(), _lipE = new THREE.Euler();
function kuLipatTanganKanan(H) {        // telapak kanan di atas popor, pergelangan berputar dari 25 ke -45 derajat selama ayunan
  const id = WEAPONS[curW].id, S = KU_SENJATA[id], w = kf(kuLipT(), LIP_KA.tangan); if (w <= 0) return;
  const P = S.bag.popor, U = P.userData, g = S.engsel.pegang; P.updateMatrixWorld(true);
  _lipV.set((g[0] - S.engsel.lipat[0]) / 1000, g[1] / 1000, g[2] / 1000); U.lipat.localToWorld(_lipV); VM_ROOT[id].worldToLocal(_lipV);
  handTo(H, "AK_Rack", _lipV, _lipQ.setFromEuler(_lipE.set(0, (25 - 70 * S.lipatK) * Math.PI / 180, 0)), w);
}
function kuSiapkan() {                  // awal main: siapkan shader lampu senter supaya tidak tersendat saat pertama dinyalakan
  if (!loadout.some(i => WEAPONS[i].senter)) { kuSenterOn = false; return; }
  kuLampu.visible = true; renderer.compile(scene, cam); kuLampu.visible = false;
}
function kuDunia() {
  const W = WEAPONS[curW], siap = isRunning && swapT === 0, pB = pPitch + punch, fx = Math.cos(pAngle) * Math.cos(pB), fy = Math.sin(pB), fz = Math.sin(pAngle) * Math.cos(pB);
  kuLampu.visible = !!(W.senter && kuSenterOn && siap);
  if (kuLampu.visible) { kuLampu.position.set(camX - fz * 0.10, camY - 0.08, camZ + fx * 0.10); kuLampu.target.position.set(camX + fx * 10, camY + fy * 10, camZ + fz * 10); }
  kuTitik.visible = false; if (!W.laser || !kuLaserOn || !siap || isReloading || inspK > 0 || lariK > 0.3) return;
  let d = rayWorld(camX, camY, camZ, fx, fy, fz, 60); for (const e of enemies) if (e.state !== AI_DEAD) d = Math.min(d, rayEnemy(e, camX, camY, camZ, fx, fy, fz));
  if (!(d < 60)) return; d = Math.max(0.1, d - 0.06); kuTitik.visible = true; kuTitik.material.color.setHex(W.laser); kuTitik.position.set(camX + fx * d, camY + fy * d, camZ + fz * d); kuTitik.scale.setScalar(0.016 + d * 0.026 / (1 + 1.2 * adsT));
}

// gambar senjata (tampak samping, tanpa tangan) untuk layar pilih senjata. null = tekstur belum selesai dimuat
const THUMB_W = 300, THUMB_H = 124;
function weaponThumb(id, bg) {
  const root = VM_ROOT[id], hands = [mGlove, mGloveHi, mSleeve], meshes = [], hidden = [];
  let ready = true;
  const lihat = f => root.children.forEach(q => q.traverseVisible(f));      // bagian yang dilepas (kustomisasi) tidak ikut
  lihat(o => {
    if (o.isSprite || (o.isMesh && (hands.includes(o.material) || o.material.isMeshBasicMaterial))) { if (o.visible) { hidden.push(o); o.visible = false; } }
    else if (o.isMesh) { meshes.push(o); for (const k of ["map", "normalMap", "specularMap"]) if (o.material[k] && !o.material[k].image) ready = false; }
  });
  let out = null;
  if (ready) {
    const pos = root.position.clone(), rot = root.rotation.clone(), vis = {}, sunPos = vmSunL.position.clone();
    root.position.set(0, 0, 0); root.rotation.set(0, 0, 0);
    for (const k in VM_ROOT) { vis[k] = VM_ROOT[k].visible; VM_ROOT[k].visible = k === id; }
    for (const H of HANDS) H.mesh.visible = false;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3(), b = new THREE.Box3();
    for (const m of meshes) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); box.union(b.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld)); }
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()), asp = VIEW_W / VIEW_H;
    const hw = Math.max(s.z / 2, s.y / 2 * THUMB_W / THUMB_H) * 1.06;
    const oc = new THREE.OrthographicCamera(-hw, hw, hw / asp, -hw / asp, 0.01, 4); oc.position.set(c.x + 2, c.y, c.z); oc.rotation.y = Math.PI / 2;   // dari kanan, moncong ke kanan
    const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
    vmSunL.position.set(0.8, 1.0, 0.3); renderer.setClearColor(bg === undefined ? 0x6b7482 : bg, 1); renderer.render(vmScene, oc);
    const src = renderer.domElement, sh = src.width * THUMB_H / THUMB_W;
    out = mkCanvas(THUMB_W, THUMB_H, x => x.drawImage(src, 0, (src.height - sh) / 2, src.width, sh, 0, 0, THUMB_W, THUMB_H));
    renderer.setClearColor(cc, ca); vmSunL.position.copy(sunPos); root.position.copy(pos); root.rotation.copy(rot);
    for (const k in VM_ROOT) VM_ROOT[k].visible = vis[k];
    for (const H of HANDS) H.mesh.visible = TANGAN_BARU;
  }
  for (const o of hidden) o.visible = true;
  return out;
}

function swapVisual() {
  if (medT > 0) { const t = medT - 1 + renderAlpha, f = clampV(Math.min(t / SWAP_DOWN, (MED_LAMA - t) / SWAP_UP), 0, 1); return f * f * (3 - 2 * f); }      // memakai medical kit: senjata diturunkan
  if (swapT <= 0) return 0;
  const t = swapT - 1 + renderAlpha;
  let f = t < SWAP_DOWN ? t / SWAP_DOWN : 1 - (t - SWAP_DOWN) / SWAP_UP;
  f = clampV(f, 0, 1); return f * f * (3 - 2 * f);
}

// =====================================================================
//  POSE LARI - meniru video "References/Running Pattern.mp4" (30 fps), berlaku untuk semua senjata
//  Senapan rendah melintang, moncong ke kiri. Diukur dari video dengan melacak optik: satu ayunan = 18 frame (0,6 dtk),
//  kiri-kanan sekali dan naik-turun dua kali per ayunan (angka 8), titik terendah 30 derajat setelah ujung ayunan = kaki menapak.
//  Sudut dalam derajat, letak dalam meter (ruang kamera). ax/ay = lebar ayunan; ayunYaw/ayunMiring = senapan ikut berputar.
//  Hanya tampilan: kecepatan, peluru, dan tombol tidak berubah. Menembak, zoom, reload, dst. langsung kembali ke pose siap.
// =====================================================================
const LARI = {
  p: [-0.053, -0.153, -0.33], yaw: 46, tunduk: -4, miring: -11, guling: 8,
  ax: 0.051, ay: 0.023, az: 0.010, ayunYaw: 5, ayunMiring: 6, ayunGuling: 4,
  fase: Math.PI / 6, omega: Math.PI * 2 / 0.6, awal: 0.45,             // awal = ayunan pertama lebih lebar, lalu mereda
  masuk: 0.32, keluar: 0.20, siaga: 0.10, tunggu: 0.12, jeda: 0.55,    // detik: turun, naik, naik karena menembak/zoom, jeda sebelum turun, jeda sesudah menembak
  angkat: 0.035, kepalaY: 0.007, kepalaR: 0.006,
  kencang: 0.75, cepat: 0.18,                                           // [Shift]: ayunan 75% lebih lebar, langkah 18% lebih cepat
  sikuL: new THREE.Vector3(-0.26, -0.50, -0.12), sikuR: new THREE.Vector3(0.34, -0.42, 0.02)
};
const LARI_P = Object.assign({}, LARI, { p: [-0.010, -0.105, -0.36], yaw: 34, tunduk: 8, miring: -10, guling: 8, ax: 0.034, ay: 0.018, ayunYaw: 4, ayunMiring: 4 });      // pistol: dua tangan di depan dada
const LARI_GESER = { ak47: [0.030, 0.034], ss1: [0.030, 0.034], trax47: [0.012, 0.014], ak12: [0.010, 0.010], asval: [0.010, 0.012] };      // [kanan, atas] senapan tanpa optik / optik rendah: diangkat supaya tetap terlihat
let lariK = 0, lariPh = 0, lariT = 0, lariV = 0, lariMaju = false, lariJeda = 0, lariS = 0;      // lariS: 0 = lari biasa, 1 = lari kencang [Shift]
const lariHalus = () => lariK * lariK * (3 - 2 * lariK), lariKuat = () => 1 + LARI.kencang * lariS * lariS * (3 - 2 * lariS);
const lariSibuk = () => isFiring || mouseDown || isReloading || adsHeld || adsT > 0.05 || inspOn || inspK > 0 || lipOn || swapT > 0 || medT > 0;
// maju = senjata otomatis mengayun. Lari kencang (ayunan lebih kuat): tahan [Shift]; HP / stik PS5: dorong analog penuh ke depan
const lariTombol = () => !!(keys["ShiftLeft"] || keys["ShiftRight"]) || (typeof TOUCH !== "undefined" && TOUCH.f > 0.85) || (typeof PAD !== "undefined" && PAD.f > 0.85);
function lariTick(dt) {
  if (!playerMoving) lariV = 0;
  const sibuk = lariSibuk(); if (isFiring || mouseDown || adsHeld) lariJeda = LARI.jeda; else if (lariJeda > 0) lariJeda -= dt;
  const ingin = playerMoving && lariMaju && lariV > 2.8 && !crouching && !sibuk && lariJeda <= 0 && Math.abs(intip) < 0.1;
  lariS = clampV(lariS + (ingin && lariTombol() ? dt : -dt) / 0.30, 0, 1);
  if (ingin) {
    lariT += dt; if (lariK === 0) lariPh = 0;
    if (lariT > LARI.tunggu) lariK = Math.min(1, lariK + dt / LARI.masuk);
  } else { lariT = 0; lariK = Math.max(0, lariK - dt / (sibuk ? LARI.siaga : LARI.keluar)); }
  if (lariK > 0 && onGround) {                                          // di udara ayunan berhenti
    const n = Math.floor((lariPh - LARI.fase) / Math.PI); lariPh += dt * LARI.omega * clampV(lariV / 4.6, 0.75, 1.1) * (1 + LARI.cepat * lariS);
    if (lariK > 0.5 && Math.floor((lariPh - LARI.fase) / Math.PI) !== n) sfx("step", { vol: 0.65 + 0.25 * lariS, pan: Math.cos(lariPh) > 0 ? 0.12 : -0.12 });
  }
}
const LARI_NOL = [0, 0], _lrA = new THREE.Quaternion(), _lrB = new THREE.Quaternion(), _lrC = new THREE.Quaternion(), _lrE = new THREE.Euler(), _lrP = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0 };
function lariPose(px, py, pz, rx, ry, rz, S, BS) {      // campur pose siap -> pose lari
  const K = lariHalus(), d = Math.PI / 180, A = lariKuat(), b = A + S.awal * Math.exp(-Math.max(0, lariT - S.tunggu) / 0.45), c = Math.cos(lariPh), n = Math.cos(2 * (lariPh - S.fase)), P = _lrP, G = LARI_GESER[WEAPONS[curW].id] || LARI_NOL;
  _lrA.setFromEuler(_lrE.set(rx, ry, rz));
  _lrB.setFromAxisAngle(_hZ, (S.miring - S.ayunMiring * A * c) * d).multiply(_lrC.setFromAxisAngle(_hX, (S.tunduk + 1.5 * A * n) * d))
    .multiply(_lrC.setFromAxisAngle(INSP_Y, (S.yaw - S.ayunYaw * A * c) * d + vmSwayX * 1.2)).multiply(_lrC.setFromAxisAngle(_hZ, (S.guling + S.ayunGuling * A * c) * d));
  _lrA.slerp(_lrB, K); _lrE.setFromQuaternion(_lrA);
  const naik = Math.sin(Math.PI * K) * S.angkat;                       // senapan terangkat sedikit di tengah perpindahan, seperti di video
  P.x = px + (S.p[0] + G[0] + BS.x - AR_BASE.x + S.ax * b * c + vmSwayX * 0.8 - px) * K;
  P.y = py + (S.p[1] + G[1] - S.ay * b * n - vmAir * 0.03 + vmSwayY * 0.6 - py) * K + naik;
  P.z = pz + (S.p[2] + S.az * A * c - pz) * K;
  if (S === LARI_P) P.x += (AR_BASE.x - BS.x) * K;
  P.rx = _lrE.x; P.ry = _lrE.y; P.rz = _lrE.z; return P;
}

function renderViewmodel(dt) {
  if (!inspOn && inspK > 0) inspK = Math.max(0, inspK - dt * 7);      // inspection dibatalkan: kembali ke pose siap dalam +/-0,14 detik
  vmClock += dt;
  if (vmLastAng === null) { vmLastAng = pAngle; vmLastPitch = pPitch; }
  const dAng = wrapAngle(pAngle - vmLastAng), dPit = pPitch - vmLastPitch; vmLastAng = pAngle; vmLastPitch = pPitch;
  if (dt > 0) {
    const cp = WEAPONS[curW].adsCepat || 1, lb = 1 / cp;                   // inersia besar: senjata tertinggal lebih jauh dan lebih lambat menyusul saat menoleh
    vmSwayX += (-vmSwayX) * Math.min(1, dt * 7 * cp); vmSwayY += (-vmSwayY) * Math.min(1, dt * 7 * cp);
    vmSwayX = clampV(vmSwayX - dAng * 0.22 * lb, -0.05 * lb, 0.05 * lb); vmSwayY = clampV(vmSwayY + dPit * 0.22 * lb, -0.04 * lb, 0.04 * lb);
    vmBobAmp += (((playerMoving && onGround) ? 1 : 0) - vmBobAmp) * Math.min(1, dt * 8);
    vmPh += dt * (crouching ? 6.5 : 10) * vmBobAmp;
    vmAir += ((onGround ? 0 : 1) - vmAir) * Math.min(1, dt * 8);
  }

  const wid = WEAPONS[curW].id, isPis = wid === "m17", isAR = isARType(wid), rig = AR_RIGS[wid], akRig = AK_RIGS[wid] || AK_RIG;
  for (const id in VM_ROOT) VM_ROOT[id].visible = id === wid;
  const isSS = isSSType(wid), BS = isSS ? SS_BASE : isPis ? P_BASE : isAR ? AR_BASE : (akRig.base || VM_BASE), AD = isSS ? SS_RIGS[wid].ads : isPis ? P_ADS : isAR ? rig.ads : akRig.ads || (akRig === TX_RIG ? TX_ADS : ADS);
  const A = adsT, nA = (1 - 0.85 * A) * (1 - lariHalus());
  let px = BS.x + (AD.x - BS.x) * A, py = BS.y + (AD.y - BS.y) * A, pz = BS.z + (AD.z - BS.z) * A;
  let rx = BS.rx + (AD.rx - BS.rx) * A, ry = BS.ry + (AD.ry - BS.ry) * A, rz = 0;
  px += (Math.cos(vmPh) * 0.0055 * vmBobAmp + vmSwayX * 0.6) * nA; py += (Math.abs(Math.sin(vmPh)) * 0.006 * vmBobAmp - vmAir * 0.02 + Math.sin(vmClock * 1.7) * 0.0012 + vmSwayY * 0.5) * nA;
  rz += Math.cos(vmPh) * 0.012 * vmBobAmp * nA; ry += vmSwayX * 0.5 * nA; rx += (vmSwayY * 0.4 - vmAir * 0.03) * nA;
  rx -= clampV((WEAPONS[curW].goyang || 1) - 1, -0.5, 1) * 0.022 * nA;      // berat di depan: moncong sedikit turun saat siap
  // ganti senjata: turunkan ke bawah layar lalu angkat senjata baru
  const sw = swapVisual();
  py -= sw * 0.22; rx -= sw * 0.75; pz += sw * 0.05; rz += sw * 0.15;
  if (lipOn) {                           // lipat popor: senapan didorong ke depan, moncong ke kiri, supaya popornya terlihat
    const S = KU_SENJATA[wid], ka = kuLipKanan(S), J = ka ? LIP_KA : LIP, t = kuLipT(), w = kf(t, J.w), f = kf(t, J.f), bw = S.cfg.popor === "akms"; kuLipatPose(wid, S.lipat ? f : 1 - f);
    if (ka) { px -= w * 0.096; py += w * 0.033; pz -= w * 0.138; ry -= w * 0.372; rx += w * 0.06; rz -= w * 0.06; } else {      // lipat ke kanan: moncong ke kanan, sisi kanan terlihat
    px += w * (bw ? -0.07 : -0.03); py += w * (bw ? 0.085 : 0.045); pz -= w * 0.23; ry += w * (bw ? 0.75 : 0.60); rx += w * 0.10; rz += w * (bw ? -0.10 : 0.12); }
  }
  rz -= intip * 0.07 * nA; px += intip * 0.008 * nA;      // mengintip: senapan ikut miring sedikit lebih dari kepala

  if (lariK > 0) { const P = lariPose(px, py, pz, rx, ry, rz, isPis ? LARI_P : LARI, BS); px = P.x; py = P.y; pz = P.z; rx = P.rx; ry = P.ry; rz = P.rz; }      // berlari: senjata rendah melintang

  if (isSS) ssVM(dt, px, py, pz, rx, ry, rz, SS_RIGS[wid]);
  else if (isPis) pistolVM(dt, px, py, pz, rx, ry, rz);
  else if (isAR) arVM(dt, px, py, pz, rx, ry, rz, rig);
  else akVM(dt, px, py, pz, rx, ry, rz, akRig);

  // selongsong & magazen jatuh
  for (const pool of [brassPool, pBrassPool]) for (const b of pool) if (b.life > 0 && dt > 0) {
    b.life -= dt; b.vel.y -= 9.8 * dt; b.position.addScaledVector(b.vel, dt);
    b.rotation.x += b.spin.x * dt; b.rotation.y += b.spin.y * dt; b.rotation.z += b.spin.z * dt; if (b.life <= 0) b.visible = false;
  }
  for (let i = droppedMags.length - 1; i >= 0; i--) {
    const m = droppedMags[i];
    if (dt > 0) {
      m.life -= dt; m.vel.y -= 9.8 * dt; m.position.addScaledVector(m.vel, dt);
      m.rotation.x += m.spin.x * dt; m.rotation.y += m.spin.y * dt; m.rotation.z += m.spin.z * dt;
    }
    if (m.life <= 0 || m.position.y < -1.2) { vmScene.remove(m); droppedMags.splice(i, 1); }
  }

  renderer.autoClear = false; renderer.clearDepth(); renderer.render(vmScene, vmCam); renderer.autoClear = true;
}

// ---------------------------------------------------------------------
//  STATE GAME
// ---------------------------------------------------------------------
let isRunning = false;
let isGameOver = false;
let adsHeld = false, adsT = 0, stepAcc = 0;
const ADS_ZOOM = 1.5;

let pX = SPAWN_X, pY = SPAWN_Y, pAngle = SPAWN_ANGLE, pPitch = 0;
let pFeet = 0, pVY = 0, onGround = true, eyeY = 0.9, playerMoving = false;
let crouching = false, eyeOff = EYE;
let camX = 0, camY = 0, camZ = 0;
// mengintip di sudut tembok: tahan [Q] = miring ke kiri (berlawanan jarum jam), [E] = ke kanan (searah jarum jam).
// Hanya kepala & senjata yang bergeser: peluru, laser, senter dan pandangan musuh memakai letak kepala (camX, camY, camZ), badan tetap di balik tembok
const INTIP_GESER = 0.32, INTIP_SUDUT = 0.26, INTIP_TURUN = 0.035;
let intip = 0, intipGeser = 0;           // -1 kiri .. 1 kanan; geseran kepala (meter)
function updateIntip(dt) {
  const mau = onGround && !lipOn ? (keys["KeyE"] ? 1 : 0) - (keys["KeyQ"] ? 1 : 0) : 0;
  intip += (mau - intip) * Math.min(1, dt * 11); if (!mau && Math.abs(intip) < 0.003) intip = 0;
  const s = Math.sign(intip), rx = -Math.sin(pAngle) * s, rz = Math.cos(pAngle) * s, mx = Math.abs(intip) * INTIP_GESER; let m = 0;
  while (m < mx && !blockedAt(pX + rx * (m + 0.02), pY + rz * (m + 0.02), eyeY - 0.12 - STEP, 0.12, STEP + 0.24)) m += 0.02;      // kepala tidak menembus tembok
  intipGeser = s * Math.min(m, mx);
}
let playerHP = 100;
let damageFlashTimer = 0;
let score = 0;
let punch = 0, hitMarkerTimer = 0, hitMarkerKill = false;
const dmgIndicators = [];

let ammoCount = MAX_AMMO;
let isFiring = false;
let fireStep = 0;
let isReloading = false;
let reloadTimer = 0;
let bobTimer = 0;
let gunIdx = 0, gunOffX = 0, gunOffY = 0;
let curW = 0, swapT = 0, swapTo = -1;      // senjata aktif (indeks WEAPONS) & status ganti senjata
let loadout = [0, 1];                      // senjata yang dibawa (indeks WEAPONS), tombol [1] dan [2]
let boxKills = 0;                          // musuh dibunuh sejak tukar senjata terakhir
let matchStarted = false, lockerMode = "", lockerPick = [];   // lockerMode: "" tertutup, "start" sebelum main, "box" di kotak hijau
let trigLock = false;                                  // senjata semi-otomatis: harus lepas pelatuk dulu
let reloadEmpty = false, reloadLen = 56;
let slotMsg = "", slotMsgT = 0, lastWheel = 0;

const AI_PATROL = 0;
const AI_CHASE = 1;
const AI_ATTACK = 2;
const AI_DEAD = 3;
const ENEMY_COUNT = 2;      // jumlah musuh hidup bersamaan (ubah sesukamu)
const ENEMY_HP = 60;
const ENEMY_DMG = 7;        // damage per peluru musuh yang kena
const ATTACK_RANGE = 17;
const ENEMY_SIGHT = 24;
const HEARD_RANGE = 30;

const keys = {};
let mouseDown = false;

window.addEventListener("keydown", (e) => {
  keys[e.code] = true;
  if (e.code === "Space" && isRunning) e.preventDefault();
  if (e.code === "KeyR" && isRunning) triggerReload();
  if (e.code === "KeyI" && isRunning && !e.repeat) triggerInspect();
  if (e.code === "KeyT" && isRunning && !e.repeat) kuTombolSenter();
  if (e.code === "KeyL" && isRunning && !e.repeat) kuTombolLaser();
  if (e.code === "KeyO" && isRunning && !e.repeat) kuTombolLipat();
  if (e.code === "KeyM") audioToggleMute();
  if (BESAR && isRunning) { if (e.code === "KeyN" && !e.repeat) BESAR.petaPenuh = !BESAR.petaPenuh; if (e.code === "KeyX") geserNol(1); if (e.code === "KeyZ") geserNol(-1); }      // peta besar; setelan jarak teropong
  if ((e.code === "ControlLeft" || e.code === "ControlRight") && isRunning) triggerShoot();
  if (isRunning) {
    const no = /^(Digit|Numpad)([1-5])$/.exec(e.code);
    if (e.code === "Tab") { e.preventDefault(); if (!e.repeat) bukaMenuAlat(); }
    else if (no) { if (!e.repeat) pakaiSlot(no[2] - 1); }
    else if (menuAlat && (e.code === "ArrowLeft" || e.code === "ArrowRight")) geserAlat(e.code === "ArrowLeft" ? -1 : 1);
    else if (menuAlat && e.code === "Enter") pakaiSlot(pilihAlat);
    else if (e.code === "KeyF" && !e.repeat) bukaKotak();
  } else if (lockerMode === "box" && !e.repeat && (e.code === "KeyF" || e.code === "Escape")) lanjutMain();
});

window.addEventListener("keyup", (e) => {
  keys[e.code] = false;
  if (!mouseDown && !keys["ControlLeft"] && !keys["ControlRight"]) trigLock = false;
});

window.addEventListener("wheel", (e) => {
  if (!isRunning || e.deltaY === 0) return;
  const now = performance.now(); if (now - lastWheel < 140) return; lastWheel = now; if (menuAlat) { geserAlat(e.deltaY > 0 ? 1 : -1); return; } if (BESAR && adsT > 0.3) { geserNol(e.deltaY < 0 ? 1 : -1); return; }      // membidik di map besar: roda = setelan jarak
  switchWeapon(otherWeapon());
}, { passive: true });

// ---------- equipment: slot 1-2 senjata, slot 3-5 medical kit (hanya Death Match) ----------
const MED_JUMLAH = 3, MED_PULIH = 20, MED_LAMA = 150;      // banyaknya kit, HP yang dipulihkan tiap kit, lama memakai (tick, 60 = 1 detik)
let medkit = new Array(MED_JUMLAH).fill(true), medT = 0, medSlot = 0, menuAlat = false, pilihAlat = 0;
const MED_PULIH_RAID = 35, bawaKit = () => avi() ? raidAktif() : !latihan(), pulihKit = () => avi() ? MED_PULIH_RAID : MED_PULIH;      // medical kit: Death Match, dan Army vs Insurgent di map yang punya misi RAID
const jumlahSlot = () => 2 + (bawaKit() ? MED_JUMLAH : 0);
function pesanSlot(t) { slotMsg = t; slotMsgT = 100; }
function pakaiMedkit(i) {
  if (!isRunning || isGameOver || !bawaKit() || lipOn || swapT > 0 || medT > 0) return;
  if (!medkit[i]) { sfx("click"); pesanSlot("MEDICAL KIT SLOT " + (i + 3) + " SUDAH DIPAKAI"); return; }
  if (playerHP >= 100) { sfx("click"); pesanSlot("HP MASIH PENUH"); return; }
  isReloading = false; reloadTimer = 0; isFiring = false; fireStep = 0; inspOn = false; medSlot = i; medT = 1; sfx("draw", { vol: 0.6 });
}
function medTick() {                       // true = sedang memakai kit, senjata tidak bisa dipakai
  if (medT <= 0) return false;
  medT++; if (medT === 40) sfx("pmagout", { vol: 0.6 }); else if (medT === 95) sfx("pmagin", { vol: 0.6 });
  if (medT > MED_LAMA) { medT = 0; medkit[medSlot] = false; const h = Math.min(100, playerHP + pulihKit()); pesanSlot("+" + Math.round(h - playerHP) + " HP   |   SISA KIT: " + medkit.filter(Boolean).length); playerHP = h; sfx("draw", { vol: 0.8 }); }
  return true;
}
function pakaiSlot(i) { if (i < 0 || i >= jumlahSlot()) return; if (i < 2) switchWeapon(loadout[i]); else pakaiMedkit(i - 2); menuAlat = false; }
function bukaMenuAlat() { if (!isRunning || isGameOver) return; menuAlat = !menuAlat; if (menuAlat) { pilihAlat = Math.max(0, loadout.indexOf(heldWeapon())); adsHeld = mouseDown = false; } sfx("click", { vol: 0.5 }); }
function geserAlat(a) { const n = jumlahSlot(); pilihAlat = (pilihAlat + a + n) % n; sfx("click", { vol: 0.3 }); }
const kotakSlot = i => i < 2 ? [VIEW_W - 13 - (jumlahSlot() - 2) * 43 - (2 - i) * 59, 46, 56, 34] : [VIEW_W - 13 - (jumlahSlot() - i) * 43, 46, 40, 34];
const kartuAlat = i => { const n = jumlahSlot(), w = Math.min(140, (VIEW_W - 60) / 5 - 8); return [VIEW_W / 2 - n * (w + 8) / 2 + 4 + i * (w + 8), typeof MOBILE !== "undefined" && MOBILE ? 134 : VIEW_H / 2 + 44, w, 104]; };      // di HP lebih tinggi supaya tidak tertutup tombol sentuh
function ketukAlat(x, y) {                 // layar sentuh: ketuk bar slot = buka menu, ketuk kartu = pakai, ketuk di luar = tutup
  const kena = (k, p) => x >= k[0] - p && x <= k[0] + k[2] + p && y >= k[1] - p && y <= k[1] + k[3] + p;
  if (menuAlat) { for (let i = 0; i < jumlahSlot(); i++) if (kena(kartuAlat(i), 4)) { pakaiSlot(i); return true; } menuAlat = false; return true; }
  for (let i = 0; i < jumlahSlot(); i++) if (kena(kotakSlot(i), 8)) { bukaMenuAlat(); pilihAlat = i; return true; } return false;
}
function gambarKit(x, y, s, ada) {         // tas medis: kotak putih, palang merah
  ctx.globalAlpha = ada ? 1 : 0.25; ctx.fillStyle = "#c9ccd6"; ctx.fillRect(x - s * 0.22, y - s * 0.52, s * 0.44, s * 0.14); ctx.fillStyle = "#f3f4f6"; ctx.fillRect(x - s * 0.62, y - s * 0.42, s * 1.24, s * 0.88);
  ctx.fillStyle = "#d62828"; ctx.fillRect(x - s * 0.1, y - s * 0.28, s * 0.2, s * 0.6); ctx.fillRect(x - s * 0.3, y - s * 0.08, s * 0.6, s * 0.2); ctx.globalAlpha = 1;
}
function hudSlot() {                       // bar kecil di kanan atas
  const selW = heldWeapon();
  for (let i = 0; i < jumlahSlot(); i++) {
    const [x0, y0, w, h] = kotakSlot(i), kit = i >= 2, act = kit ? medT > 0 && medSlot === i - 2 : medT === 0 && loadout[i] === selW, ada = !kit || medkit[i - 2];
    ctx.fillStyle = act ? "rgba(40, 150, 70, 0.88)" : "rgba(20, 22, 30, 0.82)"; ctx.fillRect(x0, y0, w, h); ctx.strokeStyle = act ? "#9dffb8" : "rgb(90, 95, 110)"; ctx.strokeRect(x0 + 0.5, y0 + 0.5, w - 1, h - 1);
    ctx.fillStyle = act ? "#fff" : ada ? "#c9ccd6" : "rgba(201, 204, 214, 0.4)"; ctx.font = "bold 10px Segoe UI, sans-serif"; ctx.textAlign = "left"; ctx.fillText(String(i + 1), x0 + 4, y0 + 12);
    if (kit) { gambarKit(x0 + 23, y0 + 19, 17, ada); continue; }
    const W = WEAPONS[loadout[i]]; ctx.textAlign = "right"; ctx.font = "9px Segoe UI, sans-serif"; ctx.fillText(String(loadout[i] === curW ? ammoCount : W.ammo), x0 + 52, y0 + 12);
    ctx.textAlign = "center"; ctx.font = "bold 11px Segoe UI, sans-serif"; ctx.fillText(W.short, x0 + 28, y0 + 27);
  }
}
function hudMenuAlat() {                   // menu equipment: kartu besar, permainan tetap berjalan
  const n = jumlahSlot(), a = kartuAlat(0), b = kartuAlat(n - 1), sentuh = typeof MOBILE !== "undefined" && MOBILE, judul = "EQUIPMENT   |   HP " + Math.ceil(playerHP) + " / 100", bantu = sentuh ? "Ketuk untuk memakai, ketuk di luar untuk menutup" : "[1-" + n + "] langsung pakai   |   [Scroll] pilih   |   [Klik] pakai   |   [Tab] tutup";
  const kiri = Math.min(a[0] - 10, VIEW_W / 2 - 200), lebar = VIEW_W - kiri * 2; ctx.fillStyle = "rgba(10, 12, 16, 0.86)"; ctx.fillRect(kiri, a[1] - 26, lebar, a[3] + 52);
  ctx.textAlign = "center"; ctx.font = "bold 13px Segoe UI, sans-serif"; ctx.fillStyle = "#39ff7a"; ctx.fillText(judul, VIEW_W / 2, a[1] - 9); ctx.font = "10px Segoe UI, sans-serif"; ctx.fillStyle = "rgba(225, 228, 235, 0.8)"; ctx.fillText(bantu, VIEW_W / 2, a[1] + a[3] + 17);
  for (let i = 0; i < n; i++) {
    const [x, y, w, h] = kartuAlat(i), kit = i >= 2, ada = !kit || medkit[i - 2], pilih = i === pilihAlat, W = kit ? null : WEAPONS[loadout[i]];
    ctx.fillStyle = pilih ? "rgba(31, 143, 58, 0.55)" : "rgba(38, 42, 54, 0.9)"; ctx.fillRect(x, y, w, h); ctx.lineWidth = pilih ? 2 : 1; ctx.strokeStyle = pilih ? "#39ff7a" : "rgb(90, 95, 110)"; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); ctx.lineWidth = 1;
    if (kit) gambarKit(x + w / 2, y + 42, 40, ada); else { const g = thumbs[W.id] || IKON[W.id]; if (g) { const k = Math.min((w - 12) / g.width, 52 / g.height); ctx.drawImage(g, x + w / 2 - g.width * k / 2, y + 42 - g.height * k / 2, g.width * k, g.height * k); } }
    ctx.textAlign = "left"; ctx.font = "bold 12px Segoe UI, sans-serif"; ctx.fillStyle = "#fff"; ctx.fillText(String(i + 1), x + 6, y + 15);
    ctx.textAlign = "center"; ctx.fillStyle = ada ? "#fff" : "rgba(255, 255, 255, 0.4)"; ctx.font = "bold 11px Segoe UI, sans-serif"; ctx.fillText(kit ? "MEDICAL KIT" : W.short, x + w / 2, y + 82);
    ctx.font = "10px Segoe UI, sans-serif"; ctx.fillStyle = "rgba(225, 228, 235, " + (ada ? 0.85 : 0.4) + ")"; ctx.fillText(kit ? (ada ? "+" + pulihKit() + " HP" : "TERPAKAI") : (loadout[i] === curW ? ammoCount : W.ammo) + " peluru" + (loadout[i] === heldWeapon() ? "  (dipegang)" : ""), x + w / 2, y + 96);
  }
}
const heldWeapon = () => swapTo >= 0 ? swapTo : curW;                  // senjata di tangan (atau yang sedang diangkat)
const otherWeapon = () => loadout[loadout[0] === heldWeapon() ? 1 : 0];
function switchWeapon(i) {
  if (!isRunning || isGameOver || lipOn || !loadout.includes(i)) return; medT = 0;      // ganti senjata membatalkan medical kit (kit tidak terbuang)
  const target = heldWeapon();
  if (i === target) return;
  isReloading = false; reloadTimer = 0; isFiring = false; fireStep = 0;
  if (swapT === 0) swapT = 1;
  else if (swapT > SWAP_DOWN) swapT = Math.max(1, Math.round((1 - (swapT - SWAP_DOWN) / SWAP_UP) * SWAP_DOWN));   // sedang naik -> turunkan lagi
  swapTo = i;
}

window.addEventListener("blur", () => {
  adsHeld = false;
  for (const k in keys) keys[k] = false;
  mouseDown = false;
});

document.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("mousedown", (e) => {
  if (e.button === 2 && isRunning) { adsHeld = true; e.preventDefault(); }
  if (e.button === 0 && isRunning) {
    if (document.pointerLockElement !== canvas) kunciMouse();
    if (menuAlat) { pakaiSlot(pilihAlat); trigLock = true; return; }
    mouseDown = true;
    triggerShoot();
  }
});

window.addEventListener("mouseup", (e) => {
  if (e.button === 2) adsHeld = false;
  if (e.button === 0) { mouseDown = false; if (!keys["ControlLeft"] && !keys["ControlRight"]) trigLock = false; }
});

document.addEventListener("mousemove", (e) => {
  if (document.pointerLockElement === canvas && isRunning) {
    const sens = 1 / (1 + ((WEAPONS[curW].scope || ADS_ZOOM) - 1) * adsT);
    pAngle += e.movementX * 0.0028 * sens;
    pPitch -= e.movementY * 0.0026 * sens;
    if (pPitch > 1.45) pPitch = 1.45;
    if (pPitch < -1.45) pPitch = -1.45;
  }
});

document.addEventListener("pointerlockchange", () => {
  if (document.pointerLockElement !== canvas && !isGameOver && isRunning) {
    isRunning = false; tampilJeda();
  }
});

function kunciMouse() {
  if (!canvas.requestPointerLock) return;
  const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {});   // ditolak browser: klik layar untuk mencoba lagi
}

function tampilJeda() {                  // layar jeda: lanjut bermain atau keluar (dipakai juga oleh mobile.js & gamepad.js)
  overlayTitle.innerText = "GAME PAUSED"; overlayDesc.innerText = "Skor Sementara: " + score + " | Keluar ke main menu mengakhiri permainan ini.";
  startBtn.innerText = "LANJUTKAN"; overlay.classList.add("jeda"); overlay.style.display = "flex";
}
function keluarMenu() {                  // permainan ditinggalkan: kembali memilih mode
  if (isRunning) return;
  mouseDown = adsHeld = false; for (const k in keys) keys[k] = false; kuSenterOn = false; overlay.classList.remove("jeda");
  sfx("click"); bukaLocker("mode");
}
// tombol di layar awal / pause / game over
function mulaiMain() {
  audioInit();
  if (isGameOver || !matchStarted) bukaLocker("mode"); else lanjutMain();
}

function lanjutMain() {
  overlay.style.display = "none"; overlay.classList.remove("menu", "jeda"); locker.style.display = "none"; lockerMode = "";      // pause & game over tetap memakai latar gelap
  isRunning = true;
  kunciMouse();
}

// ---------------------------------------------------------------------
//  PILIH SENJATA: sebelum main (pilih 2) & di kotak hijau (tukar yang dipegang)
// ---------------------------------------------------------------------
const locker = document.getElementById("locker"), lockerGrid = document.getElementById("locker-grid"), lockerBtn = document.getElementById("locker-btn");
const thumbs = {};
function nearBox() {
  if (avi()) return false;                                  // Army vs Insurgent: senjata hanya dipilih di awal
  if (BESAR && (latihan() || boxKills >= SWAP_KILLS)) return 2;            // map 2 km: tidak perlu berjalan pulang ke kotak hijau
  const dx = Math.max(0, Math.abs(pX - ARMORY_BOX.x) - ARMORY_BOX.half), dz = Math.max(0, Math.abs(pY - ARMORY_BOX.z) - ARMORY_BOX.half);
  return dx * dx + dz * dz < 0.81;
}
function bukaKotak() {
  if (avi()) { if (!pakaiRadio()) ambilSenjata(); return; }
  if (dekatTangga()) { naikLonceng(); return; }
  if (!nearBox()) return;
  if (boxKills < SWAP_KILLS && !latihan()) { sfx("click"); return; }      // HUD menampilkan sisa musuh
  isRunning = false; adsHeld = false; mouseDown = false;
  for (const k in keys) keys[k] = false;
  if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
  bukaLocker("box");
}
function bukaLocker(mode, tetap) {
  if (mode === "mode" && modeAsal) { gameMode = modeAsal; modeAsal = ""; }      // sesudah Fire Range: pilihan mode semula kembali
  lockerMode = mode; if (!tetap) lockerPick = loadout.slice(0, matchStarted ? CARRY_MAX : 0);   // main lagi: pilihan terakhir sudah tercentang; tetap: pilihan jangan dihapus
  overlay.style.display = "none"; locker.style.display = "flex";
  gambarLocker(); muatThumb();
}
function muatThumb() {
  if (!lockerMode) return;
  let sisa = false, baru = false;
  for (const w of WEAPONS) if (!thumbs[w.id]) { thumbs[w.id] = weaponThumb(w.id); if (thumbs[w.id]) baru = true; else sisa = true; }
  if (baru) gambarLocker();
  if (sisa) setTimeout(muatThumb, 150);
}
// ---------- pilih map (setelah pilih senjata). Map baru: siap = true setelah datanya dipasang ----------
const MAPS = [
  { id: "new-dessert", name: "NEW-DESSERT", info: "Kota gurun luas: gudang, pasar beratap, barak, apartemen, gardu, garasi, terowongan bata, aula bawah tanah, dan 4 menara.", siap: true, img: "data:image/jpeg;base64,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" },
  { id: "new-dagestan", name: "NEW-DAGESTAN", info: "Benteng Kaukasus diperluas: pasar, barak, bastion, sungai, jembatan, titian tebing, dan kemah.", siap: true, img: "data:image/jpeg;base64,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" },
  { id: "eastern-ukraine", name: "EASTERN UKRAINE", info: "Desa hancur 2 x 2 km: gereja, sekolah, kolkhoz, parit, sungai. Peluru jatuh dan terbawa angin.", siap: true, img: "data:image/jpeg;base64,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" },
  { id: "chernobyl", name: "CHERNOBYL", info: "Hutan mati 1 x 1 km: Pripyat, reaktor 4, radar Duga. Gedung bisa dimasuki, ada misi RAID 9 lantai.", siap: true, img: "data:image/jpeg;base64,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" },
  { id: "fire-range", name: "FIRE RANGE", info: "Tempat uji senjata 300 x 300 m di dekat gereja: 3 sasaran diam di 99, 184, dan 272 m. Tembak dari ladang atau dari lonceng.", siap: true, img: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAcFBgYGBQcGBgYICAcJCxIMCwoKCxcQEQ0SGxccHBoXGhkdISokHR8oIBkaJTIlKCwtLzAvHSM0ODQuNyouLy7/2wBDAQgICAsKCxYMDBYuHhoeLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi4uLi7/wAARCAFoAoADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD6CZiCBheg6qPSk3n0X/vkUjnkfQfyptMQ7efRf++RS7z6L/3yKZRQA7efRf8AvkUbz6L/AN8im0UAKXPov/fIo3n0X/vkUlJQA/efRf8AvkUbz6L/AN8imUUAP3n0X/vkUbz6L/3yKbRQAu8+i/8AfIo3n0X/AL5FNNJQA7efRf8AvkUm4+i/98ikooATcfRf++RSFj6L/wB8ilNNoAXcfRf++RSbj6L/AN8ig0lAC7j6L/3yKTcfRf8AvkUUUAG4+i/98il3n0X/AL5FNopgPDn0X/vkUbj6L/3yKZQTigB28+i/98ikLn0X/vkUzNITQA/efRf++RTt59F/75FRCnCgCZXOei/98igsc9F/75FMWnmkABz6L/3yKfvOOi/98io8VIBxQAgc56L/AN8inbz6L/3yKNuKCM0AKHPov/fIpwLei/8AfIpuMUtAD9xx0X/vkUbj6L/3yKQUEUhiFz6L/wB8imbz6L/3yKVqbTAQu3ov/fIppc+i/wDfIpTTDQIC59F/75FN3H0X/vkUU00AKXPov/fIppY+i/8AfIoNNNMA3H0X/vkUm8+i/wDfIpKDQAu4+i/98ik3n0X/AL5FJSGgBwc+i/8AfIpC59F/75FJSZoAXefRf++RSbj6L/3yKSkoAdvPov8A3yKTefRf++RSZpCaAHbz6L/3yKTefRf++RTc0lADt59F/wC+RRvPov8A3yKZRQA/efRf++RRvPov/fIplFAD959F/wC+RShz6L/3yKZRQBIHPov/AHyKUOfRf++RTBRQA/efRf8AvkUu8+i/98im0ooAXefRf++RS7j6L/3yKbQKAH7z6L/3yKN59F/75FMpaAF3n0X/AL5FLvPov/fIphooAfvPov8A3yKTefRf++RTaKQDt59F/wC+RSo53rwvX+6KZSp99frQBoSdR9B/Km05/vD6D+VMoAdRTaWgBaSiigBaSiigANJS0UAFGaKSgB1JikzS0AJRQRSdKAFIpppc0GgBtFFFACUUtIaACkoooAKRqDTTQAopMUA06mA0U4U0dacaAHL1qYDIqKIZPSrQTjikBFindqCOc0oNADl5FKBSBh0xRnmkMfjim4pwNFACUppCaSgBpphqQ0w0xDaYaeaYTQA0immnE000ANppp9NNADaQ040hpgNpKWigBppKdSGgBppM0ppDQAZpM0UUAJSGlooASkpaXFADaWlxRQAUooxS4oABSigU6gBKWiigApaKSkAUUYpaAEopaSgAoNFJmgBaVPvr9abSofnX60wNB/vD6D+VMp8n3h9B/KkpAJRRRQAUtFAoAKKKWgApKWkoAWkxSikoASilpKACkpc02gAo60tNNABSUtBoASg0mKKACkopDTAKQ80GgUAMPWnLQRSjigB1AopRQA9Mg5qwjZ4qupqwnTpSAXvSACg5qre3trYRLNeTrDE0ixhm6bmOAKQy0V5oxTqDQAgNBNIRTaAH5pDSUZoAM0006mmgBpphpxpD0piG0lLSUANNIaU02gBKaacaQimAmaQ0lGaAENJSmkoASkpaKAG0UtFACUUtBoAbRS0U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" }
];
let mapPick = "new-dessert", modeAsal = "", mulaiLatihan = "tanah";      // mulaiLatihan: tempat mulai di Fire Range, "tanah" / "lonceng"
const mapThumbs = {};
function mapThumb(m) {                       // Dessert: difoto langsung dari dunia game; map lain: gambar pratinjau
  if (mapThumbs[m.id]) return mapThumbs[m.id];
  if (m.img) { const im = new Image(); im.onload = () => { mapThumbs[m.id] = im; if (lockerMode === "map") gambarPeta(); }; im.src = m.img; m.img = ""; return null; }
  if (m.id !== "dessert") return null;
  const c = new THREE.PerspectiveCamera(58, VIEW_W / VIEW_H, 0.05, 400), see = enemies.map(e => e.root.visible), s = renderer.domElement;
  c.position.set(40.2, 1.5, 42.6); c.lookAt(43.2, 1.25, 33); enemies.forEach(e => { e.root.visible = false; }); renderer.render(scene, c); enemies.forEach((e, i) => { e.root.visible = see[i]; });
  const h = Math.min(s.height, s.width * 9 / 16), w = h * 16 / 9;
  return mapThumbs[m.id] = mkCanvas(640, 360, x => x.drawImage(s, (s.width - w) / 2, (s.height - h) / 2, w, h, 0, 0, 640, 360));
}
function gambarPeta() {
  const p = MAPS.find(m => m.id === mapPick);
  document.getElementById("locker-title").innerText = "PILIH MAP";
  document.getElementById("locker-desc").innerText = MODES.find(m => m.id === gameMode).name + " (" + sulit.toUpperCase() + ")  |  Senjata: " + lockerPick.map(i => WEAPONS[i].name).join(" + ");
  document.getElementById("locker-info").innerText = "Map: " + p.name + (mapPick === "fire-range" ? "  |  Latihan menembak: 3 sasaran diam, tanpa batas waktu" : avi() ? "  |  Army " + (pasukanMap(p.id)[0] + 1) + " vs " + pasukanMap(p.id)[1] + " Insurgent" : "");
  document.getElementById("locker-back").style.display = "block"; const muat = !siapkanMap(mapPick, () => { if (lockerMode === "map") gambarPeta(); });
  lockerBtn.innerText = muat ? "MEMUAT MAP..." : "MASUK ARENA"; lockerBtn.disabled = !p.siap || muat;
  lockerGrid.className = "peta tiga"; lockerGrid.textContent = "";
  for (const m of MAPS) {
    const el = document.createElement("button"), on = m.id === mapPick; el.className = "slot" + (on ? " on" : ""); el.disabled = !m.siap;
    el.innerHTML = (!m.siap ? "<i>SEGERA HADIR</i>" : on ? "<i>DIPILIH</i>" : "") + "<b>" + m.name + "</b><span>" + m.info + "</span>";
    const t = mapThumb(m); el.prepend(mkCanvas(640, 360, x => { if (t) x.drawImage(t, 0, 0, 640, 360); }));
    el.onclick = () => { mapPick = m.id; sfx("click"); gambarPeta(); }; lockerGrid.appendChild(el);
  }
  const cb = document.createElement("div"); cb.style.cssText = "grid-column:1/-1;display:flex;gap:10px;justify-content:center;align-items:center;font-size:13px;color:#d3d7e0"; cb.append("CUACA:");
  for (const c of daftarCuaca(mapPick)) { const b = document.createElement("button"), on = c.id === cuacaDipilih(mapPick); b.className = "slot" + (on ? " on" : ""); b.style.cssText = "flex:0 0 190px;padding:6px 12px;gap:2px"; b.innerHTML = "<b>" + c.name + "</b><span>" + c.info + "</span>"; b.onclick = () => { cuaca = c.id; sfx("click"); gambarPeta(); }; cb.appendChild(b); }
  if (mapPick === "fire-range") {               // pilihan tempat mulai, sebaris dengan cuaca
    cb.querySelectorAll("button").forEach(b => { b.style.flex = "1 1 0"; b.style.padding = "6px 8px"; }); cb.style.gap = "6px"; cb.style.fontSize = "11px"; cb.append("MULAI:");
    for (const [k, nama, info] of [["tanah", "DEPAN GEREJA", "Di tanah, tembak datar"], ["lonceng", "LONCENG", "Di atas menara, 14 m"]]) { const b = document.createElement("button"); b.className = "slot" + (k === mulaiLatihan ? " on" : ""); b.style.cssText = "flex:1 1 0;padding:6px 8px;gap:2px"; b.innerHTML = "<b>" + nama + "</b><span>" + info + "</span>"; b.onclick = () => { mulaiLatihan = k; sfx("click"); gambarPeta(); }; cb.appendChild(b); }
    cb.classList.add("latih"); cb.querySelectorAll("button").forEach(b => { b.style.alignSelf = "stretch"; });
  }
  lockerGrid.appendChild(cb);
}
function gambarLocker() {
  if (lockerMode === "mode") { gambarMode(); return; }
  if (lockerMode === "map") { gambarPeta(); return; }
  if (lockerMode === "kustom") { gambarKustom(); return; }
  lockerGrid.className = ""; document.getElementById("locker-back").style.display = lockerMode === "start" ? "block" : "none";
  const box = lockerMode === "box", held = heldWeapon(), n = lockerPick.length;
  document.getElementById("locker-title").innerText = box ? "KOTAK SENJATA" : "PILIH " + CARRY_MAX + " SENJATA";
  document.getElementById("locker-desc").innerText = box
    ? "Klik senjata baru untuk menukar " + WEAPONS[held].name + " yang sedang kamu pegang."
    : (avi() ? "Hanya " + CARRY_MAX + " senjata ini + " + MAG_CADANGAN + " magazen cadangan per senjata. Di arena, ambil senjata yang jatuh dengan tombol F." : "Hanya " + CARRY_MAX + " senjata ini yang dibawa ke arena. Tukar lagi di kotak hijau setelah membunuh " + SWAP_KILLS + " musuh.");
  document.getElementById("locker-info").innerText = box
    ? "Dibawa: " + loadout.map(i => WEAPONS[i].name).join(" + ")
    : "Dipilih " + n + "/" + CARRY_MAX + (n ? ": " + lockerPick.map(i => WEAPONS[i].name).join(" + ") : "") + (n === CARRY_MAX ? "  (klik lagi untuk melepas)" : "");
  lockerBtn.innerText = box ? (MOBILE ? "TUTUP" : "TUTUP [F]") : "KUSTOMISASI"; lockerBtn.disabled = !box && n !== CARRY_MAX;
  lockerGrid.textContent = "";
  for (let i = 0; i < Math.max(ARMORY_SLOTS, WEAPONS.length); i++) {
    const w = WEAPONS[i], el = document.createElement(w ? "button" : "div");
    el.className = "slot" + (w ? "" : " empty"); lockerGrid.appendChild(el);
    if (!w) { el.innerText = "SEGERA HADIR"; continue; }
    const k = box ? loadout.indexOf(i) : lockerPick.indexOf(i), tag = k < 0 ? "" : box ? (i === held ? "DIPEGANG" : "DIBAWA") : String(k + 1);
    el.innerHTML = (tag ? "<i>" + tag + "</i>" : "") + "<b>" + w.name + "</b><span>" + w.mag + " peluru, " + (w.auto ? "auto" : "semi") + ", dmg " + w.dmgBody + "</span>";
    const im = mkCanvas(THUMB_W, THUMB_H, x => { if (thumbs[w.id]) x.drawImage(thumbs[w.id], 0, 0); }); el.prepend(im);
    if (k >= 0) el.classList.add("on");
    el.disabled = box ? k >= 0 : k < 0 && n === CARRY_MAX;
    el.onclick = () => pilihSenjata(i);
  }
}
// ---------- halaman kustomisasi (setelah pilih senjata, sebelum pilih map) ----------
let kuTab = 0, kuPutar = 0, kuGeser = null, kuLukisT = 0;
const KU_LEBAR = 760, KU_TINGGI_P = 370;
function kuLukis() {                    // pratinjau 3D senjata yang sedang dipilih, bisa diputar dengan digeser
  const c = document.getElementById("ku-gambar"); if (lockerMode !== "kustom" || !c) return; requestAnimationFrame(kuLukis);
  const now = performance.now(); if (now - kuLukisT < 30) return; kuLukisT = now; if (!kuGeser) kuPutar *= 0.94;
  const id = WEAPONS[lockerPick[kuTab]].id, root = VM_ROOT[id], tutup = [], pos = root.position.clone(), rot = root.rotation.clone(), vis = {}, sun = vmSunL.position.clone(), fi = vmFlashLight.intensity;
  root.traverse(o => { if (o.visible && (o.isSprite || (o.isMesh && [mGlove, mGloveHi, mSleeve].includes(o.material)))) { o.visible = false; tutup.push(o); } });
  for (const k in VM_ROOT) { vis[k] = VM_ROOT[k].visible; VM_ROOT[k].visible = k === id; } for (const H of HANDS) H.mesh.visible = false;
  root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); vmFlashLight.intensity = 0;
  const S = KU_SENJATA[id], f = S ? S.R.flash.position.z : KU_POLOS[id] && KU_POLOS[id].ujung || -0.49, z = ((id === "m17" ? -0.02 : 0.44) + (id === "m17" ? -0.10 : f)) / 2, w = id === "m17" ? 0.42 : 0.47 - f, a = Math.PI / 2 - kuPutar, s = renderer.domElement, asp = VIEW_W / VIEW_H;
  const sw = Math.min(s.width, s.height * KU_LEBAR / KU_TINGGI_P), sh = sw * KU_TINGGI_P / KU_LEBAR, hw = w * 0.52 * s.width / sw, oc = new THREE.OrthographicCamera(-hw, hw, hw / asp, -hw / asp, 0.01, 5), y = id === "m17" ? -0.05 : -0.045;
  oc.position.set(Math.sin(a) * 2, y + 0.24, z + Math.cos(a) * 2); oc.lookAt(0, y, z); vmSunL.position.set(Math.sin(a) + 0.3, 1.2, Math.cos(a) + 0.3);
  const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setClearColor(0x59616e, 1); renderer.render(vmScene, oc);
  const x2 = c.getContext("2d"); x2.drawImage(s, (s.width - sw) / 2, (s.height - sh) / 2, sw, sh, 0, 0, KU_LEBAR, KU_TINGGI_P);
  if (S) {                               // penanda titik berat di bawah senjata
    const q = _kuV.set(0, y, kuSeimbang(id, S.cfg).z).project(oc), X = (q.x * s.width / sw + 1) * KU_LEBAR / 2, Y = KU_TINGGI_P - 24;
    x2.strokeStyle = "rgba(255, 210, 74, 0.55)"; x2.lineWidth = 2; x2.setLineDash([6, 6]); x2.beginPath(); x2.moveTo(X, 14); x2.lineTo(X, Y - 14); x2.stroke(); x2.setLineDash([]);
    x2.fillStyle = "#ffd24a"; x2.beginPath(); x2.moveTo(X, Y - 14); x2.lineTo(X - 11, Y + 4); x2.lineTo(X + 11, Y + 4); x2.fill(); x2.font = "bold 17px Segoe UI, sans-serif"; x2.textAlign = X > KU_LEBAR - 150 ? "right" : "left"; x2.fillText("TITIK BERAT", X + (X > KU_LEBAR - 150 ? -18 : 18), Y + 4);
  }
  renderer.setClearColor(cc, ca); vmSunL.position.copy(sun); vmFlashLight.intensity = fi; root.position.copy(pos); root.rotation.copy(rot);
  for (const k in VM_ROOT) VM_ROOT[k].visible = vis[k]; for (const H of HANDS) H.mesh.visible = TANGAN_BARU; for (const o of tutup) o.visible = true;
}
function gambarKustom() {
  const W = WEAPONS[lockerPick[kuTab]], id = W.id, S = KU_SENJATA[id], el = (t, k, h) => { const e = document.createElement(t); if (k) e.className = k; if (h !== undefined) e.innerHTML = h; return e; };
  document.getElementById("locker-title").innerText = "KUSTOMISASI SENJATA";
  document.getElementById("locker-desc").innerText = S && S.polos ? KU_KUNCI[id] : S ? "Pasang aksesori di rel " + W.name + ". Makin berat ke depan: bidikan lebih lambat dan goyang, tapi moncong lebih sulit terangkat." : KU_KUNCI[id] || "Senjata ini tidak punya rel.";
  document.getElementById("locker-info").innerText = document.documentElement.classList.contains("mobile") ? "Geser gambar untuk memutar" : "Main: [T] senter, [L] laser, [O] lipat popor"; document.getElementById("locker-back").style.display = "block"; lockerBtn.innerText = "PILIH MAP"; lockerBtn.disabled = false;
  lockerGrid.className = "kustom"; const lama = document.getElementById("ku-gambar"), gulir = document.getElementById("ku-kanan") ? document.getElementById("ku-kanan").scrollTop : 0; lockerGrid.textContent = "";
  const kiri = el("div", "", ""), kanan = el("div", "", ""); kiri.id = "ku-kiri"; kanan.id = "ku-kanan"; lockerGrid.append(kiri, kanan);
  const tab = el("div", "ku-baris"); lockerPick.forEach((w, i) => { const b = el("button", "slot" + (i === kuTab ? " on" : ""), "<b>" + (i + 1) + ". " + WEAPONS[w].name + "</b><span>" + (!KU_SENJATA[WEAPONS[w].id] ? "terkunci" : KU_SENJATA[WEAPONS[w].id].polos ? (WEAPONS[w].id === "ss1" ? "popor lipat" : "hanya popor") : "bisa dikustom") + "</span>"); b.onclick = () => { kuTab = i; kuPutar = 0; sfx("click"); gambarKustom(); }; tab.append(b); }); kiri.append(tab);
  const c = lama || mkCanvas(KU_LEBAR, KU_TINGGI_P, () => {}); c.id = "ku-gambar"; kiri.append(c);
  c.onpointerdown = e => { kuGeser = [e.clientX, kuPutar]; try { c.setPointerCapture(e.pointerId); } catch (_) {} }; c.onpointermove = e => { if (kuGeser) kuPutar = kuGeser[1] + (e.clientX - kuGeser[0]) * 0.011; }; c.onpointerup = c.onpointercancel = () => { kuGeser = null; };
  const ang = el("div"); ang.id = "ku-angka"; kiri.append(ang);
  const baris = (n, t, f, beda, baik) => { ang.append(el("div", "ku-stat", "<span>" + n + "</span><u><s style=\"width:" + Math.round(clampV(f, 0.03, 1) * 100) + "%\"></s></u><b>" + t + (beda ? " <em class=\"" + (baik ? "baik" : "buruk") + "\">" + beda + "</em>" : "") + "</b>")); };
  if (S) {
    const H = kuHitung(id, S.cfg), B = kuHitung(id, S.bawaan), R = avi() ? SULIT[sulit].dengarAvi : SULIT[sulit].dengar, d = (a, b, n) => { const q = a - b; return Math.abs(q) < 0.5 / 10 ** n ? "" : (q > 0 ? "+" : "") + q.toFixed(n); };
    baris("Berat", H.M.toFixed(2) + " kg", H.M / 7.5, d(H.M, B.M, 2), H.M < B.M); baris("Titik berat", (H.B.cg * 100).toFixed(1) + " cm ke depan", H.B.cg / 0.3, d(H.B.cg * 100, B.B.cg * 100, 1), H.B.cg < B.B.cg);
    baris("Angkat bidikan", Math.round(144 / H.cepat) + " ms", 144 / H.cepat / 210, d(144 / H.cepat, 144 / B.cepat, 0), H.cepat > B.cepat); baris("Energi recoil", H.E.toFixed(1) + " J", H.E / 16, d(H.E, B.E, 1), H.E < B.E);
    baris("Bidikan naik", (H.E * H.kendali * KICK_NAIK * 57.296).toFixed(2) + "&deg;/peluru", H.E * H.kendali / 17, d(H.E * H.kendali * KICK_NAIK * 57.296, B.E * KICK_NAIK * 57.296, 2), H.E * H.kendali < B.E); baris("Terdengar musuh", Math.round(R * H.dengar) + " m", R * H.dengar / 50, d(R * H.dengar, R * B.dengar, 0), H.dengar < B.dengar);
    for (const b in KU_PILIHAN) {
      if (!kuBisa(id, b)) { if (id === "asval" && b === "peredam") kanan.append(el("h4", "", KU_NAMA[b]), el("p", "", "Peredam menyatu dengan laras, tidak bisa dilepas.")); continue; }
      kanan.append(el("h4", "", KU_NAMA[b])); const r = el("div", "ku-baris"); kanan.append(r);
      for (const k in KU_PILIHAN[b]) {
        if (b === "popor" && k !== "asli" && !S.popor[k]) continue;
        const o = kuNama(id, b, k), kg = kuKg(id, b, k), t = el("button", "slot" + (S.cfg[b] === k ? " on" : ""), "<b>" + o.nama + "</b><span>" + [o.info, kg ? kg.toFixed(2) + " kg" : "", S.bawaan[b] === k ? "bawaan" : ""].filter(Boolean).join(", ") + "</span>");
        t.onclick = () => { if (S.cfg[b] !== k) { kuTerapkan(id, Object.assign({}, S.cfg, { [b]: k })); kuSimpan(); sfx("magin", { vol: 0.45 }); if (b === "peredam") sfx(W.bunyi[0], { vol: 0.5, rate: W.bunyi[1], delay: 0.35 }); } gambarKustom(); }; r.append(t);
      }
    }
    if (S.polos) kanan.append(el("p", "", (id === "ss1" ? "SS1" : "AK-47") + " klasik tidak punya rel: optik, laser, grip, senter, dan peredam tidak bisa dipasang."));
    if (id === "ss2") kanan.append(el("p", "", "Handguard SS2 tidak punya rel: laser, senter, dan grip tidak bisa dipasang."));
    if (id === "asval") kanan.append(el("p", "", "AS VAL hanya punya rel atas: hanya optik yang bisa diganti."));
    const u = el("button", "slot ku-ulang", "<b>KEMBALIKAN KE BAWAAN</b>"); u.onclick = () => { kuTerapkan(id, Object.assign({}, S.bawaan)); kuSimpan(); sfx("magout", { vol: 0.5 }); gambarKustom(); }; kanan.append(u);
  } else {
    baris("Energi recoil", FISIKA[id].E.toFixed(1) + " J", FISIKA[id].E / 16); kanan.append(el("div", "ku-kunci", "<b>TIDAK BISA DIKUSTOMISASI</b><span>" + (KU_KUNCI[id] || "Senjata ini tidak punya rel.") + "</span>"));
  }
  kanan.scrollTop = gulir; if (!lama) kuLukis();
}
function pilihSenjata(i) {
  if (lockerMode === "start") {
    const k = lockerPick.indexOf(i);
    if (k >= 0) lockerPick.splice(k, 1); else if (lockerPick.length < CARRY_MAX) lockerPick.push(i);
    sfx("click"); gambarLocker();
  } else if (lockerMode === "box" && !loadout.includes(i)) {
    loadout[loadout.indexOf(heldWeapon())] = i;             // senjata di tangan ditaruh, diganti yang baru
    WEAPONS[i].ammo = WEAPONS[i].mag; boxKills = 0;
    lanjutMain(); switchWeapon(i);
  }
}
function lockerTombol() {
  if (lockerMode === "mode") { bukaLocker("start", true); return; }
  if (lockerMode === "start") { if (lockerPick.length === CARRY_MAX) { kuTab = 0; kuPutar = 0; bukaLocker("kustom", true); } return; }
  if (lockerMode === "kustom") { bukaLocker("map", true); return; }
  if (lockerMode === "map") { if (!MAPS.find(m => m.id === mapPick).siap || !DUNIA[mapPick]) return; if (mapPick === "fire-range") { modeAsal = gameMode; gameMode = "dm"; } terapkanCuaca(DUNIA[mapPick], cuaca); pasangMap(mapPick, true); loadout = lockerPick.slice(); matchStarted = true; resetGame(); kuSiapkan(); }
  lanjutMain();
}
// penanda melayang di atas kotak hijau saat boleh tukar senjata
const boxMarker = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), new THREE.MeshBasicMaterial({ color: 0x39ff7a, fog: false }));
boxMarker.visible = false; scene.add(boxMarker);

function resetGame() {
  adsHeld = false; adsT = 0;
  pX = SPAWN_X;
  pY = SPAWN_Y;
  pAngle = SPAWN_ANGLE;
  pPitch = 0;
  pFeet = groundAt(pX, pY, BESAR ? tanahBesar(pX, pY) : 0, PR);
  pVY = 0;
  onGround = true;
  crouching = false;
  eyeOff = EYE;
  eyeY = pFeet + EYE;
  if (latihan() && mulaiLatihan === "lonceng") { [pX, pY, pFeet] = ATAS_LONCENG; eyeY = pFeet + EYE; pAngle = 0.95; pPitch = -0.06; }
  playerHP = 100; medkit = new Array(MED_JUMLAH).fill(true); medT = 0; menuAlat = false;
  damageFlashTimer = 0;
  punch = 0;
  hitMarkerTimer = 0;
  dmgIndicators.length = 0;
  WEAPONS.forEach(w => { w.ammo = w.mag; });
  curW = loadout[0]; boxKills = 0; swapT = 0; swapTo = -1; trigLock = false; reloadEmpty = false; slotMsgT = 0;
  ammoCount = WEAPONS[curW].mag;
  score = 0;
  isFiring = false;
  fireStep = 0;
  isReloading = false;
  reloadTimer = 0;
  inspOn = false; inspT = inspK = 0;
  bobTimer = 0; intip = intipGeser = 0; kuLipatBatal();
  isGameOver = false;
  overlayTitle.style.color = "";
  siapkanPasukan(); if (BESAR) mulaiBesar();
}

function triggerReload() {
  const W = WEAPONS[curW]; if (medT > 0) return;
  if (W.mags && !W.mags.some(m => m > ammoCount)) { if (!W.mags.length && swapT === 0) sfx("click"); return; }      // tidak ada magazen yang lebih penuh
  if (swapT === 0 && !lipOn && !isReloading && !isFiring && ammoCount < W.mag) {
    isReloading = true;
    reloadTimer = 1;
    reloadEmpty = ammoCount === 0;
    reloadLen = reloadEmpty && W.reloadEmptyT ? W.reloadEmptyT : W.reloadT;
  }
}

function triggerShoot() {
  const W = WEAPONS[curW];
  if (swapT > 0 || medT > 0 || lipOn || (!W.auto && trigLock)) return;
  if (!isFiring && !isReloading && ammoCount > 0) {
    ammoCount--;
    isFiring = true;
    fireStep = 1; fireLen = lamaSiklus(W);
    if (!W.auto) trigLock = true;
    cekTembakanKenaMusuh();
    alertEnemies();
    recoilTembak(W);
    if (W.bunyi) {                                                         // senjata yang bisa dikustom: suara ikut peredam
      sfx(W.bunyi[0], { rate: W.bunyi[1] }); sfx("brass", { delay: 0.32 + Math.random() * 0.15, pan: 0.6, vol: 0.6 });
    } else if (W.id === "m17") {
      sfx("pshot"); sfx("pbrass", { delay: 0.3 + Math.random() * 0.15, pan: 0.6, vol: 0.7 });
    } else if (isARType(W.id)) {
      sfx(AR_RIGS[W.id].shot); sfx("brass", { delay: 0.32 + Math.random() * 0.15, pan: 0.6, vol: 0.6 });
    } else if (isSSType(W.id)) {
      const R = SS_RIGS[W.id];
      sfx(R.shot); sfx("brass", { delay: 0.32 + Math.random() * 0.15, pan: 0.6, vol: 0.6 });
    } else if (W.id === "svd") {                                           // 7.62x54R: hentakan besar, bidikan naik jelas
      sfx("svdshot"); sfx("brass", { delay: 0.38 + Math.random() * 0.15, pan: 0.6, vol: 0.75 });
    } else {
      if (W.id === "asval") sfx("valshot"); else playerShotSound(); sfx("brass", { delay: 0.35 + Math.random() * 0.15, pan: 0.6, vol: 0.7 });
    }
  } else if (!isFiring && !isReloading && ammoCount <= 0 && (!window._lastClick || performance.now() - window._lastClick > 250)) {
    window._lastClick = performance.now(); sfx("click");
    if (!W.auto) trigLock = true;
  }
}

// ---------------------------------------------------------------------
//  MUSUH 3D: AHMED, YASIR & IVAN (model FBX berkerangka), memakai semua senjata yang ada
//  Origin model = telapak kaki, menghadap +Z lokal
// ---------------------------------------------------------------------
const GEO = {};
function boxGeo(w, h, d) { const k = w + "," + h + "," + d; return GEO[k] || (GEO[k] = new THREE.BoxGeometry(w, h, d)); }
function part(parent, w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(boxGeo(w, h, d), mat);
  m.position.set(x, y, z); m.receiveShadow = true; parent.add(m); return m;
}
// ----- KARAKTER MUSUH: model & gerakan dari FBX Mixamo (asset 3D/Character/Ahmed, Yasir, Ivan) -----
const AHMED_S = 1.1;                  // tinggi karakter di game (m); sama dengan MON_H
const ENEMY_GUN_S = 0.6 / AHMED_S;    // senjata berukuran asli -> skala karakter
const ENEMY_WEAPONS = WEAPONS.map(w => w.id).filter(id => VM_ROOT[id]);   // musuh boleh memakai semua senjata; senjata baru otomatis ikut
const ENEMY_SHOT = { ak47: "shot", trax47: "shot", ak12: "shot", asval: "valshot", m39: "m39shot", ar15: "ar15shot", hk416: "hkshot", ss2: "ssshot", mcx: "mcshot", ss3: "ss3shot", scarh: "ss3shot", komodo: "mcshot", m7: "m7shot", svd: "svdshot", ss1: "ss3shot" };
function loadChar(D, TEX, cfg) {         // cfg.spd: kecepatan asli langkah tiap klip (m/dtk, tinggi badan 1); cfg.kneel: frame mulai berlutut
  const dec = (s, T) => { const a = atob(s), u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a.charCodeAt(i); return new T(u.buffer); };
  const n = D.n, Pq = dec(D.P, Int16Array), Nq = dec(D.N, Int8Array), Uq = dec(D.UV, Uint16Array);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) { pos[i] = Pq[i] * D.S; nor[i] = Nq[i] / 127; }
  for (let i = 0; i < n * 2; i++) uv[i] = Uq[i] / 65535;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setAttribute("skinIndex", new THREE.BufferAttribute(dec(D.SI, Uint8Array), 4)); geo.setAttribute("skinWeight", new THREE.BufferAttribute(dec(D.SW, Uint8Array), 4, true));
  geo.setIndex(new THREE.BufferAttribute(dec(D.I, Uint16Array), 1));
  const camo = {};                     // satu tekstur per camo; tambah camo baru cukup di ...TEX
  for (const k in TEX) {
    const tex = camo[k] = new THREE.Texture(), im = new Image(); im.onload = () => { tex.image = im; tex.needsUpdate = true; }; im.src = TEX[k];
    tex.encoding = THREE.sRGBEncoding; tex.anisotropy = Math.min(MOBILE ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  }
  const clips = {}; for (const k in D.clips) clips[k] = { n: D.clips[k].n, Q: dec(D.clips[k].Q, Int16Array), H: dec(D.clips[k].H, Float32Array) };
  const ix = {}; D.bones.forEach((b, i) => { ix[b[0]] = i; });
  const upper = D.bones.map((b, i) => { for (let j = i; j >= 0; j = D.bones[j][1]) if (D.bones[j][0] === "Spine") return true; return false; });
  const len = {}, spd = {}; for (const k in clips) len[k] = (clips[k].n - 1) / 30; for (const k in cfg.spd) spd[k] = cfg.spd[k] * AHMED_S;
  return { geo, camo, clips, ix, upper, bones: D.bones, nb: D.bones.length, len, spd, kneel0: cfg.kneel / 30, hold: new THREE.Quaternion() };
}
const ENEMY_CHARS = {                  // karakter baru: tambah satu baris di sini
  ahmed: loadChar(AHMEDMODEL, AHMEDTEX, { kneel: 56, spd: { run: 2.6, fire: 0.6, left: 1.0, right: 0.68 } }),
  yasir: loadChar(YASIRMODEL, YASIRTEX, { kneel: 37, spd: { run: 2.88, fire: 1.02, left: 0.79, right: 0.23 } }),
  ivan: loadChar(IVANMODEL, IVANTEX, { kneel: 50, spd: { run: 2.63, fire: 0.51, left: 0.7, right: 0.23 } }),
  fsb: loadChar(FSBMODEL, FSBTEX, { kneel: 54, spd: { run: 2.51, fire: 0.9, left: 0.73, right: 0.21 } })      // Russia FSB-1: bot kawan, camo Jungle & Steppe
};
const CHAR_IDS = Object.keys(ENEMY_CHARS), ENEMY_CHAR_IDS = CHAR_IDS.filter(k => k !== "fsb"),      // Insurgent
  AH_CLIPS = Object.keys(ENEMY_CHARS.ahmed.clips);

// senjata ringan untuk musuh: model senjata pemain disederhanakan sekali saat mulai (titik berdekatan digabung)
const _ev = new THREE.Vector3(), _ev2 = new THREE.Vector3(), _ev3 = new THREE.Vector3(), _em = new THREE.Matrix4(), _em2 = new THREE.Matrix4(), _em3 = new THREE.Matrix3();
const ENEMY_GUNS = {};
const ENEMY_GUN_TRIS = 10000;                                                              // batas segitiga per senjata musuh
function enemyGun(id, CELL, UVQ) {
  if (ENEMY_GUNS[id]) return ENEMY_GUNS[id];
  const root = VM_ROOT[id], rig = AR_RIGS[id] || AK_RIGS[id] || null, groups = new Map(); if (!CELL) {                                      // tebakan awal dari berat model asli
    let n = 0; root.traverse(o => { if (o.isMesh) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
    CELL = n > 60000 ? 0.0088 : n > 30000 ? 0.0068 : n > 14000 ? 0.0052 : 0.004; UVQ = n > 60000 ? 10 : n > 30000 ? 14 : n > 14000 ? 18 : 24;
  }
  root.updateMatrixWorld(true); _em2.copy(root.matrixWorld).invert();
  (function walk(o) {
    if (o !== root && !o.visible) return;
    const m = o.material;
    if (o.isMesh && !m.isMeshBasicMaterial && m !== mGlove && m !== mGloveHi && m !== mSleeve && o.geometry.attributes.normal) {
      let G = groups.get(m); if (!G) groups.set(m, G = { map: new Map(), p: [], n: [], u: [], i: [] });
      const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, I = g.index, nt = I ? I.count : P.count, idx = new Int32Array(P.count).fill(-1);
      _em.multiplyMatrices(_em2, o.matrixWorld); _em3.getNormalMatrix(_em);
      const vert = (v) => {
        if (idx[v] >= 0) return idx[v];
        _ev.fromBufferAttribute(P, v).applyMatrix4(_em); _ev2.fromBufferAttribute(N, v).applyMatrix3(_em3).normalize(); const u = U ? U.getX(v) : 0, w = U ? U.getY(v) : 0;
        const ax = Math.abs(_ev2.x), ay = Math.abs(_ev2.y), az = Math.abs(_ev2.z), side = ax > ay && ax > az ? (_ev2.x > 0 ? 0 : 1) : ay > az ? (_ev2.y > 0 ? 2 : 3) : (_ev2.z > 0 ? 4 : 5);
        const key = ((((Math.round(_ev.x / CELL) + 512) * 1024 + Math.round(_ev.y / CELL) + 512) * 1024 + Math.round(_ev.z / CELL) + 512) * 8 + side) * 1024 + (Math.round(u * UVQ) & 31) * 32 + (Math.round(w * UVQ) & 31);
        let k = G.map.get(key); if (k === undefined) { k = G.p.length / 3; G.map.set(key, k); G.p.push(_ev.x, _ev.y, _ev.z); G.n.push(_ev2.x, _ev2.y, _ev2.z); G.u.push(u, w); }
        return idx[v] = k;
      };
      for (let t = 0; t < nt; t += 3) { const a = vert(I ? I.getX(t) : t), b = vert(I ? I.getX(t + 1) : t + 1), c = vert(I ? I.getX(t + 2) : t + 2); if (a !== b && b !== c && a !== c) G.i.push(a, b, c); }
    }
    for (const c of o.children) walk(c);
  })(root);
  let total = 0; for (const G of groups.values()) total += G.i.length / 3;
  if (total > ENEMY_GUN_TRIS && CELL < 0.011) return enemyGun(id, CELL * 1.3, Math.max(8, UVQ * 0.75));       // masih berat: gabungkan lebih kasar
  const parts = []; let tris = 0;
  for (const [m, G] of groups) {
    if (!G.i.length) continue; const g = new THREE.BufferGeometry(); tris += G.i.length / 3;
    g.setAttribute("position", new THREE.Float32BufferAttribute(G.p, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(G.n, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(G.u, 2)); g.setIndex(G.i);
    const mm = m.clone(); mm.vertexColors = false; parts.push([g, mm]);
  }
  // letak pergelangan tangan diambil dari pose tangan pemain untuk senjata ini
  if (AR_RIGS[id]) arHands(rig, 0, 0, 0, 0); else if (rig) akHands(rig, rig.mag, 0, 0, 0, null, AK_LELBOW); else if (SS_RIGS[id]) { const R = SS_RIGS[id]; R.rh.position.copy(SS_RH0).add(R.grip); R.rh.rotation.set(0, 0, 0); ssHands(R, 0, 0, SS_RELBOW, 0); } else pisHands(0, 0, 0);
  const flash = rig ? rig.flash : SS_RIGS[id] ? SS_RIGS[id].flash : pvmFlash, muzzle = new THREE.Vector3().setFromMatrixPosition(flash.matrixWorld).applyMatrix4(_em2.copy(root.matrixWorld).invert());
  return ENEMY_GUNS[id] = { parts, tris, muzzle, R: new THREE.Vector3(-HAND_R.pos.x, HAND_R.pos.y, HAND_R.pos.z), L: HAND_L.pos.clone() };
}
function setEnemyWeapon(e, id) {
  if (e.wid === id) return;
  const G = enemyGun(id); e.wid = id; e.W = WEAPONS.find(w => w.id === id); e.G = G;
  for (const m of e.gunMeshes) e.gun.remove(m);
  e.gunMeshes = G.parts.map(([g, m]) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; e.gun.add(o); return o; });
  e.muzzle.position.copy(G.muzzle);
}

function setEnemyChar(e, id, camo) {
  if (e.char !== id) { if (e.body) e.rig.remove(e.body); const b = e.bodies[id]; e.char = id; e.C = ENEMY_CHARS[id]; e.body = b.body; e.B = b.B; e.rig.add(b.body); }
  e.camo = camo; e.mats[0].map = e.C.camo[camo];
}

function buildEnemy() {
  const root = new THREE.Group(), rig = new THREE.Group(); rig.scale.setScalar(AHMED_S);
  const mat = new THREE.MeshPhongMaterial({ map: ENEMY_CHARS.ahmed.camo.desert, specular: 0x14120f, shininess: 8 }); mat.skinning = true;
  const bodies = {};
  for (const id of CHAR_IDS) {
  const C = ENEMY_CHARS[id], body = new THREE.SkinnedMesh(C.geo, mat), B = C.bones.map(b => { const o = new THREE.Bone(); o.name = b[0]; o.position.set(b[2], b[3], b[4]); o.quaternion.set(b[5], b[6], b[7], b[8]).normalize(); return o; });
  B.forEach((o, i) => { const p = C.bones[i][1]; (p < 0 ? body : B[p]).add(o); });
  body.updateMatrixWorld(true); body.bind(new THREE.Skeleton(B)); body.frustumCulled = false; body.receiveShadow = true;
  bodies[id] = { body, B };
  }
  root.add(rig);
  const gun = new THREE.Group(); gun.scale.setScalar(ENEMY_GUN_S); rig.add(gun);
  const muzzle = new THREE.Object3D(); gun.add(muzzle);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.sun, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  flash.scale.setScalar(0.42 / 0.6); flash.visible = false; muzzle.add(flash);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95),
    new THREE.MeshBasicMaterial({ map: T.blob, transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  blob.rotation.x = -Math.PI / 2;
  scene.add(root); scene.add(blob);
  const zero = () => { const o = {}; for (const k of AH_CLIPS) o[k] = 0; return o; };
  const lo = zero(), up = zero(); lo.idle = up.idle = 1;
  return { root, rig, bodies, body: null, B: null, C: null, char: "", camo: "", gun, gunMeshes: [], muzzle, flash, blob, mats: [mat], wid: "", ct: zero(), lo, up, aimW: 0, vf: 0, vs: 0 };
}

// ----- gerakan: campuran klip. lo = pinggul & kaki, up = badan atas -----
const _eq = new THREE.Quaternion(), _eq2 = new THREE.Quaternion(), _eq3 = new THREE.Quaternion(), _eY = new THREE.Vector3(0, 1, 0), _eX = new THREE.Vector3(1, 0, 0), _eOne = new THREE.Vector3(1, 1, 1);
const _acc = new Float64Array(4);
function ahBlend(e) {
  const A = e.C, NBN = A.nb;
  for (let b = 0; b < NBN; b++) {
    const w = A.upper[b] ? e.up : e.lo; _acc[0] = _acc[1] = _acc[2] = _acc[3] = 0;
    for (const k of AH_CLIPS) {
      const wk = w[k]; if (wk < 0.004) continue;
      const C = A.clips[k], f = clampV(e.ct[k] * 30, 0, C.n - 1), i = Math.min(C.n - 2, f | 0), u = f - i, o = (i * NBN + b) * 4, o2 = o + NBN * 4, Q = C.Q;
      const x = Q[o] + (Q[o2] - Q[o]) * u, y = Q[o + 1] + (Q[o2 + 1] - Q[o + 1]) * u, z = Q[o + 2] + (Q[o2 + 2] - Q[o + 2]) * u, q = Q[o + 3] + (Q[o2 + 3] - Q[o + 3]) * u;
      const s = (x * _acc[0] + y * _acc[1] + z * _acc[2] + q * _acc[3] < 0 ? -wk : wk) / 32767; _acc[0] += x * s; _acc[1] += y * s; _acc[2] += z * s; _acc[3] += q * s;
    }
    e.B[b].quaternion.set(_acc[0], _acc[1], _acc[2], _acc[3]).normalize();
  }
  let hx = 0, hy = 0, hz = 0, s = 0;
  for (const k of AH_CLIPS) { const wk = e.lo[k]; if (wk < 0.004) continue; const C = A.clips[k], f = clampV(e.ct[k] * 30, 0, C.n - 1), i = Math.min(C.n - 2, f | 0), u = f - i, H = C.H, o = i * 3; hx += (H[o] + (H[o + 3] - H[o]) * u) * wk; hy += (H[o + 1] + (H[o + 4] - H[o + 1]) * u) * wk; hz += (H[o + 2] + (H[o + 5] - H[o + 2]) * u) * wk; s += wk; }
  e.B[0].position.set(hx / s, hy / s, hz / s);
}
const ahMat = (e, name, m) => m.multiplyMatrices(_em2.copy(e.rig.matrixWorld).invert(), e.B[e.C.ix[name]].matrixWorld);   // matriks tulang dalam ruang rig
const ahPos = (e, name, v) => v.setFromMatrixPosition(ahMat(e, name, _em));
function ahTurn(e, name, R) {            // putar tulang dengan putaran R (ruang rig)
  const b = e.B[e.C.ix[name]]; ahMat(e, name, _em); _em.decompose(_ev3, _eq2, _tmpS); b.parent.updateMatrixWorld();
  const pq = _eq3.copy(_eq2).multiply(_tmpQ.copy(b.quaternion).invert());                          // putaran induk
  b.quaternion.copy(_tmpQ.copy(pq).invert().multiply(R).multiply(pq).multiply(b.quaternion)); b.updateMatrixWorld(true);
}
const _tmpS = new THREE.Vector3(), _tmpQ = new THREE.Quaternion(), _ikR = new THREE.Quaternion(), _iS = new THREE.Vector3(), _iE = new THREE.Vector3(), _iW = new THREE.Vector3(), _iT = new THREE.Vector3(), _iA = new THREE.Vector3(), _iB = new THREE.Vector3();
function ahLeftHand(e, target, w) {      // lengan kiri menjangkau pegangan senjata
  ahPos(e, "LeftArm", _iS); ahPos(e, "LeftForeArm", _iE); ahPos(e, "LeftHand", _iW); _iT.copy(target).sub(_iW).multiplyScalar(w).add(_iW);
  _iA.copy(_iE).sub(_iS); _iB.copy(_iW).sub(_iE); const a = _iA.length(), b = _iB.length(), d = clampV(_iT.distanceTo(_iS), Math.abs(a - b) + 0.01, (a + b) * 0.995);
  const cur = _iA.angleTo(_iB), want = Math.PI - Math.acos(clampV((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  const ax = _iA.cross(_iB); if (ax.lengthSq() > 1e-9) { _ikR.setFromAxisAngle(ax.normalize(), want - cur); ahTurn(e, "LeftForeArm", _ikR); }
  ahPos(e, "LeftHand", _iW).sub(_iS).normalize(); _iT.sub(_iS).normalize(); _ikR.setFromUnitVectors(_iW, _iT); ahTurn(e, "LeftArm", _ikR);
}
// putaran tetap senjata terhadap tangan kanan, dari klip menembak (laras lurus ke depan)
const AH_AIM = new THREE.Quaternion().setFromAxisAngle(_eY, Math.PI);

function ahAnimate(e, dt) {
  const dead = e.state === AI_DEAD, atk = e.state === AI_ATTACK, k1 = Math.min(1, dt * 9);
  let lo, up, rate = 1;
  if (dead) lo = up = "death";
  else if (atk && e.low > 0.02 && e.wantLow) { lo = up = e.lowT < 0.55 ? "kneel" : "crouch"; }
  else if (atk && e.sp > 0.2) { if (Math.abs(e.vs) >= Math.abs(e.vf)) lo = up = e.vs > 0 ? "right" : "left"; else { lo = up = "fire"; if (e.vf < 0) rate = -1; } }
  else if (atk) { lo = "idle"; up = "fire"; }
  else if (e.state === AI_CHASE && e.sp > 0.5) lo = up = "run";
  else if (e.sp > 0.2) { lo = "fire"; up = "idle"; }
  else lo = up = "idle";
  const fast = dead ? Math.min(1, dt * 14) : k1; let sl = 0, su = 0;
  for (const k of AH_CLIPS) { e.lo[k] += ((k === lo ? 1 : 0) - e.lo[k]) * fast; e.up[k] += ((k === up ? 1 : 0) - e.up[k]) * fast; sl += e.lo[k]; su += e.up[k]; }
  for (const k of AH_CLIPS) {
    e.lo[k] /= sl; e.up[k] /= su; if (e.lo[k] < 0.004 && e.up[k] < 0.004) continue;
    if (k === "death") e.ct[k] = Math.max(0, e.deathT + renderAlpha) / 60 * 1.5;
    else if (k === "kneel") e.ct[k] = e.C.kneel0 + Math.min(1, e.lowT / 0.55) * (e.C.len.kneel - e.C.kneel0);
    else { const L0 = e.C.len[k], v0 = e.C.spd[k]; e.ct[k] = (e.ct[k] + dt * (v0 ? clampV(e.sp / v0, 0.35, 3) * (k === "fire" ? rate : 1) : 1) + L0) % L0; }
  }
  ahBlend(e); e.root.updateMatrixWorld(true);

  // bidik: badan condong mengikuti tinggi pemain, senjata lurus ke sasaran
  e.aimW += ((atk ? 1 : 0) - e.aimW) * k1; if (dead) e.aimW = Math.max(0, e.aimW - dt * 6);
  const sas = e.tgt || PEMAIN, dist = Math.max(1, Math.hypot(sas.x - e.x, sas.y - e.y)), pitch = clampV(Math.atan2(dadaY(sas) - e.feet - 0.85 + e.low * 0.35, dist), -0.6, 0.6) * e.aimW;
  _ikR.setFromAxisAngle(_eX, -pitch - e.recoil * 0.035); ahTurn(e, "Spine1", _ikR);
  ahMat(e, "RightHand", _em); _em.decompose(_ev, _eq, _tmpS);
  _eq.multiply(e.C.hold);                                                                           // ikut tangan
  _eq2.setFromAxisAngle(_eX, -pitch - e.recoil * 0.05).multiply(AH_AIM); _eq.slerp(_eq2, e.aimW);    // lurus ke depan
  e.gun.quaternion.copy(_eq); e.gun.position.copy(_ev).sub(_ev2.copy(e.G.R).multiplyScalar(ENEMY_GUN_S).applyQuaternion(_eq));
  if (!dead) { const g = _ev2.copy(e.G.L).multiplyScalar(ENEMY_GUN_S).applyQuaternion(_eq).add(e.gun.position); ahLeftHand(e, _tgt.copy(g), 1); }
}
const _tgt = new THREE.Vector3();

const enemies = [];
function makeEnemy(vi) {
  const e = buildEnemy();
  Object.assign(e, {
    x: -99, y: -99, feet: 0, prevX: -99, prevY: -99, prevFeet: 0, facing: 0, desired: 0, heading: 0,
    hp: ENEMY_HP, state: AI_PATROL, sp: 0, phase: 0, aimBlend: 0, recoil: 0, flashT: 0, hitFlash: 0,
    patrolT: 50, reactT: 0, strafeT: 0, strafeDir: 1, burstLeft: 0, pauseT: 0, fireCd: 0, lostT: 0, deathT: 0, spotted: false, blockedHit: false,
    low: 0, lowT: 0, wantLow: false, restT: 0      // low: 0 berdiri .. 1 berlutut
  });
  setEnemyWeapon(e, ENEMY_WEAPONS[vi % ENEMY_WEAPONS.length]); setEnemyChar(e, ENEMY_CHAR_IDS[vi % ENEMY_CHAR_IDS.length], "desert");
  return e;
}
{ // sekali: arah senjata terhadap tangan kanan pada klip menembak
  const e = buildEnemy(); scene.remove(e.root); scene.remove(e.blob);
  for (const id of CHAR_IDS) {
  setEnemyChar(e, id, Object.keys(ENEMY_CHARS[id].camo)[0]); for (const k of AH_CLIPS) e.ct[k] = 0; e.lo.idle = e.up.idle = 0; e.lo.fire = e.up.fire = 1; ahBlend(e); e.root.updateMatrixWorld(true);
  ahMat(e, "RightHand", _em); _em.decompose(_ev, _eq, _tmpS); e.C.hold.copy(_eq).invert().multiply(AH_AIM);
  }
}
const _egT = performance.now(); for (const id of ENEMY_WEAPONS) enemyGun(id);      // siapkan semua senjata musuh di awal supaya tidak tersendat saat bermain
const ENEMY_GUN_MS = performance.now() - _egT;

const MENARA_PELUANG = 0.3, JAGA_TICK = 600;      // peluang musuh muncul di menara pengawas; lama bertahan di atas (tick, 60 = 1 detik) setelah kehilangan pemain
function pasangBot(e, x, z, f, jaga) {      // taruh bot di x, z dengan keadaan segar
  e.x = e.prevX = x; e.y = e.prevY = z; e.feet = e.prevFeet = groundAt(x, z, f, 0.2);
  e.heading = e.facing = e.desired = Math.floor(Math.random() * 8) * 0.7853982;
  e.raid = undefined; e.fo = e.foB = e.jj = null; e.jjBuntu = e.jjMacet = 0; e.foN = 6; e.tinggal = 0; e.jaga = jaga ? JAGA_TICK : 0; e.mcA = undefined; e.mcT = e.mcN = 0; e.state = AI_PATROL; e.hp = ENEMY_HP; e.sp = 0; e.aimBlend = 0; e.recoil = 0; e.flashT = 0; e.hitFlash = 0;
  e.patrolT = 45 + Math.floor(Math.random() * 40); e.reactT = 0; e.burstLeft = 0; e.pauseT = 0; e.fireCd = 0; e.lostT = 0; e.deathT = 0; e.spotted = false;
  e.low = e.lowT = e.restT = e.aimW = 0; e.wantLow = false; e.root.visible = true; e.blob.visible = true;
  for (const k of AH_CLIPS) e.lo[k] = e.up[k] = k === "idle" ? 1 : 0;
  e.nvT = undefined; const S = sulitS(); e.hpMax = e.hp = e.team === "army" ? ARMY_HP : ENEMY_HP; e.tgt = avi() ? null : PEMAIN; e.gun.visible = true; e.arus = null; e.stepAcc = 0;
  e.lindung = e.apit = null; e.reloadT = e.lindungT = e.apitT = e.hindarT = e.terlihat = 0; e.lihatT = tik; e.buru = e.pulang = e.diam = e.sudahL = e.lukaL = false; e.peran = 0;
  e.buruT = S.buruDm ? acak(S.buruDm) : Infinity; e.mags = avi() ? new Array(MAG_CADANGAN).fill(e.W.mag) : null; e.ammo = avi() || S.pintar ? e.W.mag : Infinity;
}
function spawnEnemy(e) {
  let spot, tries = 0; if (BESAR) spot = titikDmBesar(e); const diMenara = LAPIS && LAPIS.menara.length && Math.random() < MENARA_PELUANG;
  if (!BESAR) do {
    const asal = diMenara && tries < 15 ? LAPIS.menara : MONSTER_SPOTS; spot = asal[Math.floor(Math.random() * asal.length)];
    tries++;
  } while ((Math.hypot(spot[0] - pX, spot[1] - pY) < 16 || (LAPIS && Math.hypot(spot[0] - pX, spot[1] - pY) > 42) || enemies.some(o => o !== e && o.state !== AI_DEAD && Math.hypot(o.x - spot[0], o.y - spot[1]) < 8)) && tries < 80);

  e.team = "ins"; pasangBot(e, spot[0], spot[1], spot[2] || 0, spot[3]); if (BESAR) { tandaiRumah(e); e.nvT = undefined; e.jalur = null; }
  const pool = ENEMY_WEAPONS.filter(id => id !== e.wid && !enemies.some(o => o !== e && o.wid === id));      // senjata acak, tidak sama dengan musuh lain
  setEnemyWeapon(e, pool[Math.floor(Math.random() * pool.length)] || ENEMY_WEAPONS[0]);
  const pick = a => a[Math.floor(Math.random() * a.length)], free = ENEMY_CHAR_IDS.filter(k => !enemies.some(o => o !== e && o.char === k)), ch = pick(free.length ? free : ENEMY_CHAR_IDS);   // karakter berbeda dari musuh lain
  const cm = Object.keys(ENEMY_CHARS[ch].camo); if (e.mags === null && e.ammo !== Infinity) e.ammo = e.W.mag; setEnemyChar(e, ch, pick(cm.filter(k => ch !== e.char || k !== e.camo)));      // camo berganti tiap muncul lagi
}

function alertEnemies(asal) {              // suara tembakan memancing lawan yang mendengarnya
  const S = sulitS(), R = avi() ? S.dengarAvi : S.dengar; asal = asal || PEMAIN;
  for (const e of BESAR ? urutDekat(asal) : enemies) if (e.team !== asal.team && e.state === AI_PATROL && (!BESAR || e.team === "army" || e.raid !== undefined || slotKejar())) { const d = Math.hypot(asal.x - e.x, asal.y - e.y); if (e.raid !== undefined && (d > 26 || Math.abs(asal.feet - e.feet) > 2.2)) continue; if (d < (asal.pemain ? R * (WEAPONS[curW].senyap || 1) : R * 0.6)) { e.tgt = asal; e.lihatT = tik; startEngage(e, d); } }
}
function startEngage(e, dist) {
  const S = sulitS(); e.state = dist <= S.jarak ? AI_ATTACK : AI_CHASE;
  e.reactT = acak(S.react);
  e.strafeT = 0; e.burstLeft = 0; e.pauseT = 0; e.lostT = 0;
}

// sinar peluru pemain: kena dunia atau musuh, mana yang lebih dekat
function rayEnemy(e, ox, oy, oz, dx, dy, dz, R = 0.3) {      // R: jari-jari badan
  const cx = ox - e.x, cz = oz - e.y;
  const a = dx * dx + dz * dz; if (a < 1e-9) return Infinity;
  const b = 2 * (cx * dx + cz * dz), c = cx * cx + cz * cz - R * R, disc = b * b - 4 * a * c;
  if (disc < 0) return Infinity;
  const sq = Math.sqrt(disc);
  for (const t of [(-b - sq) / (2 * a), (-b + sq) / (2 * a)]) {
    if (t < 0) continue;
    const y = oy + dy * t;
    if (y >= e.feet && y <= e.feet + MON_H - e.low * 0.34) return t;
  }
  return Infinity;
}

function cekTembakanKenaMusuh() {
  if (BESAR) { lepasPeluru(); return; }      // map besar: peluru terbang sungguhan (jatuh, terbawa angin)
  const pB = pPitch + punch, fx = Math.cos(pAngle) * Math.cos(pB), fy = Math.sin(pB), fz = Math.sin(pAngle) * Math.cos(pB);     // tepat di crosshair, termasuk saat kamera tertendang
  const wd = rayWorld(camX, camY, camZ, fx, fy, fz, 90);
  let best = Infinity, target = null;
  for (const e of enemies) {
    if (e.state === AI_DEAD || e.team === "army") continue;               // peluru pemain tidak melukai kawan
    const t = rayEnemy(e, camX, camY, camZ, fx, fy, fz);
    if (t < best) { best = t; target = e; }
  }

  if (target && best < wd) {
    const head = (camY + fy * best - target.feet) >= 0.9 - target.low * 0.34;
    hitMarkerTimer = 10; hitMarkerKill = false;
    sfx(head ? "headshot" : "hit");
    spawnPuff(camX + fx * best, camY + fy * best, camZ + fz * best, 1, 0.45, 0.35);
    segarkanPemain(); lukaiBot(target, head ? WEAPONS[curW].dmgHead : WEAPONS[curW].dmgBody, PEMAIN, head);
  } else if (wd < Infinity) {
    spawnPuff(camX + fx * (wd - 0.05), camY + fy * (wd - 0.05), camZ + fz * (wd - 0.05), 1, 1, 1);
  }
}

// ---------- peluru musuh ----------
const tracers = [];
for (let i = 0; i < 40; i++) {
  const m = new THREE.Mesh(boxGeo(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, fog: false }));
  m.visible = false; m.life = 0; scene.add(m); tracers.push(m);
}
function fireTracer(ax, ay, az, bx, by, bz) {
  const t = tracers.find(q => q.life <= 0) || tracers[0];
  const len = Math.hypot(bx - ax, by - ay, bz - az); if (len < 0.1) return;
  t.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  t.lookAt(bx, by, bz); t.scale.set(0.022, 0.022, len); t.life = 1; t.visible = true;
}
function updateTracers(dt) {
  for (const t of tracers) if (t.life > 0) { t.life -= dt * 12; if (t.life <= 0) { t.visible = false; continue; } t.material.opacity = t.life; }
}

function damagePlayer(dmg, fx, fz) {
  if (isGameOver) return;
  playerHP -= dmg;
  sfx("hurt", { vol: 0.8 });
  damageFlashTimer = 9;
  punch = 0.035;
  pAngle += (Math.random() - 0.5) * 0.012;
  dmgIndicators.push({ ang: Math.atan2(fz - pY, fx - pX), life: 1 });
  if (playerHP <= 0) {
    playerHP = 0;
    selesai(false, avi() ? "Kamu gugur. Insurgent tersisa: " + jumlahHidup("ins") + "/" + INS_JUMLAH + "." : "Kamu tewas sebelum " + dmMenit() + " menit. Sisa waktu " + waktu(sisaTik) + ".");
  }
}

const waktu = tk => { const s = Math.ceil(tk / 60); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
const _mp = new THREE.Vector3();
function enemyFire(e) {
  const sib = e.sib || 0; e.sib = sib + 1;                 // peluru ke-n dalam satu burst
  const T = e.tgt, S = sulitS(); if (e.ammo !== Infinity && --e.ammo <= 0) { e.reloadT = Math.max(60, e.W.reloadT); e.burstLeft = 0; sfxAt("magout", e.x, e.y, 0.7); }
  sfxAt(ENEMY_SHOT[e.wid] || "eshot", e.x, e.y, 1.1);                                      // semua tembakan dibunyikan; kalau terlalu ramai, auJatah() membuang yang paling pelan
  e.muzzle.getWorldPosition(_mp);
  e.flashT = 3; e.recoil = 1; e.root.updateMatrixWorld(true);
  let tx = T.x, ty = dadaY(T), tz = T.y;
  const ox = e.x, oy = e.feet + 0.98 - e.low * 0.34, oz = e.y;
  const halang = () => { const vx = tx - ox, vy = ty - oy, vz = tz - oz, d = Math.hypot(vx, vy, vz) || 1; return rayWorld(ox, oy, oz, vx / d, vy / d, vz / d, d - 0.15) < Infinity; };
  let blocked = halang(), kecil = 1;
  if (blocked && T.pemain && intipGeser !== 0) { tx = camX; ty = camY; tz = camZ; blocked = halang(); kecil = 0.6; }      // badan terlindung, hanya kepala yang mengintip: sasaran lebih kecil
  const dist = Math.hypot(tx - e.x, tz - e.y);
  let chance = clampV(S.dasar - dist * S.turun, S.min, S.max);
  if (T.pemain) {
    chance *= kecil; if (playerMoving) chance *= 0.75;
    if (crouching) chance *= 0.8;
    if (!onGround) chance *= 0.6;
  } else chance *= 0.55 * (T.sp > 0.6 ? 0.75 : 1) * (1 - T.low * 0.2);
  const hit = !blocked && Math.random() < chance;
  let ex, ey, ez;
  if (hit) {
    ex = tx; ey = ty; ez = tz;
    if (T.pemain) damagePlayer(S.dmg, e.x, e.y); else { spawnPuff(ex, ey, ez, 1, 0.45, 0.35); lukaiBot(T, e.team === "army" ? ARMY_DMG : S.dmg, e, false); }
  } else {
    const off = 0.35 + Math.random() * 0.9, ang = Math.random() * 6.283;
    let ax = tx + Math.cos(ang) * off, ay = ty + (Math.random() - 0.5) * 0.9, az = tz + Math.sin(ang) * off;
    if (blocked) { ax = tx; ay = ty; az = tz; }
    let dx = ax - _mp.x, dy = ay - _mp.y, dz = az - _mp.z; const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
    let t = rayWorld(_mp.x, _mp.y, _mp.z, dx, dy, dz, 60);
    const hitWorld = t !== Infinity; if (!hitWorld) t = 45;
    ex = _mp.x + dx * t; ey = _mp.y + dy * t; ez = _mp.z + dz * t;
    if (hitWorld && Math.hypot(ex - camX, ez - camZ) < 35) spawnPuff(ex - dx * 0.05, ey - dy * 0.05, ez - dz * 0.05, 1, 1, 1);
  }
  fireTracer(_mp.x, _mp.y, _mp.z, ex, ey, ez);
  if (avi()) alertEnemies(e);
}

// =====================================================================
//  MODE PERMAINAN: "dm" = Death Match, "avi" = Army vs Insurgent. Tingkat: "easy" / "hard"
//  Semua bot (kedua tim) ada di enemies[]; e.team = "ins" (Insurgent) atau "army" (Russia FSB-1)
// =====================================================================
const DM_MENIT = 5, DM_MENIT_BESAR = 20, dmMenit = () => BESAR ? DM_MENIT_BESAR : DM_MENIT;                            // Death Match: bertahan selama ini = menang
const PASUKAN = { dessert: [2, 12], "new-dessert": [2, 18], "eastern-ukraine": [2, 18], chernobyl: [2, 20], lain: [2, 15] };            // per map: [bot kawan, jumlah Insurgent]
const pasukanMap = id => PASUKAN[id] || PASUKAN.lain;
let [ARMY_BOT, INS_JUMLAH] = PASUKAN.lain;     // diisi ulang siapkanPasukan() sesuai map
const MAG_CADANGAN = 4;                        // magazen cadangan per senjata di mode Army vs Insurgent
const ARMY_HP = 100, ARMY_DMG = 11;
const FTX = typeof MOBILE !== "undefined" && MOBILE ? "" : "[F] ";
let gameMode = "dm", sulit = "easy", tik = 0, sisaTik = 0, killPemain = 0;
const avi = () => gameMode === "avi";
const MODES = [
  { id: "dm", name: "DEATH MATCH", info: "Sendirian melawan Insurgent yang terus berdatangan. Bertahan " + DM_MENIT + " menit = menang (Eastern Ukraine & Chernobyl: " + DM_MENIT_BESAR + " menit). Membawa " + MED_JUMLAH + " medical kit. Tukar senjata tiap " + SWAP_KILLS + " kill." },
  { id: "avi", name: "ARMY VS INSURGENT", info: "Kamu & " + PASUKAN.lain[0] + " Anggota Special Forces melawan Insurgents, hanya membawa " + MAG_CADANGAN + " magazen cadangan, dan bisa mengambil senjata yang ditinggalkan musuh. Kawan mengikutimu dalam formasi. Chernobyl: ada misi RAID hotel 9 lantai, membawa " + MED_JUMLAH + " medical kit (+" + MED_PULIH_RAID + " HP)" }
];
// easy = perilaku musuh semula. [a, b] = a + acak * b (tick, 60 = 1 detik)
const SULIT = {
  easy: { react: [20, 22], dasar: 0.78, turun: 0.042, min: 0.12, max: 0.7, burst: [3, 3], jeda: [35, 45], kejar: 0.044, geser: 0.017, jarak: ATTACK_RANGE, lihat: ENEMY_SIGHT, dengar: HEARD_RANGE, dengarAvi: 16, fov: 1.1, putar: 0.16, dmg: ENEMY_DMG, pintar: false, buruDm: null, buru: [1200, 4800] },
  hard: { react: [6, 9], dasar: 0.94, turun: 0.032, min: 0.22, max: 0.86, burst: [5, 5], jeda: [12, 20], kejar: 0.062, geser: 0.032, jarak: 21, lihat: 34, dengar: 50, dengarAvi: 20, fov: 1.75, putar: 0.26, dmg: 9, pintar: true, buruDm: [60, 120], buru: [600, 3000] }
};
const acak = r => r[0] + Math.floor(Math.random() * r[1]);
const PEMAIN = { pemain: true, team: "army", x: 0, y: 0, feet: 0, low: 0 };          // pemain sebagai sasaran bot
function segarkanPemain() { PEMAIN.x = pX; PEMAIN.y = pY; PEMAIN.feet = pFeet; }
const hidup = t => t.pemain ? !isGameOver : t.state !== AI_DEAD;
const dadaY = t => t.pemain ? pFeet + (crouching ? 0.38 : 0.62) : t.feet + 0.66 - (t.low || 0) * 0.3;
const mataY = t => t.pemain ? camY : t.feet + 0.98 - (t.low || 0) * 0.34;
const jumlahHidup = team => { let n = 0; for (const e of enemies) if (e.team === team && e.state !== AI_DEAD) n++; return n; };
function lawanTerdekat(e, syarat) {
  let b = null, bd = Infinity; const cek = t => { const d = Math.hypot(t.x - e.x, t.y - e.y); if (d < bd && (!syarat || syarat(t))) { bd = d; b = t; } };
  for (const o of enemies) if (o.team !== e.team && o.state !== AI_DEAD) cek(o);
  if (e.team === "ins" && !isGameOver) cek(PEMAIN);
  return b;
}

// ---------- jalur ke sasaran mana pun: tiap tujuan menyimpan peta jaraknya sendiri ----------
function arusKe(G) {
  let a = G.arus;
  if (!a || a.map !== mapAktif) a = G.arus = { map: mapAktif, d: new Int16Array(LAPIS ? LAPIS.node.length : MAP_W * MAP_H).fill(INF), tx: -1, tz: -1, akhir: -1, t: -999 };
  const baru = !avi() || tik - a.t >= 15 || tik < a.t; if (baru) a.t = tik;
  if (LAPIS) { LAPIS.jarak = a.d; LAPIS.akhir = a.akhir; if (baru) { computeFlowLapis(G.x, G.y, G.feet); a.akhir = LAPIS.akhir; } }
  else { flowDist = a.d; flowTX = a.tx; flowTZ = a.tz; if (baru) { computeFlow(Math.floor(G.x), Math.floor(G.y)); a.tx = flowTX; a.tz = flowTZ; } }
}
function gerakKe(e, G, spd) {
  if (BESAR) { gerakBesar(e, G, spd); return; }
  const dist = Math.hypot(G.x - e.x, G.y - e.y); let tx = G.x, tz = G.y;
  const lepas = LAPIS && lepasMacet(e, dist); if (lepas) { tx = lepas[0]; tz = lepas[1]; }
  else if (!jalurLurus(e, G)) { arusKe(G); const t = LAPIS ? flowTargetLapis(e.x, e.y, e.feet) : flowTarget(e.x, e.y, e.feet); if (t) { tx = t[0]; tz = t[1]; } else if (G === e.apit) e.apit = null; }
  const dx = tx - e.x, dz = tz - e.y, dd = Math.hypot(dx, dz) || 1; e.desired = Math.atan2(dz, dx);
  enemyStep(e, dx / dd * Math.min(spd, dd), dz / dd * Math.min(spd, dd));
}
// titik pijak yang terhubung ke pemain: [x, z, tinggi, jarak langkah]
function titikPijak() {
  if (BESAR) { const out = []; segarkanPemain(); for (let i = 0; i < 300 && out.length < 24; i++) { const a = i * 2.4, r = 1.6 + i % 9 * 0.6, q = bisaPijak(pX + Math.cos(a) * r, pY + Math.sin(a) * r); if (q) out.push([...q, 2 + r]); } return out; }
  segarkanPemain(); PEMAIN.arus = null; arusKe(PEMAIN); const out = [];
  if (LAPIS) LAPIS.node.forEach((n, i) => { if (!n.mati && LAPIS.jarak[i] < INF) out.push([n.x, n.z, n.f, LAPIS.jarak[i]]); });
  else for (let z = 0; z < MAP_H; z++) for (let x = 0; x < MAP_W; x++) if (stand[z][x] && flowDist[z * MAP_W + x] < INF) out.push([x + 0.5, z + 0.5, tileFeet(x, z), flowDist[z * MAP_W + x]]);
  return out;
}
const bisaLurus = (e, x, z) => BESAR ? lurusBesar(e, x, z) : LAPIS ? jalanLapis(e.x, e.y, e.feet, x, z, 0.2) !== null : bodyLine(e.x, e.y, x, z, e.feet, 0.2);
// HARD: tempat terdekat yang tertutup dari pandangan sasaran (untuk isi peluru / saat terluka)
function cariLindung(e, T) {
  const a0 = Math.random() * 6.283;
  for (const r of [1.8, 3, 4.5, 6]) for (let i = 0; i < 10; i++) {
    const x = e.x + Math.cos(a0 + i * 0.6283) * r, z = e.y + Math.sin(a0 + i * 0.6283) * r;
    if (Math.hypot(T.x - x, T.y - z) < 3 || blockedAt(x, z, e.feet, 0.2)) continue;
    const oy = groundAt(x, z, e.feet, 0.2) + 0.9, vx = T.x - x, vy = mataY(T) - oy, vz = T.y - z, d = Math.hypot(vx, vy, vz) || 1;
    if (rayWorld(x, oy, z, vx / d, vy / d, vz / d, d - 0.2) < Infinity && bisaLurus(e, x, z)) return { x, z };
  }
  return null;
}
// HARD: titik di samping sasaran, supaya musuh mengepung dan tidak datang dari satu arah
function cariApit(e, T) {
  if (BESAR) { const a = Math.atan2(e.y - T.y, e.x - T.x) + (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 0.7), r = Math.min(26, Math.hypot(e.x - T.x, e.y - T.y) * 0.6), q = bisaPijak(T.x + Math.cos(a) * r, T.y + Math.sin(a) * r); return q ? { x: q[0], y: q[1], feet: q[2] } : null; }
  const a = Math.atan2(e.y - T.y, e.x - T.x) + (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 0.8), x = T.x + Math.cos(a) * 7, z = T.y + Math.sin(a) * 7;
  const tx = Math.floor(x), tz = Math.floor(z); if (tx < 1 || tz < 1 || tx >= MAP_W - 1 || tz >= MAP_H - 1) return null;
  if (LAPIS) { const i = LAPIS.petak[tz * MAP_W + tx].find(k => !LAPIS.node[k].mati); if (i === undefined) return null; const n = LAPIS.node[i]; return { x: n.x, y: n.z, feet: n.f }; }
  return stand[tz][tx] ? { x: tx + 0.5, y: tz + 0.5, feet: tileFeet(tx, tz) } : null;
}

// ---------- memilih sasaran (Army vs Insurgent) ----------
function pilihSasaran(e, S) {
  if (e.tgt && !hidup(e.tgt)) { e.tgt = null; e.state = AI_PATROL; e.heading = e.facing; e.burstLeft = 0; e.apit = null; e.restT = 0; }
  if ((tik + e.no * 3) % 9 || (e.team === "ins" && tik < 240 && !e.tgt)) return;      // 4 detik pertama Insurgent belum waspada, kecuali ditembak / mendengar tembakan
  if (e.team === "ins") { const d = Math.hypot(pX - e.x, pY - e.y); if (hasLOS(e, d, PEMAIN) && Math.abs(wrapAngle(Math.atan2(e.y - pY, e.x - pX) - pAngle)) < 0.8) e.terlihat = 40; }
  const C = []; for (const o of enemies) if (o.team !== e.team && o.state !== AI_DEAD) C.push([Math.hypot(o.x - e.x, o.y - e.y), o]);
  if (e.team === "ins") C.push([Math.hypot(pX - e.x, pY - e.y), PEMAIN]);
  C.sort((a, b) => a[0] - b[0]);
  for (const [d, t] of C.slice(0, 5)) {
    if (d > S.lihat) break;
    if (e.team === "ins" && e.state === AI_PATROL && d > 2.5 && Math.abs(wrapAngle(Math.atan2(t.y - e.y, t.x - e.x) - e.facing)) > S.fov) continue;
    if (!hasLOS(e, d, t)) continue;
    e.lihatT = tik; if (!t.pemain && e.team === "army") t.terlihat = 90;
    if (e.tgt === t && e.state !== AI_PATROL) return;
    if (e.tgt && e.spotted && Math.hypot(e.tgt.x - e.x, e.tgt.y - e.y) < d * 1.4) return;      // jangan bolak-balik ganti sasaran
    e.tgt = t; e.apit = null; if (e.state === AI_PATROL || !e.spotted) startEngage(e, d); kabari(e, t, S); return;
  }
  if (e.tgt && !e.spotted && !e.buru && tik - e.lihatT > 480) { e.tgt = null; e.state = AI_PATROL; e.heading = e.facing; }
}
function kabari(e, t, S) {              // HARD: yang melihat lawan memberi tahu kawan di dekatnya
  if (!S.pintar) return;
  for (const o of enemies) if (o !== e && o.team === e.team && o.state === AI_PATROL && (o.raid === undefined || o.raid === e.raid) && (e.raid === undefined || o.raid === e.raid) && (!BESAR || o.team === "army" || slotKejar()) && Math.hypot(o.x - e.x, o.y - e.y) < (BESAR ? 45 : avi() ? 12 : 60)) { if (avi()) { o.tgt = t; o.lihatT = tik; } startEngage(o, Math.hypot(t.x - o.x, t.y - o.y)); }
}

// ---------- bot kawan: selalu ikut pemain dalam formasi, tidak pernah mencari musuh sendiri ----------
// tempat terbuka: baji, kawan di kiri & kanan belakang pemain. Lorong, pintu, tangga: berbaris satu-satu di jejak pemain
const FORMASI = { mundur: 1.5, samping: 1.7, baris: 1.35, a: 0, x: 0, y: 0, jejak: [] };
function tikFormasi() {
  const F = FORMASI, d = Math.hypot(pX - F.x, pY - F.y); if (d > 3 || tik <= 1) { F.jejak = [[pX, pY, pFeet]]; F.a = pAngle; }
  else if (d > 0.012) F.a = wrapAngle(F.a + clampV(wrapAngle(pAngle - F.a), -0.035, 0.035));      // arah formasi hanya berputar saat pemain berjalan: menengok di tempat tidak membuat kawan berlarian
  F.x = pX; F.y = pY; const q = F.jejak[F.jejak.length - 1]; if (Math.hypot(pX - q[0], pY - q[1]) > 0.3) { F.jejak.push([pX, pY, pFeet]); if (F.jejak.length > 240) F.jejak.shift(); }
}
function lurusBebas(x0, z0, f, x1, z1) {
  if (BESAR) return jalanBesar(x0, z0, f, x1, z1, 0.205); const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.28));
  for (let i = 1; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; if (blockedAt(x, z, f, 0.2)) return null; const g = groundAt(x, z, f, 0.2); if (f - g > 0.5) return null; f = g; } return f;
}
function tempatFormasi(e) {                      // { x, y, feet } tempat kawan ini sekarang
  if (e.fo && e.foT === tik) return e.fo; const F = FORMASI, k = e.no; e.foT = tik;
  if (!e.fo || (tik + k * 2) % 5 === 0) {      // baji muat atau tidak
    const s = k % 2 ? 1 : -1, r = (k >> 1) + 1, bx = -Math.cos(F.a) * F.mundur * r - Math.sin(F.a) * F.samping * s * r, bz = -Math.sin(F.a) * F.mundur * r + Math.cos(F.a) * F.samping * s * r, f = lurusBebas(pX, pY, pFeet, pX + bx, pY + bz), muat = f !== null && Math.abs(f - pFeet) < 0.7;
    e.foN = muat ? Math.min(6, (e.foN || 0) + 1) : 0; e.foB = e.foN >= 4 ? [bx, bz, f] : null;      // kembali ke baji hanya kalau benar-benar sudah lapang
  }
  if (e.foB) return e.fo = { x: pX + e.foB[0], y: pY + e.foB[1], feet: e.foB[2] };
  let sisa = F.baris * (k + 1), px = pX, py = pY, pf = pFeet; for (let i = F.jejak.length - 1; i >= 0 && sisa > 0; i--) { const q = F.jejak[i], d = Math.hypot(q[0] - px, q[1] - py); if (d >= sisa) { const t = sisa / d; px += (q[0] - px) * t; py += (q[1] - py) * t; pf += (q[2] - pf) * t; sisa = 0; } else { px = q[0]; py = q[1]; pf = q[2]; sisa -= d; } }
  return e.fo = { x: px, y: py, feet: pf };
}
function ikutJejak(e) {                          // titik jejak terbaru yang bisa dicapai lurus: pasti bisa dilewati karena pemain baru saja lewat situ (tangga, pintu, lorong)
  const J = FORMASI.jejak; if (tik < e.jjBuntu) return null; if (e.jj && Math.hypot(e.jj[0] - e.x, e.jj[1] - e.y) > 0.12 && (tik + e.no * 3) % 6) return e.jj; e.jj = null;
  let cek = 0; for (let i = J.length - 1 - 4 * (e.no + 1); i >= 0 && cek < 12; i--) { const q = J[i]; if (Math.hypot(q[0] - e.x, q[1] - e.y) > 3.2 || Math.abs(q[2] - e.feet) > 1.3) continue; cek++; const f = lurusBebas(e.x, e.y, e.feet, q[0], q[1]); if (f === null || Math.abs(f - q[2]) >= 0.35) continue;
    if (Math.hypot(q[0] - e.x, q[1] - e.y) > 0.13) return e.jj = q;
    if (++e.jjMacet < 12 && J[i + 2]) return J[i + 2]; break; }      // sudah di jejak paling depan yang terjangkau: dorong ke jejak berikutnya
  e.jjMacet = 0; e.jjBuntu = tik + 150; return null;      // tetap buntu: 2,5 detik memakai pencari jalur biasa
}
const jarakPemain = e => Math.hypot(pX - e.x, pY - e.y) + (Math.abs(pFeet - e.feet) > 1.1 ? Math.abs(pFeet - e.feet) * 4 : 0);      // beda lantai = jauh
function ikutPemain(e, S) {
  const d = jarakPemain(e), G = tempatFormasi(e), dx = G.x - e.x, dz = G.y - e.y, ds = Math.hypot(dx, dz) + (Math.abs(G.feet - e.feet) > 1.1 ? 9 : 0);
  if (d > 16) { if (++e.tinggal > 900) { const q = FORMASI.jejak[Math.max(0, FORMASI.jejak.length - 40)]; if (FORMASI.jejak.length > 30 && Math.abs(wrapAngle(Math.atan2(q[1] - pY, q[0] - pX) - pAngle)) > 1.3) { e.x = e.prevX = q[0]; e.y = e.prevY = q[1]; e.feet = e.prevFeet = q[2]; e.jalur = null; e.nvT = undefined; e.tinggal = 0; return; } } } else e.tinggal = 0;      // tertinggal 15 detik (tersangkut): menyusul lewat jejak, di belakang punggung pemain
  if (ds > (e.diam ? 0.8 : 0.22)) {
    e.diam = false; e.state = AI_CHASE; const spd = Math.min(ds > 4 ? 0.092 : 0.082, 0.018 + ds * 0.06);
    const f = ds < 7 ? lurusBebas(e.x, e.y, e.feet, G.x, G.y) : null, J = f !== null && Math.abs(f - G.feet) < 0.4 ? null : ikutJejak(e);
    if (J) { const jx = J[0] - e.x, jz = J[1] - e.y, l = Math.hypot(jx, jz) || 1, v = Math.min(l, d > 4 ? 0.092 : 0.075); e.desired = Math.atan2(jz, jx); e.jalur = null; e.nvT = 0; enemyStep(e, jx / l * v, jz / l * v); }
    else if (f !== null && Math.abs(f - G.feet) < 0.4) { const l = Math.hypot(dx, dz) || 1; e.desired = Math.atan2(dz, dx); e.jalur = null; enemyStep(e, dx / l * Math.min(spd, l), dz / l * Math.min(spd, l)); }
    else gerakKe(e, BESAR ? G : PEMAIN, spd);
  } else { if (!e.diam) e.patrolT = 0; e.diam = true; e.state = AI_PATROL; if (--e.patrolT <= 0) { e.patrolT = 90 + Math.floor(Math.random() * 120); e.desired = FORMASI.a + (e.no % 2 ? 0.7 : -0.7) + (Math.random() - 0.5) * 0.9; } }      // berhenti: kiri menjaga kiri, kanan menjaga kanan
}

// ---------- senjata yang jatuh: tetap ada walau badannya hilang ----------
const KALIBER = { ak47: "7.62x39", trax47: "7.62x39", ak12: "5.45x39", asval: "9x39", ar15: "5.56", hk416: "5.56", mcx: "5.56", ss2: "5.56", m39: "7.62x51", ss3: "7.62x51", scarh: "7.62x51", komodo: "7.62x51", m7: "6.8x51", svd: "7.62x54R", ss1: "5.56" };      // kaliber sama = magazen bisa dipakai bersama
const jatuhan = [], tandaGeo = new THREE.OctahedronGeometry(0.05), tandaMat = new THREE.MeshBasicMaterial({ color: 0xffd24a, fog: false });
const wIdx = id => WEAPONS.findIndex(w => w.id === id);
function gantiRupa(d, id) {
  if (d.mesh) d.grup.remove(d.mesh); d.id = id; const G = enemyGun(id), m = d.mesh = new THREE.Group(); let tebal = 0.03;
  for (const [g, mt] of G.parts) { m.add(new THREE.Mesh(g, mt)); if (!g.boundingBox) g.computeBoundingBox(); tebal = Math.max(tebal, Math.min(0.06, g.boundingBox.max.x)); }
  m.scale.setScalar(0.6); m.rotation.z = -Math.PI / 2; m.position.y = tebal * 0.6; d.grup.add(m);
}
function jatuhkan(id, ammo, mags, x, z, feet, dariY) {
  const s = Math.random() * 6.283; for (const r of [0.45, 0.3, 0]) { const a = x + Math.cos(s) * r, b = z + Math.sin(s) * r; if (!r || !blockedAt(a, b, feet, 0.15)) { x = a; z = b; break; } }
  const d = { ammo, mags: mags.slice(), x, y: z, feet: groundAt(x, z, feet, 0.1), jatuh: dariY || 0, grup: new THREE.Group(), tanda: new THREE.Mesh(tandaGeo, tandaMat) };
  d.grup.position.set(x, d.feet + d.jatuh, z); d.grup.rotation.y = Math.random() * 6.283; gantiRupa(d, id); d.tanda.position.y = 0.34; d.grup.add(d.tanda); scene.add(d.grup); jatuhan.push(d); return d;
}
function bersihkanJatuhan() { for (const d of jatuhan) scene.remove(d.grup); jatuhan.length = 0; }
function renderJatuhan(dt) {
  for (const d of jatuhan) {
    if (d.jatuh > 0) d.jatuh = Math.max(0, d.jatuh - dt * 2.6); d.grup.position.y = d.feet + d.jatuh;
    d.tanda.visible = d.ammo > 0 || d.mags.length > 0 ? Math.hypot(d.x - pX, d.y - pY) < 16 : false; d.tanda.rotation.y = animClock * 2; d.tanda.position.y = 0.34 + Math.sin(animClock * 3) * 0.03;
  }
}
function senjataTerdekat() {
  if (!avi()) return null; let b = null, bd = 1.25;
  for (const d of jatuhan) { const r = Math.hypot(d.x - pX, d.y - pY); if (r < bd && Math.abs(d.feet - pFeet) < 0.9) { bd = r; b = d; } }
  return b;
}
// apa yang terjadi kalau F ditekan: { jenis: "mag" | "tukar" | "kosong", d, ke }
function pilihanF() {
  const d = senjataTerdekat(); if (!d) return null; const i = wIdx(d.id), punya = loadout.includes(i);
  const ke = punya ? i : [heldWeapon(), otherWeapon()].find(k => KALIBER[WEAPONS[k].id] === KALIBER[d.id]);
  if (ke !== undefined && (d.mags.length || (punya && d.ammo > 0))) return { jenis: "mag", d, ke, n: d.mags.length + (punya && d.ammo > 0 ? 1 : 0) };
  return { jenis: punya ? "kosong" : "tukar", d, i };
}
function petunjukF() {                   // tulisan bantuan F di tengah layar; ok = bisa ditekan
  if (latihan() && adsT > 0.5) return null;      // Fire Range: tulisan & tombol tidak menutupi bidikan
  if (!avi()) { const tg = dekatTangga(); if (tg) return { ok: true, t: tg === 1 ? "[F] NAIK KE LONCENG" : "[F] TURUN" }; if (!nearBox()) return null; const ok = boxKills >= SWAP_KILLS || latihan(); if (nearBox() === 2 && !MOBILE_B) return null; return { ok, t: ok ? (MOBILE ? "KOTAK SENJATA TERBUKA" : "[F] BUKA KOTAK SENJATA") : "TERKUNCI: BUNUH " + (SWAP_KILLS - boxKills) + " MUSUH LAGI" }; }
  if (dekatRadio()) return raidSisa() ? { ok: false, t: "BERSIHKAN GEDUNG DULU: " + raidSisa() + " MUSUH LAGI" } : { ok: true, t: FTX + "HANCURKAN RADIO MARKAS" };
  const p = pilihanF(); if (!p) return null; const W = WEAPONS[wIdx(p.d.id)];
  if (p.jenis === "mag") return { ok: true, t: FTX + "AMBIL " + p.n + " MAGAZEN " + KALIBER[p.d.id] + " (" + W.short + ")" };
  if (p.jenis === "kosong") return { ok: false, t: W.short + ": SUDAH KOSONG" };
  return { ok: true, t: FTX + "TUKAR " + WEAPONS[heldWeapon()].short + " DENGAN " + W.short + " (" + p.d.ammo + " + " + p.d.mags.length + " MAG)" };
}
function ambilSenjata() {
  const p = pilihanF(); if (!p || p.jenis === "kosong" || swapT > 0) return; const d = p.d;
  if (p.jenis === "mag") {
    const W = WEAPONS[p.ke]; W.mags.push(...d.mags); d.mags = []; if (d.id === W.id && d.ammo > 0) { W.mags.push(d.ammo); d.ammo = 0; }
    slotMsg = "+" + p.n + " MAGAZEN UNTUK " + W.short; slotMsgT = 110; sfx("magin", { vol: 0.8 }); return;
  }
  const lama = curW, L = WEAPONS[lama], W = WEAPONS[p.i], isi = d.ammo, mg = d.mags;       // senjata di tangan ditaruh di tempat yang sama, lengkap dengan sisa pelurunya
  d.ammo = ammoCount; d.mags = L.mags; L.mags = []; gantiRupa(d, L.id); W.ammo = isi; W.mags = mg; loadout[loadout.indexOf(lama)] = p.i; switchWeapon(p.i);
}
function isiMagazen(W) {                 // reload pemain: magazen terisi paling penuh dipasang, yang belum habis disimpan lagi
  if (!W.mags) return W.mag; const m = Math.max(...W.mags); W.mags.splice(W.mags.indexOf(m), 1); if (ammoCount > 0) W.mags.push(ammoCount); return m;
}
// bot yang pelurunya habis mengambil senjata dari tanah (kawan: hanya yang di dekat pemain)
function cariSenjata(e) {
  let b = null, bd = Infinity; for (const d of jatuhan) if ((d.ammo > 0 || d.mags.length) && (e.team !== "army" || (Math.hypot(d.x - pX, d.y - pY) < 9 && Math.abs(d.feet - pFeet) < 1.1))) { const r = Math.hypot(d.x - e.x, d.y - e.y); if (r < bd) { bd = r; b = d; } }
  if (!b) return false;
  if (bd < 0.9 && Math.abs(b.feet - e.feet) < 1) {
    const id = b.id, am = b.ammo, mg = b.mags; b.ammo = 0; b.mags = []; gantiRupa(b, e.wid); setEnemyWeapon(e, id); e.ammo = am; e.mags = mg; if (!am) e.reloadT = 60; sfxAt("draw", e.x, e.y, 1);
  } else { e.state = AI_CHASE; e.burstLeft = 0; gerakKe(e, b, sulit === "hard" ? 0.062 : 0.05); }
  return true;
}

// ---------- luka, mati, akhir permainan ----------
const kabarMati = [];
const namaUnit = t => t.pemain ? "KAMU" : t.team === "army" ? "FSB-1 #" + (t.no + 1) : t.char.toUpperCase();
function lukaiBot(t, dmg, oleh, head) {
  t.hp -= dmg; t.hitFlash = 4;
  if (t.hp <= 0) { matikanBot(t, oleh, head); return true; }
  if (t.state === AI_PATROL || (avi() && !t.spotted && t.tgt !== oleh)) { t.tgt = oleh; t.lihatT = tik; startEngage(t, Math.hypot(oleh.x - t.x, oleh.y - t.y)); }
  return false;
}
function matikanBot(t, oleh, head) {
  t.state = AI_DEAD; t.deathT = 0; t.spotted = false; t.terlihat = 0; sfxAt("bodyfall", t.x, t.y, 1);
  if (oleh.pemain) {
    score += head ? 150 : 100; killPemain++;
    if (++boxKills === SWAP_KILLS && !avi() && !latihan()) { slotMsg = BESAR ? "SENJATA BARU SIAP: TEKAN F" : "KOTAK HIJAU TERBUKA: KEMBALI KE SPAWN"; slotMsgT = 200; }
    hitMarkerKill = true; sfx("kill", { delay: 0.05 }); sfx("bodyfall", { delay: 0.35, vol: 0.5 });
  }
  if (!avi()) return;
  t.gun.visible = false; jatuhkan(t.wid, t.ammo, t.mags, t.x, t.y, t.feet, 0.6); t.ammo = 0; t.mags = [];
  kabarMati.unshift({ a: namaUnit(oleh), b: namaUnit(t), kawan: oleh.team === "army", t: 300 }); kabarMati.length = Math.min(kabarMati.length, 5);
  if (!jumlahHidup("ins")) { if (raidAktif() && !RAID.selesai) { slotMsg = "SEMUA INSURGENT TUMBANG: HANCURKAN RADIO DI ATAP " + RAID.g.n; slotMsgT = 300; } else menangAvi(); }
}
function selesai(menang, teks) {
  if (isGameOver) return; isGameOver = true; isRunning = false; mouseDown = adsHeld = false;
  if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
  overlayTitle.style.color = menang ? "" : "#ff3b3b"; overlayTitle.innerText = menang ? "MENANG!" : "KALAH";
  overlayDesc.innerText = MODES.find(m => m.id === gameMode).name + " (" + sulit.toUpperCase() + ")\n" + teks + "\nKill: " + killPemain + "  |  Skor akhir: " + score;
  startBtn.innerText = "MAIN LAGI"; overlay.classList.remove("jeda"); overlay.style.display = "flex";
}

// ---------- menyiapkan pasukan tiap mode ----------
const barak = [];                        // semua bot yang pernah dibuat, dipakai ulang
function ambilBarak(n) { while (barak.length < n) { const e = makeEnemy(barak.length); e.no = barak.length; e.root.visible = e.blob.visible = false; barak.push(e); } return barak; }
function siapkanPasukan() {
  bersihkanJatuhan(); kabarMati.length = 0; segarkanPemain(); tik = 0; sisaTik = dmMenit() * 3600; killPemain = 0;
  [ARMY_BOT, INS_JUMLAH] = pasukanMap(mapAktif);
  const n = avi() ? ARMY_BOT + INS_JUMLAH : latihan() ? ARENA_LATIHAN.sasaran.length : ENEMY_COUNT; ambilBarak(n); enemies.length = 0;
  barak.forEach((e, i) => { e.arus = null; e.no = i; e.root.visible = e.blob.visible = false; e.x = e.y = -99; });
  WEAPONS.forEach(w => { w.mags = avi() ? new Array(MAG_CADANGAN).fill(w.mag) : null; });
  if (!avi()) { for (let i = 0; i < n; i++) { enemies.push(barak[i]); spawnEnemy(barak[i]); } return; }
  const T = titikPijak(), acakUrut = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const dekat = T.filter(t => t[3] >= 2 && t[3] <= 9).sort((a, b) => a[3] - b[3]), pos = [], senapan = ENEMY_WEAPONS.filter(id => WEAPONS[wIdx(id)].auto);
  for (const jarak of [1.4, 0.8, 0]) for (const t of dekat) if (pos.length < ARMY_BOT && !pos.includes(t) && pos.every(p => Math.hypot(p[0] - t[0], p[1] - t[1]) >= jarak)) pos.push(t);
  acakUrut(senapan);
  for (let i = 0; i < ARMY_BOT; i++) {
    const e = barak[i], t = pos[i] || [pX, pY, pFeet]; e.team = "army"; enemies.push(e); setEnemyWeapon(e, senapan[i % senapan.length]); setEnemyChar(e, "fsb", i % 2 ? "steppe" : "jungle");
    pasangBot(e, t[0], t[1], t[2], 0); e.hp = ARMY_HP; e.peran = i >= ARMY_BOT / 2 ? 1 : 0; e.buruT = 300 + i * 60; e.heading = e.facing = e.desired = SPAWN_ANGLE;
  }
  const RJ = BESAR && BESAR.M.peta.gedung ? RAID_JUMLAH : 0, isi = siapkanRaid(sebarInsurgent(acakUrut(T), INS_JUMLAH - RJ)); INS_JUMLAH = isi.length; const B = sulitS().buru, giliran = acakUrut(isi.map((_, i) => i));
  isi.forEach((t, i) => {
    const e = barak[ARMY_BOT + i], id = ENEMY_CHAR_IDS[i % ENEMY_CHAR_IDS.length], cm = Object.keys(ENEMY_CHARS[id].camo);
    e.team = "ins"; enemies.push(e); setEnemyWeapon(e, ENEMY_WEAPONS[Math.floor(Math.random() * ENEMY_WEAPONS.length)]); setEnemyChar(e, id, cm[Math.floor(Math.random() * cm.length)]);
    pasangBot(e, t[0], t[1], t[2], 0); e.buruT = B[0] + Math.floor((giliran[i] + Math.random()) / isi.length * B[1]);      // berburu bergiliran, tidak datang serombongan
    if (t[4] !== undefined) { e.raid = t[4]; e.buruT = Infinity; }      // penjaga gedung raid
  });
}
// Insurgent tersebar di seluruh map: jarak antar musuh sebesar mungkin, tidak dekat & tidak terlihat dari tempat mulai pemain. T sudah diacak
function sebarInsurgent(T, n) {
  if (BESAR) return sebarBesar(n);
  const terlihat = t => { const oy = t[2] + 0.9, vx = pX - t[0], vy = pFeet + 0.98 - oy, vz = pY - t[1], d = Math.hypot(vx, vy, vz) || 1; return rayWorld(t[0], oy, t[1], vx / d, vy / d, vz / d, d - 0.2) === Infinity; };
  const jauh = T.filter(t => Math.hypot(t[0] - pX, t[1] - pY) >= 17 && t[3] >= 17 && !blockedAt(t[0], t[1], t[2], 0.2)), aman = jauh.filter(t => !terlihat(t)), C = aman.length >= n * 8 ? aman : jauh;
  for (let r = Math.max(MAP_W, MAP_H) / 2; r > 0.5; r *= 0.95) {
    const out = []; for (const t of C) if (out.every(o => Math.hypot(o[0] - t[0], o[1] - t[1]) >= r)) { out.push(t); if (out.length === n) return out; }
  }
  return C.slice(0, n);
}

// ---------- layar pilih mode & tingkat kesulitan ----------
const modeThumbs = {}, LATAR_MODE = {};
for (const k of ["dm", "avi"]) { LATAR_MODE[k] = new Image(); LATAR_MODE[k].src = BACKDROP["mode" + k]; }
function modeThumb(id) {                 // difoto dari model karakter asli di panggung kecil
  if (modeThumbs[id]) return modeThumbs[id];
  // kamera disamakan dengan foto latarnya (ukuran 2576 x 1449, fokus 1430 px): ufuk = tinggi cakrawala di foto, tinggi = tinggi kamera, potong = bagian foto yang dipakai.
  // pijak(X, Y) = titik kaki di foto -> posisi 3D, jadi besar orang selalu cocok dengan bangunan di sekitarnya
  const FOTO = { w: 2576, h: 1449, f: 1430, ...(id === "dm" ? { ufuk: 830, tinggi: 1.25, potong: [230, 150, 2200, 1237.5] } : { ufuk: 600, tinggi: 1.83, potong: [200, 225, 2000, 1125] }) };      // New Dagestan-10 / New Dagestan-9
  const pijak = (X, Y) => { const d = FOTO.f * FOTO.tinggi / (Y - FOTO.ufuk); return [(X - FOTO.w / 2) * d / FOTO.f, -d]; };
  const susun = id === "dm" ? [["ahmed", "desert", "ak47", ...pijak(1200, 1345), 0.1], ["yasir", "steppe", "trax47", ...pijak(800, 1225), 0.35], ["ivan", "desert", "ss3", ...pijak(1590, 1180), -0.3]]
    : [["fsb", "jungle", "mcx", ...pijak(760, 1300), 1.15], ["fsb", "steppe", "hk416", ...pijak(590, 1160), 1.1], ["ivan", "steppe", "ak47", ...pijak(1560, 1300), -1.1], ["ahmed", "desert", "trax47", ...pijak(1390, 1175), -1.05], ["yasir", "steppe", "ss2", ...pijak(1180, 1075), -0.9]];
  if (!LATAR_MODE[id].complete || susun.some(s => !ENEMY_CHARS[s[0]].camo[s[1]].image)) return null;
  const st = new THREE.Scene(), bots = ambilBarak(susun.length);
  const kv = renderer.domElement, kh = Math.min(kv.height, kv.width * 9 / 16), kw = kh * 16 / 9;                    // latar pegunungan Dagestan tepat mengisi bagian 16:9 yang dipotong
  st.background = new THREE.CanvasTexture(mkCanvas(kv.width, kv.height, (x, w, h) => { x.fillStyle = "#8fa3b5"; x.fillRect(0, 0, w, h); x.drawImage(LATAR_MODE[id], (w - kw) / 2, (h - kh) / 2, kw, kh); })); st.background.encoding = THREE.sRGBEncoding; st.background.minFilter = THREE.LinearFilter; st.background.generateMipmaps = false;
  const bayang = new THREE.CanvasTexture(mkCanvas(64, 64, x => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, "rgba(0,0,0,0.75)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }));
  for (const s of susun) { const b = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.6), new THREE.MeshBasicMaterial({ map: bayang, transparent: true, depthWrite: false })); b.rotation.x = -Math.PI / 2; b.position.set(s[3], 0.004, s[4]); st.add(b); }
  st.add(new THREE.HemisphereLight(0xdfe9f5, 0x8a7550, 0.95)); const l = new THREE.DirectionalLight(0xfff0d4, 1.25); l.position.set(1.5, 3, 3); st.add(l);
  susun.forEach((s, i) => {
    const e = bots[i]; setEnemyWeapon(e, s[2]); setEnemyChar(e, s[0], s[1]); Object.assign(e, { state: AI_ATTACK, sp: 0, vf: 0, vs: 0, low: 0, lowT: 0, wantLow: false, recoil: 0, x: 0, y: 0, feet: 0, tgt: { x: 9, y: 0, feet: 0 } }); e.gun.visible = true; e.flash.visible = false; e.mats[0].emissive.setRGB(0, 0, 0);
    e.root.position.set(s[3], 0, s[4]); e.root.rotation.y = s[5]; e.root.visible = true; st.add(e.root); for (let k = 0; k < 16; k++) ahAnimate(e, 0.12);
  });
  const c = new THREE.PerspectiveCamera(30, VIEW_W / VIEW_H, 0.05, 50), s = renderer.domElement, [px, py, pw, ph] = FOTO.potong, a = s.width / s.height, vw = Math.max(pw, ph * a), vh = vw / a;
  c.position.set(0, FOTO.tinggi, 0); c.fov = 2 * Math.atan(FOTO.h / 2 / FOTO.f) * 180 / Math.PI; c.aspect = FOTO.w / FOTO.h;
  c.setViewOffset(FOTO.w, FOTO.h, px - (vw - pw) / 2, py - (vh - ph) / 2 - (FOTO.ufuk - FOTO.h / 2), vw, vh); renderer.render(st, c);
  susun.forEach((_, i) => { const e = bots[i]; scene.add(e.root); e.root.visible = e.blob.visible = false; });
  const h = Math.min(s.height, s.width * 9 / 16), w = h * 16 / 9;
  return modeThumbs[id] = mkCanvas(640, 360, x => x.drawImage(s, (s.width - w) / 2, (s.height - h) / 2, w, h, 0, 0, 640, 360));
}
function gambarMode() {
  const p = MODES.find(m => m.id === gameMode); let belum = false;
  document.getElementById("locker-title").innerText = "PILIH MODE";
  document.getElementById("locker-desc").innerText = "Pilih mode permainan dan tingkat kesulitan.";
  document.getElementById("locker-info").innerText = "Mode: " + p.name + " (" + sulit.toUpperCase() + ")";
  document.getElementById("locker-back").style.display = "none"; lockerBtn.innerText = "PILIH SENJATA"; lockerBtn.disabled = false;
  lockerGrid.className = "peta"; lockerGrid.textContent = "";
  for (const m of MODES) {
    const el = document.createElement("button"), on = m.id === gameMode, t = modeThumb(m.id); if (!t) belum = true; el.className = "slot" + (on ? " on" : "");
    el.innerHTML = (on ? "<i>DIPILIH</i>" : "") + "<b>" + m.name + "</b><span>" + m.info + "</span>"; el.prepend(mkCanvas(640, 360, x => { if (t) x.drawImage(t, 0, 0, 640, 360); }));
    el.onclick = () => { gameMode = m.id; sfx("click"); gambarMode(); }; lockerGrid.appendChild(el);
  }
  const bar = document.createElement("div"); bar.id = "tingkat";
  for (const [k, n, t] of [["easy", "EASY", "Musuh normal"], ["hard", "HARD", "Bot jauh lebih pintar & agresif: mengepung, berlindung, saling memberi tahu"]]) {
    const b = document.createElement("button"); b.className = "slot" + (sulit === k ? " on" : ""); b.innerHTML = "<b>" + n + "</b><span>" + t + "</span>"; b.onclick = () => { sulit = k; sfx("click"); gambarMode(); }; bar.appendChild(b);
  }
  lockerGrid.appendChild(bar);
  if (belum) setTimeout(() => { if (lockerMode === "mode") gambarMode(); }, 200);
}
function lockerKembali() { bukaLocker({ map: "kustom", kustom: "start" }[lockerMode] || "mode", true); }

// ---------- HUD Army vs Insurgent ----------
const _lb = new THREE.Vector3();
function hudAvi() {
  if (BESAR) hudRaid(); ctx.textAlign = "center"; ctx.font = "bold 10px Segoe UI, sans-serif";
  for (const e of enemies) if (e.team === "army" && e.state !== AI_DEAD) {        // penanda kawan: jangan salah tembak
    _lb.set(e.root.position.x, e.root.position.y + 1.27 - e.low * 0.3, e.root.position.z).project(cam); if (_lb.z > 1 || Math.abs(_lb.x) > 1 || Math.abs(_lb.y) > 1) continue;
    const x = (_lb.x + 1) / 2 * VIEW_W, y = (1 - _lb.y) / 2 * VIEW_H; if (y < 40) continue;
    ctx.fillStyle = "rgba(80, 220, 120, 0.9)"; ctx.beginPath(); ctx.moveTo(x - 5, y - 6); ctx.lineTo(x + 5, y - 6); ctx.lineTo(x, y); ctx.fill();
    ctx.fillText("FSB-1 #" + (e.no + 1), x, y - 15); ctx.fillStyle = "rgba(0, 0, 0, 0.5)"; ctx.fillRect(x - 13, y - 12, 26, 3); ctx.fillStyle = "#50dc78"; ctx.fillRect(x - 13, y - 12, 26 * e.hp / ARMY_HP, 3);
  }
  ctx.textAlign = "right"; ctx.font = "bold 11px Segoe UI, sans-serif";
  kabarMati.forEach((k, i) => { if (k.t <= 0) return; ctx.globalAlpha = Math.min(1, k.t / 40); const s = k.a + "  ×  " + k.b, w = ctx.measureText(s).width; ctx.fillStyle = "rgba(20, 22, 30, 0.7)"; ctx.fillRect(VIEW_W - 24 - w, 122 + i * 19, w + 10, 17); ctx.fillStyle = k.kawan ? "#8dffae" : "#ff9a8a"; ctx.fillText(s, VIEW_W - 19, 134 + i * 19); ctx.globalAlpha = 1; });
  ctx.textAlign = "center";
}

// ---------------------------------------------------------------------
//  UPDATE
// ---------------------------------------------------------------------
function updatePlayer(dt) {
  // jongkok: tahan [C]. Berdiri lagi hanya kalau ada ruang di atas kepala
  if (keys["KeyC"]) crouching = true;
  else if (crouching && !blockedAt(pX, pY, pFeet, PR, PH)) crouching = false;
  const curH = crouching ? CROUCH_PH : PH;
  const speedMul = (crouching ? 0.45 : 1) * (1 - 0.35 * Math.abs(intip)) * (BESAR ? lambatAir(pX, pY, pFeet) : 1);

  const moveSpeed = 4.6 * speedMul;
  const strafeSpeed = 3.9 * speedMul;
  const f = (keys["KeyW"] ? 1 : 0) - (keys["KeyS"] ? 1 : 0) + TOUCH.f + PAD.f;
  const s = (keys["KeyD"] ? 1 : 0) - (keys["KeyA"] ? 1 : 0) + TOUCH.s + PAD.s;
  playerMoving = (f !== 0 || s !== 0);

  let vx = Math.cos(pAngle) * f * moveSpeed + Math.cos(pAngle + Math.PI / 2) * s * strafeSpeed;
  let vz = Math.sin(pAngle) * f * moveSpeed + Math.sin(pAngle + Math.PI / 2) * s * strafeSpeed;
  const sp = Math.hypot(vx, vz);
  if (sp > moveSpeed) { vx = vx / sp * moveSpeed; vz = vz / sp * moveSpeed; }

  const _ox = pX, _oz = pY;
  const nx = pX + vx * dt;
  if (!blockedAt(nx, pY, pFeet, PR, curH)) pX = nx;
  const nz = pY + vz * dt;
  if (!blockedAt(pX, nz, pFeet, PR, curH)) pY = nz;
  if (onGround && dt > 0) {
    const jarak = Math.hypot(pX - _ox, pY - _oz); lariV += (jarak / dt - lariV) * Math.min(1, dt * 12); lariMaju = f > 0 && f >= Math.abs(s) * 0.9;
    if (lariK > 0.5) stepAcc = 0; else stepAcc += jarak;      // saat pose lari, suara langkah ikut ayunan senjata (lariTick)
    if (stepAcc > (crouching ? 1.0 : 0.68)) { stepAcc = 0; sfx("step", { vol: crouching ? 0.2 : 0.6, pan: (Math.random() - 0.5) * 0.2 }); }
  }

  const g = groundAt(pX, pY, pFeet, PR);
  if (onGround) {
    if (keys["Space"]) { pVY = JUMP_V; onGround = false; }
    else if (g >= pFeet) pFeet = g;
    else if (pFeet - g <= SNAP) pFeet = g;
    else onGround = false;
  }
  if (!(BESAR && tanggaTegak(dt)) && !onGround) {
    pVY -= GRAV * dt;
    pFeet += pVY * dt;
    const g2 = groundAt(pX, pY, pFeet, PR);
    if (pFeet <= g2 && pVY <= 0) { pFeet = g2; if (pVY < -2.5) sfx("land", { vol: 0.7 }); onGround = true; pVY = 0; }
  }

  eyeOff += ((crouching ? CROUCH_EYE : EYE) - eyeOff) * Math.min(1, dt * 14);
  const targetEye = pFeet + eyeOff;
  if (onGround && Math.abs(targetEye - eyeY) < 0.5) eyeY += (targetEye - eyeY) * Math.min(1, dt * 20);
  else eyeY = targetEye;
  updateIntip(dt);

  if (mouseDown || keys["ControlLeft"] || keys["ControlRight"]) {
    triggerShoot();
  } else trigLock = false;
}

function updateWeaponState() {
  bobTimer = (playerMoving && onGround) ? bobTimer + (crouching ? 0.12 : 0.25) : 0;
  gunOffX = bobTimer > 0 ? Math.cos(bobTimer * 0.5) * 8 : 0;
  gunOffY = bobTimer > 0 ? Math.abs(Math.sin(bobTimer)) * 7 : 0;
  gunIdx = 0;
  if (slotMsgT > 0) slotMsgT--;
  inspTick(); kuLipatTick(); if (medTick()) return;

  // ganti senjata: senjata ditukar saat sudah turun penuh
  if (swapT > 0) {
    swapT++;
    if (swapT === SWAP_DOWN + 1 && swapTo >= 0 && swapTo !== curW) {
      WEAPONS[curW].ammo = ammoCount; curW = swapTo; ammoCount = WEAPONS[curW].ammo;
      sfx("draw", { vol: 0.8 });
    }
    if (swapT > SWAP_DOWN + SWAP_UP) { swapT = 0; swapTo = -1; }
    return;
  }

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
    if (reloadTimer > reloadLen) {
      isReloading = false;
      reloadTimer = 0;
      ammoCount = isiMagazen(W);
    }
  } else if (isFiring) {
    fireStep++;
    if (fireStep > fireLen) {
      isFiring = false;
      fireStep = 0;
    }
  }
}

function wrapAngle(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }

function hasLOS(e, dist, T) {
  if (dist > sulitS().lihat) return false;
  const ox = e.x, oy = e.feet + 0.98, oz = e.y;
  const geser = T.pemain && intipGeser !== 0;                              // pemain mengintip: kepalanya di luar tembok, badannya tidak
  for (const [ty, kepala] of [[mataY(T), geser], [T.feet + 0.45, false]]) {
    const vx = (kepala ? camX : T.x) - ox, vy = ty - oy, vz = (kepala ? camZ : T.y) - oz, d = Math.hypot(vx, vy, vz) || 1;
    if (rayWorld(ox, oy, oz, vx / d, vy / d, vz / d, d - 0.15) === Infinity) return true;
  }
  return false;
}

function enemyStep(e, mx, mz) {
  const aman = (x, z) => { if (blockedAt(x, z, e.feet, 0.2)) return false; if (!LAPIS && !BESAR) return true; const g = groundAt(x, z, e.feet, 0.2); if (e.raid !== undefined && e.rumah && Math.abs(g - e.rumah.feet) > 0.25) return false; return e.feet - g < (e.jaga > 0 ? 0.1 : 0.5) && !blockedAt(x, z, g, 0.2); };      // map bertingkat: jangan jatuh dari tepi atau terjepit di samping batu
  const nx = e.x + mx; if (aman(nx, e.y)) e.x = nx; else e.blockedHit = true;
  const nz = e.y + mz; if (aman(e.x, nz)) e.y = nz; else e.blockedHit = true;
  e.feet = groundAt(e.x, e.y, e.feet, 0.2);
}

function updateEnemy(e) {
  e.prevX = e.x; e.prevY = e.y; e.prevFeet = e.feet;
  if (e.hitFlash > 0) e.hitFlash--;
  if (e.flashT > 0) e.flashT--;
  if (e.recoil > 0) e.recoil = Math.max(0, e.recoil - 0.18);
  if (e.fireCd > 0) e.fireCd--;
  if (e.terlihat > 0) e.terlihat--;
  if (latihan() && e.state !== AI_DEAD) {          // Fire Range: sasaran berdiri diam menghadap penembak, tidak pernah menyerang
    e.state = AI_PATROL; e.tgt = null; e.buru = e.spotted = e.wantLow = false; e.low = e.lowT = 0; e.sp *= 0.8; e.facing += clampV(wrapAngle(Math.atan2(pY - e.y, pX - e.x) - e.facing), -0.05, 0.05); e.desired = e.heading = e.facing; return;
  }

  if (e.state === AI_DEAD) {
    e.deathT++; e.sp *= 0.8;
    if (!avi()) { if (e.deathT > 130) spawnEnemy(e); }
    else if (e.deathT === 480) e.root.visible = e.blob.visible = false;       // badan menghilang, senjatanya tetap di tanah
    return;
  }

  const S = sulitS(); e.blockedHit = false;
  if (e.reloadT > 0 && --e.reloadT === 0) { if (e.mags) { if (e.mags.length) e.ammo = e.mags.shift(); } else e.ammo = e.W.mag; sfxAt("magin", e.x, e.y, 0.7); }
  if (avi()) pilihSasaran(e, S); else e.tgt = PEMAIN;
  const T = e.tgt, kering = avi() && e.ammo <= 0 && !e.mags.length && e.reloadT <= 0;
  let los = false, dist = 0, dx = 0, dz = 0;
  if (T) { dx = T.x - e.x; dz = T.y - e.y; dist = Math.hypot(dx, dz); los = hasLOS(e, dist, T); }
  e.spotted = los;
  if (T && los) e.lihatT = tik;
  if (!avi() && (LAPIS ? dist > 55 : BESAR && dist > batasDm()) && !los) { spawnEnemy(e); return; }                  // map besar: musuh yang tertinggal jauh muncul lagi lebih dekat

  if (kering && cariSenjata(e)) { /* menuju senjata di tanah */ }
  else if (e.team === "army" && (!T || (!e.lindung && (dist > S.jarak || (!los && e.state !== AI_ATTACK))) || jarakPemain(e) > 11)) {      // kawan tidak mengejar: lawan hilang / jauh / pemain sudah pergi -> kembali ke formasi
    if (T) { e.tgt = null; e.buru = false; e.apit = e.lindung = null; e.burstLeft = 0; } ikutPemain(e, S); if (T && los && e.diam) e.desired = Math.atan2(dz, dx);
  }
  else if (e.state === AI_PATROL) { const pulang = BESAR && patroliWilayah(e); if (!pulang) {
    const spd = e.restT > 0 ? 0 : 0.018; if (e.restT > 0) e.restT--;
    enemyStep(e, Math.cos(e.heading) * spd, Math.sin(e.heading) * spd);
    e.desired = e.heading;
    if (e.restT <= 0) e.patrolT--;
    if (e.blockedHit || e.patrolT <= 0) {
      const opts = [-Math.PI / 2, -Math.PI / 4, Math.PI / 4, Math.PI / 2, Math.PI];
      e.heading += opts[Math.floor(Math.random() * opts.length)];
      e.patrolT = 40 + Math.floor(Math.random() * 50); if (Math.random() < 0.3) e.restT = 60 + Math.floor(Math.random() * 80); }
    }
    if (los && !avi()) {
      const inFov = Math.abs(wrapAngle(Math.atan2(dz, dx) - e.facing)) < S.fov;
      if (dist < 2.5 || inFov) { startEngage(e, dist); kabari(e, T, S); }
    }
    if (e.state === AI_PATROL && --e.buruT <= 0) {                               // bosan menunggu: berburu lawan terdekat
      const L = avi() ? lawanTerdekat(e) : T; if (L) { e.tgt = L; e.buru = true; e.lihatT = tik; startEngage(e, Infinity); }
    }
  } else if (T) {
    if (!avi() && !S.pintar && dist > (BESAR ? batasDm() - 20 : 48) && !los) { e.state = AI_PATROL; e.heading = e.facing; e.patrolT = 30; }
    if (S.pintar && !e.lindung && !kering && los && ((e.reloadT > 0 && !e.sudahL) || (e.hp < e.hpMax * 0.45 && !e.lukaL))) {      // HARD: isi peluru / terluka -> cari perlindungan
      if (e.reloadT > 0) e.sudahL = true; else e.lukaL = true; const L = cariLindung(e, T); if (L) { e.lindung = L; e.lindungT = 150; e.state = AI_CHASE; e.burstLeft = 0; }
    }
    if (e.reloadT <= 0) e.sudahL = false;
    if (e.lindung) { if (--e.lindungT <= 0 || (e.lindungT < 80 && e.reloadT <= 0)) e.lindung = null; }
    else if (los && dist <= S.jarak) {
      if (e.state !== AI_ATTACK) { e.state = AI_ATTACK; e.reactT = Math.max(e.reactT, S.pintar ? 4 : 12); }
      e.lostT = 0; e.apit = null;
    } else if (e.state === AI_ATTACK) {
      e.lostT++;
      if ((!los && e.lostT > (S.pintar ? 20 : 45)) || (los && dist > S.jarak + 2)) { e.state = AI_CHASE; if (S.pintar && dist > 8 && Math.random() < 0.6) { e.apit = cariApit(e, T); e.apitT = 360; } }
    }

    if (e.state === AI_ATTACK) {
      e.desired = Math.atan2(dz, dx);
      // menyamping (strafe) sambil menjaga jarak
      e.strafeT--;
      if (S.pintar && T.pemain && --e.hindarT <= 0 && Math.abs(wrapAngle(Math.atan2(-dz, -dx) - pAngle)) < 0.07) { e.strafeDir = Math.random() < 0.5 ? -1 : 1; e.strafeT = 20; e.hindarT = 45; }      // HARD: menghindar saat dibidik
      if (e.strafeT <= 0) { e.strafeDir = Math.random() < (S.pintar ? 0.12 : 0.2) ? 0 : (Math.random() < 0.5 ? -1 : 1); e.strafeT = 30 + Math.floor(Math.random() * 55); }
      const nxp = -dz / (dist || 1), nzp = dx / (dist || 1), maju = S.pintar ? 0.024 : 0.014;
      let mx = nxp * e.strafeDir * S.geser, mz = nzp * e.strafeDir * S.geser;
      if (dist < (S.pintar ? 3 : 4.5)) { mx -= dx / (dist || 1) * 0.014; mz -= dz / (dist || 1) * 0.014; }
      else if (dist > (S.pintar ? 8 : 12)) { mx += dx / dist * maju; mz += dz / dist * maju; }
      if (e.team === "army") { const G = tempatFormasi(e), ax = G.x - e.x, az = G.y - e.y, l = Math.hypot(ax, az); if (l > 1.2) { mx = ax / l * 0.06; mz = az / l * 0.06; } else { mx *= 0.5; mz *= 0.5; } }      // menembak sambil menjaga formasi
      enemyStep(e, mx, mz);
      if (e.blockedHit) e.strafeDir = -e.strafeDir;

      // menembak: jeda reaksi, lalu tembakan beruntun (burst)
      if (los && e.reloadT <= 0 && e.ammo > 0) {
        if (e.reactT > 0) e.reactT--;
        else if (Math.abs(wrapAngle(e.desired - e.facing)) < 0.35) {
          if (e.burstLeft > 0) {
            if (e.fireCd <= 0) { enemyFire(e); e.fireCd = e.W.auto ? Math.max(6, e.W.fireTicks) : S.pintar ? 10 : 14; e.burstLeft--; if (e.burstLeft === 0) e.pauseT = acak(S.jeda); }
          } else if (e.pauseT > 0) e.pauseT--;
          else { e.burstLeft = acak(S.burst); e.sib = 0; }
        }
      }
    } else if (e.state === AI_CHASE) {
      if (e.lindung) {
        const L = e.lindung, ax = L.x - e.x, az = L.z - e.y, d = Math.hypot(ax, az);
        if (d > 0.15) { e.desired = Math.atan2(az, ax); enemyStep(e, ax / d * Math.min(d, 0.066), az / d * Math.min(d, 0.066)); } else e.desired = Math.atan2(dz, dx);
      } else if (BESAR && raidTahan(e)) { e.desired = Math.atan2(dz, dx); }
      else if (e.jaga > 0) { e.jaga--; e.mcA = undefined; e.desired = Math.atan2(dz, dx); }                        // penjaga menara: tetap di atas dan mengawasi dulu, baru turun mengejar
      else {
        if (e.apit && (--e.apitT <= 0 || Math.hypot(e.apit.x - e.x, e.apit.y - e.y) < 1.5)) e.apit = null;            // HARD: memutar lewat samping
        gerakKe(e, e.apit || T, S.kejar);
      }
    }
    if (avi() && e.ammo <= 0 && e.mags.length && e.reloadT <= 0) e.reloadT = 90;
  }

  let low = e.state === AI_ATTACK && e.strafeDir === 0 && los && dist >= 4.5 && dist <= 12;
  if (low) { const oy = e.feet + 0.64, vy = mataY(T) - oy, d = Math.hypot(dx, vy, dz) || 1; low = rayWorld(e.x, oy, e.y, dx / d, vy / d, dz / d, d - 0.15) === Infinity; }
  e.wantLow = low; e.low = clampV(e.low + (low ? 0.034 : -0.07), 0, 1); e.lowT = low ? Math.min(0.8, e.lowT + 1 / 60) : Math.max(0, e.lowT - 1 / 30);

  // hadap perlahan ke arah yang diinginkan
  const turn = e.state === AI_ATTACK ? S.putar : 0.1;
  e.facing += clampV(wrapAngle(e.desired - e.facing), -turn, turn);
  e.sp += (Math.hypot(e.x - e.prevX, e.y - e.prevY) * 60 - e.sp) * 0.25;
  e.stepAcc = (e.stepAcc || 0) + Math.hypot(e.x - e.prevX, e.y - e.prevY);
  if (e.stepAcc > (e.state === AI_CHASE ? 0.85 : 0.6)) { e.stepAcc = 0; sfxAt("step", e.x, e.y, 0.9); }

  // jangan saling menumpuk
  for (const o of enemies) {
    if (o === e || o.state === AI_DEAD) continue;
    const ox = e.x - o.x, oz = e.y - o.y, od = Math.hypot(ox, oz);
    if (od < 0.55 && od > 0.001) { const nx = e.x + ox / od * 0.02, nz = e.y + oz / od * 0.02; if (!blockedAt(nx, nz, e.feet, 0.2)) { e.x = nx; e.y = nz; } }
  }
}

function fixedUpdate() {
  if (isGameOver) return;
  tik++; segarkanPemain(); if (avi()) tikFormasi();
  for (const e of enemies) { updateEnemy(e); if (isGameOver) return; }
  if (BESAR) { tikBesar(); if (isGameOver) return; }
  for (const k of kabarMati) if (k.t > 0) k.t--;
  if (!avi() && !latihan() && --sisaTik <= 0) { sisaTik = 0; selesai(true, "Kamu bertahan " + dmMenit() + " menit penuh!"); return; }
  updateWeaponState();
  if (damageFlashTimer > 0) damageFlashTimer--;
  if (hitMarkerTimer > 0) hitMarkerTimer--;
}

// ---------------------------------------------------------------------
//  RENDER
// ---------------------------------------------------------------------
const L = (a, b, t) => a + (b - a) * t;
let animClock = 0;
let animKe = 0;
function renderEnemies(alpha, dt) {
  animClock += dt; animKe++;
  for (const e of enemies) {
    if (e.state === AI_DEAD && avi() && e.deathT >= 480) continue;
    const x = L(e.prevX, e.x, alpha), z = L(e.prevY, e.y, alpha), f = L(e.prevFeet, e.feet, alpha);
    e.root.position.set(x, f, z);
    e.root.rotation.y = Math.PI / 2 - e.facing;
    e.blob.position.set(x, f + 0.02, z);

    const flashV = e.hitFlash > 0 ? 0.55 : 0;
    for (const m of e.mats) m.emissive.setRGB(flashV, flashV, flashV);

    const k = e.state === AI_DEAD ? clampV((e.deathT + alpha) / 45, 0, 1) : 0; e.blob.material.opacity = 0.7 * (1 - k * 0.6);
    const ux = (e.x - e.prevX) * 60, uz = (e.y - e.prevY) * 60, cf = Math.cos(e.facing), sf = Math.sin(e.facing), kv = Math.min(1, dt * 10);
    e.vf += (ux * cf + uz * sf - e.vf) * kv; e.vs += (-ux * sf + uz * cf - e.vs) * kv;                       // kecepatan maju & ke kanan
    const cx = x - camX, cz = z - camZ, cd = Math.hypot(cx, cz), tampak = cd < 2.5 || (cx * Math.cos(pAngle) + cz * Math.sin(pAngle) > cd * 0.3 && !(BESAR && cd > BESAR.kabutJauh)); e.root.visible = e.blob.visible = tampak;
    if (tampak && BESAR && cd > 45 && adsT < 0.3) { e.tunda = (e.tunda || 0) + dt; if ((animKe + e.no) % 3 === 0) { ahAnimate(e, Math.min(0.1, e.tunda)); e.tunda = 0; } }      // jauh: gerakan dihitung tiap 3 gambar
    else if (tampak) ahAnimate(e, dt); else { e.root.updateMatrixWorld(true); continue; }
    e.flash.visible = e.flashT > 0 && e.state !== AI_DEAD;
    if (e.flash.visible) e.flash.material.rotation = Math.random() * 6.28;
  }
}

function statusText() {
  let s = 0;
  for (const e of enemies) { if (e.state === AI_ATTACK) s = 2; else if (e.state === AI_CHASE && s < 1) s = 1; }
  return s === 2 ? "DISERANG!" : s === 1 ? "MENGEJAR!" : "PATROLI";
}

function renderWeapon() { /* digantikan viewmodel 3D */ }

// ---------- HUD bawah: sikap tubuh (kiri) dan amunisi + senjata (kanan) ----------
const KALIBER_HUD = { ak47: "7.62×39mm", trax47: "7.62×39mm", ak12: "5.45×39mm", asval: "9×39mm", m39: "7.62×51mm", ar15: "5.56×45mm", hk416: "5.56×45mm", ss2: "5.56×45mm", mcx: "5.56×45mm", ss3: "7.62×51mm", scarh: "7.62×51mm", komodo: "7.62×51mm", m7: "6.8×51mm", svd: "7.62×54mmR", ss1: "5.56×45mm" };
const IKON = {};
function ikonSenjata(id) {         // siluet putih senjata (tampak samping, moncong ke kiri) dari model 3D-nya
  const t = weaponThumb(id, 0xff00ff); if (!t) return null;
  const im = t.getContext("2d").getImageData(0, 0, t.width, t.height), a = im.data; let x0 = t.width, x1 = 0, y0 = t.height, y1 = 0;
  for (let y = 0; y < t.height; y++) for (let x = 0; x < t.width; x++) {
    const i = (y * t.width + x) * 4, d = Math.abs(a[i] - 255) + a[i + 1] + Math.abs(a[i + 2] - 255), al = Math.max(0, Math.min(1, (d - 60) / 110));
    a[i] = a[i + 1] = a[i + 2] = 236; a[i + 3] = al * 255; if (al > 0.5) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  if (x1 <= x0) return null;
  const k = mkCanvas(t.width, t.height, c => c.putImageData(im, 0, 0));
  return mkCanvas(x1 - x0 + 1, y1 - y0 + 1, c => { c.translate(x1 - x0 + 1, 0); c.scale(-1, 1); c.drawImage(k, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0, 0, x1 - x0 + 1, y1 - y0 + 1); });
}
function siluetPosisi(x, y, s, mode) {     // orang menghadap kanan; x,y = telapak kaki
  const L = pts => { ctx.beginPath(); ctx.moveTo(x + pts[0][0] * s, y + pts[0][1] * s); for (let i = 1; i < pts.length; i++) ctx.lineTo(x + pts[i][0] * s, y + pts[i][1] * s); ctx.stroke(); };
  const kepala = (hx, hy) => { ctx.beginPath(); ctx.arc(x + hx * s, y + hy * s, 3.1 * s, 0, Math.PI * 2); ctx.fill(); };
  ctx.lineCap = ctx.lineJoin = "round"; ctx.lineWidth = 3.2 * s;
  if (mode === "jongkok" || mode === "jongkok_bidik") {
    kepala(1, -19.5); L([[0.5, -15.5], [-2, -7]]); L([[-2, -7], [4, -7], [4.5, 0]]); L([[-2, -7], [-5.5, -0.5], [-9.5, 0]]);
    ctx.lineWidth = 2.2 * s; if (mode === "jongkok_bidik") { L([[0.5, -14.5], [6, -15.5]]); L([[-1, -16], [14, -16]]); } else { L([[0.5, -14.5], [4, -10.5], [6.5, -12]]); L([[1.5, -9], [11, -14.5]]); }
  } else if (mode === "lompat") {
    kepala(0, -27); L([[0, -23], [0, -12]]); L([[0, -12], [3.5, -7], [1.5, -2]]); L([[0, -12], [-3, -6], [-5.5, -3]]);
    ctx.lineWidth = 2.2 * s; L([[0, -21], [4, -15.5], [6.5, -17.5]]); L([[2, -13.5], [11, -20]]);
  } else {
    kepala(0, -27); L([[0, -23], [-0.5, -12]]); L([[-0.5, -12], [-3, 0]]); L([[-0.5, -12], [3, 0]]);
    ctx.lineWidth = 2.2 * s; if (mode === "bidik") { L([[0, -21.5], [6, -22.5]]); L([[-1.5, -23], [14, -23]]); } else { L([[0, -21], [4, -15.5], [6.5, -17.5]]); L([[2, -13.5], [11, -20]]); }
  }
  ctx.lineCap = ctx.lineJoin = "butt"; ctx.lineWidth = 1;
}
function hudPosisi() {
  const siaga = adsT > 0.3 || isFiring, mode = !onGround ? "lompat" : crouching ? (siaga ? "jongkok_bidik" : "jongkok") : (siaga ? "bidik" : "berdiri");
  const x = 16, y = VIEW_H - 10;
  ctx.fillStyle = "rgba(10, 12, 16, 0.35)"; ctx.fillRect(x - 6, y - 26, 168, 30);
  ctx.fillStyle = ctx.strokeStyle = "rgba(238, 240, 244, 0.95)"; siluetPosisi(x + 10, y, 0.8, mode);
  const w = 120, hp = Math.max(0, playerHP) / 100, bx = x + 34, by = y - 9;
  ctx.fillStyle = "rgba(255, 255, 255, 0.18)"; ctx.fillRect(bx, by, w, 3);
  ctx.fillStyle = hp > 0.25 ? "rgba(238, 240, 244, 0.95)" : "rgb(225, 60, 60)"; ctx.fillRect(bx, by, w * hp, 3);
  ctx.fillStyle = "rgba(225, 228, 235, 0.85)"; ctx.font = "bold 9px Segoe UI, sans-serif"; ctx.textAlign = "left";
  ctx.fillText({ berdiri: "BERDIRI", bidik: "SIAGA TEMBAK", jongkok: "JONGKOK", jongkok_bidik: "JONGKOK SIAGA", lompat: "LOMPAT" }[mode], bx, by - 5); ctx.textAlign = "right"; ctx.fillText("HP " + Math.max(0, Math.ceil(playerHP)), bx + w, by - 5);
}
function hudAmunisi(W) {
  const r = VIEW_W - 16, y = VIEW_H - 10, cadangan = W.mags ? W.mags.reduce((a, b) => a + b, 0) : W.mag;
  ctx.fillStyle = "rgba(10, 12, 16, 0.35)"; ctx.fillRect(r - 160, y - 108, 168, 112);
  ctx.textAlign = "right";
  ctx.font = "14px Segoe UI, sans-serif"; ctx.fillStyle = "rgba(225, 228, 235, 0.75)"; const sisa = " / " + cadangan; ctx.fillText(sisa, r, y - 82); const ws = ctx.measureText(sisa).width;
  ctx.font = "bold 28px Segoe UI, sans-serif"; ctx.fillStyle = ammoCount > W.mag * 0.27 ? "#ffffff" : "rgb(240, 80, 70)"; ctx.fillText(String(ammoCount), r - ws - 2, y - 82);
  ctx.font = "9px Segoe UI, sans-serif"; ctx.fillStyle = "rgba(225, 228, 235, 0.75)"; ctx.fillText(KALIBER_HUD[W.id] || "", r, y - 68);
  ctx.font = "bold 9px Segoe UI, sans-serif"; ctx.fillStyle = "rgba(238, 240, 244, 0.95)"; ctx.fillText(W.auto ? "AUTO" : "SEMI", r, y - 57);
  const ik = IKON[W.id];
  if (ik) { const k = Math.min(140 / ik.width, 34 / ik.height); ctx.globalAlpha = 0.95; ctx.drawImage(ik, r - ik.width * k, y - 18 - ik.height * k, ik.width * k, ik.height * k); ctx.globalAlpha = 1; }
  ctx.font = "bold 10px Segoe UI, sans-serif"; ctx.fillStyle = "rgba(238, 240, 244, 0.95)"; ctx.fillText(W.name, r, y - 4);
  ctx.textAlign = "center";
}

const PETA_ALPHA = 0.33;     // kepekatan peta kecil: 0 hilang .. 1 pekat
function renderMinimap() {
  if (BESAR) { hudBesar(); petaBesar(); return; }
  const ox = 10, oy = VIEW_H - 44 - MAP_H * MM;      // naik sedikit: di bawahnya ada siluet sikap tubuh
  ctx.fillStyle = "rgba(20,22,30,0.18)"; ctx.fillRect(ox - 3, oy - 22, MAP_W * MM + 6, MAP_H * MM + 25);
  ctx.fillStyle = "#fff"; ctx.font = "bold 11px Segoe UI, sans-serif"; ctx.textAlign = "left"; ctx.fillText(currentZone(), ox, oy - 8);
  ctx.globalAlpha = PETA_ALPHA; ctx.drawImage(minimapCanvas, ox, oy); ctx.globalAlpha = 1;
  ctx.fillStyle = boxKills >= SWAP_KILLS ? "#39ff7a" : "#2f7a45";      // kotak senjata
  if (!avi()) ctx.fillRect(ox + ARMORY_BOX.x * MM - 3, oy + ARMORY_BOX.z * MM - 3, 6, 6);
  // musuh yang sedang terlihat (radar ala CS)
  ctx.fillStyle = "#ff2d2d";
  if (avi()) {
    ctx.fillStyle = "#ffd24a"; for (const d of jatuhan) if (d.ammo > 0 || d.mags.length) ctx.fillRect(ox + d.x * MM - 1.2, oy + d.y * MM - 1.2, 2.4, 2.4);
    ctx.fillStyle = "#50dc78"; for (const e of enemies) if (e.team === "army" && e.state !== AI_DEAD) { ctx.beginPath(); ctx.arc(ox + e.x * MM, oy + e.y * MM, 2.4, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = "#ff2d2d";
  }
  for (const e of enemies) if (e.team === "ins" && (avi() ? e.terlihat > 0 : e.spotted) && e.state !== AI_DEAD) { ctx.beginPath(); ctx.arc(ox + e.x * MM, oy + e.y * MM, 2.6, 0, Math.PI * 2); ctx.fill(); }
  const px = ox + pX * MM, py = oy + pY * MM;
  ctx.strokeStyle = "#3bd1ff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(pAngle) * 9, py + Math.sin(pAngle) * 9); ctx.stroke();
  ctx.fillStyle = "#3bd1ff"; ctx.beginPath(); ctx.arc(px, py, 2.5, 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = 1;
}

function renderHUD() {
  if (damageFlashTimer > 0) {
    ctx.fillStyle = "rgba(220, 0, 0, " + (0.08 + damageFlashTimer * 0.03).toFixed(2) + ")";
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  const cx = VIEW_W / 2;
  const cy = VIEW_H / 2;

  // penunjuk arah tembakan yang mengenai kita
  for (const d of dmgIndicators) {
    const rel = wrapAngle(d.ang - pAngle) - Math.PI / 2;
    ctx.strokeStyle = "rgba(255, 40, 40, " + (d.life * 0.85).toFixed(2) + ")";
    ctx.lineWidth = 12;
    ctx.beginPath(); ctx.arc(cx, cy, 110, rel - 0.28, rel + 0.28); ctx.stroke();
  }
  ctx.lineWidth = 1;

  ctx.fillStyle = "rgba(20, 22, 30, 0.9)";
  ctx.fillRect(0, 0, VIEW_W, 34);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 13px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  if (avi()) ctx.fillText("ARMY: " + (jumlahHidup("army") + (playerHP > 0 ? 1 : 0)) + "/" + (ARMY_BOT + 1) + "   |   INSURGENT: " + jumlahHidup("ins") + "/" + INS_JUMLAH + "   |   KILL: " + killPemain + "   |   SKOR: " + score + "   |   " + sulit.toUpperCase(), VIEW_W / 2, 22);
  else if (latihan()) ctx.fillText("FIRE RANGE   |   TEMBAKAN: " + LATIH.tembak + "   |   KENA: " + LATIH.kena + "   |   AKURASI: " + (LATIH.tembak ? Math.round(LATIH.kena / LATIH.tembak * 100) : 0) + "%   |   ROBOH: " + killPemain + (typeof MOBILE !== "undefined" && MOBILE ? "" : "   |   [F] GANTI SENJATA"), VIEW_W / 2, 22);
  else ctx.fillText("WAKTU: " + waktu(sisaTik) + "   |   " + sulit.toUpperCase() + "   |   SKOR: " + score + "   |   KILL: " + killPemain + "   |   STATUS: " + statusText() + "   |   TUKAR SENJATA: " + (boxKills >= SWAP_KILLS ? "SIAP" : boxKills + "/" + SWAP_KILLS), VIEW_W / 2, 22);

  // nyawa kini ditampilkan sebagai bar di samping siluet sikap tubuh (kiri bawah)

  const CW = WEAPONS[curW];
  hudPosisi(); hudAmunisi(CW);      // kiri bawah: siluet sikap tubuh; kanan bawah: peluru, kaliber, mode tembak, siluet & nama senjata

  hudSlot();                        // tombol 1-2 senjata, 3-5 medical kit
  ctx.textAlign = "center"; ctx.font = "bold 13px Segoe UI, sans-serif";

  if (!((isARType(WEAPONS[curW].id) || WEAPONS[curW].id === "trax47" || WEAPONS[curW].id === "ak12" || WEAPONS[curW].id === "asval" || isSSType(WEAPONS[curW].id) || WEAPONS[curW].scope) && adsT > 0.4)) {     // saat bidik EOTech / Aimpoint, crosshair digantikan reticle holografik
    ctx.fillStyle = "rgb(0, 255, 110)";
    ctx.fillRect(cx - 10, cy - 1.5, 20, 3);
    ctx.fillRect(cx - 1.5, cy - 10, 3, 20);
  }

  if (hitMarkerTimer > 0) {
    ctx.strokeStyle = hitMarkerKill ? "rgba(255, 60, 60, 0.95)" : "rgba(255, 255, 255, 0.95)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - 14, cy - 14); ctx.lineTo(cx - 6, cy - 6); ctx.moveTo(cx + 14, cy - 14); ctx.lineTo(cx + 6, cy - 6);
    ctx.moveTo(cx - 14, cy + 14); ctx.lineTo(cx - 6, cy + 6); ctx.moveTo(cx + 14, cy + 14); ctx.lineTo(cx + 6, cy + 6);
    ctx.stroke(); ctx.lineWidth = 1;
  }

  if (medT > 0) {
    ctx.fillStyle = "rgba(20, 22, 30, 0.88)"; ctx.fillRect(cx - 110, VIEW_H - 62, 220, 24); ctx.fillStyle = "rgb(31, 143, 58)"; ctx.fillRect(cx - 110, VIEW_H - 62, 220 * Math.min(1, medT / MED_LAMA), 24);
    ctx.fillStyle = "#fff"; ctx.font = "bold 12px Segoe UI, sans-serif"; ctx.fillText("MEMAKAI MEDICAL KIT...", cx, VIEW_H - 46);
  } else if (isReloading || ammoCount === 0) {
    ctx.fillStyle = isReloading ? "rgb(35, 110, 195)" : "rgb(195, 35, 35)";
    ctx.fillRect(cx - 110, VIEW_H - 62, 220, 24);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.fillText(isReloading ? "RELOADING " + WEAPONS[curW].name + "..." : CW.mags && !CW.mags.length ? "MAGAZEN HABIS! AMBIL SENJATA" : (MOBILE ? "AMMO HABIS! TEKAN RELOAD" : "AMMO HABIS! TEKAN [R]"), cx, VIEW_H - 46);
  }

  if (slotMsgT > 0) {
    ctx.fillStyle = "rgba(20, 22, 30, " + Math.min(0.85, slotMsgT / 20).toFixed(2) + ")";
    ctx.fillRect(cx - 150, cy - 62, 300, 24);
    ctx.fillStyle = "rgba(255, 210, 102, " + Math.min(1, slotMsgT / 20).toFixed(2) + ")";
    ctx.font = "bold 12px Segoe UI, sans-serif"; ctx.textAlign = "center";
    ctx.fillText(slotMsg, cx, cy - 45);
  }

  const pf = isRunning && petunjukF();
  if (pf && !(pf.ok && typeof MOBILE !== "undefined" && MOBILE)) {       // petunjuk tombol F: kotak hijau atau senjata di tanah (di HP sudah ada tombolnya)
    ctx.font = "bold 12px Segoe UI, sans-serif"; ctx.textAlign = "center"; const hp = typeof MOBILE !== "undefined" && MOBILE, w = Math.max(hp ? 280 : 130, ctx.measureText(pf.t).width + 24), x = hp ? cx - w / 2 : 190, y = hp ? cy + 60 : VIEW_H - 34;      // laptop: di bawah, sebelah kotak HP, supaya tidak menutupi bidikan
    ctx.fillStyle = pf.ok ? "rgba(40, 190, 75, 0.38)" : "rgba(20, 22, 30, 0.5)"; ctx.fillRect(x, y, w, 24);
    ctx.fillStyle = "#fff"; ctx.shadowColor = "#000"; ctx.shadowBlur = 3; ctx.fillText(pf.t, x + w / 2, y + 16); ctx.shadowBlur = 0;
  }
  if (avi()) hudAvi();
  if (latihan()) hudLatihan();
}
function hudLatihan() {                    // Fire Range: jarak tiap sasaran, letak lonceng gereja, peringatan batas
  const A = ARENA_LATIHAN, tanda = (x, y, z, t, w, hp) => {
    _lb.set(x, y, z).project(cam); if (_lb.z > 1 || Math.abs(_lb.x) > 1 || Math.abs(_lb.y) > 1) return; const u = (_lb.x + 1) / 2 * VIEW_W, v = (1 - _lb.y) / 2 * VIEW_H; if (v < 50) return;
    ctx.fillStyle = w; ctx.beginPath(); ctx.moveTo(u - 5, v - 6); ctx.lineTo(u + 5, v - 6); ctx.lineTo(u, v); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = "rgba(0, 0, 0, 0.7)"; ctx.strokeText(t, u, v - 13); ctx.fillText(t, u, v - 13); ctx.lineWidth = 1;
  };
  ctx.textAlign = "center"; ctx.font = "bold 11px Segoe UI, sans-serif";
  if (adsT < 0.4) {
    for (const e of enemies) if (e.state !== AI_DEAD) tanda(e.x, e.feet + 1.35, e.y, Math.round(Math.hypot(e.x - pX, e.y - pY) * MTR) + " m", "#ff9a5a");
    if (Math.hypot(A.lonceng[0] - pX, A.lonceng[2] - pY) > 6) tanda(A.lonceng[0], A.lonceng[1], A.lonceng[2], "LONCENG (masuk menara, lalu naik)", "#8fd8ff");
  }
  if (Math.min(pX - A.x0, A.x1 - pX, pY - A.z0, A.z1 - pY) < 1.5) { ctx.fillStyle = "rgba(170, 30, 30, 0.85)"; ctx.fillRect(VIEW_W / 2 - 110, VIEW_H - 96, 220, 24); ctx.fillStyle = "#fff"; ctx.fillText("BATAS ARENA 300 x 300 m", VIEW_W / 2, VIEW_H - 80); }
}

let renderAlpha = 1;
function render(dt) {
  audioTick();
  const idIk = WEAPONS[curW].id; if (!IKON[idIk] && isRunning) IKON[idIk] = ikonSenjata(idIk);     // siluet senjata untuk HUD (dibuat sekali, sebelum dunia digambar)
  camX = pX - Math.sin(pAngle) * intipGeser; camZ = pY + Math.cos(pAngle) * intipGeser; camY = eyeY - INTIP_TURUN * Math.abs(intip);
  const adsTarget = (adsHeld && isRunning && !isReloading && !lipOn && swapT === 0 && medT === 0) ? 1 : 0;
  adsT = dt > 0 ? adsT + (adsTarget - adsT) * Math.min(1, dt * 16 * (WEAPONS[curW].adsCepat || 1)) : adsTarget * adsT;
  if (adsT < 0.002 && adsTarget === 0) adsT = 0;
  if (isRunning && dt > 0) { kuGoyang(dt); lariTick(dt); }
  const zoomNow = 1 + ((WEAPONS[curW].adsZoom || ADS_ZOOM) - 1) * adsT;
  const fovNow = 2 * Math.atan(Math.tan(FOV_V * Math.PI / 360) / zoomNow) * 180 / Math.PI;
  if (Math.abs(cam.fov - fovNow) > 0.001) { cam.fov = fovNow; cam.updateProjectionMatrix(); }
  punch -= punch * Math.min(1, dt * 10);
  for (let i = dmgIndicators.length - 1; i >= 0; i--) { dmgIndicators[i].life -= dt * 1.4; if (dmgIndicators[i].life <= 0) dmgIndicators.splice(i, 1); }
  cam.position.set(camX, camY - lariHalus() * lariKuat() * LARI.kepalaY * Math.cos(2 * (lariPh - LARI.fase)), camZ);      // kepala ikut turun tiap kaki menapak
  cam.rotation.y = -pAngle - Math.PI / 2;
  cam.rotation.x = pPitch + punch; cam.rotation.z = -intip * INTIP_SUDUT - lariHalus() * lariKuat() * LARI.kepalaR * Math.cos(lariPh);
  skyDome.position.copy(cam.position);
  sunGlow.position.copy(cam.position).addScaledVector(SUN_DIR, 250);
  if (DUNIA[mapAktif].tiap) DUNIA[mapAktif].tiap(dt);
  updatePuffs(dt);
  updateTracers(dt);
  renderEnemies(renderAlpha, dt); renderJatuhan(dt);
  boxMarker.visible = !avi() && boxKills >= SWAP_KILLS;
  boxMarker.position.set(ARMORY_BOX.x, ARMORY_BOX.top + 0.3 + Math.sin(animClock * 3) * 0.04, ARMORY_BOX.z); boxMarker.rotation.y = animClock * 2;
  kuDunia(); renderScope();
  if (tertutupTeropong()) renderer.clear(); else renderer.render(scene, cam);
  renderViewmodel(dt);

  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  renderWeapon();
  renderHUD();
  renderMinimap();
  if (menuAlat && isRunning) hudMenuAlat();
}

// ---------------------------------------------------------------------
//  LOOP
// ---------------------------------------------------------------------
let lastT = performance.now(), acc = 0;
function gameLoop(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  if (isRunning) {
    updatePlayer(dt);
    acc += dt;
    while (acc >= 1 / 60) { fixedUpdate(); acc -= 1 / 60; }
    renderAlpha = acc * 60;
  } else renderAlpha = 1;
  render(isRunning ? dt : 0);
  requestAnimationFrame(gameLoop);
}

kuMuat();
resetGame();
requestAnimationFrame(gameLoop);

