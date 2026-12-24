// ירושלים בתלת מימד: נסיעה חופשית בעיר, בסגנון משחקי עולם פתוח.
// נוסעים אל ההיכל שמסומן בקרן אור, ושם מחכה שאלה. תשובה נכונה = מטבעות, ואז משימה חדשה.
// הכול נבנה כאן בקוד: הבניינים, הטקסטורות (מצוירות על קנבס), הדקלים והכבישים. רק דגם המכונית נטען מקובץ.
// דגם המכונית: "Car Concept" של Eric Chadwick (Khronos glTF Sample Assets), רישיון CC BY 4.0.
//   הסרנו ממנו את כל הלוגואים, הטקסטורות והפנים, וכיווצנו אותו (assets/city3d/car.glb).
// מהירות בטלפון: הגאומטריה הקבועה מאוחדת לכמה עשרות קריאות ציור, החלונות מצוירים על הטקסטורה,
// ובמצב חסכוני (TeirePerf.lite) אין צללים והרזולוציה נמוכה יותר. אם הקצב נופל, יורדים רמה לבד.
import * as THREE from "../vendor/three/three.module.min.js";
import { GLTFLoader } from "../vendor/three/GLTFLoader.js";
import { MeshoptDecoder } from "../vendor/three/meshopt_decoder.module.js";
import { Sky } from "../vendor/three/Sky.js";
import { mergeGeometries } from "../vendor/three/BufferGeometryUtils.js";

const HALLS = [
  { name: "היכל התורה", bx: 0, bz: 0, side: "s" },
  { name: "היכל הגמרא", bx: 3, bz: 1, side: "w" },
  { name: "בית המדרש", bx: 1, bz: 3, side: "n" },
  { name: "היכל ההלכה", bx: 2, bz: 0, side: "s" },
];
// שמות החנויות על השלטים נשארים בעברית בכוונה (כמו שלטי הניאון בעיר הלילה)
const SHOPS = ["מאפיית הגבעה", "פלאפל הכותל", "ספרי קודש", "מכולת השכונה", "קפה ירושלים", "יודאיקה", "פיצה בירה", "ירקות טריים", "סופרים סת״ם", "גלידה"];
const NB = 4, BL = 44, RW = 12, CELL = BL + RW, SIDEW = 4;      // 4x4 בלוקים, בלוק 44 מטר, כביש 12 מטר
const HALF = NB * CELL / 2;                                     // הכבישים במרכזי x,z = -HALF + i*CELL
const roadAt = i => -HALF + i * CELL;                           // i = 0..NB

export async function start(root, api) {
  const lite0 = !!(window.TeirePerf && TeirePerf.lite);
  let quality = lite0 ? 0 : 1; // 0 חסכוני, 1 רגיל
  let alive = true, raf = 0, paused = false;
  const cleanups = [];
  const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); cleanups.push(() => el.removeEventListener(ev, fn, o)); };

  root.innerHTML = `
    <div class="c3" id="c3">
      <div class="c3-load" id="c3load"><b>בונים את ירושלים...</b><div class="c3-bar"><i id="c3prog"></i></div><small>בפעם הראשונה זה לוקח כמה שניות</small></div>
      <div class="c3-hud" id="c3hud" hidden>
        <div class="c3-top"><button class="c3-x" id="c3x" aria-label="יציאה">✕</button><span class="c3-coins" id="c3coins"></span></div>
        <div class="c3-gps" id="c3gps"><span class="c3-arrow" id="c3arrow">▲</span><span id="c3mis"></span></div>
        <canvas class="c3-map" id="c3map" width="240" height="170" aria-hidden="true"></canvas>
        <div class="c3-spd"><b id="c3spd">0</b><small>קמ״ש</small></div>
        <div class="c3-steer" id="c3steer" aria-label="הגה: גוררים ימינה ושמאלה"><span class="c3-knob" id="c3knob"></span></div>
        <div class="c3-pedals"><button class="c3-ped brake" id="c3brake" aria-label="בלם ורוורס">◼</button><button class="c3-ped gas" id="c3gas" aria-label="גז">▲</button></div>
        <div class="c3-credit">דגם המכונית: Car Concept, Eric Chadwick, CC BY 4.0</div>
      </div>
      <div class="c3-q" id="c3q" hidden></div>
    </div>`;
  const $ = id => root.querySelector("#" + id);
  const prog = p => { const e = $("c3prog"); if (e) e.style.width = Math.round(p * 100) + "%"; };
  prog(.05);

  // ---------- renderer ----------
  const host = $("c3");
  const r = new THREE.WebGLRenderer({ antialias: quality > 0, powerPreference: "high-performance" });
  const dpr = () => Math.min(devicePixelRatio || 1, quality > 0 ? 1.75 : 1);
  r.setPixelRatio(dpr());
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = .62;
  r.shadowMap.enabled = quality > 0; r.shadowMap.type = THREE.PCFSoftShadowMap;
  host.prepend(r.domElement); r.domElement.className = "c3-canvas";
  const S = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(58, 1, .3, 1100);
  function resize() { const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
  resize(); on(window, "resize", resize);

  // ---------- sky + light ----------
  const sky = new Sky(); sky.scale.setScalar(900); S.add(sky);
  const U = sky.material.uniforms; U.turbidity.value = 4; U.rayleigh.value = 2.2; U.mieCoefficient.value = .005; U.mieDirectionalG.value = .88;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(64), THREE.MathUtils.degToRad(38));
  U.sunPosition.value.copy(sunDir);
  const pm = new THREE.PMREMGenerator(r); const envScene = new THREE.Scene(); const sky2 = new Sky(); sky2.scale.setScalar(900); Object.assign(sky2.material.uniforms.sunPosition.value, sunDir); for (const k of ["turbidity", "rayleigh", "mieCoefficient", "mieDirectionalG"]) sky2.material.uniforms[k].value = U[k].value; envScene.add(sky2);
  S.environment = pm.fromScene(envScene, .02).texture; pm.dispose();
  const sun = new THREE.DirectionalLight("#ffd2a0", 8); S.add(sun); S.add(sun.target);
  sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 260 });
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.0004; sun.shadow.normalBias = .05; sun.shadow.camera.updateProjectionMatrix();
  S.add(new THREE.HemisphereLight("#a9c2e8", "#5a4632", .45));
  S.fog = new THREE.Fog("#e3b48a", 90, 420);
  prog(.15);

  // ---------- textures (painted on canvas) ----------
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const ctex = (w, h, fn, srgb = true) => { const c = document.createElement("canvas"); c.width = w; c.height = h; fn(c.getContext("2d"), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  function stoneBlocks(x, w, h, base, bh) {
    for (let y = 0; y < h; y += bh) { let xx = -((y / bh) % 2) * bh * .9; while (xx < w) { const bw = bh * (1.4 + rnd() * 1.1); const v = .9 + rnd() * .14;
      x.fillStyle = `rgb(${base[0] * v | 0},${base[1] * v | 0},${base[2] * v | 0})`; x.fillRect(xx + 1.5, y + 1.5, bw - 3, bh - 3);
      for (let k = 0; k < 6; k++) { x.fillStyle = `rgba(90,70,40,${rnd() * .08})`; x.fillRect(xx + rnd() * bw, y + rnd() * bh, 2 + rnd() * 8, 1 + rnd() * 4); } xx += bw; } }
  }
  // חזית: יחידה אחת = מפרץ חלון אחד (3.2 מטר רוחב, 3.3 מטר גובה). התריסים בצבע של הבניין.
  function facadeTex(base, shutter) {
    return ctex(256, 264, (x, w, h) => {
      x.fillStyle = `rgb(${base.map(v => v * .8 | 0)})`; x.fillRect(0, 0, w, h); stoneBlocks(x, w, h, base, 22);
      const wx = 78, wy = 58, ww = 100, wh = 136;
      x.fillStyle = "#e9ddc4"; x.fillRect(wx - 10, wy - 12, ww + 20, 12); x.fillRect(wx - 14, wy + wh, ww + 28, 12);
      const g = x.createLinearGradient(0, wy, 0, wy + wh); g.addColorStop(0, "#3a4656"); g.addColorStop(.5, "#1c232c"); g.addColorStop(1, "#2a3340");
      x.fillStyle = g; x.fillRect(wx, wy, ww, wh); x.fillStyle = "rgba(255,255,255,.12)"; x.fillRect(wx + 8, wy + 6, 18, wh - 12);
      x.fillStyle = "#cfc3a8"; x.fillRect(wx + ww / 2 - 3, wy, 6, wh); x.fillRect(wx, wy + wh * .42, ww, 5);
      if (shutter) { x.fillStyle = shutter; for (const sx of [wx - 46, wx + ww + 4]) { x.fillRect(sx, wy, 42, wh); x.fillStyle = "rgba(0,0,0,.22)"; for (let k = 6; k < wh; k += 9) x.fillRect(sx + 3, wy + k, 36, 3); x.fillStyle = shutter; } }
    });
  }
  function shopTex() {
    return ctex(512, 256, (x, w, h) => {
      x.fillStyle = "#b9a37c"; x.fillRect(0, 0, w, h); stoneBlocks(x, w, h, [214, 196, 160], 24);
      for (const ax of [20, 270]) { x.fillStyle = "#d8ccb0"; x.beginPath(); x.moveTo(ax - 8, h); x.lineTo(ax - 8, 92); x.arc(ax + 111, 92, 119, Math.PI, 0); x.lineTo(ax + 230, h); x.fill();
        x.fillStyle = "#2a2622"; x.beginPath(); x.moveTo(ax, h); x.lineTo(ax, 96); x.arc(ax + 111, 96, 111, Math.PI, 0); x.lineTo(ax + 222, h); x.fill();
        x.fillStyle = "#6e6a62"; for (let k = 110; k < h; k += 8) x.fillRect(ax + 4, k, 214, 4);
        x.fillStyle = "rgba(255,210,140,.5)"; x.fillRect(ax + 30, 70, 160, 34); }
    });
  }
  const asphalt = ctex(512, 512, (x, w, h) => { const d = x.createImageData(w, h); for (let i = 0; i < w * h; i++) { const v = 80 + Math.random() * 34; d.data[i * 4] = v + 4; d.data[i * 4 + 1] = v + 1; d.data[i * 4 + 2] = v - 3; d.data[i * 4 + 3] = 255; } x.putImageData(d, 0, 0);
    for (let k = 0; k < 24; k++) { x.fillStyle = `rgba(30,30,32,${.04 + Math.random() * .1})`; x.beginPath(); x.ellipse(Math.random() * w, Math.random() * h, 20 + Math.random() * 70, 10 + Math.random() * 30, Math.random() * 3, 0, 7); x.fill(); } });
  const paving = ctex(256, 256, (x, w, h) => { x.fillStyle = "#a89f90"; x.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = 200 + rnd() * 30 | 0; x.fillStyle = `rgb(${v},${v - 8},${v - 22})`; x.fillRect(i * 64 + 2, j * 64 + 2, 60, 60); } });
  const leafT = ctex(128, 256, (x, w, h) => { x.fillStyle = "#4a7a2e"; x.fillRect(w / 2 - 3, 0, 6, h); for (let y = 6; y < h; y += 5) { const L = Math.sin(y / h * Math.PI) * 56 + 6; x.strokeStyle = `rgb(${50 + Math.random() * 40},${95 + Math.random() * 40},35)`; x.lineWidth = 1.6; x.beginPath(); x.moveTo(w / 2, y); x.lineTo(w / 2 - L, y + 20); x.moveTo(w / 2, y); x.lineTo(w / 2 + L, y + 20); x.stroke(); } });
  prog(.3);

  // ---------- materials ----------
  const STONES = [[226, 206, 168], [214, 190, 150], [232, 216, 186], [205, 184, 146]];
  const SHUT = ["#3e6b4a", "#2f5a7a", "#6b4a2e", null];
  const facades = STONES.map((b, i) => new THREE.MeshStandardMaterial({ map: facadeTex(b, SHUT[i]), roughness: .9 }));
  const mShop = new THREE.MeshStandardMaterial({ map: shopTex(), roughness: .85 });
  const mRoad = new THREE.MeshStandardMaterial({ map: asphalt, roughness: .78 }); asphalt.repeat.set(NB * CELL / 14, NB * CELL / 14);
  const mWalk = new THREE.MeshStandardMaterial({ map: paving, roughness: .85 });
  const mLine = new THREE.MeshStandardMaterial({ color: "#efeadb", roughness: .6 });
  const mCurb = new THREE.MeshStandardMaterial({ color: "#c2baa9", roughness: .8 });
  const mIron = new THREE.MeshStandardMaterial({ color: "#2a2c2e", metalness: .6, roughness: .45 });
  const mWhite = new THREE.MeshStandardMaterial({ color: "#e6e3dc", roughness: .5, metalness: .2 });
  const mSolar = new THREE.MeshStandardMaterial({ color: "#18253a", metalness: .6, roughness: .15 });
  const mTrunk = new THREE.MeshStandardMaterial({ color: "#7b6650", roughness: 1 });
  const mLeaf = new THREE.MeshStandardMaterial({ map: leafT, alphaTest: .45, side: THREE.DoubleSide, roughness: .8 });
  const mLamp = new THREE.MeshStandardMaterial({ color: "#fff", emissive: "#ffcf8a", emissiveIntensity: 1.2 });
  const AWN = ["#9a2b2b", "#2b5d9a", "#2f7a46", "#b07a1f", "#6a2b7a"].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: .8, side: THREE.DoubleSide }));
  const mHall = new THREE.MeshStandardMaterial({ map: facades[2].map, roughness: .85 });
  const mGold = new THREE.MeshStandardMaterial({ color: "#d9b44a", metalness: .85, roughness: .3 });
  const mDome = new THREE.MeshStandardMaterial({ color: "#8a949a", metalness: .75, roughness: .35 });

  // ---------- geometry buckets (merged at the end) ----------
  const buckets = new Map();
  const put = (mat, geo, x, y, z, ry = 0, rz = 0, rx = 0) => { const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")), new THREE.Vector3(1, 1, 1)); const g = geo.clone().applyMatrix4(m); for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); if (g.index) { /* keep */ } (buckets.get(mat) || buckets.set(mat, []).get(mat)).push(g.index ? g.toNonIndexed() : g); };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  // תיבה עם UV בקנה מידה של מטרים (חזית חוזרת כל 3.2 על 3.3 מטר); הגג מקבל צבע אבן אחיד
  function facadeBox(w, h, d) {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
    const dims = [[d, h], [d, h], [0, 0], [0, 0], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; const [fw, fh] = dims[f];
      if (!fw) uv.setXY(i, .03, .03); else uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(fw / 3.2)), uv.getY(i) * fh / 3.3); }
    return g;
  }

  // ---------- ground, roads, sidewalks ----------
  const ext = NB * CELL + 40;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(ext, ext), mRoad); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; S.add(ground);
  const solids = []; // מלבנים שהמכונית לא נכנסת אליהם
  for (let i = 0; i < NB; i++) for (let j = 0; j < NB; j++) {
    const cx = roadAt(i) + CELL / 2, cz = roadAt(j) + CELL / 2;
    put(mWalk, box(BL, .18, BL), cx, .09, cz);
    for (const s of [-1, 1]) { put(mCurb, box(BL + .3, .2, .25), cx, .1, cz + s * BL / 2); put(mCurb, box(.25, .2, BL + .3), cx + s * BL / 2, .1, cz); }
    solids.push({ x0: cx - BL / 2 + SIDEW, x1: cx + BL / 2 - SIDEW, z0: cz - BL / 2 + SIDEW, z1: cz + BL / 2 - SIDEW });
  }
  // קווי נתיב וקווי מעבר חצייה
  const dash = box(.16, .02, 3.6);
  for (let i = 0; i <= NB; i++) for (let t = -HALF + 8; t < HALF - 4; t += 8) {
    if (Math.abs(((t + HALF) % CELL)) < 8) continue;
    put(mLine, dash, roadAt(i), .012, t); put(mLine, dash, t, .012, roadAt(i), Math.PI / 2);
  }
  for (let i = 0; i <= NB; i++) for (let j = 0; j <= NB; j++) for (let k = -4; k <= 4; k++) {
    put(mLine, box(.5, .02, 3), roadAt(i) + k * 1.1, .013, roadAt(j) + RW / 2 + 2.2); put(mLine, box(3, .02, .5), roadAt(i) + RW / 2 + 2.2, .013, roadAt(j) + k * 1.1);
  }
  prog(.45);

  // ---------- buildings ----------
  const signs = [];
  function sideFrame(side) { // כיוון החזית: n = פונה ל-z שלילי, s = z חיובי, w = x שלילי, e = x חיובי
    return { n: [0, -1, Math.PI], s: [0, 1, 0], w: [-1, 0, -Math.PI / 2], e: [1, 0, Math.PI / 2] }[side];
  }
  function building(cx, cz, side, w, d, floors) {
    const [nx, nz, ry] = sideFrame(side), h = floors * 3.3 + 1;
    const mat = facades[Math.floor(rnd() * facades.length)];
    const along = nx === 0; // החזית לאורך ציר x
    put(mat, along ? facadeBox(w, h, d) : facadeBox(d, h, w), cx, h / 2 + .18, cz);
    const fx = cx + nx * d / 2, fz = cz + nz * d / 2; // מרכז החזית
    // קומת חנויות
    const sh = new THREE.PlaneGeometry(w, 3.6); const uv = sh.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * Math.max(1, Math.round(w / 7)));
    put(mShop, sh, fx + nx * .03, 1.98, fz + nz * .03, ry);
    put(AWN[Math.floor(rnd() * AWN.length)], box(w * .8, .07, 1.4), fx + nx * .7, 3.9, fz + nz * .7, ry, 0, -.28);
    if (signs.length < 28) signs.push({ x: fx + nx * .06, y: 4.55, z: fz + nz * .06, ry, text: SHOPS[Math.floor(rnd() * SHOPS.length)], color: AWN[Math.floor(rnd() * AWN.length)].color });
    // מרפסות ומזגנים
    for (let f = 1; f < floors; f++) {
      if (rnd() < .45) { const bw = 3 + rnd() * 2, off = (rnd() - .5) * (w - bw);
        const ox = along ? off : 0, oz = along ? 0 : off;
        put(facades[2], box(along ? bw : 1.2, .18, along ? 1.2 : bw), fx + nx * .6 + ox, f * 3.3 + .9, fz + nz * .6 + oz);
        put(mIron, box(along ? bw : .05, .9, along ? .05 : bw), fx + nx * 1.18 + ox, f * 3.3 + 1.45, fz + nz * 1.18 + oz); }
      if (rnd() < .4) { const off = (rnd() - .5) * (w - 2); put(mWhite, box(along ? .8 : .5, .5, along ? .5 : .8), fx + nx * .3 + (along ? off : 0), f * 3.3 + .5, fz + nz * .3 + (along ? 0 : off)); }
    }
    put(facades[2], along ? box(w + .3, .3, d + .3) : box(d + .3, .3, w + .3), cx, h + .18, cz);
    for (let k = 0; k < 1 + Math.floor(rnd() * 3); k++) { const rx = cx + (rnd() - .5) * (along ? w - 3 : d - 3), rz = cz + (rnd() - .5) * (along ? d - 3 : w - 3);
      put(mSolar, box(1, .06, 2), rx, h + .9, rz, ry, .6); put(mWhite, new THREE.CylinderGeometry(.32, .32, 1.6, 10), rx - .7, h + 1.3, rz, ry, 0, Math.PI / 2); }
  }
  function hall(cx, cz, side, name) {
    const [nx, nz, ry] = sideFrame(side);
    const along = nx === 0, w = 30, d = 22, h = 15;
    put(mHall, along ? facadeBox(w, h, d) : facadeBox(d, h, w), cx, h / 2 + .18, cz);
    const fx = cx + nx * d / 2, fz = cz + nz * d / 2;
    for (let i = 0; i < 7; i++) { const o = -12 + i * 4; put(mHall, new THREE.CylinderGeometry(.75, .85, 12, 14), fx + nx * 2.2 + (along ? o : 0), 6.2, fz + nz * 2.2 + (along ? 0 : o)); }
    put(mGold, along ? box(w + 1, .8, 5) : box(5, .8, w + 1), fx + nx * 1.6, 12.6, fz + nz * 1.6);
    put(mDome, new THREE.SphereGeometry(8, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), cx, h + .18, cz);
    put(mGold, new THREE.CylinderGeometry(.15, .15, 3, 6), cx, h + 9.5, cz);
    return { x: fx + nx * 9, z: fz + nz * 9, name };
  }
  const hallSpots = [];
  for (let i = 0; i < NB; i++) for (let j = 0; j < NB; j++) {
    const cx = roadAt(i) + CELL / 2, cz = roadAt(j) + CELL / 2, inner = BL - 2 * SIDEW, dep = 12;
    const H = HALLS.find(hh => hh.bx === i && hh.bz === j);
    for (const side of ["n", "s", "w", "e"]) {
      const [nx, nz] = sideFrame(side);
      if (H && H.side === side) { hallSpots.push(hall(cx + nx * (inner / 2 - 11), cz + nz * (inner / 2 - 11), side, H.name)); continue; }
      let t = -inner / 2; const along = nx === 0;
      while (t < inner / 2 - 4) { const w = Math.min(7 + rnd() * 8, inner / 2 - t); const floors = 3 + Math.floor(rnd() * 4);
        const c = t + w / 2, ox = along ? c : nx * (inner / 2 - dep / 2), oz = along ? nz * (inner / 2 - dep / 2) : c;
        building(cx + ox, cz + oz, side, w - .05, dep, floors); t += w; }
    }
    put(facades[1], facadeBox(inner - 2 * 12, 9, inner - 2 * 12), cx, 4.7, cz); // מילוי בתוך הבלוק
  }
  prog(.6);

  // ---------- palms + lamps ----------
  const leaf = new THREE.PlaneGeometry(2, 4, 1, 4); { const p = leaf.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 2; p.setZ(i, -(y * y) * .09); } leaf.translate(0, 2, 0); leaf.computeVertexNormals(); }
  function palm(x, z) {
    const hh = 7 + rnd() * 3;
    put(mTrunk, new THREE.CylinderGeometry(.2, .32, hh, 7), x, hh / 2 + .18, z, 0, (rnd() - .5) * .12);
    for (let k = 0; k < 12; k++) { const g = leaf.clone(); g.rotateX(1.15 + rnd() * .45); g.rotateY(k / 12 * Math.PI * 2); put(mLeaf, g, x, hh + .1, z); }
  }
  for (let i = 0; i < NB; i++) for (let j = 0; j < NB; j++) {
    const cx = roadAt(i) + CELL / 2, cz = roadAt(j) + CELL / 2;
    for (const s of [-1, 1]) for (const o of [-12, 12]) {
      palm(cx + o, cz + s * (BL / 2 - 1.4)); palm(cx + s * (BL / 2 - 1.4), cz + o + 4);
      put(mIron, new THREE.CylinderGeometry(.07, .1, 7, 6), cx + o + 6, 3.6, cz + s * (BL / 2 - .8));
      put(mLamp, box(.6, .12, .3), cx + o + 6, 7.1, cz + s * (BL / 2 - 1.3));
    }
  }
  // merge
  for (const [mat, list] of buckets) {
    for (let k = 0; k < list.length; k += 4000) {
      const g = mergeGeometries(list.slice(k, k + 4000), false); if (!g) continue;
      const m = new THREE.Mesh(g, mat); m.castShadow = mat !== mLine && mat !== mWalk; m.receiveShadow = true; S.add(m);
    }
  }
  buckets.clear();
  // שלטי החנויות (טקסט עברי)
  for (const s of signs) {
    const c = document.createElement("canvas"), x = c.getContext("2d"); x.font = "900 56px Rubik, Heebo, Arial"; const w = Math.ceil(x.measureText(s.text).width) + 40; c.width = w; c.height = 84;
    x.fillStyle = "#" + s.color.getHexString(); x.fillRect(0, 0, w, 84); x.font = "900 56px Rubik, Heebo, Arial"; x.fillStyle = "#fff7e0"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(s.text, w / 2, 46);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(.8 * w / 84, .8), new THREE.MeshStandardMaterial({ map: t, emissive: "#fff", emissiveMap: t, emissiveIntensity: .3 }));
    m.position.set(s.x, s.y, s.z); m.rotation.y = s.ry; S.add(m);
  }
  // קרן האור ושם ההיכל
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 90, 24, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffd400").multiplyScalar(1.6), transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, fog: false }));
  S.add(beam);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(4, .25, 8, 36), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffd400").multiplyScalar(2), toneMapped: false })); ring.rotation.x = Math.PI / 2; S.add(ring);
  prog(.7);

  // ---------- cars ----------
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const base = import.meta.url.replace(/js\/city3d\.js.*$/, "");
  const [hi, lo] = await Promise.all([loader.loadAsync(base + "assets/city3d/car.glb"), loader.loadAsync(base + "assets/city3d/car-lo.glb")]);
  if (!alive) return { stop() {} };
  prog(.85);
  function prepCar(src, paint, shadow) {
    const g = new THREE.Group(), c = src.scene.clone(true);
    c.traverse(o => { if (!o.isMesh) return; o.castShadow = shadow; o.receiveShadow = false;
      const n = o.material.name || "";
      if (/Paint|Panel/.test(n)) { o.material = new THREE.MeshPhysicalMaterial({ color: paint, metalness: .7, roughness: .35, clearcoat: 1, clearcoatRoughness: .05 }); }
      else if (/Glass|Signal|Head|Brake light|Brakelight/.test(n)) { o.material = o.material.clone(); if (/Glass/.test(n)) { o.material.color.set("#0e1318"); o.material.transparent = false; o.material.metalness = .9; o.material.roughness = .05; } }
    });
    const bb = new THREE.Box3().setFromObject(c), sz = bb.getSize(new THREE.Vector3()), sc = 4.6 / Math.max(sz.x, sz.z);
    c.scale.setScalar(sc); if (sz.x > sz.z) c.rotation.y = Math.PI / 2;
    const b2 = new THREE.Box3().setFromObject(c); c.position.y -= b2.min.y; g.add(c); S.add(g); return g;
  }
  const hero = prepCar(hi, "#0b1f4a", true);
  const PAINTS = ["#c9c9c9", "#7a1010", "#f2f2f2", "#1a1a1a", "#d8b13a", "#2c4a7a", "#ebebeb", "#4a5a3a"];
  const parked = [];
  for (let k = 0; k < 14; k++) { const i = Math.floor(rnd() * (NB + 1)), along = rnd() < .5, s = rnd() < .5 ? -1 : 1, t = roadAt(Math.floor(rnd() * NB)) + 12 + rnd() * (BL - 20);
    const c = prepCar(lo, PAINTS[k % PAINTS.length], false); const lx = roadAt(i) + s * (RW / 2 - 1.3);
    if (along) { c.position.set(lx, 0, t); c.rotation.y = s > 0 ? 0 : Math.PI; } else { c.position.set(t, 0, lx); c.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2; }
    parked.push(c); }
  // תנועה: מכוניות שנוסעות הלוך ושוב בכבישים ישרים
  const traffic = [];
  for (let k = 0; k < (quality ? 8 : 4); k++) { const c = prepCar(lo, PAINTS[(k + 3) % PAINTS.length], false); const i = 1 + (k % (NB - 1)), alongZ = k % 2 === 0, dir = k % 4 < 2 ? 1 : -1;
    traffic.push({ c, i, alongZ, dir, t: -HALF + rnd() * NB * CELL, v: 7 + rnd() * 5 }); }

  // ---------- player state ----------
  const car = { x: roadAt(1) + 3, z: roadAt(2) + 20, yaw: Math.PI, v: 0, steer: 0 };
  const input = { steer: 0, gas: 0, brake: 0, keys: {} };
  let target = 0, asked = 0, coins = 0, shake = 0;
  const nextTarget = () => { let n; do n = Math.floor(Math.random() * hallSpots.length); while (n === target && hallSpots.length > 1); target = n; };
  target = 1;
  if (/c3debug/.test(location.search)) window.__c3 = { car, hallSpots, get target() { return target; } };

  // ---------- controls ----------
  const keyMap = { ArrowLeft: "l", KeyA: "l", ArrowRight: "r", KeyD: "r", ArrowUp: "u", KeyW: "u", ArrowDown: "d", KeyS: "d" };
  on(window, "keydown", e => { const k = keyMap[e.code]; if (k) { input.keys[k] = 1; e.preventDefault(); } if (e.code === "Escape") api.exit(); });
  on(window, "keyup", e => { const k = keyMap[e.code]; if (k) input.keys[k] = 0; });
  const steerEl = $("c3steer"), knob = $("c3knob"); let sId = null, sX = 0;
  on(steerEl, "pointerdown", e => { sId = e.pointerId; sX = e.clientX; try { steerEl.setPointerCapture(sId); } catch (er) { /* ignore */ } e.preventDefault(); });
  on(steerEl, "pointermove", e => { if (e.pointerId !== sId) return; const dx = Math.max(-60, Math.min(60, e.clientX - sX)); input.steer = -dx / 60; knob.style.transform = `translateX(${dx}px)`; });
  const sUp = e => { if (e.pointerId !== sId) return; sId = null; input.steer = 0; knob.style.transform = ""; };
  on(steerEl, "pointerup", sUp); on(steerEl, "pointercancel", sUp);
  for (const [id, key] of [["c3gas", "gas"], ["c3brake", "brake"]]) { const b = $(id);
    on(b, "pointerdown", e => { input[key] = 1; b.classList.add("on"); try { b.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } e.preventDefault(); });
    const up = () => { input[key] = 0; b.classList.remove("on"); }; on(b, "pointerup", up); on(b, "pointercancel", up); }
  on($("c3x"), "click", () => api.exit());

  // ---------- question ----------
  function ask(spot) {
    paused = true; asked++;
    const q = api.question(); const box2 = $("c3q");
    box2.innerHTML = `<div class="c3-qcard"><div class="c3-qt">${api.esc(spot.name)}</div><h3>${api.esc(q.question)}</h3>
      <div class="c3-ans">${q.answers.map((a, i) => `<button class="c3-a" data-i="${i}">${api.esc(a)}</button>`).join("")}</div><div class="c3-note" id="c3note"></div></div>`;
    box2.hidden = false;
    box2.querySelectorAll(".c3-a").forEach(b => b.onclick = () => {
      const i = +b.dataset.i, ok = i === q.correct;
      box2.querySelectorAll(".c3-a").forEach((bb, j) => { bb.disabled = true; if (j === q.correct) bb.classList.add("ok"); else if (j === i) bb.classList.add("bad"); });
      if (ok) { coins += 5; api.reward(5); }
      $("c3note").innerHTML = `<p>${ok ? "✔ נכון! +5🪙" : "✘ לא נכון."} ${api.esc(q.note || "")}</p>${q.source ? `<small>📖 ${api.esc(q.source)}</small>` : ""}<button class="c3-go" id="c3go">🚗 ממשיכים לנסוע</button>`;
      $("c3go").onclick = () => { box2.hidden = true; paused = false; nextTarget(); last = performance.now(); };
    });
  }

  // ---------- minimap ----------
  const mapC = $("c3map"), mx = mapC.getContext("2d");
  function drawMap() {
    const W = mapC.width, H = mapC.height, sc = 1.2;
    mx.fillStyle = "#6b7560"; mx.fillRect(0, 0, W, H);
    mx.save(); mx.translate(W / 2, H / 2); mx.rotate(car.yaw - Math.PI); mx.scale(sc * .5, sc * .5); mx.translate(-car.x, -car.z);
    mx.fillStyle = "#c9c4b6"; mx.fillRect(-HALF - 20, -HALF - 20, NB * CELL + 40, NB * CELL + 40);
    mx.fillStyle = "#8f8878"; for (const b of solids) mx.fillRect(b.x0 - SIDEW, b.z0 - SIDEW, b.x1 - b.x0 + 2 * SIDEW, b.z1 - b.z0 + 2 * SIDEW);
    const T = hallSpots[target]; mx.strokeStyle = "#f0c020"; mx.lineWidth = 8; mx.beginPath(); mx.moveTo(car.x, car.z); mx.lineTo(T.x, T.z); mx.stroke();
    mx.fillStyle = "#f0c020"; mx.beginPath(); mx.arc(T.x, T.z, 9, 0, 7); mx.fill();
    mx.restore();
    mx.fillStyle = "#fff"; mx.beginPath(); mx.moveTo(W / 2, H / 2 - 9); mx.lineTo(W / 2 - 7, H / 2 + 7); mx.lineTo(W / 2 + 7, H / 2 + 7); mx.fill();
  }

  // ---------- loop ----------
  const fwd = new THREE.Vector3(), camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  let last = performance.now(), fpsT = 0, fpsN = 0, hudT = 0;
  function collide() {
    const R = 1.7;
    for (const b of solids) {
      const qx = Math.max(b.x0, Math.min(car.x, b.x1)), qz = Math.max(b.z0, Math.min(car.z, b.z1));
      const dx = car.x - qx, dz = car.z - qz, d2 = dx * dx + dz * dz;
      if (d2 < R * R) { const d = Math.sqrt(d2) || .001; car.x = qx + dx / d * R; car.z = qz + dz / d * R; if (Math.abs(car.v) > 4) shake = .35; car.v *= -.25; }
    }
    for (const o of traffic) { const dx = car.x - o.c.position.x, dz = car.z - o.c.position.z, d2 = dx * dx + dz * dz; if (d2 < 9) { const d = Math.sqrt(d2) || .01; car.x = o.c.position.x + dx / d * 3; car.z = o.c.position.z + dz / d * 3; car.v *= -.3; shake = .3; } }
    for (const o of parked) { const dx = car.x - o.position.x, dz = car.z - o.position.z, d2 = dx * dx + dz * dz; if (d2 < 7) { const d = Math.sqrt(d2) || .01; car.x = o.position.x + dx / d * 2.65; car.z = o.position.z + dz / d * 2.65; car.v *= -.3; shake = .25; } }
    const lim = HALF + 8; car.x = Math.max(-lim, Math.min(lim, car.x)); car.z = Math.max(-lim, Math.min(lim, car.z));
  }
  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    if (!paused) {
      const k = input.keys, steer = Math.max(-1, Math.min(1, input.steer + (k.l ? 1 : 0) - (k.r ? 1 : 0)));
      const gas = input.gas || k.u ? 1 : 0, brake = input.brake || k.d ? 1 : 0;
      if (gas) car.v += 13 * dt; if (brake) car.v -= (car.v > 0 ? 22 : 8) * dt;
      if (!gas && !brake) car.v *= 1 - .9 * dt;
      car.v *= 1 - .08 * dt; car.v = Math.max(-8, Math.min(30, car.v));
      car.steer += (steer - car.steer) * Math.min(1, dt * 8);
      car.yaw += car.steer * 1.7 * dt * Math.max(-1, Math.min(1, car.v / 7)) * (1 - Math.min(.5, Math.abs(car.v) / 60));
      car.x += Math.sin(car.yaw) * car.v * dt; car.z += Math.cos(car.yaw) * car.v * dt;
      collide();
      for (const o of traffic) { o.t += o.v * o.dir * dt; if (o.t > HALF + 10) o.t = -HALF - 10; if (o.t < -HALF - 10) o.t = HALF + 10;
        if (o.alongZ) { o.c.position.set(roadAt(o.i) - o.dir * 3, 0, o.t); o.c.rotation.y = o.dir > 0 ? 0 : Math.PI; } else { o.c.position.set(o.t, 0, roadAt(o.i) + o.dir * 3); o.c.rotation.y = o.dir > 0 ? Math.PI / 2 : -Math.PI / 2; } }
      const T = hallSpots[target], dd = Math.hypot(T.x - car.x, T.z - car.z);
      if (dd < 9 && Math.abs(car.v) < 14) { car.v = 0; ask(T); }
    }
    hero.position.set(car.x, 0, car.z); hero.rotation.y = car.yaw; hero.rotation.z = -car.steer * Math.min(1, Math.abs(car.v) / 25) * .03;
    // camera
    fwd.set(Math.sin(car.yaw), 0, Math.cos(car.yaw));
    camPos.set(car.x, 3.7, car.z).addScaledVector(fwd, -9.5);
    const a = 1 - Math.exp(-dt * 5); cam.position.lerp(camPos, a);
    if (shake > 0) { shake -= dt; cam.position.x += (Math.random() - .5) * shake; cam.position.y += (Math.random() - .5) * shake; }
    camLook.set(car.x, 1.4, car.z).addScaledVector(fwd, 7); cam.lookAt(camLook);
    const f = 56 + Math.min(12, Math.abs(car.v) * .35); if (Math.abs(cam.fov - f) > .1) { cam.fov += (f - cam.fov) * a; cam.updateProjectionMatrix(); }
    sun.target.position.set(car.x, 0, car.z); sun.position.copy(sun.target.position).addScaledVector(sunDir, 140);
    const T = hallSpots[target]; beam.position.set(T.x, 45, T.z); ring.position.set(T.x, .25, T.z); ring.rotation.z += dt;
    r.render(S, cam);
    // HUD
    hudT += dt;
    if (hudT > .12) { hudT = 0;
      $("c3spd").textContent = Math.round(Math.abs(car.v) * 3.6);
      const dist = Math.round(Math.hypot(T.x - car.x, T.z - car.z));
      $("c3mis").innerHTML = `סעו אל <b>${api.esc(T.name)}</b> · ${dist} מ׳`;
      const ang = Math.atan2(T.x - car.x, T.z - car.z) - car.yaw; $("c3arrow").style.transform = `rotate(${-ang}rad)`;
      $("c3coins").textContent = `🪙 ${api.coins()}`;
      drawMap();
    }
    // יורדים רמה אוטומטית אם הטלפון מתקשה
    fpsT += dt; fpsN++;
    if (fpsT > 3) { const fps = fpsN / fpsT; fpsT = 0; fpsN = 0; if (fps < 32 && quality > 0) { quality = 0; r.shadowMap.enabled = false; hero.traverse(o => { o.castShadow = false; }); S.traverse(o => { if (o.material) o.material.needsUpdate = true; }); r.setPixelRatio(dpr()); resize(); } }
  }
  prog(1);
  $("c3load").remove(); $("c3hud").hidden = false;
  cam.position.set(car.x, 4, car.z + 10);
  raf = requestAnimationFrame(t => { last = t; frame(t); });
  const vis = () => { if (document.hidden) paused = true; else if ($("c3q").hidden) { paused = false; last = performance.now(); } };
  on(document, "visibilitychange", vis);

  return {
    stop() {
      alive = false; cancelAnimationFrame(raf); cleanups.forEach(f => f());
      S.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); } });
      r.dispose(); r.forceContextLoss && r.forceContextLoss();
    },
  };
}
