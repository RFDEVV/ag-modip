const fs = require("fs"), path = require("path");
const OBJ_ROOT = path.join(__dirname, "obj");
const PAKET = path.join(__dirname, "obj", "paket");
fs.mkdirSync(PAKET, { recursive: true });

function mtlTex(mtlText) {
  const out = [];
  for (const line of mtlText.split(/\r?\n/)) {
    const m = /^\s*map_Kd\s+(\S+)\s*$/i.exec(line);
    if (m) out.push(m[1]);
  }
  return out;
}

function pack(srcDir, outSub) {
  const src = path.join(OBJ_ROOT, srcDir);
  const out = path.join(PAKET, outSub);
  fs.mkdirSync(out, { recursive: true });
  let n = 0;
  for (const file of fs.readdirSync(src)) {
    if (!file.endsWith(".obj")) continue;
    const name = file.replace(/\.obj$/, "");
    const mtlFile = file.replace(/\.obj$/, ".mtl");
    const mtlPath = path.join(src, mtlFile);
    const objText = fs.readFileSync(path.join(src, file), "utf8");
    let mtlText = fs.existsSync(mtlPath) ? fs.readFileSync(mtlPath, "utf8") : "";
    const texList = mtlTex(mtlText);

    const d = path.join(out, name);
    fs.mkdirSync(d, { recursive: true });
    fs.mkdirSync(path.join(d, "tex"), { recursive: true });
    fs.writeFileSync(path.join(d, file), objText);
    // MTL: ganti map_Kd ../tex/XXX -> tex/XXX (relatif dalam paket)
    let mtlNew = mtlText.replace(/map_Kd\s+\.\.\/tex\//gi, "map_Kd tex/");
    fs.writeFileSync(path.join(d, mtlFile), mtlNew);
    for (const t of texList) {
      const srcT = path.join(OBJ_ROOT, "tex", t);
      const dstT = path.join(d, "tex", t);
      if (fs.existsSync(srcT) && !fs.existsSync(dstT)) fs.copyFileSync(srcT, dstT);
    }
    n++;
    console.log("PAKET", name, "tex=" + texList.length);
  }
  console.log(srcDir, "->", n, "paket");
}

pack("peta", "peta");
pack("senjata", "senjata");
console.log("selesai paket");
