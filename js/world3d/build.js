// חומרים, טקסטורות ומבנים לעולם התלת מימד. הכול מצויר בקוד (קנבס), ו-photos.js מחליף חלק מהמרקמים בצילומים.
// כל מבנה נבנה סביב (0,0) כשהחזית פונה לדרום (+z), כי השחקן מגיע למקום מלמטה, כמו במפה.
// הגאומטריה הקבועה מאוחדת לפי חומר, ולכן עולם שלם הוא כמה עשרות קריאות ציור.
import * as THREE from "../../vendor/three/three.module.min.js";
import { mergeGeometries } from "../../vendor/three/BufferGeometryUtils.js";

const PI = Math.PI;
let seed = 7;
export const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export const reseed = s => { seed = s; };
const perm = new Uint8Array(512);
{ const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
// רעש חלק. wrap = אחרי כמה תאים הוא חוזר על עצמו (לטקסטורה שאין בה תפר)
export function noise(x, y, wrap = 256) {
  const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, m = v => ((v % wrap) + wrap) % wrap;
  const h = (i, j) => perm[(perm[m(X + i) & 255] + m(Y + j)) & 255] / 255, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return h(0, 0) * (1 - u) * (1 - v) + h(1, 0) * u * (1 - v) + h(0, 1) * (1 - u) * v + h(1, 1) * u * v;
}
export const fbm = (x, y, o = 4, wrap = 0) => { let a = 0, f = 1, s = .5; for (let i = 0; i < o; i++) { a += noise(x * f, y * f, wrap ? wrap * f : 256) * s; f *= 2; s *= .5; } return a; };

// ---------- טקסטורות ----------
let ANISO = 4;
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d", { willReadFrequently: true })]; };
export const tex = (c, srgb = true, rep = true) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; return t; };
function toNormal(hc, k) {
  const w = hc.width, h = hc.height, src = hc.getContext("2d").getImageData(0, 0, w, h).data, [c, x] = canvas(w, h), out = x.createImageData(w, h), d = out.data;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const R = src[(j * w + (i + 1) % w) * 4], L = src[(j * w + (i + w - 1) % w) * 4], D = src[(((j + 1) % h) * w + i) * 4], U = src[(((j + h - 1) % h) * w + i) * 4];
    const dx = (R - L) / 255 * k, dy = (D - U) / 255 * k, l = Math.sqrt(dx * dx + dy * dy + 1), q = (j * w + i) * 4;
    d[q] = (-dx / l * .5 + .5) * 255; d[q + 1] = (dy / l * .5 + .5) * 255; d[q + 2] = (1 / l * .5 + .5) * 255; d[q + 3] = 255;
  }
  x.putImageData(out, 0, 0); return c;
}
// גרעיניות עדינה: כתמים רכים ונקודות, כדי שאבן וטיח לא ייראו חלקים כמו פלסטיק
let grainC = null;
function grain() {
  if (grainC) return grainC; const [c, x] = canvas(256, 256), im = x.createImageData(256, 256);
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const k = (j * 256 + i) * 4, v = fbm(i / 32, j / 32, 4, 8) * 190 + Math.random() * 78; im.data[k] = im.data[k + 1] = im.data[k + 2] = v; im.data[k + 3] = 255; }
  x.putImageData(im, 0, 0); return grainC = c;
}
// draw(ctx, mode, w, h): mode "c" = צבע, "h" = גובה (לבליטות), "r" = חספוס (ירוק) ומתכתיות (כחול)
// up = פי כמה פיקסלים (הציור עצמו באותן מידות)
function pbr(w, h, draw, k = 3, up = 1) {
  const cv = m => { const [c, x] = canvas(w * up, h * up), s0 = seed; x.scale(up, up); x.imageSmoothingQuality = "high"; draw(x, m, w, h); if (m !== "r" && up === 1) { x.globalCompositeOperation = "soft-light"; x.globalAlpha = m === "c" ? .5 : .32; x.drawImage(grain(), 0, 0); x.drawImage(grain(), 256, 0); x.drawImage(grain(), 0, 256); x.drawImage(grain(), 256, 256); x.globalAlpha = 1; x.globalCompositeOperation = "source-over"; } seed = s0; return c; };
  const c = cv("c"), n = toNormal(cv("h"), k), r = tex(cv("r"), false); seed = (seed * 31 + 17) % 2147483647 || 7;
  return { map: tex(c), normalMap: tex(n, false), roughnessMap: r, metalnessMap: r, roughness: 1, metalness: 1 };
}
const G = (m, col, hv, rough, metal = 0) => m === "c" ? col : m === "h" ? `rgb(${hv},${hv},${hv})` : `rgb(0,${rough},${metal})`;
function blocks(x, m, w, h, base, bh, vary = .16) {
  for (let y = 0; y < h; y += bh) {
    const row = []; let t = 0; while (t < w) { const bw = Math.min(bh * (1.3 + rnd() * 1.2), w - t); row.push(w - t - bw < bh * .7 ? w - t : bw); t += row[row.length - 1]; }
    let xx = 0; for (const bw of row) {
      const v = 1 - vary / 2 + rnd() * vary, warm = rnd() * 10 - 5;
      x.fillStyle = G(m, `rgb(${base[0] * v + warm | 0},${base[1] * v | 0},${base[2] * v - warm | 0})`, 150 + rnd() * 50 | 0, 215 + rnd() * 35 | 0); x.fillRect(xx + 1.5, y + 1.5, bw - 3, bh - 3);
      for (let k = 0; k < 9; k++) { const a = rnd() * .13; x.fillStyle = m === "c" ? `rgba(105,78,45,${a})` : m === "h" ? `rgba(0,0,0,${a * 2.4})` : "rgba(0,0,0,0)"; x.beginPath(); x.ellipse(xx + 5 + rnd() * Math.max(1, bw - 10), y + 4 + rnd() * Math.max(1, bh - 8), 1 + rnd() * 4, .6 + rnd() * 1.8, rnd() * 3, 0, 7); x.fill(); }
      if (m === "c") { const g = x.createLinearGradient(0, y, 0, y + bh); g.addColorStop(0, "rgba(255,248,230,.12)"); g.addColorStop(1, "rgba(60,40,20,.14)"); x.fillStyle = g; x.fillRect(xx + 1.5, y + 1.5, bw - 3, bh - 3); }
      xx += bw;
    }
  }
}
// חזית עם חלון אחד בכל יחידה (3.2 על 3.3 מטר)
const FACADES = [[[222, 202, 164], "#4a6b52"], [[212, 190, 152], null, true], [[230, 214, 184], "#2f5f86"]];
// photo = צילום של קיר במקום האבנים המצוירות. החלון והתריסים מצוירים מעליו
function facade([base, shutter, arch], photo) {
  return pbr(256, 264, (x, m, w, h) => {
    if (photo) { if (m === "c") x.drawImage(photo, 0, 0, w, h); else { x.fillStyle = G(m, "", 190, 225); x.fillRect(0, 0, w, h); } }
    else { x.fillStyle = G(m, `rgb(${base.map(v => v * .7 | 0)})`, 60, 255); x.fillRect(0, 0, w, h); blocks(x, m, w, h, base, 22); }
    const wx = 88, wy = 70, ww = 80, wh = 122;
    const shape = p => { x.beginPath(); if (arch) { x.moveTo(wx - p, wy + wh); x.lineTo(wx - p, wy + 34); x.arc(wx + ww / 2, wy + 34, ww / 2 + p, PI, 0); x.lineTo(wx + ww + p, wy + wh); } else x.rect(wx - p, wy - p, ww + 2 * p, wh + p); x.fill(); };
    x.fillStyle = G(m, "#e8dcc2", 235, 205); shape(10); x.fillRect(wx - 15, wy + wh, ww + 30, 10);
    if (m === "c") { const g = x.createLinearGradient(0, wy, 0, wy + wh); g.addColorStop(0, "#6d8199"); g.addColorStop(.5, "#26303c"); g.addColorStop(1, "#4a4238"); x.fillStyle = g; } else x.fillStyle = G(m, "", 20, 22, 215);
    shape(0);
    x.fillStyle = G(m, "#6b4a2c", 120, 180); x.fillRect(wx + ww / 2 - 3, wy - (arch ? 4 : 0), 6, wh); x.fillRect(wx, wy + wh * .45, ww, 5);
    if (shutter) for (const sx of [wx - 48, wx + ww + 8]) { x.fillStyle = G(m, shutter, 180, 170); x.fillRect(sx, wy + 6, 40, wh - 6); for (let k = 12; k < wh; k += 9) { x.fillStyle = m === "c" ? "rgba(0,0,0,.24)" : m === "h" ? "rgb(110,110,110)" : "rgb(0,160,0)"; x.fillRect(sx + 4, wy + k, 32, 3); } }
    if (m === "c") { const g = x.createLinearGradient(0, wy + wh, 0, h); g.addColorStop(0, "rgba(80,60,40,.25)"); g.addColorStop(1, "rgba(80,60,40,0)"); x.fillStyle = g; x.fillRect(wx - 6, wy + wh + 10, ww + 12, h); }
  }, 4, photo ? 2 : 1);
}
// אותה חזית עם צילום: הצבע והבליטות של האבן מהצילום, ואזור החלון מהציור
export function facadePhoto(mat, i, color, normal) {
  const t = facade(FACADES[i], color), old = [mat.map, mat.normalMap, mat.roughnessMap], n = t.normalMap.image, [c, x] = canvas(n.width, n.height), s = n.width / 256, r = FACADES[i][1] ? [38, 58, 180, 146] : [71, 58, 114, 146];
  x.drawImage(normal, 0, 0, c.width, c.height); x.drawImage(n, ...r.map(v => v * s), ...r.map(v => v * s)); t.normalMap.dispose(); t.normalMap = tex(c, false);
  Object.assign(mat, t); old.forEach(q => q && q.dispose());
}
const stoneTex = (base, bh, size = 512, vary) => pbr(size, size, (x, m, w, h) => { x.fillStyle = G(m, `rgb(${base.map(v => v * .66 | 0)})`, 50, 255); x.fillRect(0, 0, w, h); blocks(x, m, w, h, base, bh, vary); }, 4);
const planks = c => pbr(256, 256, (x, m, w, h) => { for (let i = 0; i < 8; i++) { const v = .78 + rnd() * .3; x.fillStyle = G(m, `rgb(${c.map(q => q * v | 0)})`, 170 + rnd() * 30 | 0, 210); x.fillRect(0, i * 32 + 1, w, 30); for (let k = 0; k < 16; k++) { x.fillStyle = m === "c" ? `rgba(40,22,8,${rnd() * .22})` : m === "h" ? `rgba(0,0,0,${rnd() * .3})` : "rgba(0,0,0,0)"; x.fillRect(rnd() * w, i * 32 + 2 + rnd() * 27, 30 + rnd() * 120, 1.2); } } }, 3);
const tiles = c => pbr(256, 256, (x, m, w, h) => { x.fillStyle = G(m, "#4a1d10", 30, 255); x.fillRect(0, 0, w, h); for (let j = 0; j < 8; j++) for (let i = -1; i < 8; i++) { const v = .78 + rnd() * .34, X = i * 32 + (j % 2) * 16, g = x.createLinearGradient(X, 0, X + 32, 0); if (m === "h") { g.addColorStop(0, "#333"); g.addColorStop(.5, "#eee"); g.addColorStop(1, "#333"); x.fillStyle = g; } else x.fillStyle = G(m, `rgb(${c.map(q => q * v | 0)})`, 0, 205); x.fillRect(X + 1, j * 32, 30, 30); } }, 3);
const glassTower = c => pbr(256, 256, (x, m, w, h) => { x.fillStyle = G(m, "#3a4048", 120, 120, 160); x.fillRect(0, 0, w, h); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const lit = rnd() < .22; x.fillStyle = G(m, lit ? "#d9b06a" : `hsl(${c},${22 + rnd() * 14}%,${20 + rnd() * 18}%)`, 40, 26, lit ? 90 : 235); x.fillRect(i * 64 + 4, j * 64 + 5, 56, 50); } }, 2);

let lib = null;
export function materials(quality) {
  if (lib) return lib;
  ANISO = quality ? 8 : 2;
  const std = (o, e = {}) => new THREE.MeshStandardMaterial({ ...o, ...e });
  const flat = (color, roughness = .8, metalness = 0, e = {}) => std({ color, roughness, metalness }, e);
  const cache = {};
  const gt = noiseTex();
  lib = {
    facade: FACADES.map(f => Object.assign(std(facade(f)), { userData: { win: 1 } })),
    stone: std(stoneTex([222, 203, 167], 64)), herod: std(stoneTex([214, 196, 160], 512 / 6, 512, .15)), glaze: std(stoneTex([34, 92, 160], 32, 256, .34)), basalt: std(stoneTex([92, 88, 86], 64)),
    mudbrick: std(stoneTex([196, 156, 108], 32)), brick: std(stoneTex([150, 66, 46], 21)), plaster: std(pbr(256, 256, (x, m, w, h) => { x.fillStyle = G(m, "rgb(232,225,209)", 160, 235); x.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) { const X = rnd() * w, Y = rnd() * h, r = 14 + rnd() * 40, a = rnd() * .07; for (const [q, t] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) { const g = x.createRadialGradient(X + q, Y + t, 0, X + q, Y + t, r); g.addColorStop(0, m === "c" ? `rgba(128,104,72,${a})` : m === "h" ? `rgba(0,0,0,${a * 2})` : "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(X + q - r, Y + t - r, 2 * r, 2 * r); } } }, 2)), rose: std(stoneTex([206, 142, 108], 256, 256, .08)),
    wood: std(planks([132, 88, 52])), darkwood: std(planks([82, 54, 36])), pier: std(planks([150, 116, 80])), roof: std(tiles([178, 84, 52])), slate: std(tiles([86, 92, 104])),
    tower: [glassTower(208), glassTower(28), glassTower(190)].map(t => Object.assign(std(t), { userData: { win: 4 } })),
    door: flat("#4a2d18", .6), iron: flat("#26282b", .4, .7), gold: flat("#dcae45", .24, 1), silver: flat("#aeb6bd", .3, .95), white: flat("#efece4", .6), dark: flat("#121417", .5, .3), cloth: flat("#efe5cf", .95, 0, { side: THREE.DoubleSide }), rock: flat("#a48c6c", .95), crate: flat("#8a6238", .9), rope: flat("#c8b48a", 1),
    pane: flat("#33404e", .1, .5, { emissive: "#ffb050", emissiveIntensity: .14 }),
    lamp: flat("#fff3d6", .5, 0, { emissive: "#ffc570", emissiveIntensity: 2.2 }), fire: new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff8a22").multiplyScalar(2.6), toneMapped: false }),
    vision: new THREE.MeshBasicMaterial({ color: "#ffcf78", transparent: true, opacity: .15, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }),
    trunk: flat("#6a543f", 1), leafVine: flat("#4c7a30", .9), grape: flat("#4b2358", .4),
    noise: gt.map, noiseN: gt.normal,
    color(c, r = .55, me = .15) { const k = c + r + me; return cache[k] || (cache[k] = flat(c, r, me)); },
    glow(c, i = 1.8) { const k = "g" + c + i; return cache[k] || (cache[k] = flat(c, .5, 0, { emissive: c, emissiveIntensity: i })); },
    fabric(c) { const k = "f" + c; return cache[k] || (cache[k] = flat(c, .9, 0, { side: THREE.DoubleSide })); },
  };
  return lib;
}
// רעש עדין לקרקע (צבע + בליטות), חוזר בלי תפר
function noiseTex() {
  const s = 256, [c, x] = canvas(s, s), im = x.createImageData(s, s), [hc, hx] = canvas(s, s), hm = hx.createImageData(s, s);
  for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
    const k = (j * s + i) * 4, a = fbm(i / 16, j / 16, 4, 16), b = fbm(i / 64 + 40, j / 64, 2, 4), g = Math.random();
    im.data[k] = a * 255; im.data[k + 1] = (a * .72 + g * .28) * 255; im.data[k + 2] = b * 330; im.data[k + 3] = 255;
    hm.data[k] = hm.data[k + 1] = hm.data[k + 2] = (a * .8 + g * .2) * 255; hm.data[k + 3] = 255;
  }
  x.putImageData(im, 0, 0); hx.putImageData(hm, 0, 0);
  return { map: tex(c, false), normal: tex(toNormal(hc, 3), false) };
}

// ---------- גאומטריה ----------
export const box = (w, h, d, sx = 0, sy = sx) => {
  const g = new THREE.BoxGeometry(w, h, d); if (!sx) return g;
  // UV במטרים, כדי שהאבנים והחלונות יהיו באותו גודל בכל בניין. הגג מקבל נקודה אחת בצבע האבן
  const uv = g.attributes.uv, D = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]], whole = sx > 2.5;
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k, [a, b] = D[f]; if (whole && (f === 2 || f === 3)) { uv.setXY(i, .04, .04); continue; } const ra = whole ? Math.max(1, Math.round(a / sx)) : a / sx, rb = whole ? Math.max(1, Math.round(b / sy)) : b / sy; uv.setXY(i, uv.getX(i) * ra, uv.getY(i) * rb); }
  return g;
};
const cyl = (a, b, h, n = 18, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open);
const dome = (r, n = 26, squash = 1) => new THREE.SphereGeometry(r, n, 12, 0, PI * 2, 0, PI / 2).scale(1, squash, 1);
const scaleUV = (g, u, v) => { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * u, a.getY(i) * v); return g; };
// גג משופע בשני צדדים, הרכס לאורך x
function gable(w, h, d, over = .4) {
  const W = w / 2 + over, D = d / 2 + over, L = Math.hypot(D, h), y0 = -h * over / (d / 2);
  const g = new THREE.BufferGeometry(); const v = [], u = [];
  for (const s of [1, -1]) { const q = [[-W * s, y0, D * s], [W * s, y0, D * s], [W * s, h, 0], [-W * s, h, 0]], t = [[0, 0], [w / 2, 0], [w / 2, L / 2], [0, L / 2]]; for (const i of [0, 1, 2, 0, 2, 3]) { v.push(...q[i]); u.push(...t[i]); } }
  for (const s of [1, -1]) { const X = w / 2 * s; v.push(X, 0, d / 2 * s, X, 0, -d / 2 * s, X, h, 0); u.push(0, 0, d / 4, 0, d / 8, h / 4); }
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(u, 2)); g.computeVertexNormals(); return g;
}
function archPlane(w, h, n = 14) { const s = new THREE.Shape(), r = w / 2; s.moveTo(-r, 0); s.lineTo(-r, h - r); s.absarc(0, h - r, r, PI, 0, true); s.lineTo(r, 0); return new THREE.ShapeGeometry(s, n); }
// קיר עם פתח קשתי (שער)
function archWall(w, h, d, aw, ah) {
  const s = new THREE.Shape(), r = aw / 2; s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h); s.lineTo(w / 2, h); s.lineTo(w / 2, 0); s.lineTo(r, 0); s.lineTo(r, ah - r); s.absarc(0, ah - r, r, 0, PI, false); s.lineTo(-r, 0); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -d / 2); return scaleUV(g, .25, .25);
}

export class Builder {
  constructor(quality) { this.M = materials(quality); this.q = quality; this.b = new Map(); this.solids = []; this.lights = []; this.o = { x: 0, y: 0, z: 0, r: 0 }; this.fx = []; }
  // כל המבנים שנבנים בתוך f יוצבו סביב הנקודה הזאת
  at(x, y, z, r, f) { const o = this.o, c = Math.cos(o.r), s = Math.sin(o.r); this.o = { x: o.x + x * c + z * s, y: o.y + y, z: o.z - x * s + z * c, r: o.r + r }; const v = f(this); this.o = o; return v; }
  world(x, z) { const o = this.o, c = Math.cos(o.r), s = Math.sin(o.r); return [o.x + x * c + z * s, o.z - x * s + z * c]; }
  put(mat, geo, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo; if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry); g.translate(x, y, z); if (this.o.r) g.rotateY(this.o.r); g.translate(this.o.x, this.o.y, this.o.z);
    for (const k of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(k)) g.deleteAttribute(k);
    { const p = g.attributes.position, a = new Float32Array(p.count); for (let i = 0; i < p.count; i++) a[i] = p.getY(i) - this.o.y; g.setAttribute("aG", new THREE.BufferAttribute(a, 1)); } // גובה מעל הקרקע, ללכלוך בתחתית הקירות
    if (mat === this.M.lamp) { g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()); if (c.y - this.o.y > .8) this.lights.push([c.x, c.y, c.z]); } // לתאורת הלילה (night.js)
    const l = this.b.get(mat); if (l) l.push(g); else this.b.set(mat, [g]);
  }
  // מכשול: מלבן (w,d) או עיגול (r). h = גובה, כדי שהמצלמה תדע מה מסתיר
  solid(x, z, w, d, h = 6) { const [X, Z] = this.world(x, z), t = Math.abs(Math.sin(this.o.r)) > .7; this.solids.push({ x0: X - (t ? d : w) / 2, x1: X + (t ? d : w) / 2, z0: Z - (t ? w : d) / 2, z1: Z + (t ? w : d) / 2, h: this.o.y + h }); }
  round(x, z, r, h = 3) { const [X, Z] = this.world(x, z); this.solids.push({ x: X, z: Z, r, h: this.o.y + h }); }
  flush(S) {
    for (const [mat, l] of this.b) {
      // מחלקים לאריחים של 70 מטר, כדי שמה שמאחורי המצלמה לא יצויר
      const cells = new Map(); for (const g of l) { g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()), k = Math.floor(c.x / 70) + "," + Math.floor(c.z / 70); (cells.get(k) || cells.set(k, []).get(k)).push(g); }
      for (const q of cells.values()) { const g = mergeGeometries(q, false); q.forEach(e => e.dispose()); const m = new THREE.Mesh(g, mat); m.castShadow = mat !== this.M.fire && mat !== this.M.vision; m.receiveShadow = true; m.matrixAutoUpdate = false; S.add(m); }
    }
    this.b.clear();
  }

  // ---------- חלקים ----------
  door(w = 2, h = 3.2, z = 0, x = 0, y = 0) { const M = this.M; this.put(M.white, archPlane(w + .7, h + .4), x, y, z + .02); this.put(M.door, archPlane(w, h), x, y, z + .05); this.put(M.gold, new THREE.SphereGeometry(.07, 8, 6), x + w * .3, y + h * .42, z + .1); }
  lampPost(x, z) { const M = this.M; this.put(M.iron, cyl(.06, .1, 3.4, 8), x, 1.7, z); this.put(M.lamp, new THREE.SphereGeometry(.2, 12, 8), x, 3.55, z); this.put(M.iron, cyl(.02, .24, .16, 10), x, 3.8, z); this.round(x, z, .2, 3); }
  crenel(w, y, z, x = 0, along = true, mat = this.M.stone) { const n = Math.max(2, Math.round(w / 1.5)); for (let i = 0; i < n; i++) { const t = -w / 2 + (i + .5) * w / n; this.put(mat, box(along ? .8 : .7, .85, along ? .7 : .8, 4), x + (along ? t : 0), y + .42, z + (along ? 0 : t)); } }
  house(x, z, w, d, h, kind = 0, ry = 0, doorColor = "#4a2d18") {
    this.at(x, 0, z, ry, () => { const M = this.M;
      this.put(M.facade[kind % 3], box(w, h, d, 3.2, 3.3), 0, h / 2 - .4, 0); this.solid(0, 0, w, d, h);
      this.put(M.white, archPlane(1.5, 2.5), 0, 0, d / 2 + .03); this.put(M.color(doorColor, .6, 0), archPlane(1.15, 2.25), 0, 0, d / 2 + .05);
      if (kind === 1) { this.put(M.white, box(w + .3, .35, d + .3), 0, h - .3, 0); this.put(M.plaster, dome(Math.min(w, d) * .34, 18, .8), 0, h - .2, 0); }
      else if (kind === 2) this.put(M.roof, gable(w, 1.7, d), 0, h - .4, 0);
      else { this.put(M.white, box(w + .25, .3, d + .25), 0, h - .3, 0); this.put(M.stone, box(w, .5, .22, 4), 0, h, d / 2 - .1); this.put(M.silver, cyl(.34, .34, 1.3, 10), w * .22, h + .75, -d * .2, 0, 0, PI / 2); this.put(M.dark, box(1.1, .06, 1.7), w * .22 - 1, h + .5, -d * .1, 0, .6); }
    });
  }
  // שביל של בתים סביב כיכר, בלי לחסום את הכניסה מדרום
  cluster(n = 5, door) { const spots = [[-8.6, -3], [8.6, -4], [-5.5, -10.5], [5.6, -11], [-12.5, 5], [12.6, 4], [0, -14]]; for (let i = 0; i < n; i++) { const [x, z] = spots[i], w = 4.6 + rnd() * 2.2, d = 4.4 + rnd() * 1.6; this.house(x, z, w, d, 3.4 + Math.floor(rnd() * 3) * 1.6, i % 3, 0, door); } }
}

// ---------- מבנים ----------
export const KINDS = {
  none: () => ({ top: 6 }),
  // היכל: בניין אבן עם שער, עמודים וכיפה בצבע של המקום
  hall(B, c) {
    const M = B.M, s = B.wall || M.stone, C = M.color(c, .38, .45);
    B.put(M.white, box(17, .5, 13), 0, .25, 0); B.put(M.white, box(7, .25, 2), 0, .12, 7);
    B.put(s, box(13, 7, 9.5, 4), 0, 3.9, -.4); B.solid(0, -.2, 17, 12.4, 12);
    for (const q of [-1, 1]) { B.put(M.facade[1], box(3.2, 4.9, 8, 3.2, 3.3), q * 7.4, 2.9, -.6); B.put(M.white, box(3.6, .35, 8.4), q * 7.4, 5.5, -.6); B.put(C, dome(1.35, 18), q * 7.4, 5.65, -.6); B.put(M.gold, cyl(.04, .04, .8, 6), q * 7.4, 7.3, -.6); }
    B.put(s, archWall(6.4, 7.8, 1.2, 3, 5), 0, .5, 4.7); B.put(M.lamp, archPlane(2.7, 4.7), 0, .5, 4.4); B.put(M.door, archPlane(2.1, 3.7), 0, .5, 4.45);
    for (const q of [-1, 1]) { B.put(M.white, cyl(.34, .4, 5.4, 16), q * 2.35, 3.2, 5.7); B.put(M.gold, cyl(.5, .36, .5, 16), q * 2.35, 6.05, 5.7); B.put(M.fabric(c), box(1.15, 3.6, .05), q * 4.7, 4.6, 4.42); B.put(M.gold, box(1.4, .1, .14), q * 4.7, 6.45, 4.45); }
    B.put(M.white, box(7, .5, 2.3), 0, 6.55, 5.3); B.put(M.white, box(13.6, .5, 10.1), 0, 7.6, -.4); B.crenel(13, 7.8, 4.1);
    B.put(s, cyl(3.7, 3.9, 1.7, 26), 0, 8.6, -.6); for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; B.put(M.lamp, box(.5, .9, .1), Math.sin(a) * 3.84, 8.65, Math.cos(a) * 3.84 - .6, a); }
    B.put(C, dome(3.6, 32, 1.06), 0, 9.4, -.6); B.put(M.gold, cyl(.07, .1, 1.7, 8), 0, 13.9, -.6); B.put(M.gold, new THREE.SphereGeometry(.24, 12, 8), 0, 14.1, -.6);
    B.lampPost(-4.5, 9.5); B.lampPost(4.5, 9.5); return { top: 15.5 };
  },
  // ישיבה: בניין ארוך עם אכסדרת קשתות וגג רעפים
  yeshiva(B, c) {
    const M = B.M; B.put(M.white, box(17, .4, 12), 0, .2, 0); B.put(M.facade[1], box(16, 7, 8, 3.2, 3.3), 0, 3.9, -1.4); B.solid(0, -.4, 16.4, 10.6, 10);
    for (let i = 0; i < 5; i++) B.put(M.stone, archWall(3.2, 4, .6, 2.1, 3.2), -6.4 + i * 3.2, .4, 4.4);
    B.put(M.white, box(16.4, .35, 2.6), 0, 4.55, 3.6); B.door(2, 3, 2.62, 0, .4); B.put(M.roof, gable(16, 3, 8), 0, 7.4, -1.4); B.put(M.fabric(c), box(9, 1.1, .06), 0, 5.6, 2.68);
    for (const q of [-1, 1]) B.lampPost(q * 5, 9); return { top: 12 };
  },
  tzfat(B, c) { B.cluster(7, "#2f6fb5"); KINDS.shul(B, c); return { top: 11 }; },
  shul(B, c) { const M = B.M; B.put(M.plaster, box(8, 5.2, 7.5, 4), 0, 2.6, 0); B.solid(0, 0, 8, 7.5, 8); B.put(M.white, box(8.4, .3, 7.9), 0, 5.3, 0); B.put(M.color(c, .4, .3), dome(2.7, 26), 0, 5.4, 0); B.put(M.gold, cyl(.05, .05, 1.2, 6), 0, 8.6, 0); B.door(1.7, 2.8, 3.76); for (const q of [-1, 1]) { B.put(M.color(c, .5, 0), archPlane(1.3, 2.3), q * 2.6, 1.6, 3.77); B.put(M.pane, archPlane(1, 2), q * 2.6, 1.7, 3.79); } return { top: 10 }; },
  cluster(B, c) { B.cluster(6); KINDS.shul(B, c); return { top: 11 }; },
  // ציון (קבר צדיק): בניין לבן נמוך עם כיפה גדולה
  tomb(B, c) { const M = B.M; B.put(M.stone, box(13, .5, 11), 0, .25, 0); B.put(M.plaster, box(10, 4.4, 8, 4), 0, 2.6, 0); B.solid(0, 0, 13, 11, 8); B.put(M.white, box(10.5, .35, 8.5), 0, 4.9, 0); B.put(M.plaster, dome(3.1, 28), 0, 5, 0); B.put(M.color(c, .4, .3), new THREE.TorusGeometry(3.12, .12, 8, 36), 0, 5.15, 0, 0, PI / 2); B.put(M.gold, new THREE.SphereGeometry(.22, 10, 8), 0, 8.2, 0); B.door(1.9, 3, 4.02, 0, .4); for (const q of [-1, 1]) B.put(M.pane, archPlane(1, 1.9), q * 3.2, 1.6, 4.03); return { top: 10 }; },
  // המשכן: יריעות על קרשי זהב וחצר של קלעים
  mishkan(B, c) {
    const M = B.M; for (let i = 0; i < 9; i++) for (const q of [-1, 1]) { const x = -10 + i * 2.5; if (q > 0 && Math.abs(x) < 3.6) continue; B.put(M.silver, cyl(.09, .11, 2.5, 8), x, 1.25, q * 8); if (i < 8 && !(q > 0 && Math.abs(x + 1.25) < 4.6)) B.put(M.cloth, new THREE.PlaneGeometry(2.5, 2), x + 1.25, 1.25, q * 8); }
    for (const q of [-1, 1]) for (let i = 0; i < 6; i++) { B.put(M.cloth, new THREE.PlaneGeometry(2.66, 2), q * 10, 1.25, -6.7 + i * 2.66, PI / 2); }
    B.solid(0, -8, 20.5, .5, 2.4); B.solid(-10, 0, .5, 16, 2.4); B.solid(10, 0, .5, 16, 2.4); B.solid(-6.8, 8, 6.4, .5, 2.4); B.solid(6.8, 8, 6.4, .5, 2.4);
    B.put(M.gold, box(5, 4.6, 9), 0, 2.3, -2.6); B.solid(0, -2.6, 5.6, 9.4, 6); B.put(M.color("#7a2230", .95, 0), box(5.5, .35, 9.5), 0, 4.75, -2.6); for (const q of [-1, 1]) B.put(M.color("#7a2230", .95, 0), box(.14, 3.4, 9.5), q * 2.72, 3.1, -2.6); B.put(M.color("#5a3f2b", .98, 0), gable(5.8, 1.3, 9.8, .1), 0, 4.9, -2.6);
    B.put(M.fabric("#5b3fa8"), new THREE.PlaneGeometry(4.6, 4.3), 0, 2.2, 1.93); for (const q of [-1.6, 0, 1.6]) B.put(M.gold, cyl(.13, .15, 4.5, 10), q, 2.25, 2.1);
    B.put(M.color("#b87333", .35, .9), box(1.6, 1.1, 1.6), -4.8, .55, 4.4); B.solid(-4.8, 4.4, 1.7, 1.7, 1.3); B.put(M.fire, new THREE.ConeGeometry(.4, .9, 7), -4.8, 1.5, 4.4); return { top: 8 };
  },
  // זירת דו-קרב: עיגול של קשתות ודגלים
  arena(B, c) { const M = B.M, s = B.wall || M.stone; for (let i = 0; i < 16; i++) { const a = (i + .5) / 16 * PI * 2; if (Math.cos(a) > .88) continue; const x = Math.sin(a) * 9, z = Math.cos(a) * 9; B.put(s, archWall(3.62, 5, .9, 2, 3.4), x, 0, z, a); B.round(x, z, 1.75, 5); if (i % 2) { B.put(M.iron, cyl(.05, .05, 3, 6), x, 6.4, z); B.put(M.fabric(i % 4 === 1 ? c : "#e8c25a"), box(.05, 1, 1.6), x, 7.2, z + .8); } } B.put(s, cyl(9.6, 9.6, .5, 40, true), 0, 5.2, 0); B.put(M.color("#cdb081", 1, 0), new THREE.CircleGeometry(8.6, 40), 0, .05, 0, 0, -PI / 2); for (const q of [-1, 1]) { B.put(M.stone, box(1.3, 6.2, 1.3, 4), q * 3.3, 3.1, 8.6); B.put(M.fire, new THREE.ConeGeometry(.45, 1.1, 8), q * 3.3, 6.8, 8.6); } return { top: 9.5 }; },
  // נמל: רציף עץ, ספינת מפרש, ארגזים ומגדלור
  port(B, c) { const M = B.M; B.house(-5, -2, 6, 5, 4.2, 2, 0, c); B.put(M.white, cyl(1.2, 1.7, 8, 20), 5.5, 4, -3); for (const y of [2, 5.4]) B.put(M.color("#b3262a", .6, 0), cyl(1.3 + (8 - y) * .05, 1.36 + (8 - y) * .05, 1.2, 20), 5.5, y, -3); B.put(M.lamp, cyl(.8, .8, 1.1, 14), 5.5, 8.6, -3); B.put(M.iron, new THREE.ConeGeometry(1.3, 1, 16), 5.5, 9.6, -3); B.round(5.5, -3, 1.8, 9); for (const [x, y, z] of [[-1, .5, 1.6], [-.2, .5, 2.6], [-.6, 1.4, 2], [8.4, .5, 2]]) B.put(M.crate, box(.95, .95, .95), x, y, z, .3); B.solid(-.6, 2.1, 2, 2, 1.8); for (const q of [-1, 1]) B.lampPost(q * 4, 8); return { top: 11 }; },
  // שוק: דוכנים עם סוככים צבעוניים
  market(B, c) { const M = B.M, col = [c, "#e2a62e", "#2f7a5a", "#b3392f", "#2f5f9a"]; let n = 0; for (const x of [-7.5, 7.5]) for (const z of [-9, -3.5, 2]) { const k = col[n++ % 5]; B.put(M.wood, box(3, 1, 4, 2), x, .5, z); B.solid(x, z, 3.2, 4.2, 3); for (const a of [-1.4, 1.4]) for (const b of [-1.9, 1.9]) B.put(M.darkwood, cyl(.05, .05, 3, 6), x + a, 1.5, z + b); for (let i = 0; i < 6; i++) B.put(i % 2 ? M.cloth : M.fabric(k), box(3.9, .06, .74), x, 3 , z - 1.85 + i * .74, 0, 0, x < 0 ? -.18 : .18); for (let i = 0; i < 26; i++) B.put(M.color(["#d8432b", "#e9a020", "#6fa03a", "#7a2f6b", "#f0d048"][Math.floor(i / 26 * 5)], .6, 0), new THREE.SphereGeometry(.16, 7, 5), x - 1.2 + (i % 5) * .6, 1.12 + rnd() * .1, z - 1.7 + Math.floor(i / 5) * .62); } B.house(0, -14, 14, 5, 6, 0); B.put(M.stone, archWall(13, 6.4, 1, 6, 5), 0, 0, -9.6); B.solid(-5, -9.6, 3, 1, 6); B.solid(5, -9.6, 3, 1, 6); return { top: 8.5 }; },
  mailbox(B, c) { const M = B.M, C = M.color("#c3272b", .32, .3); B.put(M.stone, cyl(2.6, 2.8, .5, 26), 0, .25, 0); B.put(C, cyl(1.25, 1.25, 4, 30), 0, 2.5, 0); B.put(C, dome(1.35, 26, .6), 0, 4.5, 0); B.put(M.dark, box(1.4, .16, .2), 0, 3.6, 1.2); B.put(M.gold, new THREE.TorusGeometry(1.27, .06, 8, 36), 0, 4.45, 0, 0, PI / 2); B.put(M.white, box(1.1, .8, .06), 0, 2.6, 1.26); B.round(0, 0, 2.7, 5); for (const q of [-1, 1]) { B.put(M.wood, box(2.4, .12, .7, 2), q * 5, .6, 1); B.put(M.wood, box(2.4, .6, .08, 2), q * 5, 1.1, .65); B.solid(q * 5, 1, 2.4, .8, 1); B.lampPost(q * 3.4, 2.6); } return { top: 7 }; },
  well(B, c) { const M = B.M, s = B.wall || M.stone; B.put(s, scaleUV(cyl(2.3, 2.45, 1.3, 30, true), 4, .4), 0, .65, 0); B.put(M.white, new THREE.TorusGeometry(2.25, .26, 10, 36), 0, 1.3, 0, 0, PI / 2); B.put(M.color("#1f7fae", .08, .2), new THREE.CircleGeometry(2.1, 30), 0, .95, 0, 0, -PI / 2); B.round(0, 0, 2.7, 2); for (const q of [-1, 1]) B.put(M.darkwood, cyl(.13, .16, 4, 8), q * 2.3, 2, 0); B.put(M.darkwood, cyl(.11, .11, 5, 8), 0, 3.6, 0, 0, 0, PI / 2); B.put(M.rope, cyl(.03, .03, 2, 5), .2, 2.6, 0); B.put(M.wood, cyl(.32, .26, .55, 12), .2, 1.6, 0); B.put(M.roof, gable(5.4, 1.1, 3), 0, 3.9, 0); return { top: 7 }; },
  beersheva(B, c) { B.at(0, 0, 2, 0, () => KINDS.well(B, c)); B.cluster(4); return { top: 8 }; },
  // הר סיני: אוהלים בתחתית, ההר עצמו הוא חלק מהקרקע (maps.js)
  tents(B, c) { const M = B.M; for (const [x, z, s, r] of [[-8, 1, 1, .3], [8, 0, 1.1, -.3], [-4.5, -5, .9, .1], [5, -6, 1, 0], [0, -1, 1.35, 0]]) B.at(x, 0, z, 0, () => { B.put(M.fabric(x ? "#b79a6b" : "#e6d6b0"), new THREE.ConeGeometry(3 * s, 3 * s, 4, 1, true).rotateY(PI / 4 + r), 0, 1.5 * s, 0); B.put(M.dark, archPlane(1 * s, 1.6 * s).rotateX(-.62), 0, .02, 1.95 * s); B.put(M.darkwood, cyl(.05, .05, .9, 6), 0, 3.2 * s, 0); B.round(0, 0, 2 * s, 3); }); B.put(M.fire, new THREE.ConeGeometry(.4, 1, 8), 3, .5, 5); return { top: 6 }; },
  // בבל: בניין לבני בוץ מדורג עם פס כחול
  babylon(B, c) { const M = B.M, s = M.mudbrick, bl = M.glaze; B.put(s, box(17, 3.6, 13, 4), 0, 1.8, -.4); B.solid(0, -.4, 17, 13, 9); B.put(s, box(12.5, 3.2, 9.5, 4), 0, 5.2, -1); B.put(s, box(8, 2.8, 6, 4), 0, 8.2, -1.6); B.put(bl, box(17.2, .5, 13.2), 0, 3.3, -.4); B.put(bl, box(12.7, .45, 9.7), 0, 6.5, -1); B.crenel(16.6, 3.6, 5.8, 0, true, s); B.crenel(12.2, 6.8, 3.5, 0, true, s); B.crenel(7.8, 9.6, 1.2, 0, true, s); for (const q of [-1, 1]) { B.put(bl, box(3, 6.4, 2.2), q * 3.4, 3.2, 6.2); B.crenel(3, 6.4, 6.9, q * 3.4, true, bl); B.solid(q * 3.4, 6.2, 3, 2.2, 7); B.put(M.gold, cyl(.55, .55, .08, 20), q * 3.4, 4.6, 7.33, 0, PI / 2); } B.put(M.lamp, archPlane(3, 4.6), 0, 0, 6.12); B.put(M.door, archPlane(2.4, 3.8), 0, 0, 6.15); return { top: 12.5 }; },
  // בית כנסת מעץ, כמו בעיירות של אירופה
  woodshul(B, c) { const M = B.M; B.put(M.stone, box(12.4, .6, 10.4, 4), 0, .3, 0); B.put(M.wood, box(12, 5, 10, 2.4), 0, 3, 0); B.solid(0, 0, 12.4, 10.4, 10); B.put(M.slate, gable(12, 2.6, 10, .9), 0, 5.4, 0); B.put(M.darkwood, box(7.4, 2, 5.8, 2.4), 0, 7.6, 0); B.put(M.slate, gable(7.4, 2.8, 5.8, .7), 0, 8.5, 0); B.door(1.9, 3, 5.02, 0, .6); for (const q of [-1, 1]) { B.put(M.white, archPlane(1.8, 2.8), q * 3.6, 1.7, 5.02); B.put(M.pane, archPlane(1.4, 2.4), q * 3.6, 1.85, 5.05); B.put(M.darkwood, cyl(.15, .17, 3.6, 8), q * 1.7, 2.3, 6.6); } B.put(M.slate, gable(4.4, 1.2, 2.6, .3), 0, 4.1, 5.9); B.put(M.color(c, .5, .1), box(4.2, .5, .1), 0, 4, 6.7); return { top: 13 }; },
  castle(B, c) { const M = B.M; B.put(M.brick, box(12, 7, 9, 3), 0, 3.5, -1); B.solid(0, -.6, 15.5, 11.5, 12); B.crenel(12, 7, 3.2, 0, true, M.brick); for (const q of [-1, 1]) { B.put(M.brick, scaleUV(cyl(2, 2.2, 10.5, 22), 4, 3), q * 6, 5.2, 2.6); B.put(M.color(c, .5, .2), new THREE.ConeGeometry(2.6, 4.2, 22), q * 6, 12.5, 2.6); for (const y of [4, 7.4]) B.put(M.pane, archPlane(.6, 1.3), q * 6, y, 4.72); } B.door(2.6, 4.2, 3.52); return { top: 16 }; },
  riad(B, c) { const M = B.M; B.put(M.rose, box(15, 6, 11, 4), 0, 3, -.5); B.solid(0, -.5, 15, 11, 9); B.crenel(15, 6, 4.7, 0, true, M.rose); B.put(M.rose, box(3.2, 12, 3.2, 4), 5.4, 6, -3.6); B.crenel(3.2, 12, -2.2, 5.4, true, M.rose); for (const x of [-4.8, 0, 4.8]) { B.put(M.color("#1d7a70", .3, .1), archPlane(3, 4.6), x, 0, 5.03); B.put(x ? M.pane : M.door, archPlane(2.4, 4), x, 0, 5.06); } return { top: 14 }; },
  // מצרים: בתי לבנים, ומאחור פירמידות
  egypt(B, c) { const M = B.M; for (const [x, z, s] of [[-9, -14, 9], [6, -17, 12]]) { B.put(M.mudbrick, scaleUV(new THREE.ConeGeometry(s, s * 1.05, 4, 1).rotateY(PI / 4), 8, 4), x, s * .52, z); B.solid(x, z, s * 1.3, s * 1.3, s); } KINDS.yeshiva(B, c); return { top: 12 }; },
  // עיר מודרנית: מגדלי זכוכית ומולם היכל
  city(B, c) { const M = B.M; for (const [x, z, w, h, k] of [[-9, -10, 7, 24, 0], [0, -14, 8, 34, 2], [9.5, -11, 7, 27, 1], [-13.5, -2, 5, 15, 1], [13.8, -2, 5, 18, 0]]) { B.put(M.tower[k], box(w, h, w, 6), x, h / 2, z); B.solid(x, z, w, w, h); B.put(M.iron, box(w * .5, 1.4, w * .5), x, h + .7, z); } B.at(0, 0, 0, 0, () => KINDS.shul(B, c)); return { top: 12 }; },
  seven70(B, c) { const M = B.M; B.put(M.brick, box(15, 9, 9, 3), 0, 4.5, -.5); B.solid(0, -.5, 15, 9.6, 12); for (const x of [-4.8, 0, 4.8]) { B.at(x, 9, -.5, PI / 2, () => B.put(M.slate, gable(9, 3.6, 4.6, .25), 0, 0, 0)); B.at(x, 9, 4.02, 0, () => { const s = new THREE.Shape(); s.moveTo(-2.3, 0); s.lineTo(2.3, 0); s.lineTo(0, 3.5); B.put(M.brick, scaleUV(new THREE.ShapeGeometry(s), .33, .33)); }); for (const y of [4.7, 7.2]) { B.put(M.white, box(2.6, 1.9, .1), x, y, 4.02); for (const q of [-.6, .6]) B.put(M.pane, box(1, 1.5, .1), x + q, y, 4.06); } } B.put(M.white, box(4, 4, .5, 4), 0, 2, 4.2); B.put(M.door, archPlane(2.2, 3.2), 0, 0, 4.47); for (const x of [-4.8, 4.8]) { B.put(M.white, box(2.8, 2.2, .1), x, 2, 4.02); B.put(M.pane, box(2.4, 1.8, .1), x, 2, 4.06); } return { top: 14.5 }; },
  america(B, c) { const M = B.M; for (const [x, z, w, h, k] of [[-13, -8, 7, 30, 0], [13, -9, 7, 38, 2], [0, -15, 9, 46, 1]]) { B.put(M.tower[k], box(w, h, w, 6), x, h / 2, z); B.solid(x, z, w, w, h); } return KINDS.seven70(B, c); },
  // היכל עלמא: כדור הארץ זוהר
  globe(B, c) { const M = B.M; B.put(M.white, cyl(5, 5.6, .8, 36), 0, .4, 0); B.put(M.stone, scaleUV(cyl(2, 2.8, 2, 28), 4, .5), 0, 1.6, 0); B.round(0, 0, 5.5, 10); B.put(M.glow("#2a6fd0", .35), new THREE.SphereGeometry(3.5, 36, 24), 0, 6, 0); for (let i = 0; i < 4; i++) B.put(M.gold, new THREE.TorusGeometry(3.62, .05, 6, 60), 0, 6, 0, i * PI / 4); for (const y of [-1.8, 0, 1.8]) B.put(M.gold, new THREE.TorusGeometry(Math.sqrt(3.62 ** 2 - y * y), .05, 6, 60), 0, 6 + y, 0, 0, PI / 2); return { top: 11.5 }; },
  // היכל הנשמות: אפיריון פתוח עם נר גדול
  souls(B, c) { const M = B.M; B.put(M.white, cyl(5.6, 6, .5, 36), 0, .25, 0); B.put(M.white, cyl(4.9, 5.2, .3, 36), 0, .6, 0); for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * PI * 2; B.put(M.white, cyl(.28, .33, 5, 14), Math.sin(a) * 4.3, 3.2, Math.cos(a) * 4.3); B.put(M.gold, cyl(.42, .3, .4, 14), Math.sin(a) * 4.3, 5.8, Math.cos(a) * 4.3); } B.put(M.white, cyl(4.9, 4.9, .6, 36), 0, 6.3, 0); B.put(M.gold, dome(4.6, 36, .85), 0, 6.6, 0); B.put(M.white, cyl(.6, .8, 1.6, 18), 0, 1.5, 0); B.put(M.glow("#ffd98a", 2.4), new THREE.SphereGeometry(.42, 14, 10).scale(1, 1.6, 1), 0, 3, 0); B.round(0, 0, 5.6, 9); return { top: 13 }; },
  // היכל הפרשה: ספר תורה פתוח על הגג
  parasha(B, c) { const M = B.M, r = KINDS.yeshiva(B, c); B.at(0, 8.4, 1.6, 0, () => { B.put(M.cloth, new THREE.PlaneGeometry(4.6, 3.2), 0, 2, 0); for (const q of [-1, 1]) { B.put(M.cloth, cyl(.5, .5, 3.2, 18), q * 2.5, 2, 0); B.put(M.darkwood, cyl(.13, .13, 5, 10), q * 2.5, 2, 0); for (const y of [.25, 3.75]) B.put(M.wood, cyl(.68, .68, .14, 20), q * 2.5, y, 0); } for (let i = 0; i < 9; i++) for (const q of [-1, 1]) B.put(M.dark, box(1.7, .07, .02), q * 1, .8 + i * .3, .02); }); return { top: 14.5 }; },
  // ירושלים: שער בחומה, ומאחוריו בתי העיר
  jerusalem(B, c) { const M = B.M; B.put(M.herod, archWall(9, 9, 3, 3.6, 5.6), 0, 0, 3); B.crenel(9, 9, 4.2); B.solid(-3.2, 3, 2.6, 3, 9); B.solid(3.2, 3, 2.6, 3, 9); for (const q of [-1, 1]) { B.put(M.herod, box(4.4, 11, 4.4, 4), q * 6.4, 5.5, 3); B.crenel(4.4, 11, 5, q * 6.4); B.solid(q * 6.4, 3, 4.4, 4.4, 11); B.put(M.herod, box(9, 6.6, 1.8, 4), q * 13, 3.3, 2.6); B.crenel(9, 6.6, 3.2, q * 13); B.solid(q * 13, 2.6, 9, 1.8, 7); B.put(M.fabric("#2350a8"), box(1.5, 4, .06), q * 6.4, 7, 5.24); } B.put(M.lamp, archPlane(3.6, 5.5), 0, 0, 1.45); B.solid(0, 1.2, 4, .6, 6); for (const [x, z, h, k] of [[-10, -4, 6, 1], [-3.6, -6, 8, 0], [3.4, -5, 6.5, 2], [10, -5, 7.5, 1], [-7, -11, 9, 2], [0, -12, 10, 1], [7.5, -11.5, 8.6, 0]]) B.house(x, z, 5.8, 5.4, h, k); return { top: 14 }; },
  // מערת המכפלה: חומה הרודיאנית גבוהה עם פילסטרים
  machpela(B, c) { const M = B.M; B.put(M.herod, box(24, 9.5, 14, 4), 0, 4.75, -2); B.solid(0, -2, 24.6, 14.6, 12); for (let i = 0; i < 13; i++) if (Math.abs(i - 6) > 1) B.put(M.herod, box(.9, 6.2, .5, 4), -11.4 + i * 1.9, 6.2, 5.2); B.crenel(24, 9.5, 4.7); for (const q of [-1, 1]) { B.put(M.herod, box(3, 13, 3, 4), q * 10.4, 6.5, -7); B.crenel(3, 13, -5.7, q * 10.4); } B.put(M.white, box(5, 1, 1.4), 0, .3, 5.9); B.door(2.4, 3.8, 5.03, 0, .6); return { top: 15 }; },
  gate(B, c) { const M = B.M; B.put(M.stone, archWall(8, 6.6, 1.6, 3.8, 5), 0, 0, 0); B.crenel(8, 6.6, 0); B.solid(-3, 0, 2, 1.6, 7); B.solid(3, 0, 2, 1.6, 7); B.put(M.glow("#5fd08a", 1.3), archPlane(3.7, 4.9), 0, .02, -.1); B.solid(0, -.4, 4, .5, 5); B.lampPost(-5, 1.5); B.lampPost(5, 1.5); return { top: 9 }; },
  library(B, c) { const M = B.M; KINDS.yeshiva(B, c); for (const q of [-1, 1]) for (let i = 0; i < 6; i++) B.put(M.color(["#7a2230", "#1f4a7a", "#2f6a4a", "#8a6a20", "#4a2f6a", "#6a3a20"][i], .6, .1), box(.42, 1.9 - (i % 3) * .2, 1.3), q * (6 + (i - 2.5) * .46), 5.7, 3.6); return { top: 12 }; },
  bonfire(B, c) { const M = B.M; for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2; B.put(M.darkwood, cyl(.13, .16, 3.4, 7), Math.sin(a) * .8, 1.2, Math.cos(a) * .8, a, -.5); B.put(M.rock, new THREE.DodecahedronGeometry(.45), Math.sin(a) * 2.2, .2, Math.cos(a) * 2.2); } B.round(0, 0, 2.4, 3); B.fx.push({ kind: "fire", at: [...B.world(0, 0), B.o.y + 1], s: 2.6 }); return { top: 8 }; },
  cave(B, c) { const M = B.M; for (let i = 0; i < 16; i++) { const a = i / 15 * PI; B.put(M.rock, new THREE.DodecahedronGeometry(1.5 + rnd() * .8), Math.cos(a) * 3.4, Math.sin(a) * 3.2, 0, rnd() * 3, rnd() * 3); B.put(M.rock, new THREE.DodecahedronGeometry(2.4 + rnd()), Math.cos(a) * 3.2, Math.sin(a) * 2.6, -3, rnd() * 3); } B.put(M.dark, archPlane(4.4, 4), 0, 0, .5); B.solid(0, -2, 10, 5, 6); return { top: 8.5 }; },
  // מעיין / בריכה
  pool(B, c) { const M = B.M; for (const [w, h] of [[11, .3], [9.6, .6]]) B.put(M.stone, box(w, h, w * .7, 4), 0, h / 2, 0); B.put(M.color("#2b86a8", .06, .3), new THREE.PlaneGeometry(8.4, 5.4), 0, .63, 0, 0, -PI / 2); B.solid(0, 0, 11, 7.7, 1); for (const x of [-4.4, 4.4]) for (const z of [-2.7, 2.7]) { B.put(M.white, cyl(.22, .26, 3, 12), x, 1.9, z); } return { top: 6 }; },
  tree(B, c) { B.fx.push({ kind: "tree", at: [...B.world(0, 0), B.o.y], s: 2.6 }); B.round(0, 0, 1.4, 5); const M = B.M; B.at(7, 0, 1, 0, () => { B.put(M.fabric("#cdb386"), new THREE.ConeGeometry(3.4, 3.4, 4, 1, true).rotateY(PI / 4), 0, 1.7, 0); B.put(M.dark, archPlane(1.2, 1.9).rotateX(-.62), 0, .02, 2.2); B.round(0, 0, 2.4, 3); }); return { top: 11 }; },
  ship(B, c) { const M = B.M, h = new THREE.Shape(); h.moveTo(-5, 1.6); h.quadraticCurveTo(-4, -1, 0, -1); h.quadraticCurveTo(4, -1, 6, 2.2); h.lineTo(-5, 1.6); for (const z of [-1, 1]) B.put(M.wood, scaleUV(new THREE.ExtrudeGeometry(h, { depth: .9, bevelEnabled: true, bevelSize: .25, bevelThickness: .5, bevelSegments: 3 }), .3, .3), 0, .3, z > 0 ? 0 : -.9); B.put(M.pier, box(9, .12, 2.6, 2), .2, 1.7, 0); B.put(M.darkwood, cyl(.12, .16, 9, 8), .4, 6, 0); const sail = new THREE.PlaneGeometry(5.4, 5, 8, 4), p = sail.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.cos(p.getX(i) / 5.4 * PI) * .9); sail.computeVertexNormals(); B.put(M.cloth, sail, .4, 6.4, .2); B.put(M.fabric(c), box(1.6, .7, .04), 1.2, 10.2, 0); B.solid(0, 0, 11, 3.4, 4); return { top: 12.5 }; },
  // אצטדיון המרוץ
  racing(B, c) { const M = B.M; B.put(M.dark, box(13, .6, 5), 0, 6.6, -1); for (const q of [-1, 1]) { B.put(M.iron, box(.6, 6.6, .6), q * 6, 3.3, 1); B.solid(q * 6, 1, .8, .8, 7); } for (let i = 0; i < 22; i++) for (let j = 0; j < 2; j++) B.put((i + j) % 2 ? M.white : M.dark, box(.55, .5, .1), -5.8 + i * .55, 5.7 + j * .5, 1.6); for (let i = 0; i < 4; i++) B.put(M.stone, box(13, .8, 1.2, 4), 0, .4 + i * .8, -2 - i * 1.2); B.solid(0, -4, 13, 5.4, 4); B.put(M.color(c, .4, .3), box(13, 1, .3), 0, 7.4, 1.4); return { top: 10.5 }; },
};

// ---------- צמחייה ----------
function leafTex(kind) {
  const [c, x] = canvas(128, 128);
  if (kind === "grass") { for (let i = 0; i < 60; i++) { const q = (rnd() + rnd()) / 2, X = 16 + q * 96, h = 36 + rnd() * 84, l = (X - 64) * .5 + (rnd() - .5) * 30, H = 58 + rnd() * 30, gr = x.createLinearGradient(0, 128, 0, 128 - h); gr.addColorStop(0, `hsl(${H},26%,30%)`); gr.addColorStop(1, `hsl(${H - 8},36%,${46 + rnd() * 16}%)`); x.strokeStyle = gr; x.lineWidth = 1.3 + rnd() * 1.3; x.beginPath(); x.moveTo(X, 128); x.quadraticCurveTo(X + l * .2, 128 - h * .6, X + l, 128 - h); x.stroke(); } }
  else if (kind === "palm") { x.fillStyle = "#5a6b2c"; x.fillRect(61, 0, 6, 128); for (let y = 4; y < 128; y += 3) { const L = Math.sin(Math.min(1, y / 110) * PI) * 56 + 4; x.strokeStyle = `rgb(${60 + rnd() * 40},${92 + rnd() * 40},${34 + rnd() * 16})`; x.lineWidth = 2.4; x.beginPath(); x.moveTo(64 - L, y - 14); x.lineTo(64, y); x.lineTo(64 + L, y - 14); x.stroke(); } }
  else { const pine = kind === "pine"; for (let i = 0; i < (pine ? 210 : 150); i++) { const a = rnd() * PI * 2, r = Math.sqrt(rnd()) * 56, X = 64 + Math.cos(a) * r, Y = 64 + Math.sin(a) * r, l = (pine ? 26 : 34) + rnd() * 24 + (64 - Y) * .16; x.save(); x.translate(X, Y); x.rotate(rnd() * PI * 2); x.fillStyle = `hsl(${(pine ? 100 : 72) + rnd() * 26},${pine ? 28 : 34 + rnd() * 10}%,${l * .74}%)`; x.beginPath(); x.ellipse(0, 0, pine ? 11 : 8, pine ? 1.9 : 4, 0, 0, 7); x.fill(); x.restore(); } }
  return tex(c, true, false);
}
// עץ מ"קלפים" של עלים סביב הגזע. הנורמלים פונים החוצה, ולכן הצמרת מוארת כמו נפח מלא
function foliage(n, size, place) {
  const pos = [], nor = [], uv = [], q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const { p, c, s = 1 } = place(i / n), z = size * s; e.set((rnd() - .5) * 1.6, rnd() * PI * 2, (rnd() - .5) * 1.6); q.setFromEuler(e);
    const N = new THREE.Vector3(p[0] - c[0], p[1] - c[1] + .4, p[2] - c[2]).normalize();
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { v.set(a * z / 2, b * z / 2, 0).applyQuaternion(q); pos.push(p[0] + v.x, p[1] + v.y, p[2] + v.z); nor.push(N.x, N.y, N.z); uv.push(a / 2 + .5, b / 2 + .5); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); return g;
}
// הצד האחורי של עלה מואר כמו הקדמי (אחרת חצי מהעלים שחורים)
const twoSided = s => { s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;"); };
let plants = null;
export function vegetation() {
  if (plants) return plants;
  const M = materials(1), leaf = (k, c = "#fff") => new THREE.MeshStandardMaterial({ map: leafTex(k), alphaTest: .42, side: THREE.DoubleSide, roughness: .85, color: c, onBeforeCompile: twoSided });
  const ball = (blobs, n, size) => foliage(n, size, () => { const b = blobs[Math.floor(rnd() * blobs.length)], a = rnd() * PI * 2, u = rnd() * 2 - 1, r = b[3] * (.55 + rnd() * .45), k = Math.sqrt(1 - u * u); return { p: [b[0] + Math.cos(a) * k * r, b[1] + u * r * .8, b[2] + Math.sin(a) * k * r], c: [0, b[1] - .3, 0] }; });
  const trunk = (r, h, br) => { const l = [cyl(r * .7, r * 1.25, h, 7).toNonIndexed().translate(0, h / 2, 0)]; for (const [x, y, z] of br || []) { const b = cyl(r * .28, r * .55, 1.7, 5).toNonIndexed().translate(0, .85, 0).rotateX(z * .8).rotateZ(-x * .8).translate(0, y, 0); l.push(b); } return mergeGeometries(l); };
  const L = leaf("leaf"), O = leaf("leaf", "#c9d3c0"), P = leaf("pine");
  const frond = new THREE.PlaneGeometry(1.2, 3, 2, 5); { const p = frond.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 1.5; p.setZ(i, -y * y * .16 - Math.abs(p.getX(i)) * .35); p.setY(i, y); } frond.computeVertexNormals(); }
  const palmG = mergeGeometries([...Array(15).keys()].map(i => frond.clone().rotateX(.95 + (i % 3) * .34).rotateY(i / 15 * PI * 2 + (i % 3) * .3).translate(0, 6.4, 0)));
  const rock = new THREE.IcosahedronGeometry(1, 2); { const p = rock.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = .72 + noise(x * 1.6 + 9, y * 1.6 + z * 1.3 + 9) * .55; p.setXYZ(i, x * k * 1.2, y * k * .75, z * k); } rock.computeVertexNormals(); }
  const tuft = mergeGeometries([0, PI / 3, 2 * PI / 3].map(a => { const g = new THREE.PlaneGeometry(.62, .42).translate(0, .2, 0).rotateY(a), n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); return g; }));
  return plants = {
    oak: { r: .45, parts: [[trunk(.24, 2.6, [[.6, 1.9, .2], [-.6, 2, -.3], [.1, 2.2, .7]]), M.trunk], [ball([[0, 4.1, 0, 1.7], [1.1, 3.5, .4, 1.2], [-1, 3.6, -.5, 1.3], [.2, 3.4, -1.1, 1.1], [-.3, 3.3, 1, 1.1]], 96, 1.25), L]] },
    olive: { r: .5, parts: [[trunk(.34, 1.5, [[.8, 1.1, .2], [-.8, 1.1, -.2], [0, 1.2, .8]]), M.trunk], [ball([[.7, 2.5, .2, 1.1], [-.7, 2.6, -.2, 1.15], [0, 2.9, .5, 1], [.1, 2.4, -.8, .9]], 74, 1.05), O]] },
    cypress: { r: .4, parts: [[trunk(.16, 1.2), M.trunk], [foliage(78, 1, t => { const y = .7 + t * 6.6, r = .72 * Math.sin(Math.min(1, t * 1.35 + .16) * PI * .5) * (1 - t * t * .92), a = t * 260; return { p: [Math.cos(a) * r, y, Math.sin(a) * r], c: [0, y - .15, 0], s: 1 - t * .45 }; }), P]] },
    pine: { r: .4, parts: [[trunk(.18, 4), M.trunk], [foliage(96, 1.3, t => { const y = 1.5 + t * 6.2, r = (1 - t) * 1.9 * (.55 + .45 * ((t * 7) % 1)), a = t * 300; return { p: [Math.cos(a) * r, y, Math.sin(a) * r], c: [0, y - .5, 0], s: 1.15 - t * .7 }; }), P]] },
    palm: { r: .35, parts: [[mergeGeometries([cyl(.17, .27, 6.5, 8).toNonIndexed().translate(0, 3.25, 0), ...[0, 1, 2, 3, 4, 5, 6].map(i => cyl(.25 - i * .012, .2 - i * .008, .16, 8).toNonIndexed().translate(0, .7 + i * .85, 0))]), M.trunk], [palmG, leaf("palm")]] },
    bush: { r: 0, parts: [[ball([[0, .45, 0, .6], [.45, .35, .2, .42]], 24, .72), O]] },
    rock: { r: .8, parts: [[rock, M.rock]] },
    grass: { r: 0, parts: [[tuft, leaf("grass")]] },
  };
}
