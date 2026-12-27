// הדמויות בעולם התלת מימד: הילד של השחקן, אנשים ברחוב, והסוס של הכרכרה.
// אין כאן דגמים מקובץ. הגוף "מפוסל" בקוד: מתארים צורות פשוטות שנמסות זו לזו (שדה מרחק), והופכים אותן למשטח חלק.
// כל חלק (עור, חולצה, מכנסיים, נעליים, שיער) הוא משטח נפרד, כדי שהגבול ביניהם יהיה נקי, ואז מאחדים הכול לרשת אחת
// עם צבע לכל קודקוד: דמות שלמה = קריאת ציור אחת. הבגדים והצבעים מגיעים מהחנות (look).
// לפי בקשת עמוס יש רק דמויות של בנים וגברים.
import * as THREE from "../../vendor/three/three.module.min.js";
import { mergeGeometries } from "../../vendor/three/BufferGeometryUtils.js";

// ---------- צורות בסיס (מרחק מהמשטח; שלילי = בפנים) ----------
const { hypot, max, min, abs, sin, cos, exp, sqrt } = Math;
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25; };
const smax = (a, b, k) => -smin(-a, -b, k);
// חרוט מעוגל בין שתי נקודות, עם רדיוס שונה בכל קצה
function cone(x, y, z, a, b, r1, r2) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2];
  const t = max(0, min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return hypot(px - bx * t, py - by * t, pz - bz * t) - (r1 + (r2 - r1) * t);
}
function ell(x, y, z, c, r) {
  const px = (x - c[0]) / r[0], py = (y - c[1]) / r[1], pz = (z - c[2]) / r[2], k0 = hypot(px, py, pz), k1 = hypot(px / r[0], py / r[1], pz / r[2]);
  return k1 ? k0 * (k0 - 1) / k1 : -min(r[0], r[1], r[2]);
}

// הופך שדה מרחק למשטח חלק (Surface Nets): קודקוד אחד בכל תא שהמשטח עובר בו
function surface(f, lo, hi, cell) {
  const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1, ny = Math.ceil((hi[1] - lo[1]) / cell) + 1, nz = Math.ceil((hi[2] - lo[2]) / cell) + 1;
  const v = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[id(i, j, k)] = f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const idx = new Int32Array(nx * ny * nz).fill(-1), pos = [], tri = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = []; let mask = 0;
    for (let q = 0; q < 8; q++) { c[q] = v[id(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (c[q] < 0) mask |= 1 << q; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) if ((c[a] < 0) !== (c[b] < 0)) {
      const t = c[a] / (c[a] - c[b]);
      sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++;
    }
    idx[id(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + sx / n) * cell, lo[1] + (j + sy / n) * cell, lo[2] + (k + sz / n) * cell);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) tri.push(a, c, b, a, d, c); else tri.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = v[id(i, j, k)] < 0;
    if (s !== v[id(i + 1, j, k)] < 0) quad(idx[id(i, j - 1, k - 1)], idx[id(i, j, k - 1)], idx[id(i, j, k)], idx[id(i, j - 1, k)], !s);
    if (s !== v[id(i, j + 1, k)] < 0) quad(idx[id(i - 1, j, k - 1)], idx[id(i - 1, j, k)], idx[id(i, j, k)], idx[id(i, j, k - 1)], !s);
    if (s !== v[id(i, j, k + 1)] < 0) quad(idx[id(i - 1, j - 1, k)], idx[id(i, j - 1, k)], idx[id(i, j, k)], idx[id(i - 1, j, k)], !s);
  }
  const g = new THREE.BufferGeometry(), nor = new Float32Array(pos.length), e = cell * .6;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = hypot(a, b, c) || 1;
    nor[i] = a / l; nor[i + 1] = b / l; nor[i + 2] = c / l;
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setIndex(tri);
  return g;
}

// ---------- השלד: ילד בגובה 1.55 מטר, פונה אל +z ----------
const J = {
  hips: [0, .80, 0], spine: [0, .95, -.005], chest: [0, 1.10, -.005], neck: [0, 1.265, -.012], head: [0, 1.335, 0],
  armL: [.155, 1.215, -.012], foreL: [.205, .985, -.02], handL: [.232, .775, .012],
  legL: [.078, .795, 0], shinL: [.088, .435, .004], footL: [.092, .075, -.012],
};
for (const k of ["arm", "fore", "hand", "leg", "shin", "foot"]) J[k + "R"] = [-J[k + "L"][0], J[k + "L"][1], J[k + "L"][2]];
const PARENT = { spine: "hips", chest: "spine", neck: "chest", head: "neck", armL: "chest", foreL: "armL", handL: "foreL", armR: "chest", foreR: "armR", handR: "foreR", legL: "hips", shinL: "legL", footL: "shinL", legR: "hips", shinR: "legR", footR: "shinR" };
const NAMES = Object.keys(PARENT).reduce((a, k) => (a.push(k), a), ["hips"]);
const END = { hips: [0, .92, 0], spine: [0, 1.08, 0], chest: [0, 1.24, 0], neck: [0, 1.33, 0], head: [0, 1.52, 0], footL: [.095, .03, .12], footR: [-.095, .03, .12], handL: [.236, .69, .03], handR: [-.236, .69, .03] };
for (const s of ["L", "R"]) { END["arm" + s] = J["fore" + s]; END["fore" + s] = J["hand" + s]; END["leg" + s] = J["shin" + s]; END["shin" + s] = J["foot" + s]; }

const parts = {}; // המשטחים נבנים פעם אחת ומשותפים לכל הדמויות
function part(name, f, lo, hi, cell, bones) {
  if (parts[name]) return parts[name];
  const g = surface(f, lo, hi, cell), p = g.attributes.position, n = p.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const w = bones.map(b => [NAMES.indexOf(b), 1 / ((max(cone(x, y, z, J[b], END[b], 0, 0), .004)) ** 5)]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = w.reduce((s, q) => s + q[1], 0);
    w.forEach((q, k) => { si[i * 4 + k] = q[0]; sw[i * 4 + k] = q[1] / sum; });
  }
  g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
  return parts[name] = g;
}
const both = f => (x, y, z) => f(abs(x), y, z); // סימטריה ימין-שמאל
const SHIRT_BONES = ["hips", "spine", "chest", "neck", "armL", "foreL", "armR", "foreR"];
const LEG_BONES = ["hips", "legL", "shinL", "legR", "shinR"];

function bodyParts() {
  part("shirt", both((x, y, z) => {
    let d = ell(x, y, z, [0, 1.13, -.012], [.142, .17, .092]);                       // בית החזה
    d = smin(d, ell(x, y, z, [0, .90, 0], [.128, .20, .094]), .1);                    // בטן ומותן
    d = smin(d, cone(x, y, z, [.03, 1.245, -.02], [.138, 1.215, -.014], .042, .044), .06); // כתפיים
    let a = cone(x, y, z, [.150, 1.205, -.012], [.200, 1.0, -.018], .049, .047);       // שרוול
    a = smax(a, (x - .19) * .22 - (y - 1.008) * .97 - .012, .008);                     // קצה השרוול, מעל המרפק
    d = smin(d, a, .03);
    d = smax(d, .755 - y, .012);                                                       // קצה החולצה
    d = smax(d, -cone(x, y, z, [0, 1.25, -.01], [0, 1.40, .01], .046, .06), .012);     // פתח הצוואר
    return d - .004 * sin(y * 46 + x * 24 + sin(z * 30) * 1.4) * exp(-((y - .9) ** 2) * 26) - .003 * sin(x * 70 + y * 22) * exp(-((y - 1.18) ** 2) * 60);
  }), [-.29, .74, -.15], [.29, 1.33, .13], .0125, SHIRT_BONES);
  part("collar", both((x, y, z) => {
    const r = hypot(x, (z + .008) * 1.05), h = y - 1.268 - z * -.28;
    return hypot(max(abs(r - .056) - .004, 0), max(abs(h) - .018, 0)) - .006;
  }), [-.09, 1.21, -.1], [.09, 1.33, .09], .0085, ["chest", "neck"]);
  part("pants", both((x, y, z) => {
    let d = ell(x, y, z, [0, .80, -.004], [.123, .10, .092]);
    d = smin(d, cone(x, y, z, [.070, .77, -.002], [.088, .44, .004], .077, .058), .045);
    d = smin(d, cone(x, y, z, [.088, .44, .004], [.092, .085, -.012], .057, .047), .03);
    d = smax(d, .066 - y, .01);
    return d - .0035 * sin(y * 74 + z * 26) * exp(-((y - .13) ** 2) * 220) - .003 * sin(y * 60 - z * 40) * exp(-((y - .45) ** 2) * 160);
  }), [-.19, .04, -.13], [.19, .93, .12], .0135, LEG_BONES);
  const foot = (x, y, z) => {
    let d = cone(x, y, z, [.092, .052, -.045], [.098, .038, .085], .040, .037);
    d = smin(d, cone(x, y, z, [.092, .055, -.03], [.092, .10, -.022], .037, .034), .03);
    return d;
  };
  part("shoes", both((x, y, z) => smax(foot(x, y, z), .022 - y, .006)), [-.16, 0, -.12], [.16, .16, .15], .0095, ["footL", "footR"]);
  part("soles", both((x, y, z) => smax(smax(foot(x, max(y, .034), z) - .005, y - .026, .005), .002 - y, .004)), [-.17, -.01, -.13], [.17, .05, .16], .0095, ["footL", "footR"]);
  part("skin", both((x, y, z) => {
    let d = ell(x, y, z, [0, 1.452, .002], [.080, .098, .092]);                       // גולגולת
    d = smin(d, ell(x, y, z, [0, 1.395, .026], [.056, .058, .060]), .05);              // לסת וסנטר
    d = smin(d, ell(x, y, z, [.040, 1.410, .052], [.026, .024, .024]), .03);           // לחיים
    d = smin(d, cone(x, y, z, [0, 1.442, .090], [0, 1.418, .106], .007, .012), .016);  // אף
    d = smax(d, -ell(x, y, z, [.031, 1.447, .103], [.018, .012, .014]), .014);         // ארובות העיניים
    d = smin(d, ell(x, y, z, [0, 1.391, .083], [.020, .006, .008]), .008);             // שפתיים
    d = smin(d, ell(x, y, z, [.084, 1.435, -.004], [.011, .026, .017]), .01);          // אוזניים
    d = smin(d, cone(x, y, z, [0, 1.24, -.012], [0, 1.37, -.004], .044, .042), .03);   // צוואר
    d = min(d, cone(x, y, z, [.198, 1.03, -.018], J.handL, .036, .024));               // אמה
    let h = ell(x, y, z, [.236, .738, .020], [.016, .036, .029]);                      // כף יד
    for (let i = 0; i < 4; i++) h = smin(h, cone(x, y, z, [.238, .715, .001 + i * .0135], [.229, .668 + abs(i - 1.6) * .006, .006 + i * .013], .0085, .0068), .008);
    h = smin(h, cone(x, y, z, [.231, .752, .042], [.222, .712, .058], .0095, .0075), .01);
    return smin(d, h, .015);
  }), [-.29, .64, -.12], [.29, 1.58, .14], .0095, ["neck", "head", "foreL", "handL", "foreR", "handR", "armL", "armR"]);
  part("hair", both((x, y, z) => {
    const n = .0035 * sin(x * 150 + sin(y * 60) * 2) * sin(z * 95 + y * 50);
    let d = ell(x, y, z, [0, 1.462, -.008], [.092, .104, .102]) - n;
    d = smax(d, 1.392 + max(0, z + .02) * 1.05 - y, .014);                              // קו השיער מאחור ובצדדים
    d = smax(d, (z - .052) * .9 - (y - 1.492) * .62, .012);                             // המצח פתוח
    return d;
  }), [-.12, 1.35, -.13], [.12, 1.59, .11], .0105, ["head"]);
  // שערות פאה קצרות ליד האוזן
  part("peot", both((x, y, z) => cone(x, y, z, [.083, 1.455, .026], [.083, 1.405, .024], .0095, .006)), [-.11, 1.38, 0], [.11, 1.48, .05], .008, ["head"]);
}

const colorize = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), q = new THREE.Color(c); for (let i = 0; i < n; i++) { a[i * 3] = q.r; a[i * 3 + 1] = q.g; a[i * 3 + 2] = q.b; } const o = g.clone(); o.setAttribute("color", new THREE.BufferAttribute(a, 3)); return o; };
// חלק קשיח (כיפה, תיק, עיניים) שמחובר לעצם אחת
function rigid(g, bone, c) {
  let o = g.index ? g : g; o = o.clone(); o.deleteAttribute("uv"); o.deleteAttribute("uv1");
  if (!o.index) o.setIndex([...Array(o.attributes.position.count).keys()]);
  const n = o.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), b = NAMES.indexOf(bone);
  for (let i = 0; i < n; i++) { si[i * 4] = b; sw[i * 4] = 1; }
  o.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4)); o.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
  return colorize(o, c);
}
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
const sph = (r, a = 14, b = 10) => new THREE.SphereGeometry(r, a, b);

const manMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, metalness: 0, envMapIntensity: .75 });

// look = כמו באתר: { skin, hair, hat, shirt, extra }. opts: beard (גבר מבוגר), pants, coat (חליפה שחורה)
export function makePerson(look = {}, opts = {}) {
  bodyParts();
  const L = Object.assign({ skin: "#f6d3b3", hair: "#3b2a1e", hat: "kippah", shirt: "#3b82f6", extra: "none" }, look);
  const skin = new THREE.Color(L.skin).multiplyScalar(.86);
  const shirt = opts.coat ? "#17181c" : L.shirt, pants = opts.pants || (opts.coat ? "#131419" : "#27303f");
  const list = [
    colorize(parts.shirt, shirt), colorize(parts.collar, opts.coat ? "#f1f1ee" : new THREE.Color(shirt).multiplyScalar(L.shirt === "#ffffff" ? .9 : .72)),
    colorize(parts.pants, pants), colorize(parts.shoes, opts.coat ? "#0e0e10" : "#1c1f26"), colorize(parts.soles, opts.coat ? "#1a1a1a" : "#e9e6df"),
    colorize(parts.skin, skin), colorize(parts.hair, L.hair), colorize(parts.peot, L.hair),
  ];
  for (const s of [-1, 1]) {
    // עין: לובן, קשתית, אישון, ניצוץ ועפעף. הגבה מורמת קצת בצד החיצוני, כדי שהמבט יהיה ידידותי
    list.push(rigid(at(sph(.0148, 16, 12), s * .031, 1.446, .0795), "head", "#f7f5f0"), rigid(at(sph(.0086, 14, 10), s * .0302, 1.446, .0868), "head", "#5a3a20"), rigid(at(sph(.0052, 10, 8), s * .03, 1.446, .0912), "head", "#120c08"), rigid(at(sph(.0017, 6, 5), s * .03 + .0028, 1.4492, .0958), "head", "#ffffff"));
    list.push(rigid(at(new THREE.SphereGeometry(.0162, 16, 8, 0, Math.PI * 2, 0, .98), s * .031, 1.446, .0795, .1), "head", skin));
    list.push(rigid(at(new THREE.CapsuleGeometry(.0033, .024, 4, 8), s * .0335, 1.4765, .0885, 0, 0, Math.PI / 2 + s * .1), "head", L.hair));
  }
  // חיוך קטן שמונח על פני השטח של הפנים
  if (!parts.smile) {
    const g = new THREE.TorusGeometry(.036, .0029, 6, 22, 1.24).rotateZ(-Math.PI / 2 - .62), p = g.attributes.position, q = parts.skin.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i) + 1.4225; let z = -1; for (let k = 0; k < q.count; k++) if (abs(q.getX(k) - x) < .0085 && abs(q.getY(k) - y) < .0085) z = max(z, q.getZ(k)); p.setXYZ(i, x, y, z + p.getZ(i) * .6 - .0004); }
    g.computeVertexNormals(); parts.smile = g;
  }
  list.push(rigid(parts.smile.clone(), "head", new THREE.Color(L.skin).multiply(new THREE.Color("#b4584a"))));
  if (opts.beard) {
    part("beard", both((x, y, z) => smax(smin(ell(x, y, z, [0, 1.372, .045], [.066, .05, .052]), ell(x, y, z, [0, 1.325, .062], [.042, .06, .03]), .03) - .003 * sin(x * 160) * sin(y * 90), y - 1.402 - abs(x) * .35, .008)), [-.1, 1.25, -.02], [.1, 1.45, .13], .0105, ["head"]);
    list.push(colorize(parts.beard, opts.beard));
  }
  // כובעים: כיפה, כובע מצחייה, כובע שחור, כתר
  const dome = (r, a) => new THREE.SphereGeometry(r, 22, 8, 0, Math.PI * 2, 0, a);
  if (L.hat === "kippah" || L.hat === "kippah-sruga") {
    const sr = L.hat === "kippah-sruga";
    list.push(rigid(at(dome(.108, .72).scale(1, .92, 1), 0, 1.462, -.022, -.42), "head", sr ? "#f3f1ea" : "#1d3f9c"));
    list.push(rigid(at(new THREE.TorusGeometry(.0705, .0042, 6, 28), 0, 1.4625 + .0745 * cos(.42), -.022 - .0745 * sin(.42), Math.PI / 2 - .42), "head", sr ? "#15803d" : "#c9a43a"));
  } else if (L.hat === "cap") {
    list.push(rigid(at(dome(.106, 1.45), 0, 1.474, -.008, -.06), "head", "#b3262a"));
    list.push(rigid(at(new THREE.CylinderGeometry(.075, .075, .007, 20, 1, false, -Math.PI / 2, Math.PI).scale(1, 1, 1.1), 0, 1.488, .075, .16), "head", "#8d1b1f"));
  } else if (L.hat === "black-hat") {
    list.push(rigid(at(new THREE.CylinderGeometry(.088, .1, .1, 24), 0, 1.572, -.012, -.08), "head", "#101113"));
    list.push(rigid(at(new THREE.CylinderGeometry(.165, .168, .009, 30), 0, 1.522, -.01, -.08), "head", "#0c0d0f"));
    list.push(rigid(at(new THREE.CylinderGeometry(.1015, .1025, .02, 24, 1, true), 0, 1.537, -.011, -.08), "head", "#2b2d33"));
  } else if (L.hat === "crown") {
    list.push(rigid(at(new THREE.CylinderGeometry(.101, .097, .05, 26, 1, true), 0, 1.525, -.008), "head", "#e0a92c"));
    list.push(rigid(at(new THREE.CylinderGeometry(.095, .092, .05, 26, 1, true).scale(-1, 1, 1), 0, 1.525, -.008), "head", "#a87412"));
    for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; list.push(rigid(at(new THREE.ConeGeometry(.02, .055, 5), sin(a) * .099, 1.576, cos(a) * .099 - .008), "head", "#f0bd44")); list.push(rigid(at(sph(.0085, 8, 6), sin(a) * .1, 1.606, cos(a) * .1 - .008), "head", i % 3 ? "#f6d77a" : "#c0272d")); }
  }
  // פריטים נוספים
  if (L.extra === "glasses") for (const s of [-1, 1]) {
    list.push(rigid(at(new THREE.TorusGeometry(.0185, .0022, 6, 20), s * .031, 1.446, .098), "head", "#15161a"));
    list.push(rigid(at(new THREE.CylinderGeometry(.002, .002, .1, 5), s * .066, 1.45, .045, Math.PI / 2, s * .32), "head", "#15161a"));
  }
  if (L.extra === "tzitzit" || opts.tzitzit) for (const [x, z] of [[.085, .075], [-.085, .075], [.085, -.078], [-.085, -.078]]) for (const o of [-.007, 0, .007])
    list.push(rigid(at(new THREE.CylinderGeometry(.0024, .0018, .2, 4), x + o, .685, z + o * .5, z > 0 ? -.06 : .06, 0, o * 3), "hips", "#f6f4ec"));
  if (L.extra === "backpack") {
    part("bag", (x, y, z) => smin(hypot(max(abs(x) - .085, 0), max(abs(y - 1.06) - .12, 0), max(abs(z + .155) - .03, 0)) - .032, hypot(max(abs(x) - .06, 0), max(abs(y - .99) - .045, 0), max(abs(z + .205) - .01, 0)) - .02, .02), [-.14, .86, -.25], [.14, 1.24, -.07], .013, ["chest"]);
    list.push(colorize(parts.bag, "#7a4a26"));
    for (const s of [-1, 1]) list.push(rigid(at(new THREE.TorusGeometry(.105, .011, 6, 16, Math.PI * 1.05).scale(1.2, 1.08, 1), s * .085, 1.115, -.022, 0, s * -Math.PI / 2 + Math.PI, 0), "chest", "#4f2f17"));
  }
  if (L.extra === "book") { list.push(rigid(at(new THREE.BoxGeometry(.035, .19, .14), -.262, .69, .045, .15), "handR", "#1e3a5f")); list.push(rigid(at(new THREE.BoxGeometry(.025, .18, .142), -.262, .692, .05, .15), "handR", "#efe6cf")); }
  if (L.extra === "medal") { list.push(rigid(at(new THREE.CylinderGeometry(.027, .027, .008, 20), 0, 1.05, .102, Math.PI / 2 - .1), "chest", "#e8b32f")); for (const s of [-1, 1]) list.push(rigid(at(new THREE.BoxGeometry(.012, .17, .004), s * .028, 1.143, .092, -.12, 0, s * .32), "chest", "#1f56b8")); }

  const geo = mergeGeometries(list, false); list.forEach(g => g.dispose());
  // הצללה עדינה: כהה יותר בבתי השחי, בין הרגליים ומתחת לסנטר
  const p = geo.attributes.position, c = geo.attributes.color;
  for (let i = 0; i < p.count; i++) { const x = abs(p.getX(i)), y = p.getY(i); const k = 1 - .38 * exp(-(((x - .135) / .035) ** 2) - ((y - 1.08) / .1) ** 2) - .35 * exp(-((x / .035) ** 2) - ((y - .66) / .12) ** 2) - .25 * exp(-(((y - 1.315) / .025) ** 2)) * (hypot(x, p.getZ(i)) < .075 ? 1 : 0); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
  const bones = {}; NAMES.forEach(n => { const b = new THREE.Bone(); b.name = n; bones[n] = b; });
  NAMES.forEach(n => { const P = PARENT[n], o = P ? J[P] : [0, 0, 0]; bones[n].position.set(J[n][0] - o[0], J[n][1] - o[1], J[n][2] - o[2]); if (P) bones[P].add(bones[n]); });
  const mesh = new THREE.SkinnedMesh(geo, manMat); mesh.add(bones.hips); mesh.bind(new THREE.Skeleton(NAMES.map(n => bones[n])));
  bones.head.scale.setScalar(1.13); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  const group = new THREE.Group(); group.add(mesh); if (opts.scale) mesh.scale.setScalar(opts.scale);
  return { group, mesh, bones, phase: Math.random() * 6, gait: 0, run: 0, air: 0, sit: 0, dispose() { geo.dispose(); mesh.skeleton.dispose(); } };
}

// תנועה: speed במטר לשנייה. הצעד נגזר מהמהירות, כך שהרגליים לא מחליקות על הקרקע
export function animate(P, dt, speed, st = {}) {
  const b = P.bones, k = 1 - exp(-dt * 9);
  P.gait += (min(1, speed / 1.2) - P.gait) * k; P.run += (max(0, min(1, (speed - 2.4) / 3)) - P.run) * k;
  P.air += ((st.air ? 1 : 0) - P.air) * (1 - exp(-dt * 14)); P.sit += ((st.sit ? 1 : 0) - P.sit) * k;
  const stride = 1.15 + P.run * 1.35; P.phase += dt * (speed > .05 ? max(1.2, speed / stride) * Math.PI * 2 : 0); P.t = (P.t || 0) + dt;
  const a = P.phase, g = P.gait * (1 - P.air) * (1 - P.sit), r = P.run, breathe = sin(P.t * 1.7);
  const swing = (.46 + r * .42) * g;
  for (const [s, ph] of [["L", 0], ["R", Math.PI]]) {
    const q = a + ph, sw = sin(q), lift = max(0, cos(q)); // cos>0 = הרגל באוויר, נעה קדימה
    b["leg" + s].rotation.x = -(sw * swing + r * g * .16) - P.air * (s === "L" ? .75 : .1) - P.sit * 1.45;
    b["shin" + s].rotation.x = g * (.10 + lift * (.62 + r * 1.05) + max(0, -sw) * r * .25) + P.air * (s === "L" ? 1.1 : .55) + P.sit * 1.5;
    b["foot" + s].rotation.x = g * (sw * .22 - max(0, -sw) * -.42 * (1 - lift) - lift * .1) + P.air * .35;
    const arm = sin(q + Math.PI);
    b["arm" + s].rotation.x = -arm * (.40 + r * .52) * g + r * g * .12 - P.air * .55 - P.sit * .75;
    b["arm" + s].rotation.z = (s === "L" ? 1 : -1) * (.035 + .05 * r * g + P.air * .5 + .012 * breathe * (1 - g));
    b["fore" + s].rotation.x = -(.14 + g * (.16 + r * 1.12) + max(0, arm) * .26 * g + P.air * .4 + P.sit * .55);
  }
  b.hips.position.y = J.hips[1] + (abs(cos(a)) - .6) * (.022 + r * .042) * g - P.sit * .02; b.hips.position.x = sin(a) * .012 * g * (1 - r * .6);
  b.hips.rotation.y = sin(a) * -.11 * g; b.hips.rotation.z = cos(a) * .035 * g; b.hips.rotation.x = (.03 + r * .13) * g;
  b.spine.rotation.y = sin(a) * .1 * g; b.spine.rotation.x = r * g * .07 + breathe * .006;
  b.chest.rotation.y = sin(a) * .13 * g; b.chest.rotation.x = breathe * .008; b.chest.rotation.z = -cos(a) * .025 * g;
  b.neck.rotation.x = -(.02 + r * .1) * g + (st.tired ? .28 : 0); b.head.rotation.y = -sin(a) * .1 * g + (st.look || 0) + sin(P.t * .45) * .16 * (1 - g); b.head.rotation.x = -r * g * .08;
}

// ---------- סוס / חמור לכרכרה ----------
let horseGeo = null;
export function makeHorse(color = "#6b4526", mane = "#22160e", fire = false) {
  if (!horseGeo) {
    const f = (x0, y, z) => { const x = abs(x0);
      let d = ell(x, y, z, [0, 1.17, .32], [.235, .29, .36]); d = smin(d, ell(x, y, z, [0, 1.19, -.36], [.24, .285, .36]), .2); d = smin(d, ell(x, y, z, [0, 1.12, 0], [.235, .27, .5]), .12);
      d = smin(d, cone(x, y, z, [0, 1.27, .52], [0, 1.72, .92], .175, .1), .14); d = smin(d, cone(x, y, z, [0, 1.74, .95], [0, 1.52, 1.33], .105, .062), .06);
      d = smin(d, ell(x, y, z, [0, 1.64, 1.05], [.075, .1, .12]), .04); d = smin(d, cone(x, y, z, [.05, 1.83, .9], [.062, 1.95, .91], .028, .008), .02);
      d = smin(d, cone(x, y, z, [0, 1.36, -.66], [0, .72, -.84], .045, .05), .05);
      return d; };
    const body = surface(f, [-.34, .55, -1.0], [.34, 2.02, 1.45], .036);
    const leg = (hx, hz, fr) => surface((x, y, z) => { let d = cone(x, y, z, [0, 0, 0], [0, -.42, fr ? 0 : -.05], .115, .062); d = smin(d, cone(x, y, z, [0, -.42, fr ? 0 : -.05], [0, -.86, 0], .058, .038), .04); return smin(d, cone(x, y, z, [0, -.88, .005], [0, -.97, .02], .05, .064), .03); }, [-.16, -1.04, -.18], [.16, .16, .16], .03);
    horseGeo = { body, leg: leg(0, 0, 1), hind: leg(0, 0, 0), mane: surface((x, y, z) => { let d = 9; for (let i = 0; i < 7; i++) { const t = i / 6; d = smin(d, ell(x, y, z, [(i % 2 - .5) * .03, 1.42 + t * .42, .56 + t * .34], [.045, .11, .07]), .05); } return d; }, [-.12, 1.24, .4], [.12, 2, 1.05], .03) };
  }
  const m = new THREE.MeshStandardMaterial(fire ? { color: "#ff7a1a", emissive: "#ff5a00", emissiveIntensity: 1.1, roughness: .5 } : { color, roughness: .62 });
  const mm = new THREE.MeshStandardMaterial(fire ? { color: "#ffd25a", emissive: "#ffb020", emissiveIntensity: 2.2 } : { color: mane, roughness: .9 });
  const group = new THREE.Group(), mk = (g, mt) => { const q = new THREE.Mesh(g, mt); q.castShadow = true; return q; };
  const body = new THREE.Group(); body.add(mk(horseGeo.body, m), mk(horseGeo.mane, mm)); group.add(body);
  const legs = [[.13, .36, 0], [-.13, .36, Math.PI], [.13, -.46, Math.PI * 1.2], [-.13, -.46, .2 * Math.PI]].map(([x, z, ph], i) => { const l = mk(i < 2 ? horseGeo.leg : horseGeo.hind, m); l.position.set(x, 1.02, z); group.add(l); return { l, ph }; });
  let a = 0;
  return { group, step(dt, v) { a += dt * v * 1.5; const g = min(1, v / 2); legs.forEach(({ l, ph }) => { l.rotation.x = sin(a + ph) * .55 * g; }); body.position.y = abs(sin(a)) * .035 * g; body.rotation.x = sin(a * 2) * .012 * g; }, dispose() { m.dispose(); mm.dispose(); } };
}
