// מרוץ במכתש רמון: נוסעים בכביש מתפתל בין צוקי המכתש בשקיעה, עם המכונית שלכם מהמוסך.
// לכל שער יש ארבעה שערי אור, ובכל אחד תשובה אחרת לשאלה שלמעלה. עוברים בנתיב של התשובה הנכונה.
// תשובה נכונה = מטבעות ומהירות, טעות = מאבדים לב (3 לבבות). המכונית נוסעת לבד, אפשר לבלום כדי לחשוב.
// הכול נבנה בקוד: השטח (שכבות סלע צבעוניות כמו במכתש), הכביש והשערים. רק דגם המכונית נטען מקובץ
// (אותו דגם בלי לוגואים של ירושלים בתלת מימד: Car Concept, Eric Chadwick, CC BY 4.0).
// המראה (אוויר, עננים, סלע, טשטוש תנועה) מגיע מהמנוע המשותף js/real3d.js, כמו בכנפי נשרים.
// מהירות בטלפון: השטח בנוי מ-6 חתיכות שממוחזרות כשנוסעים קדימה, ונבנות כמה שורות בכל פריים כדי לא לקפוץ.
// שלוש רמות: 2 מלא (מחשב: הילת אור, הצללת פינות), 1 רגיל (טלפון: עננים ברזולוציה נמוכה, צללים), 0 חסכוני (בלי עננים, צללים ואבק).
// במצב חסכוני (TeirePerf.lite) מתחילים ב-0. אם הקצב נופל, יורדים רמה לבד.
import * as THREE from "../vendor/three/three.module.min.js";
import { GLTFLoader } from "../vendor/three/GLTFLoader.js";
import { mergeGeometries } from "../vendor/three/BufferGeometryUtils.js";
import { MeshoptDecoder } from "../vendor/three/meshopt_decoder.module.js";
import { makeAtmos, createPipe, cloudData, tex3D, noiseTexture, rockTexture, rng, dressCar } from "./real3d.js";

const LANES = 4, LANE_W = 3.4, ROAD_W = LANES * LANE_W + 2;   // 4 נתיבים
const laneU = i => (1.5 - i) * LANE_W;                         // נתיב 0 (תשובה א) הכי ימני על המסך
const CH_L = 160, CH_N = 6;                                      // חתיכות שטח
const TIERS = [
  { rows: 40, cols: 56, aa: 0, clouds: 0, dpr: 1 },
  { rows: 64, cols: 76, aa: 2, clouds: 3, steps: 20, mb: 6, ao: 0, bloom: false, dpr: 1.3 },
  { rows: 100, cols: 108, aa: 4, clouds: 2, steps: 40, mb: 9, ao: 12, bloom: true, dpr: 1.75 },
];
const CB = 700, CT = 1400;                                    // שכבת העננים
// שמש נמוכה מלפנים, אוויר מדברי יבש עם אבק חם באופק
const AT = makeAtmos({ sun: new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(81), THREE.MathUtils.degToRad(28)), turb: 3, ray: 1.25, fogA: 1500, fogH: 60, fogAll: 9000, low: [1.02, .84, .8], high: [.66, .8, 1] })
const GATE_GAP = 230, FIRST_GATE = 230;
const COLORS = ["#ffd400", "#38bdf8", "#f472b6", "#4ade80"];
const LETTERS = ["א", "ב", "ג", "ד"];
// מרכז הכביש כפונקציה של המרחק s
const cx = s => 26 * Math.sin(s / 95) + 11 * Math.sin(s / 41 + 1.3);
const dcx = s => 26 / 95 * Math.cos(s / 95) + 11 / 41 * Math.cos(s / 41 + 1.3);

// רעש פשוט (value noise) לשטח
function hash(x, y) { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y) => vnoise(x, y) * .55 + vnoise(x * 2.1, y * 2.1) * .3 + vnoise(x * 4.3, y * 4.3) * .15;
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// גובה השטח במרחק u מהכביש: רצפת חול, ואז צוקים מדורגים (שכבות), ושפת המכתש הרחוקה
function heightAt(u, s) {
  const a = Math.abs(u), side = u > 0 ? 1 : -1;
  const n = fbm(s / 60 + side * 9, a / 40);
  if (a < ROAD_W / 2 + 1) return 0;
  let h = sstep(ROAD_W / 2 + 1, 22, a) * (1.2 + n * 1.8);                     // שוליים
  const cliff = 22 + 30 * fbm(s / 120 + side * 3, 1.7);                       // גובה הצוק
  const start = 24 + 14 * vnoise(s / 70 + side * 5, 2.2);
  let c = sstep(start, start + 22, a) * cliff;
  c = Math.floor(c / 5.5) * 5.5 + Math.pow((c % 5.5) / 5.5, 3) * 5.5;            // מדרגות של שכבות סלע
  if (c > 0) { // ערוצים ורכסים קטנים שהמים חרצו בצוק
    const k = sstep(0, 9, c) * sstep(cliff + 3, cliff * .6, c), g = 1 - Math.abs(vnoise(s / 11 + side * 7, a / 60) * 2 - 1), g2 = 1 - Math.abs(vnoise(s / 4.3 + side * 3, a / 25) * 2 - 1);
    c -= k * (g * g * 5.5 + g2 * g2 * 1.8);
    c = Math.max(0, c);
  }
  h += c + sstep(70, 135, a) * (35 + 40 * n);                                 // שפת המכתש
  return h + (n - .5) * 1.4 * sstep(14, 30, a);
}
export async function start(root, api) {
  const lite0 = !!(window.TeirePerf && TeirePerf.lite);
  const forced = /[?&]flyq=([012])/.exec(location.search);
  let quality = forced ? +forced[1] : lite0 ? 0 : matchMedia("(pointer:coarse)").matches ? 1 : 2; // 0 חסכוני, 1 רגיל, 2 מלא
  let alive = true, raf = 0, paused = true;
  const cleanups = [];
  const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); cleanups.push(() => el.removeEventListener(ev, fn, o)); };

  root.innerHTML = `
    <div class="c3 rm" id="c3">
      <div class="c3-load" id="c3load"><b>יורדים למכתש רמון...</b><div class="c3-bar"><i id="c3prog"></i></div><small>בפעם הראשונה זה לוקח כמה שניות</small></div>
      <div class="c3-hud" id="c3hud" hidden>
        <div class="c3-top"><button class="c3-x" id="c3x" aria-label="יציאה">✕</button><span class="rm-lives" id="rmlives"></span><span class="c3-coins" id="c3coins"></span></div>
        <div class="rm-q" id="rmq" hidden><div class="rm-qh"><span id="rmscore"></span><span id="rmdist"></span></div><h3 id="rmqt"></h3><div class="rm-ans" id="rmans"></div></div>
        <div class="rm-toast" id="rmtoast" hidden></div>
        <div class="c3-spd"><b id="c3spd">0</b><small>קמ״ש</small></div>
        <div class="rm-ctl"><button class="rm-btn" id="rmr" aria-label="נתיב ימינה">▶</button><button class="c3-ped brake" id="c3brake" aria-label="בלם">◼</button><button class="rm-btn" id="rml" aria-label="נתיב שמאלה">◀</button></div>
        <div class="c3-credit">דגם המכונית: Car Concept, Eric Chadwick, CC BY 4.0</div>
      </div>
      <div class="c3-q" id="rmpanel" hidden></div>
    </div>`;
  const $ = id => root.querySelector("#" + id);
  const prog = p => { const e = $("c3prog"); if (e) e.style.width = Math.round(p * 100) + "%"; };
  prog(.05);

  // ---------- renderer ----------
  const host = $("c3");
  const r = new THREE.WebGLRenderer({ antialias: quality === 0, powerPreference: "high-performance" });
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = .62;
  r.shadowMap.enabled = quality > 0; r.shadowMap.type = THREE.PCFSoftShadowMap;
  host.prepend(r.domElement); r.domElement.className = "c3-canvas";
  const S = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(60, 1, .3, 3000);
  S.fog = new THREE.Fog("#000", 1, 2); // רק מדליק את האובך של real3d בכל החומרים
  const uTime = { value: 0 }, tNzL = noiseTexture(), tRock = rockTexture();
  // עננים, הצללה, טשטוש תנועה וצבע (רמות 1-2)
  let pipe = null, tShape = null, tDetail = null, lastW = 0, lastH = 0;
  async function ensureClouds() { if (tShape) return; const d = await cloudData(p => prog(.12 + p * .3)); if (!alive || tShape) return; tShape = tex3D(d.shape, 64); tDetail = tex3D(d.detail, 32); }
  function buildPipe() {
    if (pipe) { pipe.dispose(); pipe = null; }
    const T = TIERS[quality]; if (T.clouds && tShape) pipe = createPipe({ r, S, cam, T, atmos: AT, uTime, tNzL, tShape, tDetail, CB, CT, sharp: [11, 26], expo: .72, sat: 1.05 });
  }
  function resize() { const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight; lastW = w; lastH = h; r.setPixelRatio(Math.min(devicePixelRatio || 1, TIERS[quality].dpr)); r.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? 68 : 58; cam.updateProjectionMatrix(); buildPipe(); }
  on(window, "resize", () => { if ((host.clientWidth || innerWidth) !== lastW || (host.clientHeight || innerHeight) !== lastH) resize(); });

  // ---------- שמיים ושמש ----------
  AT.install(); cleanups.push(() => AT.restore());
  const sky = AT.addSky(r, S, 2600), sunDir = AT.SUN;
  const sun = new THREE.DirectionalLight(new THREE.Color(...AT.SUNC.map(v => Math.pow(v, .55))), 7.5); S.add(sun); S.add(sun.target);
  sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 300 });
  sun.shadow.mapSize.set(quality > 1 ? 2048 : 1024, quality > 1 ? 2048 : 1024); sun.shadow.radius = 3; sun.shadow.bias = -.0005; sun.shadow.normalBias = .05; sun.shadow.camera.updateProjectionMatrix();
  S.add(new THREE.HemisphereLight("#8ea6d0", "#a8653c", .5));
  prog(.12);
  if (TIERS[quality].clouds) await ensureClouds();
  if (!alive) return { stop() {} };

  // ---------- terrain chunks (ממוחזרות) ----------
  // סלע מדברי: שכבות צבע אופקיות לפי הגובה, דרדרת חול במדרונות המתונים, ובליטות משלושה כיוונים (בלי מריחה על הצוק)
  const rockPars = `#include <common>
    uniform sampler2D tNzL, tRock; varying vec3 vTW; varying vec3 vTN; vec3 tG; float tRough, tAO, tRA;
    float rdg(float v) { return 1. - abs(v * 2. - 1.); }
    vec2 tri(vec3 p, vec3 w, float s, float k) {
      vec3 q = p / s; vec4 a = texture(tRock, q.zy), b = texture(tRock, q.xz), c = texture(tRock, q.xy);
      tG += k * (vec3(0., a.g - .5, a.r - .5) * w.x + vec3(b.r - .5, 0., b.g - .5) * w.y + vec3(c.rg - .5, 0.) * w.z);
      return a.ba * w.x + b.ba * w.y + c.ba * w.z; }
    // the coloured beds of Makhtesh Ramon, bottom to top (linear)
    vec3 strata(float t) {
      const vec3 C[8] = vec3[8](vec3(.36,.115,.06), vec3(.56,.28,.12), vec3(.62,.44,.25), vec3(.31,.1,.05), vec3(.2,.095,.115), vec3(.64,.4,.19), vec3(.44,.17,.085), vec3(.66,.5,.31));
      t = mod(t, 8.); int i = int(t); float f = smoothstep(.72, 1., fract(t)); return mix(C[i], C[(i + 1) & 7], f); }`;
  const rockNormal = `{ vec3 gr = tG * 2.1 * tRA; gr -= tn * dot(gr, tn); normal = normalize((viewMatrix * vec4(normalize(tn - gr), 0.)).xyz); }`;
  function rockMat(small) {
    const m = new THREE.MeshStandardMaterial({ roughness: .95, envMapIntensity: 1.1 });
    m.onBeforeCompile = sh => {
      sh.uniforms.tNzL = { value: tNzL }; sh.uniforms.tRock = { value: tRock };
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vTW; varying vec3 vTN;")
        .replace("#include <project_vertex>", small ? "#include <project_vertex>\nvTW = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz; vTN = normalize(mat3(instanceMatrix) * objectNormal);" : "#include <project_vertex>\nvTW = transformed; vTN = objectNormal;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", rockPars)
        .replace("#include <color_fragment>", `
          vec3 tn = normalize(vTN), tw = pow(abs(tn), vec3(3.)); tw /= tw.x + tw.y + tw.z; tG = vec3(0.);
          float h = vTW.y, slope = 1. - tn.y, far = length(vTW - cameraPosition);
          float n1 = texture(tNzL, vTW.xz / 9000.).r, n2 = texture(tNzL, vTW.xz / 1500. + .4).r;
          vec3 wp = vTW * vec3(1., 1.5, 1.);
          vec2 q1 = tri(wp, tw, 46., 1.2), q2 = tri(wp + 17., tw, 11., 1.), q3 = tri(wp, tw, 2.7, .8 * smoothstep(130., 25., far));
          float cav = smoothstep(.2, .75, q1.x * .55 + q2.x * .45) * (.6 + q2.y * .8);
          vec3 rock = strata(h / 3.4 + n1 * 2.4 + (q1.x - .4) * .9) * mix(.42, 1.15, clamp(cav, 0., 1.)) * (.72 + .55 * q3.x);
          float line = rdg(fract(h * .9 + q2.x * .7 + n2)); rock *= .78 + .3 * smoothstep(.0, .5, line);
          vec3 sand = mix(vec3(.47, .26, .125), vec3(.62, .4, .215), n2 * .6 + q2.x * .5) * (.8 + .4 * q3.x);
          float peb = smoothstep(.62, .8, q3.x + (n2 - .5) * .2) * smoothstep(90., 20., far); sand = mix(sand, vec3(.3, .19, .13), peb * .6);
          float sw = ${small ? ".25 * smoothstep(.5, .1, slope)" : "smoothstep(.34, .14, slope + (q2.x - .4) * .35)"};
          diffuseColor.rgb = mix(rock, sand, sw); tRA = mix(1., .42, sw);
          tRough = mix(.86, .97, sw); tAO = mix(.5 + .5 * clamp(cav, 0., 1.), 1., sw * .8);`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = tRough;")
        .replace("#include <normal_fragment_maps>", rockNormal)
        .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= tAO; reflectedLight.indirectSpecular *= tAO * .5;");
    };
    return m;
  }
  const mTerr = rockMat(false);
  const chunks = [];
  let ROWS = 0, COLS = 0, US = [];
  const frameAt = s => { const d = dcx(s), L = Math.hypot(d, 1); return [cx(s), -1 / L, d / L]; };   // מרכז הכביש ווקטור ימינה
  // בונים חתיכה: כמה שורות בכל קריאה. rowsLeft קטן מ-0 = מוכן
  function startChunk(ch, s0) { ch.s0 = s0; ch.row = 0; ch.mesh.visible = ch.road.visible = false; }
  function stepChunk(ch, n) {
    if (ch.row < 0) return; const W = COLS + 1, G = ch.grid;
    for (; n > 0 && ch.row < ROWS + 3; n--, ch.row++) { const s = ch.s0 + (ch.row - 1) * CH_L / ROWS, [x0, rx, rz] = frameAt(s);
      for (let i = 0; i < W; i++) { const u = US[i], o = (ch.row * W + i) * 3; G[o] = x0 + rx * u; G[o + 1] = heightAt(u, s) - .05; G[o + 2] = s + rz * u; } }
    if (ch.row < ROWS + 3) return;
    const p = ch.geo.attributes.position, nr = ch.geo.attributes.normal;
    p.array.set(G.subarray(W * 3, W * 3 * (ROWS + 2)));
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i < W; i++) { // נורמל מהשכנים, גם מעבר לקצה: בלי תפר בין חתיכות
      const c = (j + 1) * W + i, a = (c - W) * 3, b = (c + W) * 3, l = (i ? c - 1 : c) * 3, q = (i < COLS ? c + 1 : c) * 3;
      const ax = G[b] - G[a], ay = G[b + 1] - G[a + 1], az = G[b + 2] - G[a + 2], bx = G[q] - G[l], by = G[q + 1] - G[l + 1], bz = G[q + 2] - G[l + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const L = Math.hypot(nx, ny, nz) * Math.sign(ny || 1); nr.setXYZ(j * W + i, nx / L, ny / L, nz / L); }
    p.needsUpdate = nr.needsUpdate = true; ch.geo.computeBoundingSphere();
    // הכביש של החתיכה
    const rp = ch.road.geometry.attributes.position, uv = ch.road.geometry.attributes.uv;
    for (let j = 0; j <= ROAD_N; j++) { const s = ch.s0 + j * CH_L / ROAD_N, [x0, rx, rz] = frameAt(s);
      for (let i = 0; i < 2; i++) { const u = (i ? 1 : -1) * ROAD_W / 2; rp.setXYZ(j * 2 + i, x0 + rx * u, .03, s + rz * u); uv.setXY(j * 2 + i, i, s / 24); } }
    rp.needsUpdate = uv.needsUpdate = true; ch.road.geometry.computeBoundingSphere();
    ch.row = -1; ch.mesh.visible = ch.road.visible = true;
  }
  const buildChunk = (ch, s0) => { startChunk(ch, s0); stepChunk(ch, 1e9); };
  const ROAD_N = 60;
  // כביש: אספלט עם אבנים קטנות, סדקים, טלאים וסימני צמיגים. קווים שחוקים וחול שנסחף מהשוליים
  const roadTex = (() => { const W = 512, H = 1024, rr = rng(5), C = m => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; }, cc = C(), hc = C(), x = cc.getContext("2d"), y = hc.getContext("2d");
    const d = x.createImageData(W, H), e = y.createImageData(W, H);
    for (let i = 0; i < W * H; i++) { const g = rr(), k = i * 4, v = 50 + g * g * 58; d.data[k] = v + 5; d.data[k + 1] = v + 1; d.data[k + 2] = v - 3; e.data[k] = e.data[k + 1] = e.data[k + 2] = 90 + g * 120; d.data[k + 3] = e.data[k + 3] = 255; }
    x.putImageData(d, 0, 0); y.putImageData(e, 0, 0); const px = W / ROAD_W;
    for (let k = 0; k < 9; k++) { x.fillStyle = `rgba(20,18,18,${.08 + rr() * .14})`; x.fillRect(rr() * W, rr() * H * .8, 40 + rr() * 120, 60 + rr() * 160); }
    for (let k = 0; k < LANES; k++) for (const o of [.95, 2.45]) { const lx = px * (1 + k * LANE_W + o), g = x.createLinearGradient(lx - 16, 0, lx + 16, 0); g.addColorStop(0, "rgba(16,14,14,0)"); g.addColorStop(.5, "rgba(16,14,14,.4)"); g.addColorStop(1, "rgba(16,14,14,0)"); x.fillStyle = g; x.fillRect(lx - 16, 0, 32, H); }
    const worn = (c, X, Y, w, h) => { x.fillStyle = c; x.fillRect(X, Y, w, h); x.fillStyle = "rgba(60,54,50,.55)"; for (let i = 0; i < w * h / 26; i++) x.fillRect(X + rr() * w, Y + rr() * h, 1 + rr() * 2, 1 + rr() * 3); };
    worn("#d8d2c2", px * .8, 0, px * .18, H); worn("#d8d2c2", W - px * .98, 0, px * .18, H);
    for (let k = 1; k < LANES; k++) worn("#d9ab3c", px * (1 + k * LANE_W) - px * .07, 0, px * .14, 440);
    for (const [c, st] of [[x, "rgba(14,12,12,.8)"], [y, "#000"]]) { const q = rng(9); c.strokeStyle = st; for (let k = 0; k < 16; k++) { c.lineWidth = .7 + q() * .7; c.beginPath(); let a = q() * W, b = q() * H; c.moveTo(a, b); for (let i = 0; i < 10; i++) { a += (q() - .5) * 60; b += q() * 34; c.lineTo(a, b); } c.stroke(); } }
    const T = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
    return { map: T(cc, true), bumpMap: T(hc) }; })();
  const mRoad = new THREE.MeshStandardMaterial({ ...roadTex, bumpScale: .22, roughness: .78, envMapIntensity: .9 });
  mRoad.onBeforeCompile = sh => { sh.uniforms.tNzL = { value: tNzL };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vTW; varying vec2 vRU;").replace("#include <project_vertex>", "#include <project_vertex>\nvTW = transformed; vRU = uv;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D tNzL; varying vec3 vTW; varying vec2 vRU;")
      .replace("#include <roughnessmap_fragment>", `float rn = texture(tNzL, vTW.xz / 900.).r * .55 + texture(tNzL, vTW.xz / 240.).r * .3 + texture(tNzL, vTW.xz / 60.).r * .15;
        float ed = abs(vRU.x * 2. - 1.), sa = smoothstep(.42, .62, rn * .55 + smoothstep(.72, 1., ed) * .5 + .06) ;
        diffuseColor.rgb *= .8 + .45 * rn; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5, .29, .145) * (.75 + .5 * rn), clamp(sa, 0., 1.) * .92);
        float roughnessFactor = mix(.62 + .25 * rn, .97, sa);`); };
  function buildTerrain() {
    ({ rows: ROWS, cols: COLS } = TIERS[quality]); US = []; for (let i = 0; i <= COLS; i++) { const t = i / COLS * 2 - 1; US.push(Math.sign(t) * Math.pow(Math.abs(t), 1.8) * 240); } // צפוף ליד הכביש, דליל רחוק
    const idx = []; for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) { const a = j * (COLS + 1) + i, b = a + 1, c = a + COLS + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    const cnt = (ROWS + 1) * (COLS + 1), at = k => new THREE.BufferAttribute(new Float32Array(cnt * 3), 3);
    for (let n = 0; n < CH_N; n++) {
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", at()); geo.setAttribute("normal", at()); geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, mTerr); mesh.receiveShadow = true; S.add(mesh);
      const rg = new THREE.BufferGeometry(), m = (ROAD_N + 1) * 2; rg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(m * 3), 3)); rg.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(m * 2), 2));
      rg.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(m * 3).map((v, i) => i % 3 === 1 ? 1 : 0), 3));
      const ri = []; for (let j = 0; j < ROAD_N; j++) { const a = j * 2; ri.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } rg.setIndex(ri);
      const road = new THREE.Mesh(rg, mRoad); road.receiveShadow = true; S.add(road);
      chunks.push({ geo, mesh, road, s0: 0, row: 0, grid: new Float32Array((ROWS + 3) * (COLS + 1) * 3) });
    }
  }
  buildTerrain();
  for (let n = 0; n < CH_N; n++) { buildChunk(chunks[n], (n - 1) * CH_L); prog(.42 + .15 * (n + 1) / CH_N); await new Promise(res => setTimeout(res, 0)); if (!alive) return { stop() {} }; }

  // ---------- סלעים, שיחים ועצי שיטה בצד הדרך (ממוחזרים קדימה) ----------
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v4 = new THREE.Vector3(), sc4 = new THREE.Vector3(), eu = new THREE.Euler();
  const sets = [];
  // N פריטים, אחד כל step מטרים; put(k, מקום בסדר, מטריצה)
  function scatter(geo, mat, N, step, off, scale, sink, shadow) {
    const mesh = new THREE.InstancedMesh(geo, mat, N); mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.frustumCulled = false; S.add(mesh);
    const E = { mesh, s: new Float32Array(N), step, N, place(k) { const id = Math.round(E.s[k] / step), h1 = hash(id, 3.1 + off), h2 = hash(id, 7.7 + off), s = E.s[k] + h2 * step, side = hash(id, 1.3 + off) < .5 ? -1 : 1, u = side * (ROAD_W / 2 + off + h1 * h1 * (off > 5 ? 26 : 15)), [x0, rx, rz] = frameAt(s), z = scale(h2, h1);
      mesh.setMatrixAt(k, m4.compose(v4.set(x0 + rx * u, heightAt(u, s) - z * sink, s + rz * u), q4.setFromEuler(eu.set(mat === mRockS ? h1 * 6 : 0, h2 * 40, 0)), sc4.set(z * (.8 + h1 * .5), z * (mat === mRockS ? .75 : 1), z)))
      mesh.instanceMatrix.needsUpdate = true; }, reset() { for (let k = 0; k < N; k++) { E.s[k] = k * step - 20; E.place(k); } } };
    E.reset(); sets.push(E); return E;
  }
  const mRockS = rockMat(true);
  const rockGeo = new THREE.IcosahedronGeometry(1, 3); { const p = rockGeo.attributes.position; // אבן זוויתית: חותכים כדור במישורים אקראיים
    const rr = rng(21), pl = Array.from({ length: 11 }, () => new THREE.Vector3(rr() - .5, rr() - .5, rr() - .5).normalize()), dd = pl.map(() => .55 + rr() * .3);
    for (let i = 0; i < p.count; i++) { v4.fromBufferAttribute(p, i); pl.forEach((n, k) => { const q = v4.dot(n) - dd[k]; if (q > 0) v4.addScaledVector(n, -q * .92); }); p.setXYZ(i, v4.x, v4.y, v4.z); } rockGeo.computeVertexNormals(); }
  const leafT = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d"), rr = rng(3);
    for (let i = 0; i < 26; i++) { const a = -Math.PI / 2 + (rr() - .5) * 2.4, l = 40 + rr() * 70; x.strokeStyle = "#5b4630"; x.lineWidth = 1.4; x.beginPath(); x.moveTo(64, 126); const ex = 64 + Math.cos(a) * l, ey = 126 + Math.sin(a) * l; x.quadraticCurveTo(64 + Math.cos(a) * l * .3, 100, ex, ey); x.stroke();
      for (let k = 0; k < 16; k++) { const t = .35 + rr() * .7; x.fillStyle = `rgb(${95 + rr() * 60},${98 + rr() * 45},${50 + rr() * 26})`; x.beginPath(); x.ellipse(64 + (ex - 64) * t + (rr() - .5) * 12, 126 + (ey - 126) * t + (rr() - .5) * 12, 3.4, 1.7, rr() * 3, 0, 7); x.fill(); } }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const mLeaf = new THREE.MeshStandardMaterial({ map: leafT, alphaTest: .4, side: THREE.DoubleSide, roughness: .95 }), mBark = new THREE.MeshStandardMaterial({ color: "#5d4632", roughness: 1 });
  const cards = (list) => { const g = new THREE.BufferGeometry(), P = [], N = [], U = [], I = []; const a = new THREE.Vector3(), b = new THREE.Vector3(); for (const [x, y, z, w, h, ry, rx] of list) { eu.set(rx, ry, 0, "YXZ"); a.set(w / 2, 0, 0).applyEuler(eu); b.set(0, h, 0).applyEuler(eu); const o = P.length / 3;
      for (const [i, j] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push(x + a.x * i + b.x * j, y + a.y * i + b.y * j, z + a.z * i + b.z * j); N.push(x * .25, 1, z * .25); U.push((i + 1) / 2, j); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.normalizeNormals(); return g; };
  scatter(rockGeo, mRockS, 170, 5.5, 1.2, (a, b) => .14 + Math.pow(a, 5) * 1.9, .15, true);
  scatter(cards([0, 1, 2, 3, 4].map(k => [0, 0, 0, 1.3, .8, k * 1.257, (k % 2) * .35])), mLeaf, 90, 10, 1.4, a => .5 + a * .8, .02, true);
  { // עץ שיטה: גזע מתפצל וצמרת שטוחה כמו מטרייה
    const rr = rng(8), L = []; for (let i = 0; i < 120; i++) { const a = rr() * 6.28, q = Math.sqrt(rr()) * 2.6; L.push([Math.cos(a) * q, 3 + (1 - q * q / 7) * .75 + (rr() - .5) * .3, Math.sin(a) * q, 1.3, 1, rr() * 6.28, (rr() - .5) * 2.4]); }
    const tr = [], pushC = (x0, y0, z0, x1, y1, z1, r0, r1) => { const g = new THREE.CylinderGeometry(r1, r0, 1, 7, 1), d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), l = d.length(); g.scale(1, l, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); tr.push(g); };
    pushC(0, -.3, 0, .12, 1.3, .05, .17, .13); for (let k = 0; k < 5; k++) { const a = k * 1.26; pushC(.12, 1.25, .05, Math.cos(a) * 1.5, 3.2, Math.sin(a) * 1.5, .1, .03); }
    const A = scatter(cards(L), mLeaf, 12, 78, 6.5, a => .8 + a * .5, .02, true), B = scatter(mergeGeometries(tr), mBark, 12, 78, 6.5, a => .8 + a * .5, .02, true); void A; void B; }
  prog(.6);

  // ---------- המכונית ----------
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const base = import.meta.url.replace(/js\/ramon3d\.js.*$/, "");
  const gl = await loader.loadAsync(base + "assets/city3d/car.glb");
  if (!alive) return { stop() {} };
  prog(.8);
  const blobT = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, "rgba(0,0,0,.85)"); g.addColorStop(.6, "rgba(0,0,0,.55)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const hero = dressCar(gl.scene, api.paint || "#d61f26", true, new THREE.MeshBasicMaterial({ map: blobT, transparent: true, depthWrite: false }));
  S.add(hero);
  // אורות בלמים זוהרים מאחור
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.5, .12, .05), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff2a2a").multiplyScalar(2), toneMapped: false }));
  tail.position.set(0, .85, -2.33); tail.visible = false; hero.add(tail);

  // ---------- אבק מאחורי המכונית ----------
  const DUST = 150, dsP = new Float32Array(DUST * 3), dsA = new Float32Array(DUST * 3), dsV = new Float32Array(DUST * 3); let dustK = 0, dustT = 0;
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute("position", new THREE.BufferAttribute(dsP, 3)); dustGeo.setAttribute("aS", new THREE.BufferAttribute(dsA, 3)); // גודל, שקיפות, זרע
  const dust = new THREE.Points(dustGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { tNzL: { value: tNzL }, uH: { value: 800 } },
    vertexShader: "attribute vec3 aS; varying vec2 vS; uniform float uH; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); float d = -m.z; vS = vec2(aS.y * smoothstep(1.5, 6., d), aS.z); gl_Position = projectionMatrix * m; gl_PointSize = min(aS.x * uH * projectionMatrix[1][1] * .5 / max(d, .1), 700.); }",
    fragmentShader: `uniform sampler2D tNzL; varying vec2 vS; void main(){ vec2 q = gl_PointCoord - .5; float r = length(q) * 2.;
      float n = texture2D(tNzL, q * .03 + vS.y).r * .6 + texture2D(tNzL, q * .08 + vS.y * 2.).r * .4, a = smoothstep(1., .1, r + (n - .5) * .8) * vS.x; if (a < .004) discard;
      gl_FragColor = vec4(mix(vec3(.42, .25, .14), vec3(.95, .66, .42), clamp(n * .7 + .55 - gl_PointCoord.y * .6, 0., 1.)), a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));
  dust.frustumCulled = false; dust.renderOrder = 4; dust.visible = quality > 0; S.add(dust);

  // ---------- שערים ----------
  const postGeo = new THREE.BoxGeometry(.24, 6, .24), panelGeo = new THREE.PlaneGeometry(LANE_W - .25, 2.4);
  const glowMats = COLORS.map(c => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.8), toneMapped: false }));
  const gateGroup = new THREE.Group(); S.add(gateGroup);
  const arches = COLORS.map((c, i) => {
    const g = new THREE.Group();
    for (const sx of [-1, 1]) { const p = new THREE.Mesh(postGeo, glowMats[i]); p.position.set(sx * (LANE_W / 2 - .12), 3, 0); g.add(p); }
    const cv = document.createElement("canvas"); cv.width = 512; cv.height = 360;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const panel = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.DoubleSide }));
    panel.position.set(0, 4.7, 0); panel.rotation.y = Math.PI; g.add(panel); // פונה אל המכונית שמגיעה מאחור
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W - .4, 1.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.3), transparent: true, opacity: .45, toneMapped: false, depthWrite: false }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = .06; g.add(floor);
    g.position.x = -laneU(i); // בתוך הקבוצה: x שלילי = ימינה כשמסתכלים קדימה
    gateGroup.add(g);
    return { g, cv, tex, panel, floor };
  });
  function paintPanel(a, i, text) {
    const x = a.cv.getContext("2d"), W = a.cv.width, H = a.cv.height;
    x.clearRect(0, 0, W, H); x.fillStyle = "rgba(14,12,20,.86)"; x.beginPath(); if (x.roundRect) x.roundRect(6, 6, W - 12, H - 12, 26); else x.rect(6, 6, W - 12, H - 12); x.fill();
    x.lineWidth = 10; x.strokeStyle = COLORS[i]; x.stroke();
    x.fillStyle = COLORS[i]; x.beginPath(); x.arc(W - 58, 58, 38, 0, 7); x.fill();
    x.fillStyle = "#14101c"; x.font = "900 50px Rubik, Heebo, Arial"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(LETTERS[i], W - 58, 62);
    x.direction = "rtl"; x.textAlign = "right"; x.fillStyle = "#fff";
    let fs = 120, lines = [];
    for (; fs >= 26; fs -= 4) { x.font = `800 ${fs}px Rubik, Heebo, Arial`; lines = wrap(x, text, W - 60); if (lines.length * fs * 1.15 <= H - 110 && lines.length <= 3) break; }
    const lh = fs * 1.15, top = 100 + (H - 124 - lines.length * lh) / 2 + lh / 2;
    x.textBaseline = "middle"; lines.slice(0, 5).forEach((ln, k) => x.fillText(ln, W - 30, top + k * lh));
    a.tex.needsUpdate = true;
  }
  function wrap(x, text, maxW) {
    const words = String(text).split(/\s+/), out = []; let cur = "";
    for (const w of words) { const t = cur ? cur + " " + w : w; if (x.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; }
    if (cur) out.push(cur); return out;
  }
  function placeGate(s) {
    const x0 = cx(s), d = dcx(s);
    gateGroup.position.set(x0, 0, s); gateGroup.rotation.y = Math.atan2(d, 1);
  }
  prog(.9);

  // ---------- מצב המשחק ----------
  const car = { s: 0, u: laneU(1), tu: laneU(1), v: 0, lean: 0 };
  let passedS = -1e9, lives = 3, score = 0, streak = 0, gateS = FIRST_GATE, q = null, shake = 0, brake = 0, keysB = 0, over = false, flash = 0, flashC = null;
  const BASE_V = 21;
  const curLane = () => { let b = 0; for (let i = 1; i < LANES; i++) if (Math.abs(car.u - laneU(i)) < Math.abs(car.u - laneU(b))) b = i; return b; };
  function newQuestion() {
    q = api.question(); if (!q) return;
    $("rmqt").textContent = q.question;
    $("rmans").innerHTML = q.answers.map((a, i) => `<span class="rm-a" style="--c:${COLORS[i]}"><b>${LETTERS[i]}</b>${api.esc(a)}</span>`).join("");
    $("rmq").hidden = false;
    arches.forEach((a, i) => { paintPanel(a, i, q.answers[i]); a.g.visible = true; a.g.scale.setScalar(1); });
    placeGate(gateS); gateGroup.visible = true;
  }
  function toast(html, ok) { const t = $("rmtoast"); t.innerHTML = html; t.className = "rm-toast " + (ok ? "ok" : "bad"); t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ok ? 1400 : 3200); }
  function passGate() {
    const lane = curLane(), ok = lane === q.correct;
    if (ok) {
      score++; streak++; api.reward(3); toast(`✔ נכון! +3🪙${streak >= 3 ? ` · 🔥 ${streak} ברצף` : ""}`, true);
      car.v += 4; flash = .6; flashC = q.correct;
    } else {
      lives--; streak = 0; shake = .6; car.v *= .45; flash = .6; flashC = q.correct;
      toast(`✘ התשובה הנכונה: <b>${LETTERS[q.correct]}</b> ${api.esc(q.answers[q.correct])}${q.source ? `<br><small>📖 ${api.esc(q.source)}</small>` : ""}`, false);
    }
    arches.forEach((a, i) => { if (i !== q.correct) a.g.visible = false; });
    passedS = gateS; updateHud();
    if (lives <= 0) return gameOver();
    gateS += GATE_GAP + Math.min(60, car.v * 1.2);
    setTimeout(() => { if (alive && !over) newQuestion(); }, 650);
  }
  function updateHud() {
    $("rmlives").textContent = "❤️".repeat(Math.max(0, lives)) + "🖤".repeat(3 - Math.max(0, lives));
    $("c3coins").textContent = `🪙 ${api.coins()}`;
    $("rmscore").textContent = `🏁 ${score} שערים`;
  }
  function gameOver() {
    over = true; $("rmq").hidden = true;
    const best = api.best(score);
    const p = $("rmpanel");
    p.innerHTML = `<div class="c3-qcard rm-end"><h2>🏜️ המרוץ נגמר</h2><p class="rm-big">${score}</p><p>שערים נכונים${best.isNew && score ? " · 🏆 שיא חדש!" : ` · השיא שלכם: ${best.best}`}</p>
      <p class="small">+${score * 3}🪙 נוספו לכם</p><button class="c3-go" id="rmagain">🔁 עוד מרוץ</button><button class="c3-a rm-exit" id="rmexit">חזרה למפה</button></div>`;
    p.hidden = false;
    $("rmagain").onclick = () => { p.hidden = true; reset(); };
    $("rmexit").onclick = () => api.exit();
  }
  function reset() {
    lives = 3; score = 0; streak = 0; over = false; car.s = 0; car.v = 0; car.u = car.tu = laneU(1); gateS = FIRST_GATE;
    chunks.forEach((ch, n) => buildChunk(ch, (n - 1) * CH_L)); sets.forEach(E => E.reset());
    updateHud(); newQuestion(); paused = false; last = performance.now();
  }
  if (/c3debug/.test(location.search)) window.__rm = { car, get q() { return q; }, get gateS() { return gateS; }, get lives() { return lives; }, get score() { return score; }, lane: i => { car.tu = car.u = laneU(i); }, laneU, get quality() { return quality; }, r, tick, cam, snap() { chunks.forEach((ch, n) => buildChunk(ch, (Math.floor(car.s / CH_L) - 1 + n) * CH_L)); sets.forEach(E => { const b = Math.floor(car.s / E.step) - 2; for (let k = 0; k < E.N; k++) { E.s[k] = (b + k) * E.step; E.place(k); } }); posAt(car.s - 8.5, car.u * .6, cam.position); cam.position.y = 3.3; } };

  // ---------- שליטה ----------
  const step = d => { const i = Math.max(0, Math.min(LANES - 1, curLaneT() + d)); car.tu = laneU(i); };
  const curLaneT = () => { let b = 0; for (let i = 1; i < LANES; i++) if (Math.abs(car.tu - laneU(i)) < Math.abs(car.tu - laneU(b))) b = i; return b; };
  on(window, "keydown", e => {
    if (e.code === "ArrowRight" || e.code === "KeyD") { step(-1); e.preventDefault(); }
    else if (e.code === "ArrowLeft" || e.code === "KeyA") { step(1); e.preventDefault(); }
    else if (e.code === "ArrowDown" || e.code === "KeyS" || e.code === "Space") { keysB = 1; e.preventDefault(); }
    else if (e.code === "Escape") api.exit();
  });
  on(window, "keyup", e => { if (e.code === "ArrowDown" || e.code === "KeyS" || e.code === "Space") keysB = 0; });
  // גרירה על המסך: האצבע מזיזה את המכונית בין הנתיבים
  let dId = null, dX = 0, dU = 0;
  on(host, "pointerdown", e => { if (e.target.closest("button, .c3-qcard")) return; dId = e.pointerId; dX = e.clientX; dU = car.tu; });
  on(host, "pointermove", e => { if (e.pointerId !== dId) return; const w = host.clientWidth || 360; car.tu = Math.max(laneU(3), Math.min(laneU(0), dU - (e.clientX - dX) / w * 4 * LANE_W)); });
  const dUp = e => { if (e.pointerId !== dId) return; dId = null; car.tu = laneU(curLaneT()); };
  on(host, "pointerup", dUp); on(host, "pointercancel", dUp);
  on($("rmr"), "click", () => step(-1)); on($("rml"), "click", () => step(1));
  const bb = $("c3brake");
  on(bb, "pointerdown", e => { brake = 1; bb.classList.add("on"); try { bb.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } e.preventDefault(); });
  const bUp = () => { brake = 0; bb.classList.remove("on"); }; on(bb, "pointerup", bUp); on(bb, "pointercancel", bUp);
  on($("c3x"), "click", () => api.exit());

  // ---------- לולאה ----------
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  let last = performance.now(), fpsT = 0, fpsN = 0, hudT = 0;
  const posAt = (s, u, out) => { const x0 = cx(s), d = dcx(s), L = Math.hypot(d, 1); return out.set(x0 - u / L, 0, s + d * u / L); };
  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    tick(dt, now);
  }
  function tick(dt, now) {
    if (!paused && !over) {
      const want = (brake || keysB) ? 9 : BASE_V + Math.min(16, score * 1.1);
      car.v += (want - car.v) * Math.min(1, dt * ((brake || keysB) ? 2.2 : .8));
      car.s += car.v * dt;
      const du = car.tu - car.u, mv = Math.sign(du) * Math.min(Math.abs(du), dt * 14);
      car.u += mv; car.lean += ((mv / Math.max(dt, .001)) / 14 - car.lean) * Math.min(1, dt * 8);
      if (q && car.s >= gateS) passGate();
      // מחזור השטח
      for (const ch of chunks) if (ch.row < 0 && ch.s0 + CH_L < car.s - 60) { startChunk(ch, ch.s0 + CH_N * CH_L); break; }
      for (const ch of chunks) if (ch.row >= 0) { stepChunk(ch, 5); break; }
      for (const E of sets) for (let k = 0; k < E.N; k++) if (E.s[k] < car.s - 24 - E.step) { E.s[k] += E.N * E.step; E.place(k); }
    }
    // מכונית
    posAt(car.s, car.u, hero.position);
    const yaw = Math.atan2(dcx(car.s), 1);
    hero.rotation.set(0, yaw - car.lean * .12, 0); hero.children[0].rotation.z = -car.lean * .04;
    tail.visible = !!(brake || keysB);
    // מצלמה מאחור
    posAt(car.s - 8.5, car.u * .6, camPos); camPos.y = 3.3;
    const a = 1 - Math.exp(-dt * 6); cam.position.lerp(camPos, a);
    if (shake > 0) { shake -= dt; cam.position.x += (Math.random() - .5) * shake; cam.position.y += (Math.random() - .5) * shake; }
    posAt(car.s + 12, car.u * .4, camLook); camLook.y = 1.6; cam.lookAt(camLook);
    // אבק
    if (dust.visible) {
      dust.material.uniforms.uH.value = r.domElement.height; dustT += paused ? 0 : dt * Math.min(1, car.v / 20) * (Math.abs(car.tu - car.u) > .2 ? 60 : 26);
      for (; dustT > 1; dustT--) { const o = (dustK++ % DUST) * 3, sx = (dustK % 2 ? 1 : -1) * .8 + (Math.random() - .5) * .3;
        dsP[o] = hero.position.x + sx * Math.cos(yaw) - Math.sin(yaw) * 2; dsP[o + 1] = .15; dsP[o + 2] = hero.position.z - sx * Math.sin(yaw) - Math.cos(yaw) * 2;
        dsA[o] = .5 + Math.random() * .4; dsA[o + 1] = .16; dsA[o + 2] = Math.random(); dsV[o] = (Math.random() - .5) * 1.6; dsV[o + 1] = .5 + Math.random() * .9; dsV[o + 2] = car.v * .25; }
      for (let k = 0; k < DUST; k++) { const o = k * 3; if (dsA[o + 1] <= 0) continue; dsA[o] += dt * 2.2; dsA[o + 1] = Math.max(0, dsA[o + 1] - dt * .12); dsV[o + 2] *= 1 - dt * 2; for (let c = 0; c < 3; c++) dsP[o + c] += dsV[o + c] * dt; }
      dustGeo.attributes.position.needsUpdate = dustGeo.attributes.aS.needsUpdate = true;
    }
    // שער: הבהוב של הנכון אחרי מעבר
    if (flash > 0) { flash -= dt; const A = arches[flashC]; if (A) A.g.scale.setScalar(1 + (.6 - flash) * .25); }
    if (car.s > passedS + 2.5 && car.s < passedS + 400 && gateGroup.position.z < car.s) gateGroup.visible = false; // לא לעבור עם המצלמה דרך השער
    arches.forEach((A, i) => { A.floor.material.opacity = .35 + .2 * Math.sin(now / 200 + i); });
    sun.target.position.copy(hero.position); sun.position.copy(hero.position).addScaledVector(sunDir, 150);
    sky.position.copy(cam.position); uTime.value = now / 1000;
    if (pipe) pipe.render(dt, { mb: .7, boost: flash > 0 && car.v > BASE_V ? .4 : 0 }); else { AT.install(); r.setRenderTarget(null); r.render(S, cam); }
    hudT += dt;
    if (hudT > .12) { hudT = 0;
      $("c3spd").textContent = Math.round(car.v * 3.6);
      if (q && !over) $("rmdist").textContent = `${Math.max(0, Math.round(gateS - car.s))} מ׳ לשער`;
    }
    fpsT += dt; fpsN++;
    if (fpsT > 3) { const fps = fpsN / fpsT; fpsT = 0; fpsN = 0; if (fps < 32 && quality > 0 && !paused && !window.__rm) { quality--;
      if (quality === 0) { r.shadowMap.enabled = false; dust.visible = false; S.traverse(o => { if (o.material) o.material.needsUpdate = true; }); }
      resize(); } }
  }
  resize();
  prog(1);
  $("c3load").remove(); $("c3hud").hidden = false;
  posAt(-8.5, 0, cam.position); cam.position.y = 3.3;
  updateHud();
  // מסך פתיחה קצר
  const p = $("rmpanel");
  p.innerHTML = `<div class="c3-qcard rm-start"><h2>🏜️ מרוץ במכתש רמון</h2>
    <p>המכונית נוסעת לבד. למעלה שאלה, ולפני כל שער יש <b>ארבעה שערי אור</b>, אחד לכל תשובה.</p>
    <p>עברו לנתיב של התשובה הנכונה: <b>גוררים את האצבע</b> ימינה ושמאלה, או לוחצים ◀ ▶ (במחשב: החצים). כפתור ◼ בולם, כדי שיהיה זמן לחשוב.</p>
    <p>נכון = +3🪙 ומהירות. טעות = מאבדים ❤️. שלושה לבבות.</p>
    <button class="c3-go" id="rmgo">🏁 יוצאים לדרך!</button></div>`;
  p.hidden = false;
  $("rmgo").onclick = () => { p.hidden = true; newQuestion(); paused = false; last = performance.now(); };
  if (!window.__rm) raf = requestAnimationFrame(t => { last = t; frame(t); }); else tick(1 / 60, 1000);
  const vis = () => { if (document.hidden) paused = true; else if ($("rmpanel").hidden) { paused = false; last = performance.now(); } };
  on(document, "visibilitychange", vis);

  return {
    stop() {
      alive = false; cancelAnimationFrame(raf); cleanups.forEach(f => f()); clearTimeout(toast.t); if (pipe) pipe.dispose(); [tNzL, tRock, tShape, tDetail].forEach(t => t && t.dispose()); if (S.environment) S.environment.dispose();
      S.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { if (m.map) m.map.dispose(); if (m.bumpMap) m.bumpMap.dispose(); m.dispose(); }); } });
      r.dispose(); r.forceContextLoss && r.forceContextLoss();
    },
  };
}
