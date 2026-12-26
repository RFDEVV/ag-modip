const fs = require("fs"), path = require("path");
const DIR = "C:/Users/RFDEVV/Documents/Default Project/bunkerstrike/obj";
function check(rel) {
  const s = fs.readFileSync(path.join(DIR, rel), "utf8").split("\n");
  let v = 0, vn = 0, vt = 0, f = 0, maxV = 0;
  for (const line of s) {
    if (line.startsWith("v ")) { v++; continue; }
    if (line.startsWith("vn ")) { vn++; continue; }
    if (line.startsWith("vt ")) { vt++; continue; }
    if (line.startsWith("f ")) {
      f++; const parts = line.slice(2).split(/\s+/);
      for (const p of parts) { const i = Number(p.split("/")[0]); if (i > maxV) maxV = i; }
    }
  }
  const ok = maxV <= v;
  console.log(`${ok ? "OK " : "FAIL"} ${rel}: v=${v} vn=${vn} vt=${vt} f=${f} maxFaceIdx=${maxV}`);
  return ok;
}
let all = true;
for (const f of fs.readdirSync(path.join(DIR, "peta")).filter(x => x.endsWith(".obj"))) all &= check("peta/" + f);
for (const f of fs.readdirSync(path.join(DIR, "senjata")).filter(x => x.endsWith(".obj"))) all &= check("senjata/" + f);
console.log(all ? "SEMUA VALID" : "ADA GAGAL");
