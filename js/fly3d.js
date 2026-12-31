// כנפי נשרים: טסים במטוס קטן בין הרים מושלגים מעל מפרץ ים בשקיעה.
// לפני כל שער יש ארבע טבעות אור, ובכל אחת תשובה אחרת לשאלה שלמעלה. טסים דרך הטבעת של התשובה הנכונה.
// "ואשא אתכם על כנפי נשרים" (שמות יט, ד).
//
// שש השכבות שהופכות את זה ממשחק "צעצוע" למראה אמיתי (כל אחת בנויה כאן בקוד, בלי תמונות מוכנות):
//  1. רעש שחיקה (erosion noise): גובה ההרים מחושב בכרטיס המסך מרעש עם נגזרות, שמחליק את המדרונות
//     ומשאיר רכסים וערוצים, כמו הרים שמים שחקו (על פי השיטה של Inigo Quilez).
//  2. חומרי PBR: סלע חשוף על הצוקים, עשב יבש, חול, שלג על הפסגות, ומתכת שחוקה עם צבע מתקלף על המטוס.
//  3. שיידר גלים: הים מחשב בכל פיקסל שישה גלים ורעש קטן, ומחזיר את השמיים לפי זווית ההסתכלות (פרנל).
//  4. פיזור אטמוספרי: השמיים לפי מודל Preetham, ואותה נוסחה צובעת את האובך בעמק לפי הגובה והכיוון לשמש.
//  5. עננים וולומטריים: עננים אמיתיים בנפח (ray marching בתוך רעש תלת ממדי), אפשר לטוס לתוכם.
//  6. טשטוש תנועה ותיקון צבע: טשטוש לפי תנועת המצלמה, ACES, גוונים חמים בהיר וכחלחלים בצל, ויגנט וגרעין.
//
// מהירות בטלפון: שלוש רמות. 2 מלא (מחשב), 1 רגיל (טלפון: עננים ברזולוציה נמוכה, בלי הילה),
// 0 חסכוני (בלי עננים, טשטוש ותיקון צבע; TeirePerf.lite מתחיל כאן). אם הקצב נופל, יורדים רמה לבד.
// המטוס בנוי כולו בקוד, בלי דגם ובלי לוגו של אף חברה.
import * as THREE from "../vendor/three/three.module.min.js";
import { makeAtmos, createPipe, cloudData, tex3D, noiseTexture, rockTexture, rng, NZ, nzF, nzD, NOISE_GLSL } from "./real3d.js";

const COLORS = ["#ffd400", "#38bdf8", "#f472b6", "#4ade80"];
const LETTERS = ["א", "ב", "ג", "ד"];
const RING_R = 8, RING_GAP = 24, GATE_GAP = 1050, FIRST_GATE = 900;
const ringX = i => -(1.5 - i) * RING_GAP;  // טבעת 0 (תשובה א) הכי ימנית על המסך (ימין = x שלילי)
const CB = 600, CT = 1250;                  // תחתית וראש שכבת העננים
const EL = 4.5 * Math.PI / 180;
const AT = makeAtmos({ sun: new THREE.Vector3(.1 * Math.cos(EL), Math.sin(EL), .995 * Math.cos(EL)) }); // שמש נמוכה מלפנים-שמאל: שביל אור על המים
const TIERS = [
  { seg: 96, oct: 5, trees: 0, refl: 0, aa: 0, clouds: 0, mb: 0, bloom: false, dpr: 1 },
  { seg: 128, oct: 7, trees: 1300, refl: 0, aa: 2, clouds: 3, steps: 22, mb: 6, bloom: false, dpr: 1.3 },
  { seg: 240, oct: 9, trees: 5200, refl: 3, aa: 4, clouds: 2, steps: 44, mb: 10, bloom: true, dpr: 1.75 },
];

// ---------- צורת השטח: אותה נוסחה בכרטיס המסך וב-JS (כדי לדעת איפה ההר) ----------
const _n = [0, 0, 0];
function terrE(px, py, oct) {
  let a = 0, b = .5, dx = 0, dy = 0;
  for (let i = 0; i < oct; i++) { nzD(px, py, _n); dx += _n[1]; dy += _n[2]; a += b * _n[0] / (1 + dx * dx + dy * dy); b *= .5; const qx = 1.6 * px + 1.2 * py, qy = -1.2 * px + 1.6 * py; px = qx; py = qy; }
  return a;
}
const pathX = z => 170 * Math.sin(z / 1700) + 80 * Math.sin(z / 640 + 1.3);
const dPathX = z => 170 / 1700 * Math.cos(z / 1700) + 80 / 640 * Math.cos(z / 640 + 1.3);
const chanW = z => 115 + 45 * Math.sin(z / 900 + 2);
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function terrH(x, z, oct = 7) {
  const u = Math.abs(x - pathX(z)), W = chanW(z), e = terrE(x / 560 + 37.3, z / 560 + 41.9, oct);
  const m = sstep(W, W + 230, u + e * 70);
  let mt = 34 + 660 * Math.pow(Math.max(0, Math.min(1, e * .55 + .55)), 1.6) * sstep(W, W + 420, u + 120);
  nzD(x / 74 + 11.7, z / 74 + 5.1, _n); let c = 1 - Math.abs(_n[0]);
  nzD(x / 31 + 3.3, z / 31 + 8.9, _n); c += (1 - Math.abs(_n[0])) * .45;
  mt += (c * c - .9) * 26 * m;                                   // רכסי סלע חדים
  return -24 + 10 * e + (mt - (-24 + 10 * e)) * m;
}
const TERRAIN = /* glsl */`
${NOISE_GLSL}float terrE(vec2 p) {
  float a = 0., b = .5; vec2 d = vec2(0.);
  for (int i = 0; i < OCT; i++) { vec3 n = nzD(p); d += n.yz; a += b * n.x / (1. + dot(d, d)); b *= .5; p = mat2(1.6, -1.2, 1.2, 1.6) * p; }
  return a;
}
float pathX(float z) { return 170. * sin(z / 1700.) + 80. * sin(z / 640. + 1.3); }
float terrH(vec2 xz) {
  float u = abs(xz.x - pathX(xz.y)), W = 115. + 45. * sin(xz.y / 900. + 2.);
  float e = terrE(xz / 560. + vec2(37.3, 41.9));
  float m = smoothstep(W, W + 230., u + e * 70.);
  float mt = 34. + 660. * pow(clamp(e * .55 + .55, 0., 1.), 1.6) * smoothstep(W, W + 420., u + 120.);
  #if OCT > 3
  float c = 1. - abs(nzD(xz / 74. + vec2(11.7, 5.1)).x) + (1. - abs(nzD(xz / 31. + vec2(3.3, 8.9)).x)) * .45;
  mt += (c * c - .9) * 26. * m;
  #endif
  return mix(-24. + 10. * e, mt, m);
}`;

// ---------- טקסטורות המטוס: אפור דו-גוני, קווי לוחות, מסמרות, פיח ושריטות ----------
function planeTextures(stripe) {
  const W = 1024, H = 1024, r = rng(11);
  const mk = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; };
  const cC = mk(), cW = mk(), cO = mk(), cB = mk(), x = cC.getContext("2d"), w = cW.getContext("2d"), o = cO.getContext("2d"), b = cB.getContext("2d");
  // בגוף: x = מסביב (0.5 = גב המטוס), y = לאורך (0 = אף). בכנפיים: x, y במטרים
  const g = x.createLinearGradient(0, 0, W, 0);
  for (const [t, c] of [[0, "#a3abb3"], [.24, "#a3abb3"], [.3, "#7d868f"], [.7, "#7d868f"], [.76, "#a3abb3"], [1, "#a3abb3"]]) g.addColorStop(t, c);
  x.fillStyle = g; x.fillRect(0, 0, W, H); w.fillStyle = "#868f98"; w.fillRect(0, 0, W, H);
  o.fillStyle = "rgb(0,120,40)"; o.fillRect(0, 0, W, H);   // G = חספוס, B = מתכתיות
  b.fillStyle = "#808080"; b.fillRect(0, 0, W, H);
  // לוחות: כל לוח בגוון מעט אחר, עם חריץ סביבו ומסמרות
  for (let y = 0; y < H;) { const h = 38 + r() * 70; for (let px = 0; px < W;) { const pw = 50 + r() * 130;
    for (const c of [x, w]) { c.fillStyle = `rgba(${r() > .5 ? "255,255,255" : "10,16,24"},${r() * .09})`; c.fillRect(px, y, pw, h); c.strokeStyle = "rgba(12,16,22,.26)"; c.lineWidth = 1.6; c.strokeRect(px, y, pw, h); }
    b.strokeStyle = "#303030"; b.lineWidth = 2.4; b.strokeRect(px, y, pw, h);
    b.fillStyle = "#a6a6a6"; for (let q = px + 8; q < px + pw - 4; q += 11) { b.fillRect(q, y + 5, 2, 2); b.fillRect(q, y + h - 7, 2, 2); }
    o.fillStyle = `rgba(0,${90 + r() * 80},${30 + r() * 60},.6)`; o.fillRect(px, y, pw, h); px += pw; } y += h; }
  // פיח ונזילות שמן לאורך הזרימה, ופסי בלאי
  for (let i = 0; i < 260; i++) { const px = r() * W, py = r() * H, l = 30 + r() * 150; for (const c of [x, w]) { const gr = c.createLinearGradient(0, py, 0, py + l); gr.addColorStop(0, `rgba(14,16,20,${.1 + r() * .22})`); gr.addColorStop(1, "rgba(14,16,20,0)"); c.fillStyle = gr; c.fillRect(px, py, 1 + r() * 7, l); } }
  for (let i = 0; i < 500; i++) { const px = r() * W, py = r() * H, l = 4 + r() * 26; for (const c of [x, w]) { c.strokeStyle = `rgba(222,228,234,${r() * .3})`; c.lineWidth = .8; c.beginPath(); c.moveTo(px, py); c.lineTo(px + (r() - .5) * 8, py + l); c.stroke(); } o.strokeStyle = "rgba(0,80,235,.8)"; o.lineWidth = 1; o.beginPath(); o.moveTo(px, py); o.lineTo(px, py + l); o.stroke(); }
  // פס צבע דק של השחקן, וזנב כהה מחום המנוע
  x.fillStyle = stripe; x.fillRect(W * .275, H * .3, W * .008, H * .3); x.fillRect(W * .717, H * .3, W * .008, H * .3);
  { const gr = x.createLinearGradient(0, H * .78, 0, H); gr.addColorStop(0, "rgba(20,20,24,0)"); gr.addColorStop(1, "rgba(20,20,24,.55)"); x.fillStyle = gr; x.fillRect(0, H * .78, W, H * .22); }
  const T = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
  return { map: T(cC, true), wing: T(cW, true), orm: T(cO), bump: T(cB) };
}

// גוף סגור מתוך שורת חתכים לאורך המטוס (כל חתך: אליפסה "מרובעת" ברוחב, גובה וצורה משלו)
function skin(rings, uvs) {
  const n = rings[0].length, pos = [], uv = [], idx = [];
  rings.forEach((R, j) => R.forEach((p, i) => { pos.push(...p); uv.push(...uvs(j, i, p)); }));
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + n; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  let vol = 0; for (let k = 0; k < idx.length; k += 3) { const [A, B, C] = [0, 1, 2].map(m => pos.slice(idx[k + m] * 3, idx[k + m] * 3 + 3)); vol += A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0]); }
  if (vol < 0) for (let k = 0; k < idx.length; k += 3) [idx[k + 1], idx[k + 2]] = [idx[k + 2], idx[k + 1]];
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // תפר: נורמלים זהים בנקודה הראשונה והאחרונה של כל חתך
  const N = g.attributes.normal; for (let j = 0; j < rings.length; j++) { const a = j * n, b = a + n - 1; const v = new THREE.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); }
  return g;
}
function loft(secs, seg = 32) { // [z, רוחב, גובה, y, מעריך (2 = אליפסה, 4 = כמעט מלבן), x]
  const z0 = secs[0][0], len = z0 - secs[secs.length - 1][0], S = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
  return skin(secs.map(([z, w, h, y = 0, e = 2, x = 0]) => Array.from({ length: seg + 1 }, (_, i) => { const a = i / seg * Math.PI * 2; return [x + S(Math.sin(a), 2 / e) * w, y - S(Math.cos(a), 2 / e) * h, z]; })),
    (j, i, p) => [i / seg, 1 - (z0 - p[2]) / len * .98]);
}
function wingGeo(st, sx) { // [מרחק מהגוף, שפת התקפה z, שפת זרימה z, y, עובי]
  const F = [[1, 0], [.65, .8], [.3, 1], [.08, .6], [0, 0], [.08, -.6], [.3, -1], [.65, -.8], [1, 0]];
  return skin(st.map(([x, le, te, y, t]) => F.map(([f, h]) => [x * sx, y + h * t, le + (te - le) * f])), (j, i, p) => [p[0] * .11 + (i > 4 ? .5 : 0), p[2] * .11]);
}

function buildPlane(paint, tx) {
  // מטוס סילון דו-מנועי בעיצוב שלנו: אף מחודד, שני מנועים, שני זנבות מוטים. בלי סמלים ובלי חימוש
  const mk = (map, more) => new THREE.MeshStandardMaterial({ map, roughnessMap: tx.orm, metalnessMap: tx.orm, bumpMap: tx.bump, bumpScale: .14, roughness: 1, metalness: 1, envMapIntensity: 1.5, ...more });
  const body = mk(tx.map), wingM = mk(tx.wing), dark = new THREE.MeshStandardMaterial({ color: "#33302e", metalness: .85, roughness: .42 }), black = new THREE.MeshStandardMaterial({ color: "#0a0b0d", roughness: .9 });
  const G = new THREE.Group(), add = (g, m) => { const o = new THREE.Mesh(g, m); G.add(o); return o; };
  add(loft([[7.4, .01, .01, -.12], [7.2, .07, .07, -.12], [6.6, .2, .19, -.1], [5.8, .34, .34, -.06], [4.8, .47, .5, 0, 2.1], [3.6, .56, .62, .04, 2.2], [2.4, .62, .66, .06, 2.4], [1.2, .7, .62, .06, 2.6], [0, .78, .56, .05, 2.8], [-1.6, .82, .5, .04, 3], [-3.2, .74, .42, .03, 3], [-4.6, .5, .3, .02, 2.6], [-5.6, .2, .14, 0, 2.2], [-5.9, .02, .02, 0]], 40), body);
  // גב מוגבה מאחורי תא הטייס
  add(loft([[2.6, .02, .02, .6], [2, .3, .3, .56], [.8, .36, .32, .5], [-1.4, .3, .24, .42], [-3.4, .16, .12, .34], [-4.4, .02, .02, .3]], 20), body);
  // חופה: זכוכית כהה עם מסגרת
  const glass = new THREE.MeshPhysicalMaterial({ color: "#17130d", metalness: .85, roughness: .06, clearcoat: 1, envMapIntensity: 1.5 });
  add(loft([[5.05, .02, .02, .4], [4.7, .2, .16, .43], [4.1, .32, .36, .48], [3.4, .36, .48, .5], [2.7, .33, .42, .53], [2.1, .2, .24, .58], [1.8, .02, .02, .6]], 24), glass);
  add(new THREE.TorusGeometry(.375, .025, 6, 20, Math.PI).translate(0, .52, 0).scale(1, 1.18, 1).translate(0, -.07, 3.95), dark);
  const flame = new THREE.Group();
  for (const sx of [1, -1]) {
    // תא מנוע: כונס אוויר מלבני מקדימה שהופך לצינור עגול מאחור
    add(loft([[2.3, .3, .4, -.12, 5, sx * .92], [1.2, .36, .44, -.14, 4.5, sx * .92], [-.6, .44, .46, -.12, 3.4, sx * .84], [-2.6, .52, .5, -.06, 2.6, sx * .72], [-4.4, .52, .5, -.02, 2.1, sx * .64], [-5.5, .47, .46, 0, 2, sx * .62]], 28), body);
    const mouth = add(new THREE.PlaneGeometry(.5, .68), black); mouth.position.set(sx * .92, -.12, 2.31);
    // הרחבת שורש הכנף, כנף, מסילה בקצה, מייצב
    add(wingGeo([[.45, 4, -2.6, .2, .05], [.8, 3.1, -2.7, .17, .06], [1.15, 1.7, -2.75, .14, .07], [1.4, .7, -2.8, .12, .07]], sx), wingM);
    add(wingGeo([[1.1, .9, -2.85, .1, .11], [3, -.35, -2.75, .06, .075], [5.3, -1.75, -2.65, 0, .035]], sx), wingM);
    add(loft([[-.7, .01, .01, 0, 2, sx * 5.35], [-1, .07, .07, 0, 2, sx * 5.35], [-2.9, .07, .07, 0, 2, sx * 5.35], [-3.1, .01, .01, 0, 2, sx * 5.35]], 10), wingM);
    add(wingGeo([[.9, -3.7, -5.6, -.05, .07], [1.6, -4.3, -6, -.08, .05], [2.9, -5.4, -6.5, -.12, .025]], sx), wingM);
    // זנב אנכי מוטה החוצה
    const fin = wingGeo([[0, -2.2, -4.7, 0, .075], [1.1, -3.1, -4.95, 0, .055], [2.35, -4.15, -5.2, 0, .03]], sx); fin.rotateZ(sx * (Math.PI / 2 - .36)); fin.translate(sx * .82, .3, 0); add(fin, wingM);
    // נחיר: עלי כותרת מתכת שרופה, ובפנים להט
    const pet = new THREE.CylinderGeometry(.36, .47, .85, 18, 1, true).toNonIndexed(); pet.computeVertexNormals(); pet.rotateX(-Math.PI / 2); add(pet, new THREE.MeshStandardMaterial({ color: "#6b5344", metalness: .9, roughness: .38, side: THREE.DoubleSide })).position.set(sx * .62, 0, -5.85);
    add(new THREE.RingGeometry(.3, .37, 24), dark).position.set(sx * .62, 0, -6.27);
    add(new THREE.CircleGeometry(.33, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff7a30").multiplyScalar(2.6), side: THREE.DoubleSide, toneMapped: false, fog: false })).position.set(sx * .62, 0, -6);
    for (const [rad, L, hot] of [[.33, 4.2, 0], [.2, 2.2, 1]]) { const f = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * .25, L, 20, 12, true).rotateX(Math.PI / 2).translate(0, 0, -L / 2), flameMat(hot)); f.position.x = sx * .62; f.renderOrder = 5; flame.add(f); }
    const tip = add(new THREE.SphereGeometry(.05, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(sx > 0 ? "#ff2020" : "#20ff50").multiplyScalar(4), toneMapped: false })); tip.position.set(sx * 5.42, 0, -1.2);
  }
  flame.position.z = -6.2; G.add(flame);
  const strobe = add(new THREE.SphereGeometry(.05, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffffff").multiplyScalar(6), toneMapped: false })); strobe.position.set(0, -.5, -2);
  G.scale.setScalar(.85);
  return { G, flame, strobe, tips: [new THREE.Vector3(5.35, 0, -3.1), new THREE.Vector3(-5.35, 0, -3.1)] };
}
// להבה: שקופה, לבנה ליד הנחיר, כתומה-ורודה ונמוגה אחורה, עם "יהלומי הלם"
const flameMat = hot => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: "varying float vT; varying float vF; void main(){ vT = uv.y; vec3 n = normalize(normalMatrix * normal); vec4 m = modelViewMatrix * vec4(position, 1.); vF = abs(dot(n, normalize(-m.xyz))); gl_Position = projectionMatrix * m; }",
  fragmentShader: `varying float vT; varying float vF; void main(){ float t = 1. - vT; float d = .75 + .25 * cos(t * 26.); vec3 c = mix(vec3(1., .62, .3), vec3(1., .22, .1), smoothstep(0., .6, t)); ${hot ? "c = mix(vec3(1., .85, .65), c, smoothstep(0., .7, t));" : ""}
    gl_FragColor = vec4(c * pow(max(1. - t, 0.), 1.7) * vF * d * ${hot ? "2.2" : "1.1"}, 1.); }` });

// גשר תלוי כללי מעל המפרץ (שני מגדלים, כבלים ומיתרים), אפשר לטוס מתחתיו
const DECK_Y = 64;
function buildBridge() {
  const G = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: "#8d949b", metalness: .7, roughness: .45 });
  const deckM = new THREE.MeshStandardMaterial({ color: "#3b3e43", metalness: .3, roughness: .7 });
  const lampM = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffc46b").multiplyScalar(5), toneMapped: false });
  const parts = { G, steel, deckM };
  parts.set = (half) => {
    while (G.children.length) { const c = G.children.pop(); c.geometry.dispose(); }
    const L = half * 2 + 60;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(L, 2.2, 18), deckM); deck.position.y = DECK_Y; G.add(deck);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(L, 3.4, .5), steel); for (const z of [-8.8, 8.8]) { const rr = rail.clone(); rr.position.set(0, DECK_Y + 1.8, z); G.add(rr); }
    const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(.45, 6, 4), lampM, 2 * Math.ceil(L / 24));
    let k = 0; for (let x = -L / 2; x < L / 2; x += 24) for (const z of [-8.8, 8.8]) { lamps.setMatrixAt(k++, new THREE.Matrix4().makeTranslation(x, DECK_Y + 4, z)); } lamps.count = k; G.add(lamps);
    for (const sx of [-1, 1]) {
      const X = sx * half;
      for (const z of [-7.5, 7.5]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(3.2, 200, 3.2), steel); leg.position.set(X, 70, z); G.add(leg); }
      for (const y of [DECK_Y - 6, 120, 166]) { const beam = new THREE.Mesh(new THREE.BoxGeometry(3, 4, 15), steel); beam.position.set(X, y, 0); G.add(beam); }
    }
    // כבל ראשי (שרשרת) ומיתרים אנכיים
    const top = 168, low = DECK_Y + 6, cab = x => low + (top - low) * Math.pow(Math.abs(x) / half, 2);
    for (const z of [-7.5, 7.5]) {
      const pts = []; for (let i = 0; i <= 40; i++) { const x = -half + 2 * half * i / 40; pts.push(new THREE.Vector3(x, cab(x), z)); }
      G.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, .55, 6), steel));
      const n = Math.floor(2 * half / 12), hang = new THREE.InstancedMesh(new THREE.BoxGeometry(.18, 1, .18), steel, n); let j = 0;
      for (let i = 1; i < n; i++) { const x = -half + i * 12, h = cab(x) - DECK_Y; hang.setMatrixAt(j++, new THREE.Matrix4().compose(new THREE.Vector3(x, DECK_Y + h / 2, z), new THREE.Quaternion(), new THREE.Vector3(1, h, 1))); }
      hang.count = j; G.add(hang);
    }
  };
  return parts;
}

export async function start(root, api) {
  const perf = window.TeirePerf || {}, auto = (perf.mode || "auto") === "auto", lite0 = !!(perf.lite || auto && perf.gpu && perf.gpu.q === 0); // מכשיר שהתקשה בעולם מתחיל קל
  const coarse = matchMedia && matchMedia("(pointer: coarse)").matches;
  let quality = lite0 ? 0 : auto || coarse ? 1 : 2;
  const qs = /flyq=(\d)/.exec(location.search); if (qs) quality = Math.min(2, Number(qs[1]));
  let alive = true, raf = 0, paused = true;
  const cleanups = [];
  const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); cleanups.push(() => el.removeEventListener(ev, fn, o)); };
  const yieldUI = () => new Promise(res => setTimeout(res, 0));

  root.innerHTML = `
    <div class="c3 rm fl" id="c3">
      <div class="c3-load" id="c3load"><b>🦅 ממריאים...</b><div class="c3-bar"><i id="c3prog"></i></div><small>בפעם הראשונה זה לוקח כמה שניות</small></div>
      <div class="c3-hud" id="c3hud" hidden>
        <div class="c3-top"><button class="c3-x" id="c3x" aria-label="יציאה">✕</button><span class="rm-lives" id="rmlives"></span><span class="c3-coins" id="c3coins"></span></div>
        <div class="rm-q" id="rmq" hidden><div class="rm-qh"><span id="rmscore"></span><span id="rmdist"></span></div><h3 id="rmqt"></h3><div class="rm-ans" id="rmans"></div></div>
        <div class="rm-toast" id="rmtoast" hidden></div>
        <div class="fl-warn" id="flwarn" hidden>⚠️ הר! מושכים למעלה</div>
        <div class="fl-gauge"><button class="fl-gfx" id="flgfx" aria-label="איכות גרפיקה"><small>גרפיקה</small><span id="flbars"><i></i><i></i><i></i><i></i><i></i><i></i></span></button>
          <div class="fl-nums"><b id="c3spd">0</b><small>קמ״ש</small><b id="flalt">0</b><small>מ׳</small></div></div>
        <div class="fl-stick" id="flstick" hidden><i id="flknob"></i></div>
        <div class="fl-hint" id="flhint">גוררים את האצבע: למעלה, למטה, ימינה ושמאלה</div>
        <div class="rm-ctl"><span></span><button class="c3-ped brake" id="c3brake" aria-label="להאט">🐢</button></div>
      </div>
      <div class="c3-q" id="rmpanel" hidden></div>
    </div>`;
  const $ = id => root.querySelector("#" + id);
  const prog = p => { const e = $("c3prog"); if (e) e.style.width = Math.round(p * 100) + "%"; };
  prog(.03);

  // ---------- renderer ----------
  const host = $("c3");
  const r = new THREE.WebGLRenderer({ antialias: quality === 0, powerPreference: "high-performance" });
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = .62;
  host.prepend(r.domElement); r.domElement.className = "c3-canvas";
  const S = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(64, 1, .5, 12000);
  S.fog = new THREE.Fog("#000", 1, 2); // רק כדי להדליק את האובך שלנו בכל החומרים (USE_FOG)

  // ---------- שמיים ----------
  AT.install(); cleanups.push(() => AT.restore());
  const sky = AT.addSky(r, S, 9000);
  const sun = new THREE.DirectionalLight(new THREE.Color(...AT.SUNC.map(v => Math.pow(v, .55))), 4.2); S.add(sun); S.add(sun.target);
  prog(.08);

  // ---------- טקסטורות רעש ----------
  const tNz = new THREE.DataTexture(NZ, 256, 256, THREE.RedFormat, THREE.UnsignedByteType); tNz.needsUpdate = true;
  const tNzL = noiseTexture();
  const tRock = rockTexture();
  const uTime = { value: 0 };

  // ---------- שטח: שתי רשתות שזזות עם המטוס (קרובה צפופה, רחוקה דלילה). הגובה מחושב בכרטיס המסך ----------
  function terrainMat(oct, eps) {
    const m = new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0, envMapIntensity: 1.7 });
    m.onBeforeCompile = sh => {
      sh.uniforms.tNz = { value: tNz }; sh.uniforms.tNzL = { value: tNzL }; sh.uniforms.tRock = { value: tRock }; sh.uniforms.uTime = uTime; sh.uniforms.uHole = m.userData.hole;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", `#include <common>\n#define OCT ${oct}\n${TERRAIN}\nuniform vec4 uHole;\nvarying vec3 vTW; varying vec3 vTN;`)
        .replace("#include <beginnormal_vertex>", `vec2 txz = (modelMatrix * vec4(position, 1.)).xz;
          float th = terrH(txz), thx = terrH(txz + vec2(${eps.toFixed(2)}, 0.)), thz = terrH(txz + vec2(0., ${eps.toFixed(2)}));
          vec3 objectNormal = normalize(vec3(th - thx, ${eps.toFixed(2)}, th - thz));
          vTN = objectNormal; vTW = vec3(txz.x, th, txz.y);
          if (abs(txz.x - uHole.x) < uHole.z && abs(txz.y - uHole.y) < uHole.z) th -= uHole.w;`)
        .replace("#include <begin_vertex>", "vec3 transformed = vec3(position.x, th, position.z);");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>
          uniform sampler2D tNzL, tRock; uniform float uTime; varying vec3 vTW; varying vec3 vTN; float tRough, tAO, tRockA; vec3 tG;
          // triplanar: no stretching on vertical cliffs. Returns height, cracks; adds the world-space gradient to tG
          vec2 tri(vec3 p, vec3 w, float s, float k) {
            vec3 q = p / s; vec4 a = texture(tRock, q.zy), b = texture(tRock, q.xz), c = texture(tRock, q.xy);
            tG += k * (vec3(0., a.g - .5, a.r - .5) * w.x + vec3(b.r - .5, 0., b.g - .5) * w.y + vec3(c.rg - .5, 0.) * w.z);
            return a.ba * w.x + b.ba * w.y + c.ba * w.z; }
          float rdg(float v) { return 1. - abs(v * 2. - 1.); }`)
        .replace("#include <color_fragment>", `
          vec3 tn = normalize(vTN), tw = pow(abs(tn), vec3(3.)); tw /= tw.x + tw.y + tw.z;
          float slope = 1. - tn.y, h = vTW.y, far = length(vTW - cameraPosition);
          float n1 = texture(tNzL, vTW.xz / 46000.).r, n2 = texture(tNzL, vTW.xz / 9000. + .37).r;
          vec3 wp = vTW + vec3(0., (n2 - .5) * 30., 0.); wp.y *= .72; tG = vec3(0.);
          vec2 q1 = tri(wp, tw, 230., 1.5), q2 = tri(wp.zyx + 31., tw.zyx, 61., 0.), q3 = tri(wp, tw, 17., 1. * smoothstep(900., 200., far));
          float r1 = q1.x, r2 = q2.x, r3 = mix(.5, q3.x, smoothstep(1400., 300., far)), r4 = q3.y;
          float cav = smoothstep(.22, .78, r1 * .62 + r2 * .38) * mix(1., .5 + q2.y, .8) * mix(1., .5 + q1.y, .7);
          vec3 rock = mix(vec3(.06, .057, .056), vec3(.38, .355, .33), clamp(cav, 0., 1.) * (.6 + .5 * r3));
          rock *= mix(vec3(1.08, .98, .9), vec3(.92, .98, 1.05), n2);
          float bed = rdg(texture(tNzL, vec2(h / 2600. + r2 * .006, .5)).r); rock *= .75 + .4 * bed;
          vec3 grass = mix(vec3(.022, .036, .014), vec3(.085, .088, .034), r2 * .5 + r4 * .5);
          float gw = smoothstep(.6, .4, slope + (r2 - .4) * .5 + (r3 - .5) * .15) * smoothstep(330., 180., h + n1 * 60.);
          vec3 col = mix(rock, grass, gw);
          float wet = smoothstep(5., 1., h + r3 * 3.); col *= mix(1., .35, wet);                 // dark wet band at the waterline
          float sn = smoothstep(-14., 22., h - (275. + n1 * 50.) + r2 * 80. - 30.) * smoothstep(.74, .5, slope + (r1 - .4) * .5 + (r3 - .5) * .2);
          col = mix(col, vec3(.8, .84, .92), sn);
          tRockA = (1. - gw * .75) * (1. - sn * .8);
          tRough = mix(mix(.86, .97, gw), .5, sn); tRough = mix(tRough, .38, wet);
          tAO = mix(.45 + .55 * cav, 1., max(gw, sn) * .7) * mix(.55, 1., smoothstep(0., 60., h + 20.));
          float fo = smoothstep(1.1, 0., abs(h - .15 - .35 * sin(uTime * 1.2 + r2 * 20.))) * smoothstep(.35, .75, r4 * .5 + r3 * .5);
          col = mix(col, vec3(.8, .84, .86), fo * .8);
          col = mix(col, vec3(.006, .03, .034), smoothstep(0., -9., h));
          diffuseColor.rgb = col;`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = tRough;")
        .replace("#include <normal_fragment_maps>", `{
          vec3 gr = tG * 2.4 * tRockA; gr -= tn * dot(gr, tn);
          vec3 nW = normalize(tn - gr);
          normal = normalize((viewMatrix * vec4(nW, 0.)).xyz); }`)
        .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= tAO; reflectedLight.indirectSpecular *= tAO * .6; reflectedLight.directSpecular *= .5;");
    };
    m.userData.hole = { value: new THREE.Vector4(0, 0, -1, 0) };
    m.customProgramCacheKey = () => "terr" + oct + "_" + eps;
    return m;
  }
  let near = null, far = null, nearSp = 7.5;
  function buildTerrain() {
    for (const t of [near, far]) if (t) { S.remove(t); t.geometry.dispose(); t.material.dispose(); }
    const T = TIERS[quality], ns = T.seg; nearSp = 1440 / ns; const fsp = nearSp * 4, fseg = Math.ceil(5600 / fsp);
    const g1 = new THREE.PlaneGeometry(1440, 1440, ns, ns).rotateX(-Math.PI / 2);
    const g2 = new THREE.PlaneGeometry(fseg * fsp, fseg * fsp, fseg, fseg).rotateX(-Math.PI / 2);
    near = new THREE.Mesh(g1, terrainMat(T.oct, nearSp)); far = new THREE.Mesh(g2, terrainMat(Math.max(4, T.oct - 2), fsp));
    near.frustumCulled = far.frustumCulled = false;
    far.material.userData.hole.value.set(0, 0, 720 - fsp * 1.5, 60);
    S.add(near, far);
  }
  buildTerrain();
  prog(.14);

  // ---------- ים: שישה גלים + רעש קטן בכל פיקסל, השתקפות שמיים לפי פרנל ----------
  const waterMat = new THREE.MeshStandardMaterial({ color: "#062a2c", roughness: .06, metalness: 0, transparent: true, envMapIntensity: 1.1 });
  const uRefl = { value: TIERS[quality].refl };
  waterMat.onBeforeCompile = sh => {
    sh.uniforms.uTime = uTime; sh.uniforms.tNz = { value: tNz }; sh.uniforms.uRefl = uRefl;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWW;").replace("#include <project_vertex>", "#include <project_vertex>\nvWW = (modelMatrix * vec4(transformed, 1.)).xyz;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
        #define OCT 3
        ${TERRAIN}
        varying vec3 vWW; uniform float uTime; uniform int uRefl; float wOcc = 0.;`)
      .replace("#include <normal_fragment_maps>", `{
        vec2 p = vWW.xz; vec3 V = normalize(cameraPosition - vWW);
        float px = max(length(dFdx(p)), length(dFdy(p)));              // size of a pixel on the water: waves smaller than it only add roughness
        vec2 g = vec2(0.); float lost = 0.;
        // swell
        vec4 W[4]; W[0] = vec4(64., .3, .75, .66); W[1] = vec4(39., .17, -.4, .92); W[2] = vec4(23., .1, .95, .3); W[3] = vec4(13., .05, -.8, .6);
        for (int i = 0; i < 4; i++) {
          float k = 6.2832 / W[i].x, f = 1. - smoothstep(.12, .45, px / W[i].x);
          g += W[i].y * k * cos(dot(W[i].zw, p) * k - uTime * sqrt(9.8 * k)) * W[i].zw * f; lost += (1. - f) * .0012;
        }
        // chop: smooth noise with exact derivatives, five sizes drifting in different directions
        float sz = 9., am = .085; vec2 q = p + g * 6., dr = vec2(.8, .6);
        for (int i = 0; i < 6; i++) {
          float f = 1. - smoothstep(.12, .5, px / sz);
          if (f > 0.) { vec3 n = nzD(q / sz + dr * uTime * (1.6 / sqrt(sz)) + float(i) * 17.); g += n.yz * am * f * (.7 + .5 * n.x); }
          lost += (1. - f) * am * am * .5; sz *= .52; am *= .86; dr = vec2(-dr.y, dr.x) * 1.1; q = mat2(.8, -.6, .6, .8) * q;
        }
        vec3 nW = normalize(vec3(-g.x, 1., -g.y));
        if (dot(nW, V) < .02) nW = normalize(nW + V * (.02 - dot(nW, V)));
        normal = normalize((viewMatrix * vec4(nW, 0.)).xyz);
        roughnessFactor = clamp(sqrt(roughnessFactor * roughnessFactor + lost * 1.4), .06, .42);
        float fr = pow(1. - max(dot(nW, V), 0.), 5.);
        diffuseColor.a = mix(.86, 1., clamp(fr * 1.4, 0., 1.));
        // cliffs reflected in the water: a few steps along the mirrored ray against a coarse terrain
        if (uRefl > 0) {
          vec3 Rr = reflect(-V, normalize(vec3(-g.x * .35, 1., -g.y * .35))); float t = 70.;
          for (int i = 0; i < 4; i++) { vec2 rp = p + Rr.xz * t; wOcc = max(wOcc, smoothstep(-.12, .12, (terrH(rp) - max(Rr.y, 0.) * t) / t)); t *= 2.3; }
        }
      }`)
      .replace("#include <aomap_fragment>", "reflectedLight.indirectSpecular *= mix(vec3(1.), vec3(.3, .29, .27), wOcc); reflectedLight.directSpecular *= 1. - wOcc;");
  };
  const water = new THREE.Mesh(new THREE.PlaneGeometry(30000, 30000).rotateX(-Math.PI / 2), waterMat);
  water.frustumCulled = false; water.renderOrder = 2; S.add(water);
  prog(.2);

  // ---------- המטוס ----------
  const ptx = planeTextures(api.paint || "#ffd400");
  const P = buildPlane(api.paint, ptx);
  const plane = new THREE.Group(); plane.add(P.G); S.add(plane);
  // שני מטוסי ליווי במבנה, משני הצדדים ומאחור
  const wing = [{ dx: 8, dz: 34, dy: 5, ph: 0 }, { dx: -9, dz: 50, dy: 2, ph: 2.1 }].map(o => { const w = buildPlane(api.paint, ptx); const g = new THREE.Group(); g.add(w.G); S.add(g); return { ...o, g, w, pos: new THREE.Vector3() }; });
  // גשר תלוי שחוזר בין השערים
  const bridge = buildBridge(); S.add(bridge.G); let bridgeZ = FIRST_GATE + GATE_GAP / 2, bridgeHalf = 0;
  function placeBridge(z) { bridgeZ = z; bridgeHalf = chanW(z) + 25; bridge.set(bridgeHalf); bridge.G.position.set(pathX(z), 0, z); bridge.G.rotation.y = Math.atan(dPathX(z)); }
  placeBridge(bridgeZ);
  const cabY = ox => DECK_Y + 6 + (168 - DECK_Y - 6) * Math.pow(Math.min(1, Math.abs(ox) / bridgeHalf), 2);
  // ---------- יער מחטני על המדרונות: עצים שממוחזרים קדימה תוך כדי טיסה ----------
  const treeGeo = (() => { const pos = [], col = [], idx = [], base = (y0, y1, rad, n, dark) => { const o = pos.length / 3; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + y0, q = rad * (i % 2 ? .72 : 1); pos.push(Math.cos(a) * q, y0 - (i % 2 ? 0 : .03), Math.sin(a) * q); col.push(dark, dark, dark); } pos.push(0, y1, 0); col.push(1, 1, 1); for (let i = 0; i < n; i++) idx.push(o + (i + 1) % n, o + i, o + n); };
    base(.08, .5, .2, 8, .3); base(.3, .74, .155, 8, .4); base(.55, 1, .1, 6, .5);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; })();
  let trees = null; const T_CELL = 60, T_N = 32, tCells = [];
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), p4 = new THREE.Vector3(), s4 = new THREE.Vector3(), Yax = new THREE.Vector3(0, 1, 0), tCol = new THREE.Color();
  function plantCell(slot, cell) {
    const per = trees.userData.per, r0 = rng(cell * 7919 + 13), oct = TIERS[quality].oct; tCells[slot] = cell;
    for (let i = 0; i < per; i++) {
      let ok = false;
      for (let t = 0; t < 7 && !ok; t++) {
        const z = (cell + r0()) * T_CELL, x = pathX(z) + (r0() < .5 ? -1 : 1) * (chanW(z) - 25 + Math.pow(r0(), 1.5) * 380);
        if (nzL(x / 9000 + .37, z / 9000) + nzL(x / 28000, z / 28000) < .7 + r0() * .35) continue;         // חורשות ולא פיזור אחיד
        const h = terrH(x, z, oct); if (h < 5 || h > 260) continue;
        const sl = Math.hypot(terrH(x + 7, z, oct) - h, terrH(x, z + 7, oct) - h) / 7; if (sl > 2.3) continue;
        const H = (8 + r0() * 11) * (1 - h / 500); ok = true;
        trees.setMatrixAt(slot * per + i, m4.compose(p4.set(x, h - 1.2 - sl * 1.5, z), q4.setFromAxisAngle(Yax, r0() * 6.28), s4.set(H * (.85 + r0() * .4), H, H)));
        trees.setColorAt(slot * per + i, tCol.setRGB(.06 + r0() * .06, .085 + r0() * .055, .035 + r0() * .025));
      }
      if (!ok) trees.setMatrixAt(slot * per + i, m4.makeScale(0, 0, 0));
    }
    trees.instanceMatrix.needsUpdate = true; trees.instanceColor && (trees.instanceColor.needsUpdate = true);
  }
  function buildTrees() {
    if (trees) { S.remove(trees); trees.material.dispose(); trees.dispose(); trees = null; }
    const n = TIERS[quality].trees; if (!n) return;
    const per = Math.floor(n / T_N); trees = new THREE.InstancedMesh(treeGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, envMapIntensity: 1.6 }), per * T_N);
    trees.userData.per = per; trees.frustumCulled = false; S.add(trees); tCells.length = 0; tCells.length = T_N;
  }
  function moveTrees(all) {
    if (!trees) return; const c0 = Math.floor((pl.s - 60) / T_CELL);
    for (let c = c0; c < c0 + T_N; c++) { const sl = ((c % T_N) + T_N) % T_N; if (tCells[sl] !== c) { plantCell(sl, c); if (!all) return; } }   // תא אחד בכל פריים, בלי קפיצות
  }
  // ---------- שובל קצף על המים מתחת לכל מטוס, ורסס שעולה ממנו ----------
  const WK = 64, WK_D = 5, wakeMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), tNzL: { value: null } },
    vertexShader: "attribute vec2 aA; varying vec2 vUv; varying vec2 vA; varying vec2 vP;\n#include <fog_pars_vertex>\nvoid main(){ vUv = uv; vA = aA; vec3 transformed = position; vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);\n#include <fog_vertex>\n}",
    fragmentShader: `uniform sampler2D tNzL; varying vec2 vUv; varying vec2 vA; varying vec2 vP;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        float age = vA.x, u = abs(vUv.x * 2. - 1.);
        float n = texture2D(tNzL, vP / 620.).r * .4 + texture2D(tNzL, vP / 230. + .3).r * .35 + texture2D(tNzL, vP / 80.).r * .25;
        float edge = smoothstep(.34, .0, abs(u - .62)) + smoothstep(.45, 0., u) * .8 * (1. - age);
        float a = smoothstep(.45 + age * .2, .85 + age * .1, n + edge * .26 - .02) * smoothstep(1., .8, u) * smoothstep(1., .55, age) * smoothstep(0., .04, age) * vA.y;
        if (a < .004) discard;
        gl_FragColor = vec4(mix(vec3(.55, .58, .62), vec3(1.7, 1.55, 1.42), smoothstep(.25, .75, n)), a * .85);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }` });
  wakeMat.uniforms.tNzL.value = tNzL;
  const wakes = [0, 1, 2].map(() => {
    const g = new THREE.BufferGeometry(), at = (n, k) => { const a = new THREE.BufferAttribute(new Float32Array(WK * 2 * k), k); g.setAttribute(n, a); return a; };
    const P3 = at("position", 3), U = at("uv", 2), A = at("aA", 2), id = []; for (let i = 0; i < WK; i++) { U.setXY(i * 2, 0, i); U.setXY(i * 2 + 1, 1, i); if (i < WK - 1) { const a = i * 2; id.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } g.setIndex(id);
    const m = new THREE.Mesh(g, wakeMat); m.frustumCulled = false; m.renderOrder = 3; S.add(m); return { m, P3, A, h: [] };
  });
  const lowK = y => 1 - sstep(16, 62, y);  // כמה המים מרגישים את המטוס
  function moveWake(w, x, y, z) {
    if (w.h.length && z < w.h[0][1]) w.h.length = 0;
    if (!w.h.length || z - w.h[0][1] > WK_D) { w.h.unshift([x, z, lowK(y)]); if (w.h.length > WK - 1) w.h.pop(); }
    for (let i = 0; i < WK; i++) { const p = i === 0 ? [x, z, lowK(y)] : w.h[Math.min(i - 1, w.h.length - 1)], d = z - p[1], a = Math.min(1, d / (WK * WK_D * .95)), hw = 2.4 + Math.sqrt(d) * .95;
      w.P3.setXYZ(i * 2, p[0] - hw, .5, p[1]); w.P3.setXYZ(i * 2 + 1, p[0] + hw, .5, p[1]); w.A.setXY(i * 2, a, p[2]); w.A.setXY(i * 2 + 1, a, p[2]); }
    w.P3.needsUpdate = w.A.needsUpdate = true;
  }
  const MS = 420, msP = new Float32Array(MS * 3), msA = new Float32Array(MS * 3), msV = new Float32Array(MS * 3); let msK = 0;
  const msG = new THREE.BufferGeometry(); msG.setAttribute("position", new THREE.BufferAttribute(msP, 3)); msG.setAttribute("aS", new THREE.BufferAttribute(msA, 3)); // גודל, שקיפות, זרע
  const mist = new THREE.Points(msG, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { tNzL: { value: tNzL }, uH: { value: 800 } },
    vertexShader: "attribute vec3 aS; varying vec2 vS; uniform float uH; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); float d = -m.z; vS = vec2(aS.y * smoothstep(5., 22., d), aS.z); gl_Position = projectionMatrix * m; gl_PointSize = min(aS.x * uH * projectionMatrix[1][1] * .5 / max(d, .1), 900.); }",
    fragmentShader: `uniform sampler2D tNzL; varying vec2 vS; void main(){ vec2 q = gl_PointCoord - .5; float r = length(q) * 2.;
      float n = texture2D(tNzL, q * .035 + vS.y).r * .6 + texture2D(tNzL, q * .09 + vS.y * 2.).r * .4; float a = smoothstep(1., .1, r + (n - .5) * .9) * vS.x; if (a < .004) discard;
      gl_FragColor = vec4(mix(vec3(.5, .47, .5), vec3(1.15, .92, .76), clamp(n * .8 + .5 - gl_PointCoord.y * .6, 0., 1.)), a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` })); mist.frustumCulled = false; mist.renderOrder = 4; S.add(mist);
  function puff(x, z, k) { const i = msK++ % MS; msP.set([x + (Math.random() - .5) * 5, .6, z - Math.random() * 6], i * 3); msA.set([1.6 + Math.random() * 1.6, .34 * k, Math.random()], i * 3); msV.set([(Math.random() - .5) * 7, 2 + Math.random() * 6.5 * k, 8 + Math.random() * 14], i * 3); }
  function moveMist(dt) {
    for (let i = 0; i < MS; i++) { const o = i * 3; if (msA[o + 1] <= 0) continue;
      msA[o] += dt * 5.5; msA[o + 1] -= dt * .2; msV[o + 1] -= dt * 4.5; for (let c = 0; c < 3; c++) msP[o + c] += msV[o + c] * dt; if (msP[o + 1] < .3) { msP[o + 1] = .3; msV[o + 1] = 0; } if (msA[o + 1] < 0) msA[o + 1] = 0; }
    msG.attributes.position.needsUpdate = msG.attributes.aS.needsUpdate = true;
  }
  // שובלים לבנים מקצות הכנפיים
  const TR = 36, trails = P.tips.map(() => {
    const pos = new Float32Array(TR * 2 * 3), colA = new Float32Array(TR * 2 * 3), ge = new THREE.BufferGeometry();
    ge.setAttribute("position", new THREE.BufferAttribute(pos, 3)); ge.setAttribute("color", new THREE.BufferAttribute(colA, 3));
    const idx = []; for (let i = 0; i < TR - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } ge.setIndex(idx);
    const m = new THREE.Mesh(ge, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }));
    m.frustumCulled = false; S.add(m);
    return { m, pos, colA, hist: [], init: false };
  });
  prog(.26);

  // ---------- טבעות התשובה ----------
  const gate = new THREE.Group(); S.add(gate);
  const torus = new THREE.TorusGeometry(RING_R, .55, 14, 56), panelGeo = new THREE.PlaneGeometry(21, 7.1);
  const rings = COLORS.map((c, i) => {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(torus, new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3), toneMapped: false })); g.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(RING_R - .4, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(.9), transparent: true, opacity: .1, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    g.add(disc);
    const cv = document.createElement("canvas"); cv.width = 640; cv.height = 216;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const panel = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.7, 1.7, 1.7), side: THREE.DoubleSide, toneMapped: false }));
    panel.position.y = RING_R + 4.9; panel.rotation.y = Math.PI; g.add(panel);
    g.position.x = ringX(i); gate.add(g);
    return { g, ring, disc, panel, cv, tex };
  });
  function wrap(x, text, maxW) {
    const words = String(text).split(/\s+/), out = []; let cur = "";
    for (const w of words) { const t = cur ? cur + " " + w : w; if (x.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; }
    if (cur) out.push(cur); return out;
  }
  function paintPanel(a, i, text) {
    const x = a.cv.getContext("2d"), W = a.cv.width, H = a.cv.height;
    x.clearRect(0, 0, W, H); x.fillStyle = "rgba(10,14,24,.84)"; x.beginPath(); if (x.roundRect) x.roundRect(6, 6, W - 12, H - 12, 30); else x.rect(6, 6, W - 12, H - 12); x.fill();
    x.lineWidth = 9; x.strokeStyle = COLORS[i]; x.stroke();
    x.fillStyle = COLORS[i]; x.beginPath(); x.arc(W - 66, H / 2, 44, 0, 7); x.fill();
    x.fillStyle = "#0b0f18"; x.font = "900 56px Rubik, Heebo, Arial"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(LETTERS[i], W - 66, H / 2 + 4);
    x.direction = "rtl"; x.textAlign = "right"; x.fillStyle = "#fff";
    let fs = 84, lines = [];
    for (; fs >= 24; fs -= 4) { x.font = `800 ${fs}px Rubik, Heebo, Arial`; lines = wrap(x, text, W - 160); if (lines.length * fs * 1.12 <= H - 30 && lines.length <= 3) break; }
    const lh = fs * 1.12, top = (H - lines.length * lh) / 2 + lh / 2;
    lines.slice(0, 4).forEach((ln, k) => x.fillText(ln, W - 128, top + k * lh));
    a.tex.needsUpdate = true;
  }
  prog(.3);

  // ---------- עננים: רעש תלת ממדי (נבנה פעם אחת, בזמן הטעינה) ----------
  let shapeData = null, tShape = null, tDetail = null;
  async function ensureClouds() {
    if (tShape) return;
    const d = await cloudData(p => prog(.3 + p * .55)); if (!alive) return;
    shapeData = d.shape; tShape = tex3D(d.shape, 64); tDetail = tex3D(d.detail, 32);
  }
  if (TIERS[quality].clouds) await ensureClouds();
  if (!alive) return { stop() {} };
  // צפיפות הענן במקום מסוים, גם ב-JS (כדי לדעת שהמצלמה בתוך ענן)
  const nzL = (u, v) => { u = u * 256 - .5; v = v * 256 - .5; const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
    return (nzF(i, j) * (1 - fu) + nzF(i + 1, j) * fu) * (1 - fv) + (nzF(i, j + 1) * (1 - fu) + nzF(i + 1, j + 1) * fu) * fv; };
  const s3 = (x, y, z) => { const N = 64; x = x * N - .5; y = y * N - .5; z = z * N - .5; const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), fx = x - i, fy = y - j, fz = z - k;
    const L = (a, b, c) => shapeData[((c & 63) * N + (b & 63)) * N + (a & 63)] / 255, l = (a, b, t) => a + (b - a) * t;
    return l(l(l(L(i, j, k), L(i + 1, j, k), fx), l(L(i, j + 1, k), L(i + 1, j + 1, k), fx), fy), l(l(L(i, j, k + 1), L(i + 1, j, k + 1), fx), l(L(i, j + 1, k + 1), L(i + 1, j + 1, k + 1), fx), fy), fz); };
  function cloudDen(p, t) {
    if (!shapeData) return 0;
    const h = (p.y - CB) / (CT - CB); if (h < 0 || h > 1) return 0;
    const wx = t * 4, wz = t * 1.5;
    const cov = sstep(.3, .7, nzL((p.x + wx) / 300000, (p.z + wz) / 300000)) * .5 + .14;
    const prof = sstep(0, .1, h) * sstep(1, .45, h), b = s3((p.x + wx) / 2600, p.y / 1900, (p.z + wz) / 2600);
    return Math.max(0, Math.min(1, (b * prof - (1 - cov)) / cov));
  }
  let pipe = null;
  function buildPipe() {
    if (pipe) { pipe.dispose(); pipe = null; }
    const T = TIERS[quality]; if (!T.clouds) return;
    pipe = createPipe({ r, S, cam, T, atmos: AT, uTime, tNzL, tShape, tDetail, CB, CT, own: 40, sharp: [22, 50] });
  }
  let lastW = 0, lastH = 0;
  function resize() {
    const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight;
    r.setPixelRatio(Math.min(devicePixelRatio || 1, TIERS[quality].dpr));
    r.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? 70 : 60; cam.updateProjectionMatrix();
    lastW = w; lastH = h; buildPipe();
  }
  resize(); on(window, "resize", () => { if ((host.clientWidth || innerWidth) !== lastW || (host.clientHeight || innerHeight) !== lastH) resize(); });
  prog(.9);

  // ---------- מצב המשחק ----------
  const pl = { s: 0, ox: 0, y: 36, vx: 0, vy: 0, v: 0, roll: 0, pitch: 0 };
  let lives = 3, score = 0, streak = 0, gateS = FIRST_GATE, gateY = 70, q = null, over = false, boost = 0, shake = 0, slow = 0, keysSlow = 0;
  let resolved = true, flash = 0, flashC = -1, warn = 0;
  const BASE_V = 62;
  const joy = { x: 0, y: 0 }, keys = { l: 0, r: 0, u: 0, d: 0 };
  function newQuestion() {
    q = api.question(); if (!q) return;
    $("rmqt").textContent = q.question;
    $("rmans").innerHTML = q.answers.map((a, i) => `<span class="rm-a" style="--c:${COLORS[i]}"><b>${LETTERS[i]}</b>${api.esc(a)}</span>`).join("");
    $("rmq").hidden = false;
    gateY = 26 + Math.round(Math.random() * 100);
    rings.forEach((a, i) => { paintPanel(a, i, q.answers[i]); a.g.visible = true; a.panel.visible = true; a.disc.material.opacity = .1; });
    const x0 = pathX(gateS);
    gate.position.set(x0, gateY, gateS); gate.rotation.y = Math.atan(dPathX(gateS)); gate.visible = true; resolved = false;
  }
  function toast(html, ok) { const t = $("rmtoast"); t.innerHTML = html; t.className = "rm-toast " + (ok ? "ok" : "bad"); t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ok ? 1400 : 3400); }
  function passGate() {
    resolved = true;
    // דרך איזו טבעת עברנו? (בתוך מערכת הצירים של השער)
    const lp = gate.worldToLocal(plane.position.clone());
    let hit = -1; rings.forEach((a, i) => { if (Math.hypot(lp.x - ringX(i), lp.y) < RING_R + 1.2) hit = i; });
    const ok = hit === q.correct;
    if (ok) {
      score++; streak++; api.reward(3); boost = 1.6; flash = .7; flashC = q.correct;
      toast(`✔ נכון! +3🪙${streak >= 3 ? ` · 🔥 ${streak} ברצף` : ""}`, true);
    } else {
      lives--; streak = 0; shake = .7; flash = .7; flashC = q.correct;
      toast(`${hit < 0 ? "פספסתם את הטבעות!" : "✘ לא נכון."} התשובה: <b>${LETTERS[q.correct]}</b> ${api.esc(q.answers[q.correct])}${q.source ? `<br><small>📖 ${api.esc(q.source)}</small>` : ""}`, false);
    }
    rings.forEach((a, i) => { if (i !== q.correct) a.g.visible = false; else { a.disc.material.opacity = .35; a.panel.visible = false; } });
    updateHud();
    if (lives <= 0) return gameOver();
    gateS += GATE_GAP + Math.min(300, score * 12);
    setTimeout(() => { if (alive && !over) newQuestion(); }, 900);
  }
  function updateHud() {
    $("rmlives").textContent = "❤️".repeat(Math.max(0, lives)) + "🖤".repeat(3 - Math.max(0, lives));
    $("c3coins").textContent = `🪙 ${api.coins()}`;
    $("rmscore").textContent = `🎯 ${score} טבעות`;
  }
  function gameOver() {
    over = true; $("rmq").hidden = true;
    const best = api.best(score), p = $("rmpanel");
    p.innerHTML = `<div class="c3-qcard rm-end"><h2>🦅 הנחיתה</h2><p class="rm-big">${score}</p><p>טבעות נכונות${best.isNew && score ? " · 🏆 שיא חדש!" : ` · השיא שלכם: ${best.best}`}</p>
      <p class="small">+${score * 3}🪙 נוספו לכם</p><button class="c3-go" id="rmagain">🔁 עוד טיסה</button><button class="c3-a rm-exit" id="rmexit">חזרה למפה</button></div>`;
    p.hidden = false;
    $("rmagain").onclick = () => { p.hidden = true; reset(); };
    $("rmexit").onclick = () => api.exit();
  }
  function reset() {
    lives = 3; score = 0; streak = 0; over = false; Object.assign(pl, { s: 0, ox: 0, y: 36, vx: 0, vy: 0, v: BASE_V });
    gateS = FIRST_GATE; trails.forEach(t => { t.hist.length = 0; }); placeBridge(FIRST_GATE + GATE_GAP / 2);
    updateHud(); newQuestion(); paused = false; last = performance.now();
  }

  // ---------- שליטה: גרירה = ג'ויסטיק, או חצים/WASD ----------
  let dId = null, dX = 0, dY = 0;
  const stick = $("flstick"), knob = $("flknob");
  on(host, "pointerdown", e => { if (e.target.closest("button, .c3-qcard")) return; dId = e.pointerId; dX = e.clientX; dY = e.clientY;
    stick.style.left = dX + "px"; stick.style.top = dY + "px"; stick.hidden = false; knob.style.transform = ""; $("flhint").hidden = true; });
  on(host, "pointermove", e => { if (e.pointerId !== dId) return; const R = 55;
    let jx = (e.clientX - dX) / R, jy = -(e.clientY - dY) / R; const l = Math.hypot(jx, jy); if (l > 1) { jx /= l; jy /= l; }
    joy.x = jx; joy.y = jy; knob.style.transform = `translate(${jx * R}px, ${-jy * R}px)`; });
  const dUp = e => { if (e.pointerId !== dId) return; dId = null; joy.x = joy.y = 0; stick.hidden = true; };
  on(host, "pointerup", dUp); on(host, "pointercancel", dUp);
  const KM = { ArrowLeft: "l", KeyA: "l", ArrowRight: "r", KeyD: "r", ArrowUp: "u", KeyW: "u", ArrowDown: "d", KeyS: "d" };
  on(window, "keydown", e => { if (KM[e.code]) { keys[KM[e.code]] = 1; e.preventDefault(); } else if (e.code === "Space") { keysSlow = 1; e.preventDefault(); } else if (e.code === "Escape") api.exit(); });
  on(window, "keyup", e => { if (KM[e.code]) keys[KM[e.code]] = 0; else if (e.code === "Space") keysSlow = 0; });
  const bb = $("c3brake");
  on(bb, "pointerdown", e => { slow = 1; bb.classList.add("on"); try { bb.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } e.preventDefault(); });
  const bUp = () => { slow = 0; bb.classList.remove("on"); }; on(bb, "pointerup", bUp); on(bb, "pointercancel", bUp);
  on($("c3x"), "click", () => api.exit());
  let manualQ = false;
  const paintBars = () => { const n = [2, 4, 6][quality]; $("flbars").querySelectorAll("i").forEach((e, k) => e.classList.toggle("on", k < n)); };
  on($("flgfx"), "click", async () => {
    manualQ = true; quality = (quality + 1) % 3; paintBars();
    if (TIERS[quality].clouds) await ensureClouds();
    if (!alive) return; buildTerrain(); buildTrees(); uRefl.value = TIERS[quality].refl; resize();
  });
  paintBars();

  // ---------- לולאה ----------
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), fwd = new THREE.Vector3(), tmp = new THREE.Vector3(), upv = new THREE.Vector3();
  let last = performance.now(), fpsT = 0, fpsN = 0, realDt = 0, hudT = 0, firstFrame = true, firstW = true;
  function step(dt, now) {
    uTime.value = now / 1000;
    if (!paused && !over) {
      const jx = joy.x + keys.l - keys.r, jy = joy.y + keys.u - keys.d;
      const want = (slow || keysSlow) ? 34 : BASE_V + Math.min(30, score * 1.5) + (boost > 0 ? 28 : 0);
      pl.v += (want - pl.v) * Math.min(1, dt * ((slow || keysSlow) ? 1.6 : .9));
      pl.vx += (-Math.max(-1, Math.min(1, jx)) * 30 - pl.vx) * Math.min(1, dt * 3);
      pl.vy += (Math.max(-1, Math.min(1, jy)) * 24 - pl.vy) * Math.min(1, dt * 3);
      pl.s += pl.v * dt; pl.ox += pl.vx * dt; pl.y += pl.vy * dt;
      const W = chanW(pl.s) - 14; if (Math.abs(pl.ox) > W) { pl.ox = Math.sign(pl.ox) * W; pl.vx *= .3; }
      pl.y = Math.max(9, Math.min(560, pl.y));
      // לא נותנים להתנגש בהר: מושכים למעלה ומזהירים
      const gh = Math.max(0, terrH(pathX(pl.s) + pl.ox, pl.s + 30, 6));
      if (pl.y < gh + 14) { pl.y += (gh + 14 - pl.y) * Math.min(1, dt * 4); pl.vy = Math.max(pl.vy, 8); warn = 1.2; }
      // גשר: לא נכנסים בגשר או בכבלים, דוחפים מתחתיו או מעליו
      if (Math.abs(pl.s - bridgeZ) < 12) { const lo = DECK_Y - 7, hi = cabY(pl.ox) + 4;
        if (pl.y > lo && pl.y < hi) { pl.y = (pl.y - lo < hi - pl.y) ? lo - 2 : hi + 2; pl.vy = 0; shake = .4; warn = 1.2; } }
      if (pl.s > bridgeZ + 200) { let z = gateS + 520; if (z < pl.s + 700) z += GATE_GAP; placeBridge(z); }
      if (q && !resolved && pl.s >= gateS) passGate();
      if (boost > 0) boost -= dt;
    }
    if (warn > 0) warn -= dt;
    // מיקום וכיוון המטוס
    const x = pathX(pl.s) + pl.ox, yaw = Math.atan(dPathX(pl.s)) - pl.vx / Math.max(pl.v, 20) * .9;
    plane.position.set(x, pl.y, pl.s);
    pl.roll += (-pl.vx / 30 * .85 - pl.roll) * Math.min(1, dt * 4);
    pl.pitch += (-Math.atan2(pl.vy, Math.max(pl.v, 20)) - pl.pitch) * Math.min(1, dt * 4);
    plane.rotation.set(pl.pitch, yaw, pl.roll, "YXZ");
    P.flame.scale.set(1, 1, .7 + (boost > 0 ? .9 : 0) + Math.random() * .15 - (slow || keysSlow ? .4 : 0));
    P.strobe.visible = (now % 1300) < 80;
    // מצלמה מאחור, מעט מעל
    fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
    camPos.copy(plane.position).addScaledVector(fwd, -13.5).add(tmp.set(fwd.z * 2.4, 5.4, -fwd.x * 2.4)); // קצת משמאל ומאחור, כמו בצילום קולנועי
    const a = firstFrame ? 1 : 1 - Math.exp(-dt * 10); cam.position.lerp(camPos, a); firstFrame = false;
    if (shake > 0) { shake -= dt; cam.position.x += (Math.random() - .5) * shake * 1.5; cam.position.y += (Math.random() - .5) * shake * 1.5; }
    camLook.copy(plane.position).addScaledVector(fwd, 34).add(tmp.set(fwd.z * .6, .6, -fwd.x * .6));
    cam.lookAt(camLook); cam.rotateZ(pl.roll * .35);
    const fov = (lastW < lastH ? 70 : 60) + (boost > 0 ? 9 : 0) + (pl.v - BASE_V) * .12;
    if (Math.abs(cam.fov - fov) > .05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 3); cam.updateProjectionMatrix(); }
    // הרשתות והים זזים עם המטוס (בקפיצות של תא שלם, כדי שההרים לא "ירקדו")
    const fsp = nearSp * 4, snap = v => Math.round(v / fsp) * fsp;
    const nx = snap(x + fwd.x * 500), nz = snap(pl.s + fwd.z * 500); near.position.set(nx, 0, nz);
    far.position.set(snap(x + fwd.x * 2300), 0, snap(pl.s + fwd.z * 2300));
    far.material.userData.hole.value.x = nx; far.material.userData.hole.value.y = nz;
    water.position.set(x, 0, pl.s); sky.position.copy(cam.position);
    sun.position.copy(plane.position).addScaledVector(AT.SUN, 500); sun.target.position.copy(plane.position);
    // טבעות: הבהוב של הנכונה, וזוהר עדין
    if (flash > 0) flash -= dt;
    if (resolved && gate.position.z < cam.position.z + 3) gate.visible = false;   // המצלמה לא עוברת דרך הטבעת
    rings.forEach((A, i) => { A.ring.material.color.set(COLORS[i]).multiplyScalar(1.7 + .5 * Math.sin(now / 220 + i) + (i === flashC && flash > 0 ? 3 * flash : 0)); });
    // שובלים
    if (quality > 0) {
      const tA = Math.min(1, Math.abs(pl.roll) * 1.6 + (boost > 0 ? .5 : .15));
      trails.forEach((T, k) => {
        T.m.visible = true;
        const wp = P.G.localToWorld(tmp.copy(P.tips[k])); upv.set(0, 1, 0).applyQuaternion(plane.quaternion).multiplyScalar(.12);
        if (!paused) { T.hist.unshift([wp.x, wp.y, wp.z, upv.x, upv.y, upv.z]); if (T.hist.length > TR) T.hist.pop(); }
        for (let i = 0; i < TR; i++) { const h = T.hist[Math.min(i, T.hist.length - 1)] || [wp.x, wp.y, wp.z, 0, .12, 0], f = Math.pow(1 - i / TR, 1.6) * .2 * tA;
          T.pos.set([h[0] + h[3], h[1] + h[4], h[2] + h[5], h[0] - h[3], h[1] - h[4], h[2] - h[5]], i * 6); T.colA.fill(f, i * 6, i * 6 + 6); }
        T.m.geometry.attributes.position.needsUpdate = true; T.m.geometry.attributes.color.needsUpdate = true;
      });
    } else trails.forEach(T => { T.m.visible = false; });
    $("flwarn").hidden = !(warn > 0);
    // מטוסי הליווי: עוקבים במבנה, מתנדנדים מעט, נשארים בתוך המפרץ
    const t = now / 1000, W2 = chanW(pl.s) - 10;
    wing.forEach(o => {
      const ox = Math.max(-W2, Math.min(W2, pl.ox + o.dx + Math.sin(t * .7 + o.ph) * 2)), y = Math.max(10, pl.y + o.dy + Math.sin(t * .9 + o.ph) * 1.2), z = pl.s + o.dz;
      o.pos.set(pathX(z) + ox, y, z);
      if (o.g.position.lengthSq() === 0 || firstW) o.g.position.copy(o.pos); else o.g.position.lerp(o.pos, Math.min(1, dt * 3));
      o.g.rotation.set(pl.pitch, Math.atan(dPathX(z)) - pl.vx / Math.max(pl.v, 20) * .9, pl.roll + Math.sin(t * .8 + o.ph) * .06, "YXZ");
      o.w.flame.scale.copy(P.flame.scale); o.w.strobe.visible = ((now + o.ph * 400) % 1300) < 80;
    }); firstW = false;
    // עצים, שובלי קצף ורסס
    moveTrees(false);
    [plane, wing[0].g, wing[1].g].forEach((o, k) => { const q = o.position, w = wakes[k]; w.m.visible = quality > 0; if (!quality) return;
      moveWake(w, q.x, q.y, q.z); const kk = lowK(q.y); if (!paused && kk > .05) for (let n = Math.min(4, dt * 75 * (k ? .6 : 1)); n > Math.random(); n--) puff(q.x, q.z - 4, kk); });
    mist.visible = quality > 0; if (quality) { mist.material.uniforms.uH.value = r.domElement.height; moveMist(dt); }
  }
  const dbg = {};
  function render(dt) {
    if (!pipe) { AT.install(); r.setRenderTarget(null); r.render(S, cam); return; }
    pipe.render(dt, { mb: dbg.noMB ? 0 : .55 + (boost > 0 ? .5 : 0), boost: boost > 0 ? 1 : 0, camFog: Math.min(.85, cloudDen(cam.position, uTime.value) * 1.6), noCloud: dbg.noCloud });
  }
  let simT = 5000;
  const hud = () => { $("c3spd").textContent = Math.round(pl.v * 3.6); $("flalt").textContent = Math.round(pl.y); };
  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    realDt = Math.min(1, (now - last) / 1000); const dt = Math.min(.1, realDt); last = now;
    step(dt, now); render(dt);
    hudT += dt;
    if (hudT > .12) { hudT = 0;
      hud();
      if (q && !over && !resolved) $("rmdist").textContent = `${Math.max(0, Math.round(gateS - pl.s))} מ׳ לטבעות`;
    }
    fpsT += realDt || dt; fpsN++; // זמן אמיתי, כדי שמכשיר איטי ירד מהר
    if (fpsT > 2) { const fps = fpsN / fpsT; fpsT = 0; fpsN = 0;
      if (fps < 30 && quality > 0 && !paused && !manualQ && !window.__fl) { quality = fps < 14 ? 0 : quality - 1; buildTerrain(); buildTrees(); uRefl.value = TIERS[quality].refl; resize(); paintBars(); } }
  }
  if (/c3debug/.test(location.search)) window.__fl = { terrH, pathX, chanW, nzL, get trees() { return trees; }, get bridgeZ() { return bridgeZ; }, pl, get q() { return q; }, get gateS() { return gateS; }, set gateS(v) { gateS = v; }, get gateY() { return gateY; }, get lives() { return lives; }, get score() { return score; }, joy, ringX,
    get quality() { return quality; }, dbg, get pipe() { return pipe; }, r, newQuestion, terrH, setBoost(b) { boost = b; }, snap() { firstFrame = true; firstW = true; moveTrees(true); },
    sim(dt, n) { for (let i = 0; i < n; i++) { simT += dt * 1000; step(dt, simT); cam.updateMatrixWorld(); } if (pipe) pipe.cut(); },
    shot(dt = 1 / 60, n = 2) { for (let i = 0; i < n; i++) { simT += dt * 1000; step(dt, simT); render(dt); hud(); } } };

  buildTrees(); moveTrees(true);
  prog(1);
  $("c3load").remove(); $("c3hud").hidden = false;
  pl.v = BASE_V; updateHud();
  const p = $("rmpanel");
  p.innerHTML = `<div class="c3-qcard rm-start"><h2>🦅 כנפי נשרים</h2>
    <p class="fl-verse">"וָאֶשָּׂא אֶתְכֶם עַל כַּנְפֵי נְשָׁרִים" <small>(שמות יט, ד)</small></p>
    <p>טסים בין ההרים מעל הים. למעלה שאלה, ולפני כל שער יש <b>ארבע טבעות אור</b>, אחת לכל תשובה.</p>
    <p>טסים דרך הטבעת של התשובה הנכונה: <b>גוררים את האצבע</b> למעלה, למטה, ימינה ושמאלה (במחשב: החצים). 🐢 מאט, כדי שיהיה זמן לחשוב. אפשר לטוס גם לתוך העננים!</p>
    <p>נכון = +3🪙 ודחיפה של המנוע. טעות או פספוס = מאבדים ❤️. שלושה לבבות.</p>
    <button class="c3-go" id="rmgo">🛫 ממריאים!</button></div>`;
  p.hidden = false;
  $("rmgo").onclick = () => { p.hidden = true; newQuestion(); paused = false; last = performance.now(); setTimeout(() => { const h = $("flhint"); if (h) h.hidden = true; }, 7000); };
  if (!window.__fl) raf = requestAnimationFrame(t => { last = t; frame(t); });
  else { step(1 / 60, performance.now()); render(1 / 60); }
  const vis = () => { if (document.hidden) paused = true; else if ($("rmpanel").hidden) { paused = false; last = performance.now(); } };
  on(document, "visibilitychange", vis);

  return {
    stop() {
      alive = false; cancelAnimationFrame(raf); cleanups.forEach(f => f()); clearTimeout(toast.t);
      if (pipe) pipe.dispose();
      S.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { ["map", "roughnessMap", "metalnessMap", "bumpMap"].forEach(k => m[k] && m[k].dispose()); m.dispose(); }); } });
      [tNz, tNzL, tRock, tShape, tDetail].forEach(t => t && t.dispose()); if (S.environment) S.environment.dispose();
      r.dispose(); r.forceContextLoss && r.forceContextLoss();
    },
  };
}
