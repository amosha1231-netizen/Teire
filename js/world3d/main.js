// העולם בתלת מימד: רואים את השחקן מאחור והולכים איתו בין המקומות, כמו במשחקי עולם פתוח.
// app.js קורא ל-open(...) כשנכנסים למפת הארץ או לעיר, ומקבל חזרה שליטה (stop, goTo, teleport...).
//   people.js = הדמויות, build.js = חומרים ומבנים, maps.js = מה יש בכל עולם.
// מהירות: העולם נבנה פעם אחת ונשמר (חוזרים מהיכל בלי לחכות), הצללים רק סביב השחקן, והאיכות יורדת לבד בטלפון שמתקשה.
import * as THREE from "../../vendor/three/three.module.min.js";
import { GLTFLoader } from "../../vendor/three/GLTFLoader.js";
import { MeshoptDecoder } from "../../vendor/three/meshopt_decoder.module.js";
import { EffectComposer } from "../../vendor/three/EffectComposer.js";
import { RenderPass } from "../../vendor/three/RenderPass.js";
import { UnrealBloomPass } from "../../vendor/three/UnrealBloomPass.js";
import { OutputPass } from "../../vendor/three/OutputPass.js";
import { ShaderPass } from "../../vendor/three/ShaderPass.js";
import { makePerson, animate, makeHorse } from "./people.js";
import { Builder, KINDS, materials, vegetation, tex, noise, fbm, rnd, reseed, box } from "./build.js";
import { realize, realizeAll, AOPass, time as realT, level, lamps, initLamps } from "./real.js";
import { isNight, readNight, saveNight, nightWorld, pickLamps, makeRain } from "./night.js";
import { photos } from "./photos.js";
import { K, landMap, townMap } from "./maps.js";

const { PI, hypot, min, max, abs, sin, cos, exp, floor, round } = Math;
const tick = () => new Promise(r => setTimeout(r, 0));
const wrapA = a => ((a + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI;
const DEBUG = /w3debug/.test(location.search), TUNE = !DEBUG || /w3tune/.test(location.search); // w3tune: בדיקות עם התאמת איכות
let R = null;                 // הרנדרר: אחד לכל זמן המשחק
const worlds = new Map();     // עולמות שכבר נבנו
let noAO = false;             // מחשב שמתקשה: קודם מוותרים על ההצללה בפינות
let quality = -1;             // 0 חסכוני, 1 רגיל, 2 מלא (רק מי שביקש בתפריט, במחשב)
let res = 1;                  // כמה מהרזולוציה מציירים. יורד לפני שמוותרים על שלוש ממד
const PERF = () => window.TeirePerf || {}, AUTO = () => (PERF().mode || "auto") === "auto";
const SLOW = 36, AWFUL = 60, FLAT = 200; // אלפיות שנייה לתמונה: מורידים מדרגה, מורידים הרבה, ועוברים למפה מלמעלה

// ---------- רנדרר, שמיים ואור ----------
const SUN = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(56), THREE.MathUtils.degToRad(38));
const SKY = {
  vertexShader: "varying vec3 vP;void main(){vP=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}",
  fragmentShader: `uniform vec3 sun;uniform sampler2D n,ph;uniform float t,pk,nt;varying vec3 vP;
  void main(){vec3 d=normalize(vP);float h=max(d.y,0.),s=max(dot(d,sun),0.);
    vec3 c=mix(vec3(.80,.78,.72),vec3(.33,.56,.86),smoothstep(0.,.32,h));c=mix(c,vec3(.10,.27,.62),smoothstep(.25,.95,h));
    c+=vec3(1.,.70,.38)*(pow(s,7.)*.20+pow(s,60.)*.35)+vec3(1.,.92,.75)*smoothstep(.9993,.9997,s)*14.;
    // שמיים מצולמים (photos.js), מסובבים כך שהשמש שבצילום נמצאת במקום השמש שלנו
    if(pk>.5){float az=(atan(d.z,d.x)-atan(sun.z,sun.x))/6.28318+.598,el=min(asin(clamp(d.y,-1.,1.))*57.2958*1.14,90.);vec3 q=pow(texture2D(ph,vec2(fract(az),(el+2.8)/92.8)).rgb,vec3(2.2));
      q=mix(vec3(dot(q,vec3(.3,.5,.2))),q,1.25);q=q*1.0+q*q*.75;c=mix(c,q,smoothstep(-.005,.10,d.y));}
    else if(d.y>.012){vec2 u=d.xz/(d.y+.13)*.085+t*.0010;vec2 w=vec2(texture2D(n,u*1.9).r,texture2D(n,u*1.7+.4).r)*.05;
      float a=texture2D(n,u+w).b*.56+texture2D(n,u*3.1+w).r*.27+texture2D(n,u*8.3).r*.12+texture2D(n,u*21.).r*.05,b=texture2D(n,u+w+normalize(sun.xz)*.022).b*.56+texture2D(n,u*3.1+w+.03).r*.27+.08;
      float m=smoothstep(.44,.62,a)*smoothstep(.012,.16,d.y),k=smoothstep(.46,.80,a),li=clamp(.62+(a-b)*4.,0.,1.);
      vec3 cl=mix(vec3(.60,.64,.72),vec3(1.10,1.06,.99),clamp(li-k*.35,0.,1.))+vec3(1.,.72,.42)*pow(s,6.)*(1.-k)*.7;c=mix(c,cl,m*.94);}
    // לילה: אותם עננים, חשוכים, עם ירח במקום השמש וזוהר של עיר באופק
    if(nt>.5){float cl=pk>.5?dot(c,vec3(.3,.5,.2)):.4;vec3 q=mix(vec3(.040,.050,.088),vec3(.007,.012,.036),smoothstep(0.,.6,h));q+=vec3(.045,.056,.090)*smoothstep(.12,1.1,cl)*smoothstep(0.,.2,h);
      q+=vec3(.055,.038,.027)*exp(-h*7.)+vec3(.55,.68,.95)*(smoothstep(.9988,.9993,s)*2.2+pow(s,220.)*.16+pow(s,14.)*.035);c=q;}
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
};
function renderer() {
  if (R) return R;
  const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: DEBUG });
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.04; r.shadowMap.type = THREE.PCFSoftShadowMap; r.domElement.className = "w3-canvas";
  if (quality < 0) {
    // מתחילים קל. גרפיקה מלאה (השתקפויות, קרני אור, הצללה בפינות) רק למי שכיבה את המצב החסכוני. מכשיר שכבר התקשה מתחיל מהמדרגה שהתאימה לו
    const g = AUTO() && PERF().gpu; quality = PERF().lite || g && g.q === 0 ? 0 : PERF().mode === "off" && innerWidth >= 760 && !matchMedia("(pointer: coarse)").matches ? 2 : 1; if (g) res = g.res;
  }
  level.v = quality; initLamps([3, 5, 8][quality]); readNight();
  const M = materials(quality), mat = new THREE.ShaderMaterial({ ...SKY, side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: SUN }, n: { value: M.noise }, t: { value: 0 }, ph: { value: null }, pk: { value: 0 }, nt: { value: 0 } } });
  const geo = new THREE.SphereGeometry(900, 32, 20), es = new THREE.Scene(), floorM = new THREE.Mesh(new THREE.CircleGeometry(800, 20).rotateX(-PI / 2).translate(0, -30, 0), new THREE.MeshBasicMaterial({ color: "#7d7358" }));
  es.add(new THREE.Mesh(geo, mat), floorM); const pm = new THREE.PMREMGenerator(r); const env = pm.fromScene(es, .01).texture; mat.uniforms.nt.value = 1; floorM.material.color.set("#15151c"); const envN = pm.fromScene(es, .01).texture; mat.uniforms.nt.value = 0; pm.dispose();
  return R = { r, sky: { geo, mat }, env, envN, comp: null };
}
const GRADE = { uniforms: { tDiffuse: { value: null } }, vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader: "uniform sampler2D tDiffuse;varying vec2 vUv;void main(){vec3 l=texture2D(tDiffuse,vUv).rgb;float g=dot(l,vec3(.299,.587,.114));l+=mix(vec3(-.010,.002,.020),vec3(.020,.008,-.016),smoothstep(.1,.8,g));l=mix(vec3(g),l,1.10);l=(l-.5)*1.05+.5;vec2 q=vUv-.5;l*=1.-dot(q,q)*.34;gl_FragColor=vec4(l,1.);}" };

// ---------- השתקפות במים: מצלמה הפוכה מתחת לפני המים, בחצי רזולוציה ----------
const MIR = { tex: { value: null }, m: { value: new THREE.Matrix4() }, on: { value: 0 }, rt: null, cam: new THREE.PerspectiveCamera(), n: 0 };
function mirror(r, S, cam, water, hide, y0 = 0) {
  const c = MIR.cam, sz = r.getDrawingBufferSize(new THREE.Vector2()), w = sz.x >> 1, h = sz.y >> 1; MIR.rt = MIR.rt || new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 2 }); if (MIR.rt.width !== w || MIR.rt.height !== h) MIR.rt.setSize(w, h);
  const e = cam.position, f = cam.getWorldDirection(new THREE.Vector3()); c.position.set(e.x, 2 * y0 - e.y, e.z); c.up.set(0, -1, 0); c.lookAt(e.x + f.x, 2 * y0 - e.y - f.y, e.z + f.z); c.far = cam.far; c.updateMatrixWorld(); c.projectionMatrix.copy(cam.projectionMatrix);
  MIR.m.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  // חותכים את מה שמתחת למים (Lengyel, oblique near plane)
  const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), .02 - y0).applyMatrix4(c.matrixWorldInverse), v = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), p = c.projectionMatrix.elements;
  const q = new THREE.Vector4((Math.sign(v.x) + p[8]) / p[0], (Math.sign(v.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]); v.multiplyScalar(2 / v.dot(q)); p[2] = v.x; p[6] = v.y; p[10] = v.z + 1; p[14] = v.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  const au = r.shadowMap.autoUpdate, sky = hide.sky.position.y; r.shadowMap.autoUpdate = false; if (water) water.visible = false; if (y0) hide.ground.visible = false; const g = hide.grass && hide.grass.im.visible; if (hide.grass) hide.grass.im.visible = false; hide.sky.position.y = c.position.y; hide.sky.updateMatrixWorld();
  const tags = hide.tags.filter(t => t.visible); tags.forEach(t => { t.visible = false; });
  r.setRenderTarget(MIR.rt); r.clear(); r.render(S, c); r.setRenderTarget(null);
  r.shadowMap.autoUpdate = au; if (water) water.visible = true; hide.ground.visible = true; tags.forEach(t => { t.visible = true; }); if (hide.grass) hide.grass.im.visible = g; hide.sky.position.y = sky; hide.sky.updateMatrixWorld(); MIR.tex.value = MIR.rt.texture;
}

// ---------- בניית עולם ----------
async function build(def, prog) {
  const { r, sky, env } = renderer(), M = materials(quality), S = new THREE.Scene(), Q = quality;
  reseed(1234 + def.id.length * 77); S.environment = env; S.fog = new THREE.Fog("#c3c4bd", def.sea ? 90 : 80, def.sea ? 520 : 430);
  const skyM = new THREE.Mesh(sky.geo, sky.mat); skyM.frustumCulled = false; skyM.renderOrder = 2; S.add(skyM);
  const sun = new THREE.DirectionalLight("#ffdfb4", 4.1), hemi = new THREE.HemisphereLight("#b7cdf0", "#8f7a55", .85); S.add(sun, sun.target, hemi);
  Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 200 }); sun.shadow.bias = -.0005; sun.shadow.normalBias = .06; sun.shadow.radius = 2.5; sun.shadow.mapSize.setScalar(Q > 1 ? 2048 : 1024);

  // --- רשת גבהים: מישורית ליד המקומות והדרכים, גבעות ביניהם, ויורדת אל המים ---
  const m = def.margin, cell = 8, x0 = -m, y0 = -m, nx = Math.ceil((def.W + 2 * m) / cell) + 1, ny = Math.ceil((def.H + 2 * m) / cell) + 1;
  const h = new Float32Array(nx * ny), near = new Float32Array(nx * ny).fill(1e3), landD = new Float32Array(nx * ny), pier = new Uint8Array(nx * ny);
  // מרחק מהדרך הקרובה: עוברים רק על התאים שליד כל דרך
  for (const q of def.paths) for (let i = 1; i < q.p.length; i++) {
    const a = q.p[i - 1], b = q.p[i], ex = 110 + q.w; const i0 = max(0, floor((min(a[0], b[0]) - ex - x0) / cell)), i1 = min(nx - 1, floor((max(a[0], b[0]) + ex - x0) / cell)), j0 = max(0, floor((min(a[1], b[1]) - ex - y0) / cell)), j1 = min(ny - 1, floor((max(a[1], b[1]) + ex - y0) / cell));
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1;
    for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) { const X = x0 + k * cell, Y = y0 + j * cell, t = max(0, min(1, ((X - a[0]) * dx + (Y - a[1]) * dy) / L)), d = hypot(X - a[0] - dx * t, Y - a[1] - dy * t) - q.w / 2; const o = j * nx + k; if (d < near[o]) near[o] = d; }
  }
  const smooth = (a, b, v) => { const t = max(0, min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const X = x0 + i * cell, Y = y0 + j * cell, o = j * nx + i; let d = near[o];
    for (const s of def.spots) d = min(d, hypot(X - s.x, (Y - s.y - 10) * .9) - 78);
    if (def.flat) d = min(d, -def.flat(X, Y)); near[o] = d;
    const L = landD[o] = def.land(X, Y); let H = -3;
    if (L > -60) H = L > 14 ? .6 : -2.6 + smooth(-55, 14, L) * 3.2;
    if (L > 0) { const k = smooth(4, 62, d) * smooth(10, 70, L); H += k * ((fbm(X / 105 + 3, Y / 105 + 3, 4) - .36) * 2.1 * def.amp + (fbm(X / 26, Y / 26, 2) - .37) * 1.1) + smooth(2, 48, d) * def.hill(X, Y); H = max(H, L > 14 ? .45 : H); }
    if (def.dip) H -= def.dip(X, Y) * smooth(6, 24, d) * 1.05;
    h[o] = H;
  }
  for (const [a, b] of def.piers || []) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const X = x0 + i * cell, Y = y0 + j * cell; if (abs(b[0] - a[0]) > abs(b[1] - a[1]) ? abs(Y - a[1]) < 12 && X > min(a[0], b[0]) - 4 && X < max(a[0], b[0]) + 4 : abs(X - a[0]) < 14 && Y > min(a[1], b[1]) - 4 && Y < max(a[1], b[1]) + 4) pier[j * nx + i] = 1; }
  const sample = (A, X, Y) => { const fx = max(0, min(nx - 1.001, (X - x0) / cell)), fy = max(0, min(ny - 1.001, (Y - y0) / cell)), i = floor(fx), j = floor(fy), u = fx - i, v = fy - j, o = j * nx + i; return (A[o] * (1 - u) + A[o + 1] * u) * (1 - v) + (A[o + nx] * (1 - u) + A[o + nx + 1] * u) * v; };
  const isPier = (X, Y) => { const i = round((X - x0) / cell), j = round((Y - y0) / cell); return i >= 0 && j >= 0 && i < nx && j < ny && pier[j * nx + i]; };
  const height = (x, z) => { const X = x / K, Y = z / K, H = sample(h, X, Y); return isPier(X, Y) ? max(H, .92) : H; };
  prog(.2); await tick();

  // --- ציור הקרקע: צבע לפי האזור, דרכים, רחבות ומדרכות ---
  let low; const sc = Q > 0 ? min(2, 2048 / def.W) : 1, cw = round(def.W * sc), ch = round(def.H * sc), cv = document.createElement("canvas"); cv.width = cw; cv.height = ch; const g = cv.getContext("2d");
  {
    const lw = round(cw / 5), lh = round(ch / 5); low = document.createElement("canvas"); low.width = lw; low.height = lh; const lx = low.getContext("2d"), im = lx.createImageData(lw, lh);
    for (let j = 0; j < lh; j++) for (let i = 0; i < lw; i++) {
      const X = i / lw * def.W, Y = j / lh * def.H, w = 26, a = def.ground[def.region(X + (noise(X / 20, Y / 20) - .5) * w * 2, Y + (noise(X / 20 + 9, Y / 20) - .5) * w * 2)], b = def.ground[def.region(X + w, Y + w)], L = sample(landD, X, Y);
      const n = fbm(X / 40 + 7, Y / 40, 4), dry = smooth(.42, .66, n), k = .8 + n * .42, beach = 1 - smooth(8, 30, L), o = (j * lw + i) * 4;
      for (let c = 0; c < 3; c++) { let v = (a[c] * .65 + b[c] * .35) * k; v = v * (1 - dry * .42) + [172, 148, 98][c] * dry * .42; v = v * (1 - beach) + [214, 190, 146][c] * beach; if (L < -4) v *= .74; im.data[o + c] = v; } im.data[o + 3] = 255;
    }
    lx.putImageData(im, 0, 0); g.imageSmoothingQuality = "high"; g.drawImage(low, 0, 0, cw, ch); g.scale(sc, sc); g.lineJoin = g.lineCap = "round";
    const trace = p => { g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); }, rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
    const speck = (n, fx, fy, w, dark) => { for (let i = 0; i < n; i++) { g.fillStyle = rnd() < .5 ? `rgba(${dark},${rnd() * .16})` : `rgba(255,244,214,${rnd() * .14})`; g.beginPath(); g.ellipse(fx + (rnd() - .5) * w, fy + (rnd() - .5) * w, .5 + rnd() * 1.8, .4 + rnd(), rnd() * 3, 0, 7); g.fill(); } };
    def.paint({
      road(p, w, c = [196, 172, 128]) { for (const [k, a] of [[1.9, .16], [1.5, .26], [1.2, .5], [1, .9]]) { trace(p); g.lineWidth = w * k; g.strokeStyle = rgba(c, a); g.stroke(); } for (const s of [-1, 1]) { g.save(); g.translate(s * w * .2, s * w * .12); trace(p); g.lineWidth = w * .11; g.strokeStyle = "rgba(120,92,58,.24)"; g.stroke(); g.restore(); } for (let i = 1; i < p.length; i++) speck(14, (p[i][0] + p[i - 1][0]) / 2, (p[i][1] + p[i - 1][1]) / 2, w * 1.3, "90,66,38"); },
      plaza(x, y, rx, ry) { for (const [k, a] of [[1.35, .2], [1.18, .4], [1, .95]]) { g.fillStyle = `rgba(203,187,154,${a})`; g.beginPath(); g.ellipse(x, y, rx * k, ry * k, 0, 0, 7); g.fill(); } g.save(); g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.clip(); for (let q = rx; q > 3; q -= 5.4) { const n = max(5, round(q * 1.05)); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + (q % 2), v = rnd(); g.fillStyle = `rgba(${v < .5 ? "120,98,66" : "255,248,228"},${.05 + rnd() * .15})`; g.beginPath(); g.arc(x, y, q, a, a + 6.283 / n - .02); g.arc(x, y, max(0, q - 4.7), a + 6.283 / n - .02, a, true); g.fill(); } g.strokeStyle = "rgba(96,76,48,.3)"; g.lineWidth = .45; g.beginPath(); g.ellipse(x, y, q, q, 0, 0, 7); g.stroke(); } g.restore(); },
      stones(p, c, s = 1) { g.save(); trace(p); g.closePath(); g.fillStyle = rgba(c, 1); g.fill(); g.clip(); const X = p.map(q => q[0]), Y = p.map(q => q[1]), st = 6 * s; for (let y = min(...Y); y < max(...Y); y += st) for (let x = min(...X) - rnd() * st; x < max(...X);) { const w = st * (.9 + rnd() * .9), v = rnd(); g.fillStyle = `rgba(${v < .5 ? "104,82,52" : "255,250,234"},${.04 + rnd() * .16})`; g.fillRect(x + .3, y + .3, w - .6, st - .6); g.strokeStyle = "rgba(92,72,46,.34)"; g.lineWidth = .4; g.strokeRect(x, y, w, st); x += w; } g.restore(); },
      street(p, w) { trace(p); g.lineCap = "butt"; g.lineWidth = w + 26; g.strokeStyle = "#b5b0a6"; g.stroke(); g.lineWidth = w; g.strokeStyle = "#45474b"; g.stroke(); g.lineWidth = 12; g.strokeStyle = "#6f8048"; g.stroke(); for (const o of [-29, 29]) { g.save(); g.translate(0, o); g.setLineDash([15, 13]); trace(p); g.lineWidth = 1; g.strokeStyle = "#e8e4d6"; g.stroke(); g.restore(); } g.lineCap = "round"; },
      asphalt(p) { trace(p); g.closePath(); g.fillStyle = "#4a4c50"; g.fill(); },
      carpet(p) { trace(p); g.closePath(); g.fillStyle = "#7d1d26"; g.fill(); g.strokeStyle = "#d3a545"; g.lineWidth = 3; g.stroke(); },
    });
  }
  // הדרכים נמוגות בשולי הציור, כדי שלא יימתחו על הגבעות שמחוץ לעיר
  if (m > 0) { const e = 34 * sc, f = document.createElement("canvas"); f.width = cw; f.height = ch; const q = f.getContext("2d"); q.drawImage(low, 0, 0, cw, ch); q.globalCompositeOperation = "destination-out"; q.filter = "none"; for (let i = 0; i < 12; i++) { q.fillStyle = `rgba(0,0,0,${.1 + i * .07})`; const t = e * (i + 1) / 12; q.fillRect(t, t, cw - 2 * t, ch - 2 * t); } g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(f, 0, 0); }
  prog(.4); await tick();
  const gt = tex(cv, true, false); M.noiseN.repeat.set(1, 1);
  const gm = new THREE.MeshStandardMaterial({ map: gt, vertexColors: true, roughness: .96, envMapIntensity: .55 });
  // גרגרים ובליטות מקרוב, בשני גדלים, כדי שהקרקע לא תיראה כמו ציור מתוח
  gm.onBeforeCompile = s => { s.uniforms.dt = { value: M.noise }; s.uniforms.dn = { value: M.noiseN }; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW=position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vW;uniform sampler2D dt,dn;").replace("#include <map_fragment>", "#include <map_fragment>\nvec3 d1=texture2D(dt,vW.xz*.55).rgb,d2=texture2D(dt,vW.xz*.06).rgb;diffuseColor.rgb*=(.42+d1.g*1.15)*(.80+d2.r*.42);")
      .replace("#include <normal_fragment_maps>", "vec3 q=texture2D(dn,vW.xz*.55).xyz*2.-1.;float fd=1.-smoothstep(8.,50.,length(vViewPosition));normal=normalize(normal+(viewMatrix*vec4(q.x,0.,q.y,0.)).xyz*.75*fd);"); };
  const gg = new THREE.BufferGeometry(), pos = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2), col = new Float32Array(nx * ny * 3), ix = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const o = j * nx + i, X = x0 + i * cell, Y = y0 + j * cell; pos[o * 3] = X * K; pos[o * 3 + 1] = h[o]; pos[o * 3 + 2] = Y * K; uv[o * 2] = X / def.W; uv[o * 2 + 1] = 1 - Y / def.H;
    const e = i && i < nx - 1 && j && j < ny - 1 ? hypot(h[o + 1] - h[o - 1], h[o + nx] - h[o - nx]) / (2 * cell * K) : 0, rk = smooth(.55, 1.15, e), sn = smooth(.42, .62, def.snow(X, Y)), out = smooth(0, 40, max(-X, X - def.W, -Y, Y - def.H)), base = def.ground[def.region(X, Y)] || [120, 124, 80];
    // מחוץ לציור (שולי העיר) הצבע מגיע מהקודקודים
    for (let c = 0; c < 3; c++) col[o * 3 + c] = (1 + ([.95, .84, .72][c] - 1) * rk) * (1 + sn * 2.6);
    if (out > 0) { uv[o * 2] = max(.004, min(.996, uv[o * 2])); uv[o * 2 + 1] = max(.004, min(.996, uv[o * 2 + 1])); }
    if (i < nx - 1 && j < ny - 1) ix.push(o, o + nx, o + 1, o + 1, o + nx, o + nx + 1);
  }
  gg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); gg.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); gg.setAttribute("color", new THREE.BufferAttribute(col, 3)); gg.setIndex(ix); gg.computeVertexNormals();
  realize(gm, "ground", SUN); const ground = new THREE.Mesh(gg, gm); ground.receiveShadow = true; S.add(ground);

  // --- מים ---
  let water = null;
  if (def.sea || def.id === "land") {
    const wm = new THREE.MeshStandardMaterial({ color: "#1b6a86", roughness: .10, metalness: .15, transparent: true, opacity: .86, normalMap: M.noiseN, normalScale: new THREE.Vector2(.5, .5), envMapIntensity: 1.25 });
    // מרחק מהחוף לכל נקודה: משם באים הצבע הרדוד, הקצף והשקיפות
    const sh = new Uint8Array(nx * ny); for (let q = 0; q < sh.length; q++) sh[q] = max(0, min(255, (landD[q] + 90) * 2)); const shore = new THREE.DataTexture(sh, nx, ny, THREE.RedFormat); shore.minFilter = shore.magFilter = THREE.LinearFilter; shore.unpackAlignment = 1; shore.needsUpdate = true;
    const u = { t: { value: 0 }, refl: MIR.tex, rM: MIR.m, rOn: MIR.on }, area = new THREE.Vector4(x0 * K, y0 * K, nx * cell * K, ny * cell * K); wm.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.uniforms.wn = { value: M.noiseN }; s.uniforms.wc = { value: M.noise }; s.uniforms.shore = { value: shore }; s.uniforms.area = { value: area }; s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vW;uniform float t,rOn;uniform sampler2D wn,wc,shore,refl;uniform mat4 rM;uniform vec4 area;float foam;")
        .replace("#include <map_fragment>", `vec2 su=(vW.xz-area.xy)/area.zw;float L=(su.x<0.||su.y<0.||su.x>1.||su.y>1.)?-90.:texture2D(shore,su).r*127.5-90.;L+=(texture2D(wc,vW.xz*.03).r-.45)*9.;
          float dp=clamp((-L-2.)/62.,0.,1.);diffuseColor.rgb=mix(mix(vec3(.16,.50,.47),vec3(.030,.235,.31),smoothstep(0.,.42,dp)),vec3(.010,.085,.16),smoothstep(.35,1.,dp));
          float n1=texture2D(wc,vW.xz*.21+t*.012).g,n2=texture2D(wc,vW.xz*.52-t*.017).g,wv=sin(L*.42+t*.85+n1*5.);
          foam=smoothstep(.40,.62,n2*.7+n1*.5)*(smoothstep(-17.,-7.,L)*smoothstep(.1,.9,wv)*.75+smoothstep(-9.,-4.,L)*.8);foam=clamp(foam,0.,.9);
          float fr=pow(1.-max(normalize(cameraPosition-vW).y,0.),4.);diffuseColor.a=clamp(mix(.42,.95,smoothstep(0.,.5,dp))+fr*.5,0.,1.);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.90,.90),foam);diffuseColor.a=max(diffuseColor.a,foam);`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor=mix(roughness,.85,foam);")
        .replace("#include <normal_fragment_maps>", "vec3 q=texture2D(wn,vW.xz*.045+vec2(t*.010,t*.007)).xyz+texture2D(wn,vW.xz*.13-vec2(t*.016,-t*.012)).xyz+texture2D(wn,vW.zx*.36+vec2(t*.03,0.)).xyz*.6-1.3;float fd=1.-smoothstep(30.,260.,length(vViewPosition))*.7;normal=normalize(normal+(viewMatrix*vec4(q.x,0.,q.y,0.)).xyz*.42*fd);")
        // השתקפות של ממש (מחשב, ליד המים): העולם מצויר הפוך, והגלים מעוותים אותו
        .replace("#include <opaque_fragment>", "if(rOn>0.){vec4 k=rM*vec4(vW,1.);vec2 e=k.xy/k.w+q.xy*.030;float f0=pow(1.-max(normalize(cameraPosition-vW).y,0.),3.)*.62+.05;outgoingLight=mix(outgoingLight,texture2D(refl,clamp(e,.002,.998)).rgb,f0*(1.-foam)*rOn);diffuseColor.a=max(diffuseColor.a,f0*rOn);}\n#include <opaque_fragment>"); };
    realize(wm, "water", SUN);
    water = new THREE.Mesh(new THREE.CircleGeometry(1100, 48).rotateX(-PI / 2), wm); water.position.set(def.W * K / 2, 0, def.H * K / 2); water.receiveShadow = false; S.add(water); water.userData.u = u;
    if (def.margin === 0) { const bed = new THREE.Mesh(new THREE.CircleGeometry(1100, 32).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ color: "#2a5a60", roughness: 1 })); bed.position.set(def.W * K / 2, -3.05, def.H * K / 2); S.add(bed); }
  }
  prog(.5); await tick();

  // --- מבנים ---
  const B = new Builder(Q); if (def.wall) B.wall = M[def.wall];
  const spots = [];
  for (const s of def.spots) {
    const gy = max(.55, height(s.x * K, s.y * K)) + (s.dy || 0); let info = { top: 6 };
    B.at(s.x * K, s.kind === "ship" ? -.35 : gy, s.y * K, 0, () => { info = (KINDS[s.kind] || KINDS.hall)(B, s.color) || info; });
    let [dx, dy] = s.door; if (s.kind === "ship") { dy = s.y + 62; } spots.push({ ...s, wx: s.x * K, wz: s.y * K, dx: dx * K, dz: dy * K, top: gy + info.top });
    if (spots.length % 8 === 0) { prog(.5 + .2 * spots.length / def.spots.length); await tick(); }
  }
  def.build(B);
  for (const [a, b] of def.piers || []) { const lx = abs(b[0] - a[0]) * K + (abs(b[0] - a[0]) > 1 ? 1 : 5.2), lz = abs(b[1] - a[1]) * K + (abs(b[1] - a[1]) > 1 ? 1 : 4.4); B.put(M.pier, box(lx, .22, lz, 2), (a[0] + b[0]) / 2 * K, .8, (a[1] + b[1]) / 2 * K); const L = max(lx, lz), v = lz > lx; for (let t = -L / 2 + 1; t < L / 2; t += 5) for (const q of [-1, 1]) B.put(M.darkwood, new THREE.CylinderGeometry(.16, .18, 3.6, 8), (a[0] + b[0]) / 2 * K + (v ? q * lx / 2 : t), -.2, (a[1] + b[1]) / 2 * K + (v ? t : q * lz / 2)); }
  B.flush(S); prog(.76); await tick();

  // --- צמחייה: עצים, שיחים וסלעים (כל סוג = קריאות ציור בודדות לכל אזור) ---
  const V = vegetation(), solids = B.solids, inSolid = (x, z, p) => solids.some(s => s.r ? hypot(x - s.x, z - s.z) < s.r + p : x > s.x0 - p && x < s.x1 + p && z > s.z0 - p && z < s.z1 + p);
  const plantsBy = {}, want = round(def.trees * [.4, .75, 1][Q]), X0 = -min(m, 220), Xr = def.W + 2 * min(m, 220), Yr = def.H + 2 * min(m, 220);
  const plant = (k, x, z, y, s) => { const c = k + "|" + floor(x / 90) + "|" + floor(z / 90); (plantsBy[c] = plantsBy[c] || []).push([x, y, z, s, rnd() * 6.3]); if (V[k].r) solids.push({ x, z, r: V[k].r * s, h: k === "rock" ? y + 1 : -9, tree: 1 }); };
  for (let i = 0, n = 0; i < want * 14 && n < want; i++) {
    const X = X0 + rnd() * Xr, Y = X0 + rnd() * Yr, d = sample(near, X, Y), L = sample(landD, X, Y); if (d < 11 || L < 26 || rnd() > .3 + smooth(.3, .6, noise(X / 60 + 4, Y / 60)) * .9) continue;
    const x = X * K, z = Y * K; if (inSolid(x, z, 1.8)) continue; const y = height(x, z); if (y > 14 && rnd() < .7) continue;
    let q = rnd(), kind = "bush"; for (const [k, p] of def.flora[def.region(X, Y)] || def.flora.green) { if ((q -= p) < 0) { kind = k; break; } } plant(kind, x, z, y - .05, .78 + rnd() * .55); n++;
  }
  for (const f of B.fx) if (f.kind === "tree") plant("oak", f.at[0], f.at[1], f.at[2], f.s);
  const mtx = new THREE.Matrix4(), qt = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const key of Object.keys(plantsBy)) { const list = plantsBy[key], k = key.split("|")[0]; for (const [geo, mt] of V[k].parts) { const im = new THREE.InstancedMesh(geo, mt, list.length); list.forEach(([x, y, z, s, a], i) => { im.setMatrixAt(i, mtx.compose(new THREE.Vector3(x, y, z), qt.setFromAxisAngle(up, a), new THREE.Vector3(s, s, s))); }); im.computeBoundingSphere(); im.castShadow = true; im.receiveShadow = k === "rock"; S.add(im); } }
  prog(.86); await tick();

  // --- דשא סביב השחקן ---
  let grass = null; const GN = [0, 1500, 4200][Q];
  if (GN) { const [geo, mt] = V.grass.parts[0], im = new THREE.InstancedMesh(geo, mt, GN); im.frustumCulled = false; im.receiveShadow = true; const seeds = []; for (let i = 0; i < GN; i++) seeds.push([rnd(), rnd(), rnd() * 6.3, .5 + rnd() * rnd() * 1.1]); S.add(im); grass = { im, seeds, x: 1e9, z: 1e9 }; }

  // --- מפת הליכה למסלול (GPS): תא שאפשר לעבור בו = 1 ---
  const walk = new Uint8Array(nx * ny);
  const slope = (o) => max(abs(h[o + 1] - h[o - 1]), abs(h[o + nx] - h[o - nx])) / (2 * cell * K);
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const o = j * nx + i, X = x0 + i * cell, Y = y0 + j * cell; if (X < 12 || Y < 24 || X > def.W - 12 || Y > def.H - 8) continue; if (pier[o] || (h[o] > -.45 && slope(o) < 1)) walk[o] = 1; }
  for (const s of solids) { const p = s.tree ? .35 : .75, a = s.r ? [s.x - s.r - p, s.x + s.r + p, s.z - s.r - p, s.z + s.r + p] : [s.x0 - p, s.x1 + p, s.z0 - p, s.z1 + p]; for (let j = Math.ceil((a[2] / K - y0) / cell); j <= (a[3] / K - y0) / cell; j++) for (let i = Math.ceil((a[0] / K - x0) / cell); i <= (a[1] / K - x0) / cell; i++) if (i >= 0 && j >= 0 && i < nx && j < ny && (!s.r || hypot((x0 + i * cell) * K - s.x, (y0 + j * cell) * K - s.z) < s.r + p)) walk[j * nx + i] = 0; }
  // רשת לחיפוש מהיר של מכשולים
  const hash = new Map(), HC = 12; for (const s of solids) { const a = s.r ? [s.x - s.r, s.x + s.r, s.z - s.r, s.z + s.r] : [s.x0, s.x1, s.z0, s.z1]; for (let i = floor((a[0] - 1) / HC); i <= floor((a[1] + 1) / HC); i++) for (let j = floor((a[2] - 1) / HC); j <= floor((a[3] + 1) / HC); j++) { const k = i * 4096 + j; (hash.get(k) || hash.set(k, []).get(k)).push(s); } }
  const nearSolids = (x, z) => hash.get(floor(x / HC) * 4096 + floor(z / HC)) || [];

  // --- אפקטים: אש, מים וזוהר ---
  const dot = glowTex(), fx = [];
  for (const f of B.fx) {
    if (f.kind === "glow") { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: f.c, blending: THREE.AdditiveBlending, transparent: true, opacity: .34, depthWrite: false, fog: false })); s.position.set(f.at[0], f.at[2], f.at[1]); s.scale.setScalar(f.s); S.add(s); continue; }
    if (f.kind === "tree") continue;
    const fire = f.kind === "fire", N = 26; for (let i = 0; i < N; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: fire ? "#ff8a2a" : "#d9f1ff", blending: fire ? THREE.AdditiveBlending : THREE.NormalBlending, transparent: true, depthWrite: false })); s.position.set(f.at[0], f.at[2], f.at[1]); S.add(s); fx.push({ s, f, t: i / N, a: rnd() * 6.3, fire }); }
  }
  // מפה קטנה: אותו ציור של הקרקע, מוקטן, עם ים
  const mini = document.createElement("canvas"); mini.width = round(def.W / 2); mini.height = round(def.H / 2); { const q = mini.getContext("2d"); q.drawImage(cv, 0, 0, mini.width, mini.height); q.fillStyle = "#2f6c86"; if (def.sea) for (let j = 0; j < mini.height; j += 2) for (let i = 0; i < mini.width; i += 2) if (sample(landD, i * 2, j * 2) < 2 && !isPier(i * 2, j * 2)) q.fillRect(i, j, 2, 2); q.fillStyle = "rgba(60,48,34,.6)"; for (const s of solids) if (!s.tree) { if (s.r) { q.beginPath(); q.arc(s.x / K / 2, s.z / K / 2, s.r / K / 2, 0, 7); q.fill(); } else q.fillRect(s.x0 / K / 2, s.z0 / K / 2, (s.x1 - s.x0) / K / 2, (s.z1 - s.z0) / K / 2); } }
  const night = nightWorld(S, spots, B, window.T || (q => q), height, (x, z) => sample(landD, x / K, z / K) > 24 && !inSolid(x, z, 1.2));
  prog(.94);
  realizeAll(S, SUN);
  return { def, S, sun, hemi, ground, night, skyM, water, spots, height, slopeAt: (x, z) => hypot(height(x + .6, z) - height(x - .6, z), height(x, z + .6) - height(x, z - .6)) / 1.2, near: (x, z) => sample(near, x / K, z / K), landAt: (x, z) => sample(landD, x / K, z / K), isPier: (x, z) => isPier(x / K, z / K), nearSolids, solids, walk, nx, ny, x0, y0, cell, grass, fx, mini, quality: Q };
}
let _dot = null;
function glowTex() { if (_dot) return _dot; const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(.35, "rgba(255,255,255,.45)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return _dot = tex(c, true, false); }

// ---------- מסלול קצר ביותר על מפת ההליכה (A*) ----------
function route(W, ax, az, bx, bz) {
  const { walk, nx, ny, x0, y0, cell } = W, cl = (x, z) => [round((x / K - x0) / cell), round((z / K - y0) / cell)];
  const free = ([i, j]) => { for (let r = 0; r < 14; r++) for (let a = -r; a <= r; a++) for (const [p, q] of [[a, -r], [a, r], [-r, a], [r, a]]) { const I = i + p, J = j + q; if (I > 0 && J > 0 && I < nx && J < ny && walk[J * nx + I]) return J * nx + I; } return -1; };
  const s = free(cl(ax, az)), e = free(cl(bx, bz)); if (s < 0 || e < 0) return null;
  const G = new Float32Array(nx * ny).fill(1e9), from = new Int32Array(nx * ny).fill(-1), heap = [], ex = e % nx, ey = floor(e / nx), H = o => hypot(o % nx - ex, floor(o / nx) - ey);
  const push = (o, f) => { let i = heap.push([f, o]) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return t[1]; };
  G[s] = 0; push(s, H(s)); const N = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]], done = new Uint8Array(nx * ny);
  while (heap.length) { const o = pop(); if (o === e) break; if (done[o]) continue; done[o] = 1; for (const [dx, dy, c] of N) { const q = o + dx + dy * nx; if (!walk[q] || (dx && dy && (!walk[o + dx] || !walk[o + dy * nx]))) continue; const X = (x0 + (q % nx) * cell) * K, Z = (y0 + floor(q / nx) * cell) * K, n = G[o] + c * (W.near(X, Z) < 1 ? 1 : 1.7); if (n < G[q]) { G[q] = n; from[q] = o; push(q, n + H(q)); } } }
  if (from[e] < 0 && s !== e) return null;
  const p = []; for (let o = e; o >= 0; o = from[o]) p.push([(x0 + (o % nx) * cell) * K, (y0 + floor(o / nx) * cell) * K]); p.reverse(); p.push([bx, bz]);
  return p.filter((_, i) => i % 2 === 0 || i > p.length - 3).map((q, i, a) => i && i < a.length - 1 ? [(a[i - 1][0] + q[0] * 2 + a[i + 1][0]) / 4, (a[i - 1][1] + q[1] * 2 + a[i + 1][1]) / 4] : q);
}

// ---------- שלט מרחף מעל מקום ----------
function label(s, st) {
  const c = document.createElement("canvas"), x = c.getContext("2d"), f = "800 44px Rubik, Heebo, Arial", T = window.T || (q => q), name = T(s.name) + (st.open === false ? "  🔒" : ""), stars = st.stars ? "★".repeat(st.stars) + "☆".repeat(max(0, 3 - st.stars)) : "";
  x.font = f; const w = Math.ceil(x.measureText(name).width) + 64, h = stars ? 116 : 78; c.width = w; c.height = h;
  x.fillStyle = "rgba(12,16,26,.80)"; x.beginPath(); x.roundRect ? x.roundRect(2, 2, w - 4, h - 4, 18) : x.rect(2, 2, w - 4, h - 4); x.fill(); x.fillStyle = st.open === false ? "#8b93a3" : s.color; x.fillRect(22, h - 11, w - 44, 5);
  x.font = f; x.textAlign = "center"; x.textBaseline = "middle"; x.direction = document.dir === "ltr" ? "ltr" : "rtl"; x.fillStyle = st.open === false ? "#c3c8d2" : "#fff"; x.fillText(name, w / 2, 37); if (stars) { x.font = "34px Arial"; x.fillStyle = "#f6c445"; x.fillText(stars, w / 2, 82); }
  const t = tex(c, true, false); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, toneMapped: false })); m.userData.r = w / h; m.userData.h = h / 78; m.position.set(s.wx, s.top + .6, s.wz); m.renderOrder = 5; return m;
}

// ---------- רכבים ----------
let carP = null;
async function makeRide(id) {
  const g = new THREE.Group(), M = materials(quality), out = { group: g, step() {}, seat: [0, .1, 0], hide: false, dispose() {} };
  const put = (mat, geo, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; };
  if (id === "carriage" || id === "fire") {
    const fire = id === "fire", w = fire ? M.gold : M.wood, d = fire ? M.gold : M.darkwood, hs = makeHorse("#6b4526", "#22160e", fire); hs.group.position.z = 2.2; g.add(hs.group);
    put(w, box(1.5, .14, 2), 0, .82, -1.4); for (const q of [-1, 1]) { put(w, box(.1, .6, 2), q * .75, 1.15, -1.4); put(d, new THREE.CylinderGeometry(.045, .045, 2.9, 7), q * .5, .95, .9, PI / 2); } put(w, box(1.5, .75, .1), 0, 1.22, -2.4); put(M.color(fire ? "#b3262a" : "#7a2230", .9, 0), box(1.3, .16, .6), 0, 1.0, -1.7);
    const wheels = []; for (const q of [-1, 1]) { const wh = new THREE.Group(); const rim = new THREE.Mesh(new THREE.TorusGeometry(.62, .06, 8, 30), d); rim.castShadow = true; wh.add(rim); for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(.028, .028, 1.2, 6), d); s.rotation.z = i / 5 * PI; wh.add(s); } wh.position.set(q * .92, .66, -1.5); wh.rotation.y = PI / 2; g.add(wh); wheels.push(wh); }
    const fl = []; if (fire) for (let i = 0; i < 16; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: i % 2 ? "#ff7a1a" : "#ffc04a", blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); g.add(s); fl.push({ s, t: i / 16, x: (rnd() - .5) * 1.6 }); }
    out.seat = [0, .28, -1.55]; out.step = (dt, v) => { hs.step(dt, v); wheels.forEach(q => { q.children.forEach((c, i) => { if (i) c.rotation.z -= dt * v / .66; }); }); fl.forEach(f => { f.t = (f.t + dt * 1.1) % 1; f.s.position.set(f.x, .7 + f.t * 1.5, -2.2 - f.t * (1 + v * .12)); f.s.scale.setScalar(1.5 * (1 - f.t)); f.s.material.opacity = 1 - f.t; }); }; out.dispose = () => hs.dispose(); out.cam = 8.5; return out;
  }
  // מכוניות: "Car Concept" של Eric Chadwick (Khronos), CC BY 4.0, בלי לוגואים (ראו vendor/README.txt)
  carP = carP || new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(new URL(`../../assets/city3d/${quality > 1 ? "car" : "car-lo"}.glb`, import.meta.url).href);
  const paint = { car: "#1a4fb0", lux: "#0d0e12", limo: "#eceae4" }[id] || "#1a4fb0", c = (await carP).scene.clone(true);
  c.traverse(o => { if (!o.isMesh) return; o.castShadow = true; const n = o.material.name || ""; if (/Paint|Panel/.test(n)) o.material = new THREE.MeshPhysicalMaterial({ color: paint, metalness: id === "limo" ? .1 : .5, roughness: .3, clearcoat: 1, clearcoatRoughness: .04, userData: { flake: 1 } }); else if (/Glass/.test(n)) { o.material = o.material.clone(); o.material.color.set("#0e1318"); o.material.transparent = false; o.material.metalness = .9; o.material.roughness = .05; } else if (/^Tire/.test(n)) { o.material = o.material.clone(); o.material.color.set("#16181b"); o.material.metalness = 0; o.material.roughness = .9; } else if (/Disc|Brake$/.test(n)) { o.material = o.material.clone(); o.material.color.set("#4b5058"); } else if (id !== "lux" && /^Rim/.test(n)) { o.material = o.material.clone(); o.material.color.set("#aab0b8"); o.material.metalness = .9; o.material.roughness = .25; } else if (id === "lux" && /Rim|Wheel|Alloy/i.test(n)) { o.material = o.material.clone(); o.material.color.set("#d8a93a"); } });
  const inner = new THREE.Group(); inner.add(c); const b = new THREE.Box3().setFromObject(c), z = b.getSize(new THREE.Vector3()), s = 4.3 / max(z.x, z.z); c.scale.setScalar(s); if (z.x > z.z) c.rotation.y = PI / 2; const b2 = new THREE.Box3().setFromObject(c, true); // מדויק: הגלגלים מסובבים, והתיבה המשוערת גבוהה מדי
  c.position.y -= b2.min.y; if (id === "limo") inner.scale.z = 1.45; g.add(inner); out.hide = true; out.cam = id === "limo" ? 9.5 : 8; return out;
}

// ---------- פתיחה: מה שרואים ומשחקים ----------
// o = { root, map (City או Town), town, place, player:{look,name}, tired(), boosted(), speed(), rideId, rideSpeed, state(id), foods(), onFood, onEnter, onMove, onWalk, peers(), next(), openMap, toast }
// משחק הטיסה מחליף את קוד הערפל הכללי של three. כאן מחזירים את המקורי כל עוד העולם פתוח, ובסגירה שמים חזרה את מה שהיה
const FOG0 = {
  fog_pars_vertex: "#ifdef USE_FOG\nvarying float vFogDepth;\n#endif", fog_vertex: "#ifdef USE_FOG\nvFogDepth=-mvPosition.z;\n#endif",
  fog_pars_fragment: "#ifdef USE_FOG\nuniform vec3 fogColor;varying float vFogDepth;uniform float fogNear,fogFar;\n#endif",
  fog_fragment: "#ifdef USE_FOG\ngl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,smoothstep(fogNear,fogFar,vFogDepth));\n#endif",
};
let fogWas = null;
const ownFog = on => { const C = THREE.ShaderChunk; if (on && !fogWas) { fogWas = {}; for (const k in FOG0) { fogWas[k] = C[k]; C[k] = FOG0[k]; } } else if (!on && fogWas) { Object.assign(C, fogWas); fogWas = null; } };
export async function open(o) {
  let alive = true, raf = 0; const off = []; const on = (el, ev, fn, op) => { el.addEventListener(ev, fn, op); off.push(() => el.removeEventListener(ev, fn, op)); };
  const root = o.root, T = window.T || (q => q), esc = q => String(q).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  root.innerHTML = `
    <div class="w3-load"><div class="w3-load-in"><b>${esc(T(o.town ? o.map.name : "ארץ ישראל"))}</b><div class="w3-bar"><i></i></div></div></div>
    <div class="w3-hud" hidden>
      <button class="w3-mini" type="button" aria-label="פתיחת המפה הגדולה"><canvas width="264" height="264"></canvas><span>מפה</span></button>
      <div class="w3-task" hidden></div>
      <div class="w3-stick" aria-hidden="true"><i></i></div>
      <div class="w3-btns"><button type="button" class="w3-b" data-a="ride" hidden aria-label="עלייה וירידה מהרכב"></button><button type="button" class="w3-b" data-a="jump" aria-label="קפיצה">${icon("jump")}</button></div>
      <button type="button" class="w3-b w3-sky"></button>
      <button type="button" class="w3-enter" hidden></button>
      <div class="w3-credit" hidden>דגם המכונית: Car Concept, Eric Chadwick, CC BY 4.0</div>
    </div>`;
  const $ = q => root.querySelector(q), bar = $(".w3-bar i"), prog = p => { bar.style.transform = `scaleX(${p})`; };
  const api = { stop() { alive = false; ownFog(false); cancelAnimationFrame(raf); off.forEach(f => f()); if (cleanup) cleanup(); if (R && R.r.domElement.parentNode === root) R.r.domElement.remove(); root.innerHTML = ""; } };
  ownFog(true);
  let cleanup = null; o.handle(api); prog(.05); await tick();
  const { r } = renderer(); prog(.12);
  // מחכים לצילומים רק רגע. מה שיגיע אחר כך יוחלף תוך כדי משחק
  await Promise.race([photos(materials(quality), quality, R.sky.mat.uniforms), new Promise(q => setTimeout(q, 2500))]); if (!alive) return;
  // העולם נבנה פעם אחת. שומרים שניים (הארץ והעיר האחרונה), ובמצב חסכוני אחד
  const key = o.key; let W = worlds.get(key);
  if (!W) {
    while (worlds.size >= (quality ? 2 : 1)) { const k = [...worlds.keys()].find(q => q !== "land") || [...worlds.keys()][0]; drop(worlds.get(k)); worlds.delete(k); }
    W = await build(o.town ? townMap(o.map) : landMap(o.map), prog); worlds.set(key, W); if (!alive) return;
  }
  const S = W.S, dyn = new THREE.Group(); S.add(dyn); root.prepend(r.domElement);
  const cam = new THREE.PerspectiveCamera(56, 1, .15, 1500), M = materials(quality);

  // ---------- איכות ----------
  // תקרה גם למספר הפיקסלים, כי מסך מחשב גדול יקר פי כמה מטלפון
  const dpr = () => min(window.devicePixelRatio || 1, [1, 1.4, 1.75][quality], Math.sqrt([.8e6, 1.3e6, 2.6e6][quality] / max(1, (root.clientWidth || innerWidth) * (root.clientHeight || innerHeight)))) * res;
  // מורידים מדרגה אחת, או ישר לחסכוני כשממש איטי. מחזיר false כשאין לאן לרדת
  function lower(ms) {
    if (quality > 0 && ms > AWFUL) toQuality(0);
    else if (quality > 1 && !noAO) { noAO = true; setup(); }
    else if (quality > 1) toQuality(1);
    else if (quality && res > .8) { res = .75; setup(); }
    else if (quality) { res = 1; toQuality(0); }
    else if (res > .5) { res = ms > AWFUL ? .5 : res - .25; setup(); }
    else return false;
    if (AUTO() && PERF().saveGpu) PERF().saveGpu({ q: min(quality, 1), res }); return true;
  }
  const fresh = () => S.traverse(q => { if (q.material) [].concat(q.material).forEach(m => { m.needsUpdate = true; }); });
  function toQuality(v) { quality = level.v = W.lv = v; fresh(); if (W.grass) W.grass.im.visible = v > 0; setup(); npcs.splice(v * 4).forEach(n => { dyn.remove(n.p.group); n.p.dispose(); }); }
  if (W.lv !== undefined && W.lv !== quality) { fresh(); if (W.grass) W.grass.im.visible = quality > 0; } W.lv = quality;
  let lightOn = false;
  function setup() {
    r.setPixelRatio(!TUNE ? window.devicePixelRatio : dpr()); r.shadowMap.enabled = quality > 0; W.sun.castShadow = quality > 0;
    if (R.comp) { R.comp.dispose(); R.comp = null; } const w = root.clientWidth || innerWidth, hh = root.clientHeight || innerHeight; r.setSize(w, hh, false); cam.aspect = w / hh; cam.updateProjectionMatrix();
    if (quality > 1) { const rt = new THREE.WebGLRenderTarget(w, hh, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(w, hh, THREE.UnsignedIntType) }), c = R.comp = new EffectComposer(r, rt); c.setPixelRatio(r.getPixelRatio()); c.setSize(w, hh); c.addPass(new RenderPass(S, cam)); if (!noAO) c.addPass(R.cine = new AOPass(cam, SUN)); c.addPass(R.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, hh / 2), .18, .5, .95)); c.addPass(new OutputPass()); c.addPass(new ShaderPass(GRADE)); }
    if (lightOn) daylight();
  }
  setup(); on(window, "resize", setup); if (window.ResizeObserver) { let first = true; const ro = new ResizeObserver(() => { if (first) { first = false; return; } setup(); }); ro.observe(root); off.push(() => ro.disconnect()); }

  // ---------- השחקן ----------
  const me = makePerson(o.player.look, { tzitzit: true }); dyn.add(me.group); realizeAll(me.group, SUN);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: glowTex(), color: "#000", transparent: true, opacity: .42, depthWrite: false })); dyn.add(blob);
  const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: "#ffd45e", blending: THREE.AdditiveBlending, transparent: true, opacity: .5, depthWrite: false })); aura.scale.set(2.4, 3, 1); aura.visible = false; dyn.add(aura);
  const P = { x: o.pos.x * K, z: o.pos.y * K, y: 0, vy: 0, yaw: PI, v: 0, air: false, riding: false };
  // מקום שמור בתוך הים, קיר או הר (מהמפה הישנה): עוברים לנקודה הפנויה הקרובה
  const ok = (x, z) => { const i = round((x / K - W.x0) / W.cell), j = round((z / K - W.y0) / W.cell); return W.walk[j * W.nx + i]; };
  const settle = () => { if (ok(P.x, P.z)) return; for (let q = 1; q < 220; q++) for (let a = 0; a < 16; a++) { const x = P.x + cos(a * PI / 8) * q * .8, z = P.z + sin(a * PI / 8) * q * .8; if (x > 0 && z > 0 && ok(x, z)) { P.x = x; P.z = z; return; } } };
  settle(); P.y = W.height(P.x, P.z);
  const V = { yaw: 0, pitch: .20, dist: 4.6, hold: 0 }; // yaw = הכיוון שהמצלמה מסתכלת אליו (0 = צפונה)
  { const n = W.spots.reduce((b, s) => hypot(s.dx - P.x, s.dz - P.z) < hypot(b.dx - P.x, b.dz - P.z) ? s : b, W.spots[0]); if (n && hypot(n.dx - P.x, n.dz - P.z) > 4) V.yaw = Math.atan2(-(n.wx - P.x), -(n.wz - P.z)); if (o.town) { const l = W.spots.filter(s => !s.exit).map(s => ({ s, d: hypot(s.dx - P.x, s.dz - P.z) })).filter(q => q.d > 4).sort((a, b) => a.d - b.d)[0], p = l && route(W, P.x, P.z, l.s.dx, l.s.dz); if (p) { let q = p[p.length - 1]; for (const k of p) if (hypot(k[0] - P.x, k[1] - P.z) > 9) { q = k; break; } V.yaw = Math.atan2(-(q[0] - P.x), -(q[1] - P.z)); } } P.yaw = V.yaw + PI; }

  let ride = null, rideTok = 0;
  const rideBtn = $("[data-a=ride]");
  async function setRide(on1) { P.riding = on1 && !!ride; try { sessionStorage.setItem("teire.w3.ride", on1 ? "1" : "0"); } catch (e) { /* ignore */ } rideBtn.innerHTML = icon(on1 ? "walk" : o.rideId === "carriage" || o.rideId === "fire" ? "cart" : "car"); if (on1 && !ride) { const t = ++rideTok, q = await makeRide(o.rideId); if (!alive || t !== rideTok) return; ride = q; realizeAll(q.group, SUN); dyn.add(q.group); P.riding = true; } else rideTok++; if (ride) ride.group.visible = P.riding; $(".w3-credit").hidden = !(P.riding && ride && ride.hide); }
  if (o.rideId) { rideBtn.hidden = false; $(".w3-hud").classList.add("has-ride"); let was = "1"; try { was = sessionStorage.getItem("teire.w3.ride") || "0"; } catch (e) { /* ignore */ } setRide(was === "1"); }

  // ---------- מקומות: טבעת אור ליד הדלת, ושלט ----------
  const ringG = new THREE.TorusGeometry(1.35, .07, 8, 40).rotateX(PI / 2), wallG = new THREE.CylinderGeometry(1.35, 1.35, 1.5, 36, 1, true), fade = (() => { const c = document.createElement("canvas"); c.width = 4; c.height = 64; const x = c.getContext("2d"), g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(255,255,255,.85)"); x.fillStyle = g; x.fillRect(0, 0, 4, 64); return tex(c, true, false); })();
  const marks = W.spots.map(s => {
    const st = o.state(s.id) || {}, g = new THREE.Group(), c = st.open === false ? "#9aa3b5" : s.exit ? "#53d68a" : "#ffc93c", y = W.height(s.dx, s.dz); g.position.set(s.dx, y + .06, s.dz);
    g.add(new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.5), toneMapped: false })), new THREE.Mesh(wallG, new THREE.MeshBasicMaterial({ map: fade, color: c, transparent: true, opacity: .55, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }))); g.children[1].position.y = .75;
    const lb = label(s, st); dyn.add(g, lb); return { s, g, lb, st };
  });
  // קרן האור של המשימה או היעד
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 70, 24, 1, true), new THREE.MeshBasicMaterial({ map: fade, color: "#ffd24a", transparent: true, opacity: .2, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); beam.visible = false; dyn.add(beam);

  // ---------- מאכלים ----------
  let foods = [];
  function loadFoods() { foods.forEach(f => dyn.remove(f.g)); foods = (o.foods ? o.foods() : []).map(f => { const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d"); x.font = "92px serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(f.icon, 64, 70); const g = new THREE.Group(), sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(c, true, false), transparent: true, toneMapped: false })), gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: "#ffe07a", blending: THREE.AdditiveBlending, transparent: true, opacity: .7, depthWrite: false })); gl.scale.setScalar(1.9); g.add(gl, sp); const px = f.x * K, pz = f.y * K; g.position.set(px, W.height(px, pz) + 1.05, pz); dyn.add(g); return { ...f, g, wx: px, wz: pz }; }); }
  loadFoods();

  // ---------- אנשים ברחוב ושחקנים אחרים ----------
  const LOOKS = [[{ hat: "black-hat", shirt: "#fff" }, { coat: 1, beard: "#3a2a20", scale: 1.13 }], [{ hat: "kippah-sruga", shirt: "#e7e2d4", hair: "#7a4a24" }, { pants: "#6b5d45" }], [{ hat: "kippah", shirt: "#7d9b76", skin: "#c68a5e", hair: "#111" }, { beard: "#1a1411", scale: 1.14 }], [{ hat: "cap", shirt: "#c9762f" }, {}], [{ hat: "kippah", shirt: "#ffffff" }, { beard: "#b9b4aa", scale: 1.1, tzitzit: 1 }], [{ hat: "kippah-sruga", shirt: "#3f6ea5", skin: "#8d5a3b", hair: "#111" }, { extra: 1 }], [{ hat: "black-hat", shirt: "#fff" }, { coat: 1, beard: "#8c8274", scale: 1.12 }], [{ hat: "kippah", shirt: "#a8434a" }, {}]];
  const npcs = []; { const n = [0, 5, 8][quality], nodes = W.spots.filter(s => s.kind !== "ship"); for (let i = 0; i < n && nodes.length > 1; i++) { const a = nodes[floor(rnd() * nodes.length)], [l, op] = LOOKS[i % LOOKS.length], p = makePerson(l, op); dyn.add(p.group); npcs.push({ p, x: a.dx + 2, z: a.dz + 1, yaw: 0, v: 1.15 + rnd() * .5, path: null, wait: i * .8 }); } }
  const peers = new Map();
  function syncPeers() { const l = o.peers ? o.peers() : [], seen = new Set(); for (const q of l) { seen.add(q.id); let e = peers.get(q.id); if (!e) { e = { p: makePerson(q.look), x: q.x * K, z: q.y * K, yaw: 0 }; e.lb = label({ name: q.name, color: "#ffc93c", wx: 0, wz: 0, top: 0 }, {}); dyn.add(e.p.group, e.lb); peers.set(q.id, e); } e.tx = (q.tx == null ? q.x : q.tx) * K; e.tz = (q.ty == null ? q.y : q.ty) * K; } for (const [k, e] of peers) if (!seen.has(k)) { dyn.remove(e.p.group, e.lb); e.p.dispose(); peers.delete(k); } }

  // ---------- שליטה ----------
  const keys = {}, stick = { x: 0, y: 0, id: null }, KM = { ArrowUp: "u", KeyW: "u", ArrowDown: "d", KeyS: "d", ArrowLeft: "l", KeyA: "l", ArrowRight: "r", KeyD: "r", ShiftLeft: "run", ShiftRight: "run" };
  const blockedUI = () => !!document.querySelector(".food-ov, .tour, .weekly-pop, .menu-wrap, .pack-ov, .sum-ov") || root.classList.contains("w3-paused");
  let auto = null, target = null, talk = null, enterSpot = null, enterFood = null;
  const jump = () => { if (!P.air && !P.riding) { P.vy = 5.4; P.air = true; } };
  const enter = () => { if (enterFood) { const f = enterFood; o.onFood(f.slot); } else if (enterSpot) { save(); o.onEnter(enterSpot.id); } };
  on(window, "keydown", e => { if (e.target.closest && e.target.closest("input,textarea,select") || blockedUI()) return; const k = KM[e.code] || KM[e.key]; if (k) { keys[k] = 1; e.preventDefault(); } if (e.repeat) return; if (e.code === "Space") { jump(); e.preventDefault(); } if ((e.code === "Enter" || e.code === "KeyE") && (enterSpot || enterFood) && !(e.target.closest && e.target.closest("button,a"))) { enter(); e.preventDefault(); } if (e.code === "KeyM") o.openMap(); if (e.code === "KeyF" && o.rideId) setRide(!P.riding); });
  on(window, "keyup", e => { const k = KM[e.code] || KM[e.key]; if (k) keys[k] = 0; }); on(window, "blur", () => { for (const k in keys) keys[k] = 0; });
  const el = r.domElement, stEl = $(".w3-stick"), kn = stEl.firstElementChild; let look = null;
  const setStick = (dx, dy) => { const l = hypot(dx, dy), m = 52, k = l > m ? m / l : 1; stick.x = dx * k / m; stick.y = dy * k / m; kn.style.transform = `translate(${dx * k}px,${dy * k}px)`; };
  on(el, "pointerdown", e => {
    const b = root.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; e.preventDefault(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); try { el.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    if (e.pointerType !== "mouse" && x < b.width * .5 && y > b.height * .38 && stick.id === null) { stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; stEl.style.left = x + "px"; stEl.style.top = y + "px"; stEl.style.bottom = "auto"; stEl.classList.add("on"); }
    else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), m: 0 };
  });
  on(el, "pointermove", e => { if (e.pointerId === stick.id) setStick(e.clientX - stick.ox, e.clientY - stick.oy); else if (look && e.pointerId === look.id) { const dx = e.clientX - look.x, dy = e.clientY - look.y; look.x = e.clientX; look.y = e.clientY; look.m += abs(dx) + abs(dy); if (look.m > 6) { V.yaw -= dx * .0052; V.pitch = max(-.12, min(.95, V.pitch + dy * .0036)); V.hold = 2.2; } } });
  const upP = e => { if (e.pointerId === stick.id) { if (hypot(stick.x, stick.y) < .1) tap(e); stick.id = null; setStick(0, 0); stEl.removeAttribute("style"); stEl.classList.remove("on"); save(); } else if (look && e.pointerId === look.id) { if (look.m < 8 && performance.now() - look.t < 350) tap(e); look = null; } };
  on(el, "pointerup", upP); on(el, "pointercancel", e => { if (e.pointerId === stick.id) { stick.id = null; setStick(0, 0); stEl.removeAttribute("style"); stEl.classList.remove("on"); } else look = null; });
  on(el, "wheel", e => { e.preventDefault(); V.dist = max(2.6, min(11, V.dist * (1 + e.deltaY * .001))); }, { passive: false });
  // הקשה על שלט או על הקרקע: הולכים לשם
  const ray = new THREE.Raycaster(), nd = new THREE.Vector2();
  function tap(e) { const b = root.getBoundingClientRect(); nd.set((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2); ray.setFromCamera(nd, cam); const lb = ray.intersectObjects(marks.filter(m => m.lb.visible).map(m => m.lb))[0]; if (lb) { const m = marks.find(q => q.lb === lb.object); goTo(m.s.id); return; } const d = ray.ray.direction, p = ray.ray.origin.clone(); for (let t = 0; t < 70; t += .5) { p.addScaledVector(d, .5); if (p.y < W.height(p.x, p.z)) { const q = route(W, P.x, P.z, p.x, p.z); if (q) auto = { path: q, i: 1, ping: [p.x, p.z] }; return; } } }
  rideBtn.onclick = () => setRide(!P.riding); $("[data-a=jump]").onclick = jump; const enterBtn = $(".w3-enter"); enterBtn.onclick = enter; $(".w3-mini").onclick = () => o.openMap();

  // ---------- יעד ומסלול ----------
  const task = $(".w3-task"); let goalPath = null, goalT = 0;
  function setTarget(id, walkNow) { const s = W.spots.find(q => q.id === id); target = s || null; goalPath = s ? route(W, P.x, P.z, s.dx, s.dz) : null; beam.visible = !!s; if (s) beam.position.set(s.dx, W.height(s.dx, s.dz) + 35, s.dz); if (s && walkNow && goalPath) auto = { path: goalPath, i: 1 }; return !!goalPath; }
  const goTo = id => { const q = setTarget(id, true); if (target && !q) o.toast("אי אפשר להגיע לשם ברגל. בחרו נסיעה מהירה במפה הגדולה, או הפליגו מהיכל הים"); return q; };
  function teleport(id) { const s = W.spots.find(q => q.id === id); if (!s) return; auto = null; P.x = s.dx; P.z = s.dz + 1.6; P.y = W.height(P.x, P.z); P.v = 0; V.yaw = 0; P.yaw = PI; settle(); camSnap = true; save(); setTarget(id); }
  const pxPos = () => ({ x: round(P.x / K), y: round(P.z / K) }); const save = () => o.savePos(pxPos());
  { const n = o.next && o.next(); if (n) setTarget(n); }

  // ---------- תנועה ----------
  const solidAt = (x, z, rad) => { for (const s of W.nearSolids(x, z)) { if (s.r) { const dx = x - s.x, dz = z - s.z, d = hypot(dx, dz), m = s.r + rad; if (d < m) { x = s.x + dx / (d || 1) * m; z = s.z + dz / (d || 1) * m; } } else { const qx = max(s.x0, min(x, s.x1)), qz = max(s.z0, min(z, s.z1)), dx = x - qx, dz = z - qz, d = hypot(dx, dz); if (d === 0) { const e = [x - s.x0, s.x1 - x, z - s.z0, s.z1 - z], k = e.indexOf(min(...e)); if (k === 0) x = s.x0 - rad; if (k === 1) x = s.x1 + rad; if (k === 2) z = s.z0 - rad; if (k === 3) z = s.z1 + rad; } else if (d < rad) { x = qx + dx / d * rad; z = qz + dz / d * rad; } } } return [x, z]; };
  const canStand = (x, z) => x > 14 * K && z > 26 * K && x < (W.def.W - 14) * K && z < (W.def.H - 10) * K && (W.isPier(x, z) || (W.height(x, z) > -.5 && (W.slopeAt(x, z) < 1.05 || W.height(x, z) < P.y)));
  function step(dt) {
    let ix = stick.x + (keys.r ? 1 : 0) - (keys.l ? 1 : 0), iy = stick.y + (keys.d ? 1 : 0) - (keys.u ? 1 : 0), mag = min(1, hypot(ix, iy)), dir = null;
    if (blockedUI()) mag = 0;
    if (mag > .12) { auto = null; const a = V.yaw, l = hypot(ix, iy), rx = ix / l, ry = iy / l; dir = [rx * cos(a) + ry * sin(a), -rx * sin(a) + ry * cos(a)]; if (stick.id === null && !keys.run && !P.riding) mag = .72; }
    else if (auto && !blockedUI()) { const p = auto.path; while (auto.i < p.length - 1 && hypot(p[auto.i][0] - P.x, p[auto.i][1] - P.z) < (P.riding ? 3 : 1.3)) auto.i++; const q = p[auto.i], d = hypot(q[0] - P.x, q[1] - P.z); if (d < (P.riding ? 1.6 : .5)) { if (auto.i >= p.length - 1) { auto = null; save(); } else auto.i++; } else { dir = [(q[0] - P.x) / d, (q[1] - P.z) / d]; mag = auto.i === p.length - 1 ? min(1, .35 + d / 5) : 1; auto.t = (auto.t || 0) + dt; if (auto.t > 1.2) { auto.t = 0; if (auto.lx != null && hypot(P.x - auto.lx, P.z - auto.lz) < .5) { if (auto.stuck) auto = null; else auto.stuck = 1; } if (auto) { auto.lx = P.x; auto.lz = P.z; } } } }
    const top = (P.riding ? 6.6 * o.rideSpeed : 7.2) * o.speed(), want = dir ? top * (mag > .8 ? 1 : mag * (P.riding ? .9 : .62)) : 0;
    P.v += (want - P.v) * (1 - exp(-dt * (want > P.v ? (P.riding ? 1.7 : 6) : (P.riding ? 3 : 11))));
    if (dir) { const w = Math.atan2(dir[0], dir[1]), d = wrapA(w - P.yaw), rate = P.riding ? 2.6 : 11; P.yaw += P.riding ? max(-rate * dt, min(rate * dt, d)) : d * (1 - exp(-dt * rate)); if (P.riding && abs(d) > 1) P.v *= 1 - dt * 2.4; P.turn = d; } else P.turn = 0;
    if (P.v > .05) {
      let x = P.x + sin(P.yaw) * P.v * dt, z = P.z + cos(P.yaw) * P.v * dt; [x, z] = solidAt(x, z, P.riding ? 1.1 : .34);
      if (!canStand(x, z)) { if (canStand(x, P.z)) z = P.z; else if (canStand(P.x, z)) x = P.x; else { x = P.x; z = P.z; P.v *= .5; } }
      const d = hypot(x - P.x, z - P.z); if (d < P.v * dt * .4) P.v *= 1 - dt * 4; P.x = x; P.z = z; o.onWalk(d / K);
    }
    const gy = W.height(P.x, P.z); if (P.air) { P.vy -= 15 * dt; P.y += P.vy * dt; if (P.y <= gy) { P.y = gy; P.air = false; P.vy = 0; } } else P.y += (gy - P.y) * (1 - exp(-dt * 18));
  }

  // ---------- מצלמה ----------
  const cp = new THREE.Vector3(), lookAt = new THREE.Vector3(); let camSnap = true, camD = 4.6;
  function camera(dt) {
    if (V.hold > 0) V.hold -= dt; else if (P.v > .8) { const d = wrapA(P.yaw + PI - V.yaw); if (abs(d) < 2.5) V.yaw += d * (1 - exp(-dt * (P.riding ? 2.2 : 1.25))); V.pitch += ((P.riding ? .24 : .20) - V.pitch) * (1 - exp(-dt * .8)); }
    const hy = P.riding ? 1.7 : 1.42, D = P.riding && ride ? V.dist / 4.6 * ride.cam : V.dist, cy = cos(V.pitch), dx = sin(V.yaw) * cy, dz = cos(V.yaw) * cy, dy = sin(V.pitch), side = P.riding ? 0 : .28, tx = P.x + cos(V.yaw) * side, tz = P.z - sin(V.yaw) * side, ty = P.y + hy;
    // קיר בין המצלמה לשחקן: מתקרבים, כדי שתמיד יראו אותו
    let L = D; for (let t = .5; t <= D; t += .3) { const x = tx + dx * t, y = ty + dy * t, z = tz + dz * t; if (y < W.height(x, z) + .25) { L = t - .2; break; } let hit = false; for (const s of W.nearSolids(x, z)) if (y < s.h && (s.r ? hypot(x - s.x, z - s.z) < s.r + .2 : x > s.x0 - .25 && x < s.x1 + .25 && z > s.z0 - .25 && z < s.z1 + .25)) { hit = true; break; } if (hit) { L = t - .35; break; } }
    L = max(P.riding ? 3.4 : .7, L); camD = camSnap || L < camD ? L : camD + (L - camD) * (1 - exp(-dt * 3));
    cp.set(tx + dx * camD, ty + dy * camD + .12, tz + dz * camD); if (camSnap) { cam.position.copy(cp); camSnap = false; } else cam.position.lerp(cp, 1 - exp(-dt * 16));
    lookAt.set(tx - dx * 3, ty - dy * 3 + .12, tz - dz * 3); cam.lookAt(lookAt); me.group.visible = camD > 1.1 && !(P.riding && ride && ride.hide);
    const f = (cam.aspect < 1 ? 62 : 54) + min(12, max(0, P.v - 5) * .75); if (abs(f - cam.fov) > .05) { cam.fov += (f - cam.fov) * (1 - exp(-dt * 4)); cam.updateProjectionMatrix(); }
  }

  // ---------- מפה קטנה ----------
  const mc = $(".w3-mini canvas"), mx = mc.getContext("2d");
  function drawMini() {
    const s = mc.width, z = P.riding ? 1.15 : 1.7; mx.save(); mx.clearRect(0, 0, s, s); mx.beginPath(); mx.arc(s / 2, s / 2, s / 2 - 2, 0, 7); mx.clip(); mx.fillStyle = W.def.sea ? "#2f6c86" : "#5f6b43"; mx.fillRect(0, 0, s, s);
    mx.translate(s / 2, s * .58); mx.rotate(V.yaw); mx.scale(z, z); mx.translate(-P.x / K, -P.z / K); mx.drawImage(W.mini, 0, 0, W.def.W, W.def.H);
    const p = auto ? auto.path : goalPath; if (p) { mx.strokeStyle = "#ffc93c"; mx.lineWidth = 7; mx.lineJoin = "round"; mx.beginPath(); p.forEach((q, i) => i ? mx.lineTo(q[0] / K, q[1] / K) : mx.moveTo(q[0] / K, q[1] / K)); mx.stroke(); }
    for (const m of marks) { const d = m.s === target; mx.fillStyle = m.st.open === false ? "#8b93a3" : d ? "#ffc93c" : "#fff"; mx.strokeStyle = "#10141f"; mx.lineWidth = 2.5; mx.beginPath(); mx.arc(m.s.dx / K, m.s.dz / K, d ? 11 : 7, 0, 7); mx.fill(); mx.stroke(); } for (const f of foods) { mx.fillStyle = "#ff8a3c"; mx.beginPath(); mx.arc(f.wx / K, f.wz / K, 4.5, 0, 7); mx.fill(); }
    mx.restore(); mx.save(); mx.translate(s / 2, s * .58); mx.rotate(V.yaw - P.yaw + PI); mx.fillStyle = "#fff"; mx.strokeStyle = "#10141f"; mx.lineWidth = 4; mx.beginPath(); mx.moveTo(0, -16); mx.lineTo(11, 12); mx.lineTo(0, 6); mx.lineTo(-11, 12); mx.closePath(); mx.stroke(); mx.fill(); mx.restore();
    const na = V.yaw; mx.save(); mx.translate(s / 2 + sin(na) * (s / 2 - 20), s / 2 - cos(na) * (s / 2 - 20)); mx.font = "800 24px Rubik, Arial"; mx.textAlign = "center"; mx.textBaseline = "middle"; mx.fillStyle = "#fff"; mx.strokeStyle = "#10141f"; mx.lineWidth = 5; mx.strokeText("צ", 0, 0); mx.fillText("צ", 0, 0); mx.restore();
  }

  // ---------- יום ולילה ----------
  const skyBtn = $(".w3-sky"), rain = makeRain([350, 1100, 3000][quality]); dyn.add(rain);
  function daylight() {
    const n = isNight(), u = R.sky.mat.uniforms; u.nt.value = n ? 1 : 0; r.toneMappingExposure = n ? 1.3 : 1.04; if (R.bloom) { R.bloom.strength = n ? .5 : .18; R.bloom.threshold = n ? .85 : .95; } if (R.cine) R.cine.rays = n ? 0 : 1;
    S.environment = n ? R.envN : R.env; W.sun.color.set(n ? "#9db6f0" : "#ffdfb4"); W.sun.intensity = n ? .75 : 4.1; W.hemi.color.set(n ? "#5a6da6" : "#b7cdf0"); W.hemi.groundColor.set(n ? "#2a2530" : "#8f7a55"); W.hemi.intensity = n ? 1.15 : .85; S.fog.color.set(n ? "#2c2b36" : "#c3c4bd");
    W.night.g.visible = rain.visible = n; W.night.halo.material.uniforms.px.value = r.domElement.height;
    S.traverse(q => { if (!q.material) return; for (const m of [].concat(q.material)) { if (m.userData.day === undefined) m.userData.day = m.emissiveIntensity || 0; if (m.userData.day > 0 && m.emissive && m.emissive.getHex()) m.emissiveIntensity = m.userData.day * (n ? (m === M.lamp ? .75 : 1.5) : 1); if (m.userData.real && m.userData.lit !== n) { m.userData.lit = n; m.needsUpdate = true; } } });
    skyBtn.innerHTML = icon(n ? "sun" : "moon"); skyBtn.setAttribute("aria-label", T(n ? "מעבר ליום" : "מעבר ללילה גשום"));
  }
  on(skyBtn, "click", () => { saveNight(!isNight()); daylight(); warm = 1; o.toast(isNight() ? "לילה גשום 🌧️" : "בוקר טוב ☀️"); });

  // ---------- לולאה ----------
  let last = performance.now(), T0 = 0, hud = 1, sent = 0, warm = 1, npcI = 0;
  function world(dt) {
    T0 += dt; me.group.position.set(P.x, P.y, P.z); me.group.rotation.y = P.yaw; animate(me, dt, P.riding ? 0 : P.v, { air: P.air, tired: o.tired(), sit: P.riding });
    if (ride && P.riding) { const q = ride.group; q.position.set(P.x, P.y + .02, P.z); q.rotation.set(0, P.yaw, 0, "YXZ"); const f = 1.6, a = W.height(P.x + sin(P.yaw) * f, P.z + cos(P.yaw) * f), b = W.height(P.x - sin(P.yaw) * f, P.z - cos(P.yaw) * f); q.rotation.order = "YXZ"; q.rotation.x = -Math.atan2(a - b, 2 * f); q.rotation.z = -max(-.05, min(.05, P.turn * .05)); q.position.y = max(P.y, (a + b) / 2); ride.step(dt, P.v); const s = ride.seat; me.group.position.set(P.x + sin(P.yaw) * s[2], q.position.y + s[1], P.z + cos(P.yaw) * s[2]); }
    blob.position.set(P.x, W.height(P.x, P.z) + .05, P.z); blob.visible = !P.riding && !(quality > 0); aura.visible = o.boosted(); if (aura.visible) aura.position.set(P.x, P.y + .95, P.z);
    W.sun.target.position.set(P.x - sin(V.yaw) * 14, P.y, P.z - cos(V.yaw) * 14); W.sun.position.copy(W.sun.target.position).addScaledVector(SUN, 95); W.skyM.position.copy(cam.position); R.sky.mat.uniforms.t.value = realT.value = T0;
    if (isNight()) { pickLamps(W.night, P, V.yaw); const c = lamps.car.value; if (P.riding && ride && ride.hide) { c.set(P.x + sin(P.yaw) * 2, P.y + .75, P.z + cos(P.yaw) * 2, 1); lamps.dir.value.set(sin(P.yaw), -.06, cos(P.yaw)).normalize(); } else c.set(0, -99, 0, 0); } if (W.water) W.water.userData.u.t.value = T0;
    for (const m of marks) { const d = hypot(m.s.dx - P.x, m.s.dz - P.z); m.g.visible = d < 90; m.g.children[1].scale.y = 1 + sin(T0 * 2.4) * .14; m.g.children[1].material.opacity = .04 + .3 * min(1, max(0, d - 1.4) / 3); const l = hypot(m.s.wx - cam.position.x, m.s.wz - cam.position.z); m.lb.visible = l < 105 && l > 8 || m.s === target; if (m.lb.visible) { const k = min(l, 130) * (cam.aspect < 1 ? .038 : .034) * m.lb.userData.h; m.lb.scale.set(k * m.lb.userData.r, k, 1); m.lb.material.opacity = m.s === target ? 1 : 1 - max(0, min(1, (l - 80) / 25)); } }
    foods.forEach((f, i) => { f.g.position.y = W.height(f.wx, f.wz) + 1.05 + sin(T0 * 2 + i) * .13; }); beam.rotation.y = T0 * .4; if (beam.visible) beam.material.opacity = .2 * max(0, min(1, (hypot(beam.position.x - P.x, beam.position.z - P.z) - 5) / 14));
    for (const e of W.fx) { e.t = (e.t + dt * (e.fire ? .75 : .55)) % 1; const s = e.f.s, t = e.t; if (e.fire) { e.s.position.set(e.f.at[0] + sin(e.a) * s * .32 * (1 - t), e.f.at[2] + t * s * 1.7, e.f.at[1] + cos(e.a) * s * .32 * (1 - t)); e.s.scale.setScalar(s * .8 * (1 - t * .75)); e.s.material.opacity = (1 - t) * .8; } else { e.s.position.set(e.f.at[0] + sin(e.a) * t * s, e.f.at[2] + (t * 2.3 - t * t * 3) * s * .8, e.f.at[1] + cos(e.a) * t * s); e.s.scale.setScalar(.22 + t * .3); e.s.material.opacity = .7 * (1 - t); } }
    // דשא: זז עם השחקן בקפיצות של 4 מטר
    const G = W.grass; if (G && (hypot(G.x - P.x, G.z - P.z) > 4)) { G.x = P.x; G.z = P.z; const Z = quality > 1 ? 46 : 32, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), u = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sv = new THREE.Vector3(); let n = 0; for (const [a, b, c, s] of G.seeds) { const x = P.x - Z / 2 + (((a * Z - P.x) % Z) + Z) % Z, z = P.z - Z / 2 + (((b * Z - P.z) % Z) + Z) % Z; if (W.near(x, z) < 5 || W.landAt(x, z) < 24) continue; const e = 1 - max(0, hypot(x - P.x, z - P.z) / (Z / 2) - .7) * 3; if (e <= 0) continue; v.set(x, W.height(x, z), z); sv.setScalar(s * e); G.im.setMatrixAt(n++, m4.compose(v, q.setFromAxisAngle(u, c), sv)); } G.im.count = n; G.im.instanceMatrix.needsUpdate = true; }
    // אנשים: הולכים בין המקומות. מי שרחוק לא מצויר
    npcs.forEach((n, i) => { const near = hypot(n.x - P.x, n.z - P.z) < 75; n.p.group.visible = near; if (!n.path) { n.wait -= dt; if (n.wait < 0 && npcI++ % 20 === 0) { const c = W.spots.filter(s => { const d = hypot(s.dx - n.x, s.dz - n.z); return s.kind !== "ship" && d > 6 && d < 60; }), t = c[floor(Math.random() * c.length)]; n.path = t ? route(W, n.x, n.z, t.dx + (Math.random() - .5) * 5, t.dz + 2 + Math.random() * 2) : null; n.i = 1; n.wait = 2; } if (near) { n.p.group.position.set(n.x, W.height(n.x, n.z), n.z); animate(n.p, dt, 0); } return; }
      const q = n.path[n.i], d = q ? hypot(q[0] - n.x, q[1] - n.z) : 0; if (!q || d < .4) { if (!q || ++n.i >= n.path.length) { n.path = null; n.wait = 2 + Math.random() * 7; } return; } const pd = hypot(P.x - n.x, P.z - n.z), halt = pd < 1.5 && (P.x - n.x) * (q[0] - n.x) + (P.z - n.z) * (q[1] - n.z) > 0; const v = halt ? 0 : n.v; n.x += (q[0] - n.x) / d * v * dt; n.z += (q[1] - n.z) / d * v * dt; n.yaw += wrapA(Math.atan2(q[0] - n.x, q[1] - n.z) - n.yaw) * (1 - exp(-dt * 6)); if (near) { n.p.group.position.set(n.x, W.height(n.x, n.z), n.z); n.p.group.rotation.y = n.yaw; animate(n.p, dt, v); } });
    for (const e of peers.values()) { const dx = e.tx - e.x, dz = e.tz - e.z, d = hypot(dx, dz), v = d > .15 ? min(14, max(3, d * 1.6)) : 0; if (v) { const s = min(d, v * dt); e.x += dx / d * s; e.z += dz / d * s; e.yaw += wrapA(Math.atan2(dx, dz) - e.yaw) * (1 - exp(-dt * 8)); } const y = W.height(e.x, e.z); e.p.group.position.set(e.x, y, e.z); e.p.group.rotation.y = e.yaw; animate(e.p, dt, v); const l = hypot(e.x - cam.position.x, e.z - cam.position.z), k = max(1.2, l * .03); e.lb.position.set(e.x, y + 2.1, e.z); e.lb.scale.set(k * .5 * e.lb.userData.r, k * .5, 1); }
  }
  function hudTick() {
    drawMini(); let b = null, bd = 2.7; for (const m of marks) { const d = hypot(m.s.dx - P.x, m.s.dz - P.z); if (d < bd) { bd = d; b = m.s; } } let f = null; for (const q of foods) if (hypot(q.wx - P.x, q.wz - P.z) < 2.1) f = q;
    if (b !== enterSpot || f !== enterFood) { enterSpot = b; enterFood = f; const s = f || b; enterBtn.hidden = !s; if (s) { const st = f ? {} : o.state(b.id) || {}; enterBtn.innerHTML = f ? `<b>${esc(T("לברך על"))} ${esc(T(f.name))}</b>` : `<b>${esc(T(b.exit ? "למפת הארץ" : st.open === false ? "נעול:" : "כניסה:"))}${b.exit ? "" : " " + esc(T(b.name))}</b>`; enterBtn.classList.toggle("locked", st.open === false); } }
    if (target) { const d = hypot(target.dx - P.x, target.dz - P.z); if (d < 3) { if (task.dataset.k !== "in") { task.hidden = true; task.dataset.k = "in"; } beam.visible = false; } else { beam.visible = true; const a = V.yaw - Math.atan2(-(target.dx - P.x), -(target.dz - P.z)); task.hidden = false; task.dataset.k = ""; task.innerHTML = `<i style="transform:rotate(${a}rad)"></i><span>${esc(T("היעד:"))} <b>${esc(T(target.name))}</b> · ${round(d)} ${esc(T("מ׳"))}</span>`; goalT += .12; if (goalT > 2.5) { goalT = 0; if (!auto) goalPath = route(W, P.x, P.z, target.dx, target.dz); } } } else task.hidden = true;
    if (o.peers) syncPeers();
  }
  const draw = () => {
    if (R.cine) R.cine.move = P.riding ? min(1, max(0, (P.v - 4) / 9)) * .9 : 0;
    const rainy = isNight() && R.comp && !noAO; if (rainy) { const y = max(.05, W.height(P.x, P.z)); mirror(r, S, cam, W.water, { sky: W.skyM, grass: W.grass, ground: W.ground, tags: [...marks.map(m => m.lb), ...[...peers.values()].map(e => e.lb), rain] }, y); lamps.mir.value = MIR.tex.value; lamps.mm.value.copy(MIR.m.value); } lamps.on.value = rainy ? 1 : 0;
    const wet = !rainy && R.comp && !noAO && W.water && W.water.visible && W.landAt(P.x, P.z) < 230; if (wet) mirror(r, S, cam, W.water, { sky: W.skyM, grass: W.grass, ground: W.ground, tags: [...marks.map(m => m.lb), ...[...peers.values()].map(e => e.lb), rain] }); MIR.on.value = wet || rainy && W.water ? 1 : 0;
    if (R.comp) R.comp.render(); else r.render(S, cam); };
  // השחקן מתקדם לפי הזמן שעבר באמת, בצעדים קטנים: גם במכשיר איטי הוא הולך באותה מהירות
  let gaps = [], gt = 0, flat = 0;
  function advance(dt) { for (let t = dt; t > 0; t -= .05) step(min(.05, t)); camera(dt); world(dt); }
  function frame(now) {
    if (!alive) return; raf = requestAnimationFrame(frame); const ms = now - last, dt = min(.35, ms / 1000); last = now; if (document.hidden || dt <= 0) return; if (root.classList.contains("w3-paused")) return;
    advance(dt); draw(); hud += dt; if (hud > .12) { hud = 0; hudTick(); }
    if (P.v > .3 && now - sent > 400) { sent = now; o.onMove(pxPos()); save.dirty = true; } else if (P.v < .1 && save.dirty) { save.dirty = false; save(); o.onMove(pxPos()); }
    if (warm > 0) { warm -= ms / 1000; return; } if (ms > 2000) return; // חזרו מאפליקציה אחרת
    // מודדים זמן אמיתי. החציון לא מתרגש מתמונה איטית אחת, ו-30 תמונות בשנייה (חיסכון בסוללה) נחשב תקין
    gaps.push(ms); gt += ms; if (gt < 1500 || gaps.length < 5) return; const m = gaps.sort((a, b) => a - b)[gaps.length >> 1]; gaps = []; gt = 0;
    if (m <= SLOW) flat = 0; else if (lower(m)) warm = .8; else if (m > FLAT && ++flat > 2) giveUp();
  }
  // גם בגרסה הכי קלה זה לא זז: עדיף מפה מלמעלה שעובדת
  const giveUp = () => { if (!o.onTooSlow) return false; if (AUTO() && PERF().saveGpu) PERF().saveGpu({ q: 0, res: .5, flat: true }); o.onTooSlow(); return true; };
  // לפני שמסך הטעינה יורד: מציירים כמה תמונות, מודדים, ומתאימים את האיכות למכשיר
  async function tune() {
    const gl = r.getContext(), px = new Uint8Array(4), shot = () => { const t = performance.now(); draw(); r.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
    const until = performance.now() + 6000;
    for (let k = 0; k < 7; k++) { shot(); await tick(); if (!alive) return; let ms = shot(); if (ms > SLOW) ms = min(ms, shot()); if (ms < 24) return; if (!lower(ms)) { for (let i = 0; i < 3 && ms > FLAT; i++) { await tick(); if (!alive) return; ms = min(ms, shot()); } return ms > FLAT ? giveUp() : false; } if (performance.now() > until) return; await tick(); if (!alive) return; }
  }
  cleanup = () => { save(); S.remove(dyn); [me, ...npcs.map(n => n.p), ...[...peers.values()].map(e => e.p)].forEach(p => p.dispose()); if (ride) ride.dispose(); dyn.traverse(q => { if (q.isSprite && q.material.map !== _dot) q.material.map.dispose(); }); if (R.comp) { R.comp.dispose(); R.comp = null; } };
  daylight(); lightOn = true; prog(.96); step(.001); camera(.016); world(.016);
  if (TUNE) {
    // מכינים את כל השיידרים מראש, כדי שלא ייתקע באמצע ההליכה
    if (!R.comp && r.compileAsync) { await Promise.race([r.compileAsync(S, cam).catch(() => {}), new Promise(q => setTimeout(q, 5000))]); if (!alive) return; }
    if (await tune() || !alive) return;
  }
  prog(1); draw(); hudTick(); $(".w3-hud").hidden = false; const ld = $(".w3-load"); ld.classList.add("out"); setTimeout(() => ld.remove(), 500);
  last = performance.now(); if (!DEBUG) raf = requestAnimationFrame(frame);
  // תצלום אוויר של העולם כולו, לרקע של המפה הגדולה. נצלם פעם אחת ונשמר
  function aerial() {
    if (W.aerial) return W.aerial;
    if (isNight()) { level.n = 0; daylight(); const c = aerial(); level.n = 1; daylight(); draw(); return c; } // המפה הגדולה תמיד באור יום
    const w = W.def.W, h = W.def.H, k = min(1, 2000 / max(w, h)), pw = round(w * k), ph = round(h * k), c = document.createElement("canvas"), oc = new THREE.OrthographicCamera(-w * K / 2, w * K / 2, h * K / 2, -h * K / 2, 1, 400), sh = W.sun.shadow.camera, keep = [sh.left, sh.right, sh.top, sh.bottom, sh.near, sh.far], f = [S.fog.near, S.fog.far];
    const cx = w * K / 2, cz = h * K / 2, R1 = hypot(w, h) * K / 2; oc.position.set(cx, 200, cz); oc.up.set(0, 0, -1); oc.lookAt(cx, 0, cz);
    Object.assign(sh, { left: -R1, right: R1, top: R1, bottom: -R1, near: 1, far: 1400 }); sh.updateProjectionMatrix(); W.sun.target.position.set(cx, 0, cz); W.sun.position.copy(W.sun.target.position).addScaledVector(SUN, 600); S.fog.near = 5e3; S.fog.far = 6e3; dyn.visible = false; W.skyM.visible = false; if (W.grass) W.grass.im.visible = false;
    r.setPixelRatio(1); r.setSize(pw, ph, false); r.render(S, oc); c.width = pw; c.height = ph; c.getContext("2d").drawImage(r.domElement, 0, 0);
    [sh.left, sh.right, sh.top, sh.bottom, sh.near, sh.far] = keep; sh.updateProjectionMatrix(); [S.fog.near, S.fog.far] = f; dyn.visible = W.skyM.visible = true; if (W.grass) W.grass.im.visible = quality > 0; world(0); setup(); draw(); return W.aerial = c;
  }
  Object.assign(api, { goTo, aerial, teleport, setTarget, reloadFoods: loadFoods, pos: pxPos, pause(v) { root.classList.toggle("w3-paused", v); last = performance.now(); if (v) for (const k in keys) keys[k] = 0; }, ready: true });
  if (DEBUG) window.__w3 = { P, V, W, api, cam, dyn, draw, world, setRide, async force(id) { if (ride) dyn.remove(ride.group); ride = null; o.rideId = id; await setRide(true); }, marks, keys, stick, npcs, run(sec, dt = .033) { for (let t = 0; t < sec; t += dt) { step(dt); camera(dt); world(dt); } hudTick(); draw(); }, night(v) { saveNight(v); daylight(); }, snap() { camSnap = true; camera(.016); world(.016); hudTick(); draw(); }, frame, advance, info: () => ({ res, w: r.domElement.width, h: r.domElement.height,  calls: r.info.render.calls, tris: r.info.render.triangles, tex: r.info.memory.textures, geo: r.info.memory.geometries, q: quality }), start() { last = performance.now(); raf = requestAnimationFrame(frame); } };
  if (o.onReady) o.onReady(api);
  return api;
}
// ---------- הדמות על במה: מסך הדמות והחנות. גוררים כדי לסובב ----------
let stage = null;
export function portrait(box, look) {
  const { r, env } = renderer();
  if (!stage) {
    const S = new THREE.Scene(), c = document.createElement("canvas"), M = materials(quality); S.environment = env;
    const b = document.createElement("canvas"); b.width = 4; b.height = 128; const x = b.getContext("2d"), g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, "#16233b"); g.addColorStop(.62, "#5d6f8c"); g.addColorStop(.78, "#d9b98a"); g.addColorStop(1, "#8a7358"); x.fillStyle = g; x.fillRect(0, 0, 4, 128); S.background = tex(b, true, false);
    const sun = new THREE.DirectionalLight("#ffeccf", 3.4); sun.position.set(-1.8, 3, 4.2); sun.castShadow = quality > 0; Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2.4, bottom: -1, near: .5, far: 12 }); sun.shadow.normalBias = .03; sun.shadow.mapSize.setScalar(1024); S.add(sun);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.15, .22, 48), M.stone); base.position.y = -.11; base.receiveShadow = true; S.add(base);
    c.className = "stage-3d"; c.setAttribute("aria-hidden", "true"); stage = { S, c, x: c.getContext("2d"), cam: new THREE.PerspectiveCamera(26, 1, .1, 30), yaw: -.3, me: null, raf: 0, key: "" };
    let px = null; c.onpointerdown = e => { px = e.clientX; c.setPointerCapture(e.pointerId); }; c.onpointermove = e => { if (px !== null) { stage.yaw += (e.clientX - px) * .012; px = e.clientX; if (!stage.raf) stage.draw(0); } }; c.onpointerup = c.onpointercancel = () => { px = null; };
    stage.draw = dt => { const w = c.clientWidth, h = c.clientHeight; if (!w || !h) return; const k = min(window.devicePixelRatio || 1, 2), W = round(w * k), H = round(h * k); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } r.shadowMap.enabled = quality > 0; r.setRenderTarget(null); r.setPixelRatio(1); r.setSize(W, H, false); stage.cam.aspect = w / h; stage.cam.position.set(0, 1.2, 4.3); stage.cam.lookAt(0, .83, 0); stage.cam.updateProjectionMatrix(); stage.me.group.rotation.y = stage.yaw; animate(stage.me, dt, 0); r.render(S, stage.cam); stage.x.drawImage(r.domElement, 0, 0); };
  }
  const key = JSON.stringify(look); if (key !== stage.key) { if (stage.me) { stage.S.remove(stage.me.group); stage.me.dispose(); } stage.me = makePerson(look, { tzitzit: true }); stage.S.add(stage.me.group); stage.key = key; }
  box.replaceChildren(stage.c); box.classList.add("is-3d"); stage.draw(0);
  cancelAnimationFrame(stage.raf); stage.raf = 0; if (quality === 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  let last = performance.now(); const loop = t => { if (!stage.c.isConnected) { stage.raf = 0; return; } stage.raf = requestAnimationFrame(loop); if (t - last < 30 || document.hidden) return; stage.draw(min(.1, (t - last) / 1000)); last = t; }; stage.raf = requestAnimationFrame(loop);
}
// חומרים וצמחים משותפים לכל העולמות ולכן לא נמחקים, רק מה ששייך לעולם הזה
function drop(W) { const keep = new Set(Object.values(vegetation()).flatMap(k => k.parts.map(p => p[0]))); keep.add(R.sky.geo); W.S.traverse(q => { if (q.geometry && !keep.has(q.geometry) && !q.isSprite) q.geometry.dispose(); if (q.isInstancedMesh) q.dispose(); if (q.isMesh && q.material.map && q.material.vertexColors) { q.material.map.dispose(); q.material.dispose(); } }); W.sun.dispose(); }
function icon(n) { const p = { moon: '<path d="M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z"/>', sun: '<circle cx="12" cy="12" r="4.200"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300l1.800 1.800M16.900 16.900l1.800 1.800M5.300 18.700l1.800-1.800M16.900 7.100l1.800-1.800"/>', jump: '<path d="M12 19V6M6 11l6-6 6 6"/>', car: '<path d="M4 16v-4l2-5h12l2 5v4zM4 12h16"/><circle cx="7.5" cy="16.5" r="1.6"/><circle cx="16.5" cy="16.5" r="1.6"/>', cart: '<circle cx="8" cy="16" r="4"/><path d="M8 12v8M4 16h8M12 15h8M4 11V6M4 9h9"/>', walk: '<circle cx="13" cy="4.5" r="1.8"/><path d="M12.5 8l-1 6 3 3 1 4M11.500 14l-3 6M8 12l2-3.500 3-.5 2 3 2.500 1"/>' }[n]; return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`; }
