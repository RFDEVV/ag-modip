const fs = require("fs"), path = require("path");
const ROOT = "C:/Users/RFDEVV/Documents/Default Project/bunkerstrike/js";
const OUT = "C:/Users/RFDEVV/Documents/Default Project/bunkerstrike/obj";
const TEX_OUT = path.join(OUT, "tex");

function loadConst(file) {
  const s = fs.readFileSync(path.join(ROOT, file), "utf8");
  const body = s.slice(s.indexOf("=") + 1).trim().replace(/;\s*$/, "");
  return JSON.parse(body);
}
function buf(s, T) { const b = Buffer.from(s, "base64"); return new T(b.buffer, b.byteOffset, Math.floor(b.length / T.BYTES_PER_ELEMENT)); }
function cleanKey(k) { return k.replace(/[^a-zA-Z0-9_-]/g, "_"); }
function extOf(dataUrl) { const m = /data:image\/([^;]+)/.exec(dataUrl); return m ? m[1] : "png"; }
function writeTex(name, dataUrl) {
  const ext = extOf(dataUrl); const file = `${name}.${ext}`;
  const base = dataUrl.split(",")[1];
  fs.writeFileSync(path.join(TEX_OUT, file), Buffer.from(base, "base64"));
  return file;
}

fs.mkdirSync(path.join(OUT, "peta"), { recursive: true });
fs.mkdirSync(path.join(OUT, "senjata"), { recursive: true });
fs.mkdirSync(path.join(OUT, "instances"), { recursive: true });
fs.mkdirSync(TEX_OUT, { recursive: true });

const texFiles = ["aktex","artex","hktex","txtex","sstex","mctex","handtex","ahmedtex","yasirtex","ivantex","fsbtex","sctex","kmtex","m7tex","dagtex","destex","eutex","chtex","s3tex","svdtex","ak12tex","avtex","s1tex","m39tex","texdata"];
const texByName = {};
for (const tf of texFiles) {
  try { const o = loadConst(tf + ".js"); Object.entries(o).forEach(([k, v]) => { texByName[`${tf}_${k}`] = v; }); } catch (e) {}
}

// ---------- map ----------
const maps = [
  { file: "dagmodel", name: "dag_dust" },
  { file: "desmodel", name: "des_dessert" },
  { file: "eumodel", name: "eu_eastern_ukraine" },
  { file: "chmodel", name: "ch_chernobyl" }
];
for (const { file, name } of maps) {
  const M = loadConst(file + ".js");
  const texSrc = loadConst(file.replace("model", "tex") + ".js");
  const texMap = {}; Object.entries(texSrc).forEach(([k, v]) => { const f = writeTex(`${name}_${k}`, v); texMap[k] = f; });
  const P = buf(M.P, Uint16Array), N = buf(M.N, Int8Array), U = buf(M.U, Uint16Array), C = buf(M.C, Uint8Array), I = buf(M.I, Uint16Array);
  let obj = "# " + name + "\nmtllib " + name + ".mtl\n\n";
  let mtl = "";
  const usedMtl = new Set();
  const vOff = [], nOff = [], uOff = [];
  let vp = 0, vn = 0, vt = 0;
  const instances = [];
  for (let ci = 0; ci < M.chunks.length; ci++) {
    const c = M.chunks[ci];
    const len13 = c.length === 13;
    const k = c[0];
    const [v0, n, i0, m, x, y, z, sx, sy, sz, us] = len13 ? c.slice(2) : c.slice(1);
    // build unique vertex buffers for this chunk
    const pos = [], nor = [], uv = [], face = [];
    for (let i = 0; i < n; i++) {
      const j = (v0 + i) * 3, q = i * 3;
      pos.push(x + P[j] / 65535 * sx, y + P[j + 1] / 65535 * sy, z + P[j + 2] / 65535 * sz);
      let nx = N[j], ny = N[j + 1], nz = N[j + 2];
      if (!nx && !ny && !nz) ny = 127;
      nor.push(nx / 127, ny / 127, nz / 127);
      uv.push(U[(v0 + i) * 2] * us, U[(v0 + i) * 2 + 1] * us);
    }
    for (let i = 0; i < m; i += 3) face.push(I[i0 + i] + 1, I[i0 + i + 1] + 1, I[i0 + i + 2] + 1);
    obj += `o chunk_${ci}\nusemtl ${cleanKey(k)}\n`;
    for (let i = 0; i < pos.length; i += 3) obj += `v ${pos[i]} ${pos[i+1]} ${pos[i+2]}\n`;
    for (let i = 0; i < nor.length; i += 3) obj += `vn ${nor[i]} ${nor[i+1]} ${nor[i+2]}\n`;
    for (let i = 0; i < uv.length; i += 2) obj += `vt ${uv[i]} ${1 - uv[i+1]}\n`;
    for (let i = 0; i < face.length; i += 3) obj += `f ${face[i]}/${face[i]}/${face[i]} ${face[i+1]}/${face[i+1]}/${face[i+1]} ${face[i+2]}/${face[i+2]}/${face[i+2]}\n`;
    obj += "\n";
    usedMtl.add(k);
    if (M.inst && Array.isArray(M.inst)) {
      // dag/des inst: [chunkIdx, list, jenis]
    }
  }
  // instansi (dag/des format: [chunk, list, jenis])
  if (Array.isArray(M.inst)) {
    for (const [ci, list, jenis] of M.inst) {
      for (const t of list) instances.push({ chunk: ci, x: t[0], y: t[1], z: t[2], sx: t[3], sy: t[4], ry: t[5], jenis });
    }
  }
  for (const k of usedMtl) {
    const tf = texMap[k];
    mtl += `newmtl ${cleanKey(k)}\nKd 1 1 1\n${tf ? `map_Kd ../tex/${tf}` : ""}\n\n`;
  }
  fs.writeFileSync(path.join(OUT, "peta", name + ".obj"), obj);
  fs.writeFileSync(path.join(OUT, "peta", name + ".mtl"), mtl);
  fs.writeFileSync(path.join(OUT, "instances", name + ".json"), JSON.stringify(instances, null, 1));
  const info = { nama: M.peta.nama, judul: M.peta.judul, W: M.peta.W, H: M.peta.H, spawn: M.peta.spawn, label: M.peta.label, zona: M.peta.zona };
  fs.writeFileSync(path.join(OUT, "peta", name + "_info.json"), JSON.stringify(info, null, 1));
  console.log(name, "chunks=", M.chunks.length, "mtls=", usedMtl.size, "instances=", instances.length);
}

// ---------- senjata & model lain ----------
const models = [
  "akmodel","armodel","hkmodel","txmodel","ssmodel","mcmodel","handmodel","ahmedmodel","yasirmodel",
  "ivanmodel","fsbmodel","scmodel","kmmodel","m7model","s3model","svdmodel","ak12model","avmodel",
  "s1model","m39model","popormodel"
];
for (const file of models) {
  try {
    let M; try { M = loadConst(file + ".js"); } catch (e) { console.log(file, "SKIP model", e.message); continue; }
    if (!M.P) { console.log(file, "SKIP (tanpa P, format lain)", Object.keys(M).slice(0, 8)); continue; }
    let texSrc; try { texSrc = loadConst(file.replace("model", "tex") + ".js"); } catch (e) { texSrc = {}; }
    const texMap = {}; Object.entries(texSrc).forEach(([k, v]) => { try { const f = writeTex(`${file}_${k}`, v); texMap[k] = f; } catch (e) { console.log("TEXERR", file, k, typeof v, e.message); } });
    const n = M.n, S = M.S || 1;
    let P, N, UV;
    try { P = buf(M.P, Int16Array); N = buf(M.N, Int8Array); UV = buf(M.UV, Uint16Array); } catch (e) { console.log("BUFERR", file, "P=", typeof M.P, e.message); throw e; }
    let obj = "# " + file + "\n";
    let mtl = "";
    const used = new Set();
    for (const key of Object.keys(M)) {
      if (["n","S","P","N","UV","SI","SW"].includes(key)) continue;  // SI/SW = bobot skinning, bukan index
      if (typeof M[key] !== "string") continue;     // mis. G (rentang indeks), bukan geometri
      const idx = buf(M[key], Uint16Array);
      obj += `o ${key}\n`;
      const matKey = texMap ? Object.keys(texMap)[0] : "";
      if (matKey) { obj += `usemtl ${cleanKey(matKey)}\n`; used.add(matKey); }
      const pos = [], nor = [], uv = [];
      for (let i = 0; i < n * 3; i++) pos.push(P[i] * S);
      for (let i = 0; i < n * 3; i++) nor.push(N[i] / 127);
      for (let i = 0; i < n * 2; i++) uv.push(UV[i] / 65535);
      for (let i = 0; i < pos.length; i += 3) obj += `v ${pos[i]} ${pos[i+1]} ${pos[i+2]}\n`;
      for (let i = 0; i < nor.length; i += 3) obj += `vn ${nor[i]} ${nor[i+1]} ${nor[i+2]}\n`;
      for (let i = 0; i < uv.length; i += 2) obj += `vt ${uv[i]} ${1 - uv[i+1]}\n`;
      for (let i = 0; i < idx.length; i += 3) obj += `f ${idx[i]+1}/${idx[i]+1}/${idx[i]+1} ${idx[i+1]+1}/${idx[i+1]+1}/${idx[i+1]+1} ${idx[i+2]+1}/${idx[i+2]+1}/${idx[i+2]+1}\n`;
      obj += "\n";
    }
    for (const k of used) { const tf = texMap[k]; mtl += `newmtl ${cleanKey(k)}\nKd 1 1 1\n${tf ? `map_Kd ../tex/${tf}` : ""}\n\n`; }
    fs.writeFileSync(path.join(OUT, "senjata", file + ".obj"), obj);
    fs.writeFileSync(path.join(OUT, "senjata", file + ".mtl"), mtl);
    console.log(file, "ok groups=", Object.keys(M).filter(k => !["n","S","P","N","UV"].includes(k)).length);
  } catch (e) { console.log(file, "SKIP", e.message); }
}
console.log("selesai");
