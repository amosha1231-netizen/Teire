// מרוץ במכתש רמון: נוסעים בכביש מתפתל בין צוקי המכתש בשקיעה, עם המכונית שלכם מהמוסך.
// לכל שער יש ארבעה שערי אור, ובכל אחד תשובה אחרת לשאלה שלמעלה. עוברים בנתיב של התשובה הנכונה.
// תשובה נכונה = מטבעות ומהירות, טעות = מאבדים לב (3 לבבות). המכונית נוסעת לבד, אפשר לבלום כדי לחשוב.
// הכול נבנה בקוד: השטח (שכבות סלע צבעוניות כמו במכתש), הכביש והשערים. רק דגם המכונית נטען מקובץ
// (אותו דגם בלי לוגואים של ירושלים בתלת מימד: Car Concept, Eric Chadwick, CC BY 4.0).
// מהירות בטלפון: השטח בנוי מ-4 חתיכות שממוחזרות כשנוסעים קדימה (בלי ליצור זבל לזיכרון),
// שלוש רמות: 2 מלא (הילת אור, צבעי שקיעה כמו בצילום), 1 רגיל (צללים), 0 חסכוני (בלי צללים ואבק).
// במצב חסכוני (TeirePerf.lite) מתחילים ב-0. אם הקצב נופל, יורדים רמה לבד.
import * as THREE from "../vendor/three/three.module.min.js";
import { GLTFLoader } from "../vendor/three/GLTFLoader.js";
import { MeshoptDecoder } from "../vendor/three/meshopt_decoder.module.js";
import { EffectComposer } from "../vendor/three/EffectComposer.js";
import { RenderPass } from "../vendor/three/RenderPass.js";
import { UnrealBloomPass } from "../vendor/three/UnrealBloomPass.js";
import { OutputPass } from "../vendor/three/OutputPass.js";
import { ShaderPass } from "../vendor/three/ShaderPass.js";

const LANES = 4, LANE_W = 3.4, ROAD_W = LANES * LANE_W + 2;   // 4 נתיבים
const laneU = i => (1.5 - i) * LANE_W;                         // נתיב 0 (תשובה א) הכי ימני על המסך
const CH_L = 160, CH_N = 6, ROWS = 40, COLS = 56;              // חתיכות שטח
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
  h += c + sstep(70, 135, a) * (35 + 40 * n);                                 // שפת המכתש
  return h + (n - .5) * 1.4 * sstep(14, 30, a);
}
// צבעי השכבות של מכתש רמון: אדום, אוקר, קרם, סגול, חום
const STRATA = ["#b4553a", "#d99a5e", "#efd6a8", "#a24f2e", "#7e4a62", "#e2b77a", "#c46c44", "#f1e0bd"].map(c => new THREE.Color(c));
const SAND = new THREE.Color("#c8915c"), SAND2 = new THREE.Color("#b07a4a");

export async function start(root, api) {
  const lite0 = !!(window.TeirePerf && TeirePerf.lite);
  let quality = lite0 ? 0 : 2; // 0 חסכוני, 1 רגיל, 2 מלא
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
  const r = new THREE.WebGLRenderer({ antialias: quality > 0, powerPreference: "high-performance" });
  const dpr = () => Math.min(devicePixelRatio || 1, quality > 1 ? 1.75 : quality > 0 ? 1.4 : 1);
  r.setPixelRatio(dpr());
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = .55;
  r.shadowMap.enabled = quality > 0; r.shadowMap.type = THREE.PCFSoftShadowMap;
  host.prepend(r.domElement); r.domElement.className = "c3-canvas";
  const S = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(60, 1, .3, 1400);
  // אפקטים (רק ברמה המלאה): הילה עדינה סביב השערים והשמש, צבעי שעת זהב ושוליים כהים, כמו בצילום
  let comp = null;
  const GRADE = { uniforms: { tDiffuse: { value: null } }, vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "uniform sampler2D tDiffuse;varying vec2 vUv;void main(){vec4 c=texture2D(tDiffuse,vUv);vec3 l=c.rgb;float g=dot(l,vec3(.299,.587,.114));l+=mix(vec3(-.015,.0,.03),vec3(.035,.012,-.02),smoothstep(.1,.8,g));l=mix(vec3(g),l,1.14);l=(l-.5)*1.07+.5;vec2 d=vUv-.5;l*=1.-dot(d,d)*.6;gl_FragColor=vec4(clamp(l,0.,1.),c.a);}" };
  function makeComp() {
    if (comp) { comp.dispose(); comp = null; }
    if (quality < 2) return;
    comp = new EffectComposer(r); comp.addPass(new RenderPass(S, cam));
    const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight;
    comp.addPass(new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), .3, .5, .92)); comp.addPass(new OutputPass()); comp.addPass(new ShaderPass(GRADE));
  }
  function resize() { const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight; r.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? 68 : 58; cam.updateProjectionMatrix(); if (comp) { comp.setPixelRatio(r.getPixelRatio()); comp.setSize(w, h); } }
  resize(); on(window, "resize", resize);

  // ---------- sky: שקיעה מדברית ----------
  // שמיים: מעבר מכחול עמוק למעלה לכתום-ורוד חם באופק, הילה סביב השמש (shader קטן וזול)
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(84), THREE.MathUtils.degToRad(28));
  const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: sunDir } },
    vertexShader: "varying vec3 vP;void main(){vP=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}",
    fragmentShader: "uniform vec3 sunDir;varying vec3 vP;void main(){vec3 d=normalize(vP);float h=clamp(d.y,0.,1.);float s=max(dot(d,sunDir),0.);vec3 zen=vec3(.04,.12,.38),hor=vec3(1.,.55,.32),mid=vec3(.42,.45,.78);vec3 c=mix(hor,mid,smoothstep(0.,.2,h));c=mix(c,zen,smoothstep(.2,.85,h));c+=vec3(1.,.5,.22)*pow(s,5.)*1.+vec3(1.,.78,.5)*pow(s,40.)*1.6+vec3(30.,20.,12.)*pow(s,1500.);c=mix(c,vec3(.92,.6,.42),clamp(-d.y*4.,0.,1.));gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), skyMat); sky.frustumCulled = false; S.add(sky);
  const pm = new THREE.PMREMGenerator(r);
  { const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(sky.geometry, skyMat)); S.environment = pm.fromScene(envScene, .02).texture; } pm.dispose();
  const sun = new THREE.DirectionalLight("#ffb27a", 7); S.add(sun); S.add(sun.target);
  sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 300 });
  sun.shadow.mapSize.set(quality > 1 ? 2048 : 1024, quality > 1 ? 2048 : 1024); sun.shadow.radius = 3; sun.shadow.bias = -.0005; sun.shadow.normalBias = .05; sun.shadow.camera.updateProjectionMatrix();
  S.add(new THREE.HemisphereLight("#9fb6e0", "#7a4a2a", .7));
  S.fog = new THREE.Fog("#e7a77c", 140, 620);
  prog(.15);

  // ---------- terrain chunks (ממוחזרות) ----------
  const mTerr = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, flatShading: true });
  // עמודות לא אחידות: צפוף ליד הכביש, דליל רחוק
  const US = []; for (let i = 0; i <= COLS; i++) { const t = i / COLS * 2 - 1; US.push(Math.sign(t) * Math.pow(Math.abs(t), 1.8) * 240); }
  const chunks = [];
  const col = new THREE.Color();
  function buildChunk(ch, s0) {
    ch.s0 = s0;
    const p = ch.geo.attributes.position, c = ch.geo.attributes.color;
    for (let j = 0; j <= ROWS; j++) {
      const s = s0 + j * CH_L / ROWS, x0 = cx(s), d = dcx(s), L = Math.hypot(d, 1), rx = -1 / L, rz = d / L; // וקטור ימינה
      for (let i = 0; i <= COLS; i++) {
        const u = US[i], h = heightAt(u, s), k = j * (COLS + 1) + i;
        p.setXYZ(k, x0 + rx * u, h - .05, s + rz * u);
        const a = Math.abs(u);
        if (h < 2.5 && a < 40) col.copy(SAND).lerp(SAND2, vnoise(s / 8, u / 8) * .7);
        else { const band = Math.floor((h + 2 * vnoise(s / 30, u / 30)) / 2.75); col.copy(STRATA[((band % STRATA.length) + STRATA.length) % STRATA.length]).lerp(SAND, sstep(10, 2, h) * .6); }
        col.multiplyScalar(.85 + hash(i, j + s0) * .2);
        c.setXYZ(k, col.r, col.g, col.b);
      }
    }
    p.needsUpdate = true; c.needsUpdate = true; ch.geo.computeVertexNormals(); ch.geo.computeBoundingSphere();
    // הכביש של החתיכה
    const rp = ch.road.geometry.attributes.position;
    for (let j = 0; j <= ROWS; j++) {
      const s = s0 + j * CH_L / ROWS, x0 = cx(s), d = dcx(s), L = Math.hypot(d, 1), rx = -1 / L, rz = d / L;
      for (let i = 0; i < 2; i++) { const u = (i ? 1 : -1) * ROAD_W / 2; rp.setXYZ(j * 2 + i, x0 + rx * u, .03, s + rz * u); }
    }
    rp.needsUpdate = true; ch.road.geometry.computeBoundingSphere();
    const uv = ch.road.geometry.attributes.uv; for (let j = 0; j <= ROWS; j++) for (let i = 0; i < 2; i++) uv.setXY(j * 2 + i, i, (s0 + j * CH_L / ROWS) / 24);
    uv.needsUpdate = true;
  }
  // טקסטורת כביש: 4 נתיבים, קווים מקווקווים וקווי שוליים
  const roadC = document.createElement("canvas"); roadC.width = 256; roadC.height = 512;
  { const x = roadC.getContext("2d"), d = x.createImageData(256, 512);
    for (let i = 0; i < 256 * 512; i++) { const v = 62 + Math.random() * 26; d.data[i * 4] = v + 6; d.data[i * 4 + 1] = v + 2; d.data[i * 4 + 2] = v - 2; d.data[i * 4 + 3] = 255; }
    x.putImageData(d, 0, 0); const px = 256 / ROAD_W;
    x.fillStyle = "#c9925e"; x.fillRect(0, 0, px * .5, 512); x.fillRect(256 - px * .5, 0, px * .5, 512);
    x.fillStyle = "#f3efe2"; x.fillRect(px * .8, 0, px * .18, 512); x.fillRect(256 - px * .98, 0, px * .18, 512);
    x.fillStyle = "#f6c544"; for (let k = 1; k < LANES; k++) { const lx = px * (1 + k * LANE_W) - px * .07; x.fillRect(lx, 0, px * .14, 220); } }
  const roadT = new THREE.CanvasTexture(roadC); roadT.colorSpace = THREE.SRGBColorSpace; roadT.wrapT = THREE.RepeatWrapping; roadT.anisotropy = 8;
  const mRoad = new THREE.MeshStandardMaterial({ map: roadT, roughness: .8 });
  for (let n = 0; n < CH_N; n++) {
    const geo = new THREE.BufferGeometry(), cnt = (ROWS + 1) * (COLS + 1);
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(cnt * 3), 3));
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(cnt * 3), 3));
    const idx = []; for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) { const a = j * (COLS + 1) + i, b = a + 1, c = a + COLS + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, mTerr); mesh.receiveShadow = true; mesh.frustumCulled = true; S.add(mesh);
    const rg = new THREE.BufferGeometry(); rg.setAttribute("position", new THREE.BufferAttribute(new Float32Array((ROWS + 1) * 6), 3)); rg.setAttribute("uv", new THREE.BufferAttribute(new Float32Array((ROWS + 1) * 4), 2));
    const ri = []; for (let j = 0; j < ROWS; j++) { const a = j * 2; ri.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } rg.setIndex(ri); rg.setAttribute("normal", new THREE.BufferAttribute(new Float32Array((ROWS + 1) * 6).map((v, i) => i % 3 === 1 ? 1 : 0), 3));
    const road = new THREE.Mesh(rg, mRoad); road.receiveShadow = true; S.add(road);
    const ch = { geo, mesh, road, s0: 0 }; buildChunk(ch, (n - 1) * CH_L); chunks.push(ch);
    prog(.15 + .4 * (n + 1) / CH_N);
    await new Promise(res => setTimeout(res, 0)); if (!alive) return { stop() {} };
  }

  // ---------- סלעים קטנים בצד הדרך (מכשירים מרחוק לעומק) ----------
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rocks = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ color: "#9a5a3a", roughness: 1, flatShading: true }), 70);
  rocks.receiveShadow = true; S.add(rocks);
  const rockData = Array.from({ length: 70 }, (_, k) => ({ s: k * 13, u: (k % 2 ? 1 : -1) * (ROAD_W / 2 + 2 + hash(k, 3) * 14), sc: .4 + hash(k, 7) * 1.4 }));
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v4 = new THREE.Vector3(), sc4 = new THREE.Vector3();
  function placeRock(k) { const R = rockData[k], x0 = cx(R.s), d = dcx(R.s), L = Math.hypot(d, 1);
    v4.set(x0 - R.u / L, heightAt(R.u, R.s) + R.sc * .3, R.s + d * R.u / L); q4.setFromEuler(new THREE.Euler(k, k * 2, 0)); sc4.set(R.sc, R.sc * .7, R.sc * 1.2);
    rocks.setMatrixAt(k, m4.compose(v4, q4, sc4)); rocks.instanceMatrix.needsUpdate = true; }
  rockData.forEach((_, k) => placeRock(k));
  prog(.6);

  // ---------- המכונית ----------
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const base = import.meta.url.replace(/js\/ramon3d\.js.*$/, "");
  const gl = await loader.loadAsync(base + "assets/city3d/car.glb");
  if (!alive) return { stop() {} };
  prog(.8);
  const hero = new THREE.Group();
  { const c = gl.scene;
    c.traverse(o => { if (!o.isMesh) return; o.castShadow = true;
      const n = o.material.name || "";
      if (/Paint|Panel/.test(n)) o.material = new THREE.MeshPhysicalMaterial({ color: api.paint || "#d61f26", metalness: .6, roughness: .32, clearcoat: 1, clearcoatRoughness: .03, envMapIntensity: 1.3 });
      else if (/Glass/.test(n)) { o.material = o.material.clone(); o.material.color.set("#0e1318"); o.material.transparent = false; o.material.metalness = .9; o.material.roughness = .05; }
    });
    const bb = new THREE.Box3().setFromObject(c), sz = bb.getSize(new THREE.Vector3()), sc = 4.6 / Math.max(sz.x, sz.z);
    c.scale.setScalar(sc); if (sz.x > sz.z) c.rotation.y = Math.PI / 2;
    const b2 = new THREE.Box3().setFromObject(c); c.position.y -= b2.min.y; hero.add(c); }
  // צל רך מתחת למכונית (נראה גם בלי מפת צללים, ברמה החסכונית)
  { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, "rgba(0,0,0,.75)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 5.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    blob.position.y = .05; blob.renderOrder = 1; hero.add(blob); }
  S.add(hero);
  // אורות בלמים זוהרים מאחור
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.5, .12, .05), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff2a2a").multiplyScalar(2), toneMapped: false }));
  tail.position.set(0, .85, -2.33); tail.visible = false; hero.add(tail);

  // ---------- אבק מאחורי המכונית ----------
  const DUST = 70, dustPos = new Float32Array(DUST * 3), dustLife = new Float32Array(DUST);
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const dustTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(230,190,140,.55)"); g.addColorStop(1, "rgba(230,190,140,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: .7, map: dustTex, transparent: true, depthWrite: false, color: "#e8c49a" }));
  dust.frustumCulled = false; dust.visible = quality > 0; S.add(dust); let dustK = 0;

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
    chunks.forEach((ch, n) => buildChunk(ch, (n - 1) * CH_L)); rockData.forEach((R, k) => { R.s = k * 13; placeRock(k); });
    updateHud(); newQuestion(); paused = false; last = performance.now();
  }
  if (/c3debug/.test(location.search)) window.__rm = { car, get q() { return q; }, get gateS() { return gateS; }, get lives() { return lives; }, get score() { return score; }, lane: i => { car.tu = car.u = laneU(i); }, laneU };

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
    if (!paused && !over) {
      const want = (brake || keysB) ? 9 : BASE_V + Math.min(16, score * 1.1);
      car.v += (want - car.v) * Math.min(1, dt * ((brake || keysB) ? 2.2 : .8));
      car.s += car.v * dt;
      const du = car.tu - car.u, mv = Math.sign(du) * Math.min(Math.abs(du), dt * 14);
      car.u += mv; car.lean += ((mv / Math.max(dt, .001)) / 14 - car.lean) * Math.min(1, dt * 8);
      if (q && car.s >= gateS) passGate();
      // מחזור השטח
      for (const ch of chunks) if (ch.s0 + CH_L < car.s - 60) { buildChunk(ch, ch.s0 + CH_N * CH_L); break; }
      for (let k = 0; k < rockData.length; k++) if (rockData[k].s < car.s - 30) { rockData[k].s += rockData.length * 13; placeRock(k); }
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
      const dp = dust.geometry.attributes.position;
      if (!paused && car.v > 5) for (let n = 0; n < 2; n++) { const k = dustK++ % DUST; const sx = (n ? 1 : -1) * .8; dustLife[k] = 1; dp.setXYZ(k, hero.position.x + sx, .3, hero.position.z - 2.2); }
      for (let k = 0; k < DUST; k++) if (dustLife[k] > 0) { dustLife[k] -= dt * .9; dp.setY(k, dp.getY(k) + dt * .9); if (dustLife[k] <= 0) dp.setY(k, -50); }
      dp.needsUpdate = true; dust.material.opacity = .4;
    }
    // שער: הבהוב של הנכון אחרי מעבר
    if (flash > 0) { flash -= dt; const A = arches[flashC]; if (A) A.g.scale.setScalar(1 + (.6 - flash) * .25); }
    if (car.s > passedS + 2.5 && car.s < passedS + 400 && gateGroup.position.z < car.s) gateGroup.visible = false; // לא לעבור עם המצלמה דרך השער
    arches.forEach((A, i) => { A.floor.material.opacity = .35 + .2 * Math.sin(now / 200 + i); });
    sun.target.position.copy(hero.position); sun.position.copy(hero.position).addScaledVector(sunDir, 150);
    if (comp) comp.render(); else r.render(S, cam);
    hudT += dt;
    if (hudT > .12) { hudT = 0;
      $("c3spd").textContent = Math.round(car.v * 3.6);
      if (q && !over) $("rmdist").textContent = `${Math.max(0, Math.round(gateS - car.s))} מ׳ לשער`;
    }
    fpsT += dt; fpsN++;
    if (fpsT > 3) { const fps = fpsN / fpsT; fpsT = 0; fpsN = 0; if (fps < 32 && quality > 0 && !window.__rm) { quality--; makeComp();
      if (quality === 0) { r.shadowMap.enabled = false; dust.visible = false; S.traverse(o => { if (o.material) o.material.needsUpdate = true; }); }
      r.setPixelRatio(dpr()); resize(); } }
  }
  makeComp(); resize();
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
  raf = requestAnimationFrame(t => { last = t; frame(t); });
  const vis = () => { if (document.hidden) paused = true; else if ($("rmpanel").hidden) { paused = false; last = performance.now(); } };
  on(document, "visibilitychange", vis);

  return {
    stop() {
      alive = false; cancelAnimationFrame(raf); cleanups.forEach(f => f()); clearTimeout(toast.t); if (comp) comp.dispose();
      S.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); } });
      r.dispose(); r.forceContextLoss && r.forceContextLoss();
    },
  };
}
