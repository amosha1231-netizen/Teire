// מנוע המראה הריאליסטי המשותף למשחקי התלת מימד (כנפי נשרים, מכתש רמון, ירושלים):
// שמיים ואובך לפי פיזור אטמוספרי, סלע בלי מריחה, עננים נפחיים, הצללה בפינות, טשטוש תנועה וצבעי קולנוע.
// כל משחק בוחר שמש ואוויר משלו. האובך נכנס לחומרים דרך קטעי ה-fog של three, שהם משותפים לכל האתר,
// ולכן קוראים ל-install() כשמשחק מתחיל ול-restore() כשיוצאים, כדי שמשחק אחד לא יצבע את האחר.
import * as THREE from "../vendor/three/three.module.min.js";
import { FullScreenQuad } from "../vendor/three/Pass.js";
import { UnrealBloomPass } from "../vendor/three/UnrealBloomPass.js";

const FOG_KEYS = ["fog_pars_vertex", "fog_vertex", "fog_pars_fragment", "fog_fragment"];
const FOG_STOCK = Object.fromEntries(FOG_KEYS.map(k => [k, THREE.ShaderChunk[k]]));
const v3 = a => `vec3(${a.map(x => x.toExponential(7)).join(",")})`;

// ---------- שמש ושמיים (Preetham) ----------
// sun = כיוון השמש, fogA/fogH = צפיפות האובך בגובה 0 וקצב הדעיכה שלו לגובה, fogAll = אובך כללי, low/high = גוון ליד האופק ולמעלה
export function makeAtmos({ sun, turb = 2.2, ray = 1.5, mie = .005, mieg = .82, fogA = 7000, fogH = 150, fogAll = 16000, low = [1, .86, .92], high = [.6, .77, 1], gain = 1 }) {
  const SUN = sun.clone().normalize();
  const BR = [5.804542996261093E-6, 1.3562911419845635E-5, 3.0265902468824876E-5].map(v => v * ray);
  const BM = [1.8399918514433978E14, 2.7798023919660528E14, 4.0790479543861094E14].map(v => .434 * (.2 * turb * 1e-17) * v * mie);
  const SUNE = 1000 * Math.max(0, 1 - Math.exp(-((1.6110731556870734 - Math.acos(SUN.y)) / 1.5)));
  const za = Math.acos(SUN.y), inv = 1 / (Math.cos(za) + .15 * Math.pow(93.885 - za * 180 / Math.PI, -1.253));
  const SUNC = BR.map((b, i) => Math.exp(-(b * 8400 * inv + BM[i] * 1250 * inv)));   // צבע אור השמש אחרי שעבר באוויר
  const GLSL = /* glsl */`
const vec3 AT_SUN = ${v3(SUN.toArray())};
const vec3 AT_BR = ${v3(BR)};
const vec3 AT_BM = ${v3(BM)};
const vec3 AT_SUNC = ${v3(SUNC)};
const float AT_SE = ${SUNE.toFixed(4)};
vec3 atSky(vec3 d) {
  float za = acos(max(0., d.y));
  float inv = 1. / (cos(za) + .15 * pow(93.885 - za * 57.2957795, -1.253));
  vec3 Fex = exp(-(AT_BR * 8400. * inv + AT_BM * 1250. * inv));
  float ct = dot(d, AT_SUN);
  float rP = .0596831 * (1. + pow(ct * .5 + .5, 2.));
  float g2 = ${(mieg * mieg).toFixed(4)};
  float mP = .0795775 * ((1. - g2) / pow(1. - ${(2 * mieg).toFixed(4)} * ct + g2, 1.5));
  vec3 ratio = (AT_BR * rP + AT_BM * mP) / (AT_BR + AT_BM);
  vec3 Lin = pow(AT_SE * ratio * (1. - Fex), vec3(1.5));
  Lin *= mix(vec3(1.), pow(AT_SE * ratio * Fex, vec3(.5)), clamp(pow(1. - AT_SUN.y, 5.), 0., 1.));
  vec3 c = (Lin + vec3(.1) * Fex) * .04 + vec3(0., .0003, .00075);
  c = pow(c, vec3(1. / 2.4)) * ${v3(low.map(v => v * gain))};
  return c * mix(vec3(1.), ${v3(high)}, smoothstep(.02, .5, d.y));
}
// haze between camera and point: exponential height fog, integrated analytically
float atFog(vec3 ro, vec3 rd, float t) {
  const float A = 1. / ${fogA.toFixed(1)}, B = 1. / ${fogH.toFixed(1)};
  float k = B * rd.y * t;
  float od = A * exp(-B * max(ro.y, 0.)) * (abs(k) > 1e-4 ? (1. - exp(-k)) / (B * rd.y) : t);
  return 1. - exp(-(od + t / ${fogAll.toFixed(1)}));
}
vec3 atHaze(vec3 rd) { vec3 h = atSky(normalize(vec3(rd.x, max(rd.y, 0.) * .6 + .012, rd.z))); return h * min(1., 1.25 / max(max(h.r, h.g), 1e-3)); }
`;
  const chunks = {
    fog_pars_vertex: "#ifdef USE_FOG\nvarying vec3 vFogW;\n#endif",
    fog_vertex: "#ifdef USE_FOG\n#ifdef USE_INSTANCING\nvFogW = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;\n#else\nvFogW = (modelMatrix * vec4(transformed, 1.)).xyz;\n#endif\n#endif",
    fog_pars_fragment: "#ifdef USE_FOG\nvarying vec3 vFogW;\n" + GLSL + "\n#endif",
    fog_fragment: `#ifdef USE_FOG
{ vec3 fv = vFogW - cameraPosition; float ft = length(fv); vec3 frd = fv / max(ft, 1e-3);
  vec3 hz = atHaze(frd);
  #ifdef TONE_MAPPING
  hz = toneMapping(hz);
  #endif
  hz = linearToOutputTexel(vec4(hz, 1.)).rgb;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hz, atFog(cameraPosition, frd, ft)); }
#endif` };
  return { SUN, SUNC, GLSL,
    install() { Object.assign(THREE.ShaderChunk, chunks); },
    restore() { if (THREE.ShaderChunk.fog_pars_fragment === chunks.fog_pars_fragment) Object.assign(THREE.ShaderChunk, FOG_STOCK); },
    // כדור שמיים שהולך עם המצלמה, ותאורת סביבה ממנו
    addSky(r, S, radius) {
      const mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
        vertexShader: "varying vec3 vP;void main(){vP=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}",
        fragmentShader: GLSL + `varying vec3 vP;void main(){vec3 d=normalize(vP);vec3 c=atSky(d);float ct=dot(d,AT_SUN);
      c+=AT_SUNC*(smoothstep(.99955,.9997,ct)*22.+pow(max(ct,0.),600.)*1.5+pow(max(ct,0.),40.)*.12);gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
      const sky = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), mat); sky.frustumCulled = false; sky.renderOrder = -1; S.add(sky);
      const pm = new THREE.PMREMGenerator(r), es = new THREE.Scene(); es.add(new THREE.Mesh(sky.geometry, mat)); S.environment = pm.fromScene(es, 0, .5, radius * 2.2).texture; pm.dispose();
      return sky;
    } };
}

// ---------- רעש לשטח: אותם מספרים בכרטיס המסך וב-JS (כדי לדעת איפה ההר) ----------
export function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const NZ = (() => { const r = rng(7), a = new Uint8Array(256 * 256); for (let i = 0; i < a.length; i++) a[i] = Math.floor(r() * 256); return a; })();
export const nzF = (x, y) => NZ[(y & 255) * 256 + (x & 255)] / 255;
export function nzD(px, py, out) {
  const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), dux = 6 * fx * (1 - fx), duy = 6 * fy * (1 - fy);
  const a = nzF(ix, iy), b = nzF(ix + 1, iy), c = nzF(ix, iy + 1), d = nzF(ix + 1, iy + 1);
  const k1 = b - a, k2 = c - a, k4 = a - b - c + d;
  out[0] = (a + k1 * ux + k2 * uy + k4 * ux * uy) * 2 - 1; out[1] = dux * (k1 + k4 * uy) * 2; out[2] = duy * (k2 + k4 * ux) * 2;
  return out;
}
export const NOISE_GLSL = /* glsl */`
uniform sampler2D tNz;
float nzF(ivec2 c) { return texelFetch(tNz, c & 255, 0).r; }
vec3 nzD(vec2 p) {
  vec2 i = floor(p), f = p - i, u = f * f * (3. - 2. * f), du = 6. * f * (1. - f);
  ivec2 c = ivec2(i);
  float a = nzF(c), b = nzF(c + ivec2(1, 0)), cc = nzF(c + ivec2(0, 1)), d = nzF(c + ivec2(1, 1));
  float k1 = b - a, k2 = cc - a, k4 = a - b - cc + d;
  return vec3((a + k1 * u.x + k2 * u.y + k4 * u.x * u.y) * 2. - 1., du * vec2(k1 + k4 * u.y, k2 + k4 * u.x) * 2.);
}
`;

// ---------- רעש תלת ממדי לעננים (Perlin-Worley שחוזר על עצמו) ----------
async function cloudNoise(N, worleyFreqs, valueW, prog) {
  const out = new Uint8Array(N * N * N), r = rng(N * 31 + 5);
  const pts = worleyFreqs.map(f => { const a = new Float32Array(f * f * f * 3); for (let i = 0; i < a.length; i++) a[i] = r(); return a; });
  const lat = new Float32Array(16 * 16 * 16); for (let i = 0; i < lat.length; i++) lat[i] = r();
  const vn = (x, y, z, f) => { // רעש ערכים מחזורי
    x *= f; y *= f; z *= f; const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), sz = fz * fz * (3 - 2 * fz), L = (a, b, c) => lat[((c % f + f) % f & 15) * 256 + ((b % f + f) % f & 15) * 16 + ((a % f + f) % f & 15)];
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(L(ix, iy, iz), L(ix + 1, iy, iz), sx), l(L(ix, iy + 1, iz), L(ix + 1, iy + 1, iz), sx), sy), l(l(L(ix, iy, iz + 1), L(ix + 1, iy, iz + 1), sx), l(L(ix, iy + 1, iz + 1), L(ix + 1, iy + 1, iz + 1), sx), sy), sz);
  };
  for (let z = 0; z < N; z++) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const px = x / N, py = y / N, pz = z / N;
      let w = 0, amp = .55, tot = 0;
      worleyFreqs.forEach((f, k) => {
        const P = pts[k], gx = px * f, gy = py * f, gz = pz * f, cx = Math.floor(gx), cy = Math.floor(gy), cz = Math.floor(gz); let md = 9;
        for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const ax = cx + dx, ay = cy + dy, az = cz + dz, wi = (((az % f) + f) % f * f * f + ((ay % f) + f) % f * f + ((ax % f) + f) % f) * 3;
          const ex = ax + P[wi] - gx, ey = ay + P[wi + 1] - gy, ez = az + P[wi + 2] - gz, dd = ex * ex + ey * ey + ez * ez; if (dd < md) md = dd;
        }
        w += amp * (1 - Math.min(1, Math.sqrt(md))); tot += amp; amp *= .5;
      });
      w /= tot;
      let v = w;
      if (valueW) { const fb = vn(px, py, pz, 4) * .55 + vn(px, py, pz, 8) * .3 + vn(px, py, pz, 16) * .15; v = Math.max(0, Math.min(1, w * (1 - valueW) + fb * valueW + (w - .5) * fb * .6)); }
      out[(z * N + y) * N + x] = Math.round(Math.max(0, Math.min(1, v)) * 255);
    }
    if (z % 8 === 7) { prog && prog((z + 1) / N); await new Promise(res => setTimeout(res, 0)); }
  }
  return out;
}
export function tex3D(data, N) {
  const t = new THREE.Data3DTexture(data, N, N, N); t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

// נתוני העננים נבנים פעם אחת ונשארים לכל המשחקים
let cloudP = null;
export function cloudData(prog) {
  if (!cloudP) cloudP = (async () => ({ shape: await cloudNoise(64, [4, 8, 16], .45, p => prog && prog(p * .85)), detail: await cloudNoise(32, [4, 8], 0, p => prog && prog(.85 + p * .15)) }))();
  return cloudP;
}
export function noiseTexture() {   // רעש גלובלי עם mipmaps
  const t = new THREE.DataTexture(NZ, 256, 256, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// סלע אפוי פעם אחת לטקסטורה מחזורית: RG = שיפוע (לנורמלים), B = גובה, A = סדקים. חלק מכל מרחק בזכות mipmaps
export function rockTexture(N = 512) {
  const h = new Float32Array(N * N), lat = (i, j, m, k) => nzF(((i % m) + m) % m + k * 41, ((j % m) + m) % m + k * 23);
  const val = (u, v, m, k) => { u *= m; v *= m; const i = Math.floor(u), j = Math.floor(v); let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
    return (lat(i, j, m, k) * (1 - a) + lat(i + 1, j, m, k) * a) * (1 - b) + (lat(i, j + 1, m, k) * (1 - a) + lat(i + 1, j + 1, m, k) * a) * b; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, wx = (val(u, v, 6, 1) - .5) * .09, wy = (val(u, v, 6, 2) - .5) * .09; let a = .5, w = 1, t = 0;
    for (let o = 0, m = 5; o < 6; o++, m *= 2) { const q = 1 - Math.abs(val(u + wx, v + wy, m, 3 + o) * 2 - 1), r = q * q; t += a * r * w; w = Math.min(1, .35 + r); a *= .52; }
    h[y * N + x] = t;
  }
  const d = new Uint8Array(N * N * 4), H = (x, y) => h[((y + N) % N) * N + ((x + N) % N)], B = v => Math.max(0, Math.min(255, v * 255));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4, c = H(x, y);
    d[o] = B(.5 + (H(x + 1, y) - H(x - 1, y)) * 3); d[o + 1] = B(.5 + (H(x, y + 1) - H(x, y - 1)) * 3); d[o + 2] = B(c);
    d[o + 3] = B(.5 + (c - (H(x + 3, y) + H(x - 3, y) + H(x, y + 3) + H(x, y - 3)) / 4) * 4); }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// ---------- שרשרת התמונה: סצנה -> עננים + הצללת פינות -> חיבור + הילה -> טשטוש תנועה, ACES ותיקון צבע ----------
const QUAD_VS = "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";
// T = רמת האיכות: { clouds: חלוקת הרזולוציה של העננים, steps, mb: דגימות טשטוש, bloom, aa: החלקת קצוות, ao: דגימות הצללת פינות }
// own = עד איזה מרחק זה "המטוס שלי" שהעננים לא נכנסים ביניהם (0 = אין), sharp = ממתי מתחיל טשטוש התנועה
export function createPipe({ r, S, cam, T, atmos, uTime, tNzL, tShape, tDetail, CB, CT, own = 0, sharp = [22, 50], expo = .6, sat = 1.08 }) {
  const CLOUD_GLSL = /* glsl */`
precision highp sampler3D;
uniform sampler3D tShape, tDetail; uniform sampler2D tNzL;
uniform float uTime;
float cDen(vec3 p, bool hi) {
  float h = (p.y - ${CB}.) / ${CT - CB}.;
  if (h < 0. || h > 1.) return 0.;
  vec3 w = vec3(uTime * 4., 0., uTime * 1.5);
  float cov = smoothstep(.3, .7, texture(tNzL, (p.xz + w.xz) / 300000.).r) * .5 + .14;
  float prof = smoothstep(0., .1, h) * smoothstep(1., .45, h);
  float b = texture(tShape, (p + w) / vec3(2600., 1900., 2600.)).r;
  float d = (b * prof - (1. - cov)) / cov;
  if (d <= 0.) return 0.;
  if (hi) d -= texture(tDetail, (p + w * 1.6) / 620.).r * .75 * (1. - d * .8);
  return clamp(d, 0., 1.);
}`;
  const prevVP = new THREE.Matrix4(), curVP = new THREE.Matrix4();
  const sz = r.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(2, sz.x), h = Math.max(2, sz.y);
  const rtScene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: T.aa, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
  const cw = Math.max(2, Math.ceil(w / T.clouds)), ch = Math.max(2, Math.ceil(h / T.clouds));
  const rtCloud = new THREE.WebGLRenderTarget(cw, ch, { type: THREE.HalfFloatType, depthBuffer: false });
  const rtHDR = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
  const rtCD = new THREE.WebGLRenderTarget(cw, ch, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const rtAO = T.ao ? new THREE.WebGLRenderTarget(cw, ch, { depthBuffer: false }) : null;
  const camU = { uCam: { value: cam.position }, uProjInv: { value: cam.projectionMatrixInverse }, uCamW: { value: cam.matrixWorld }, uNear: { value: cam.near }, uFar: { value: cam.far } };
  const cloudMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false,
    uniforms: { ...camU, tDepth: { value: rtScene.depthTexture }, tShape: { value: tShape }, tDetail: { value: tDetail }, tNzL: { value: tNzL }, uTime },
    vertexShader: QUAD_VS,
    fragmentShader: `#include <packing>\n${atmos.GLSL}\n${CLOUD_GLSL}
uniform sampler2D tDepth; uniform mat4 uProjInv, uCamW; uniform vec3 uCam; uniform float uNear, uFar; varying vec2 vUv;
float hg(float c, float g) { float g2 = g * g; return .0795775 * (1. - g2) / pow(1. + g2 - 2. * g * c, 1.5); }
void main() {
  vec4 v = uProjInv * vec4(vUv * 2. - 1., 1., 1.); vec3 rv = normalize(v.xyz / v.w);
  vec3 rd = normalize((uCamW * vec4(rv, 0.)).xyz), ro = uCam;
  float dz = texture(tDepth, vUv).x, tS = 1e5;
  if (dz < 1.) { tS = perspectiveDepthToViewZ(dz, uNear, uFar) / rv.z; if (tS < ${own ? (own + 5).toFixed(1) : "0."}) tS = 1e5; }  // own plane does not block clouds (handled in composite)
  float t0 = 0., t1 = 9000.;
  if (abs(rd.y) > 1e-4) { float a = (${CB}. - ro.y) / rd.y, b = (${CT}. - ro.y) / rd.y; t0 = max(min(a, b), 0.); t1 = max(a, b); }
  else if (ro.y < ${CB}. || ro.y > ${CT}.) t1 = -1.;
  t1 = min(t1, min(tS, 9000.));
  if (t1 <= t0) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
  float len = t1 - t0, N = ${T.steps}.;
  float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  float ct = dot(rd, AT_SUN);
  float ph = mix(hg(ct, .65), hg(ct, -.2), .35) * 6.;
  vec3 sunC = AT_SUNC * 9., amb = atSky(vec3(0., 1., 0.)) * 1.1 + atSky(normalize(vec3(AT_SUN.x, .05, AT_SUN.z))) * .25;
  vec3 haze = atHaze(rd);
  vec3 L = vec3(0.); float T = 1.;
  // small steps near the camera, growing with distance
  for (int i = 0; i < ${T.steps}; i++) {
  float xa = (float(i) + j) / N, xb = (float(i) + 1. + j) / N;
  float t = t0 + len * xa * xa, dt = len * (xb * xb - xa * xa);
  if (t > t1) break;
  vec3 p = ro + rd * t;
  float d = cDen(p, true) * smoothstep(0., 70., tS - t);   // soft fade near terrain
  if (d > .003) {
    float ld = cDen(p + AT_SUN * 35., false) * 35. + cDen(p + AT_SUN * 110., false) * 75.${T.steps > 30 ? " + cDen(p + AT_SUN * 240., false) * 130." : ""};
    float lt = exp(-ld * .045) * .85 + exp(-ld * .008) * .15, pw = 1. - exp(-d * 6.);
    float hh = (p.y - ${CB}.) / ${CT - CB}.;
    vec3 Sc = sunC * lt * ph * (.4 + .6 * pw) + amb * (.25 + .75 * hh);
    Sc = mix(Sc, haze, atFog(ro, rd, t));
    float a = exp(-d * .028 * dt);
    L += T * (1. - a) * Sc; T *= a;
    if (T < .02) break;
  }
  }
  gl_FragColor = vec4(L, T);
}` });
  // מרחק הסצנה ברזולוציה של העננים, כדי לחבר אותם בלי "מדרגות" בקצוות של ההרים
  const cdMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false,
    uniforms: { tDepth: { value: rtScene.depthTexture }, uNear: camU.uNear, uFar: camU.uFar }, vertexShader: QUAD_VS,
    fragmentShader: `#include <packing>
uniform sampler2D tDepth; uniform float uNear, uFar; varying vec2 vUv;
void main() { float dz = texture(tDepth, vUv).x, d = dz < 1. ? -perspectiveDepthToViewZ(dz, uNear, uFar) : 6e4; gl_FragColor = vec4(d < ${own.toFixed(1)} ? 6e4 : min(d, 6e4)); }` });
  const compMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false,
    uniforms: { tScene: { value: rtScene.texture }, tCloud: { value: rtCloud.texture }, tCD: { value: rtCD.texture }, tAO: { value: rtAO && rtAO.texture }, uCRes: { value: new THREE.Vector2(cw, ch) }, tDepth: { value: rtScene.depthTexture }, uNear: camU.uNear, uFar: camU.uFar, uCamFog: { value: 0 }, uFogC: { value: new THREE.Color() } },
    vertexShader: QUAD_VS,
    fragmentShader: `#include <packing>
uniform sampler2D tScene, tCloud, tDepth, tCD, tAO; uniform vec2 uCRes; uniform float uNear, uFar, uCamFog; uniform vec3 uFogC; varying vec2 vUv;
void main() {
  vec3 c = texture(tScene, vUv).rgb; float dz = texture(tDepth, vUv).x;
  float D = dz < 1. ? -perspectiveDepthToViewZ(dz, uNear, uFar) : 6e4;
  if (D < ${own.toFixed(1)}) c = mix(c, uFogC, uCamFog);
  else { if (D > 5e4) D = 6e4;
  // joint bilateral 3x3 upsample (also smooths cloud grain)
  vec2 g = vUv * uCRes, c0 = floor(g) + .5; vec4 acc = vec4(0.); float ws = 0., ao = 0.;
  for (int k = 0; k < 9; k++) {
    vec2 o = vec2(float(k % 3) - 1., float(k / 3) - 1.), uv2 = (c0 + o) / uCRes;
    vec2 dd = c0 + o - g; float bw = exp(-dot(dd, dd) * .9);
    float d2 = texture(tCD, uv2).r, w = bw / (.03 + abs(D - d2) / max(D, 1.)) + 1e-6;
    acc += texture(tCloud, uv2) * w; ws += w;${T.ao ? " ao += texture(tAO, uv2).r * w;" : ""}
  }
  vec4 cl = acc / ws;${T.ao ? " c *= ao / ws;" : ""} c = c * cl.a + cl.rgb; }
  c = min(c, vec3(5.));   // no single-pixel fireflies for the bloom
  gl_FragColor = vec4(c, 1.);
}` });
  const finMat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false,
    uniforms: { ...camU, tHDR: { value: rtHDR.texture }, tDepth: { value: rtScene.depthTexture }, uPrevVP: { value: prevVP }, uMB: { value: 0 }, uExpo: { value: expo }, uTime, uBoost: { value: 0 } },
    vertexShader: QUAD_VS,
    fragmentShader: `#include <packing>
uniform sampler2D tHDR, tDepth; uniform mat4 uProjInv, uCamW, uPrevVP; uniform vec3 uCam; uniform float uNear, uFar, uMB, uExpo, uTime, uBoost; varying vec2 vUv;
vec3 RRT(vec3 v) { vec3 a = v * (v + .0245786) - .000090537; vec3 b = v * (.983729 * v + .432951) + .238081; return a / b; }
vec3 aces(vec3 c) {
  c *= uExpo / .6;
  c = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777) * c; c = RRT(c);
  return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c, 0., 1.);
}
void main() {
  vec2 uv = vUv; vec3 c;
  ${T.mb ? `
  vec4 v = uProjInv * vec4(uv * 2. - 1., 1., 1.); vec3 rv = normalize(v.xyz / v.w);
  float dz = texture(tDepth, uv).x, t = 1e4;
  if (dz < 1.) t = perspectiveDepthToViewZ(dz, uNear, uFar) / rv.z;
  vec3 p = uCam + normalize((uCamW * vec4(rv, 0.)).xyz) * t;
  vec4 pc = uPrevVP * vec4(p, 1.); vec2 puv = pc.xy / pc.w * .5 + .5;
  vec2 vel = (uv - puv) * uMB * smoothstep(${sharp[0].toFixed(1)}, ${sharp[1].toFixed(1)}, t);    // keep own plane sharp
  float vl = length(vel); if (vl > .06) vel *= .06 / vl;
  c = vec3(0.);
  for (int i = 0; i < ${T.mb}; i++) c += texture(tHDR, uv + vel * (float(i) / ${T.mb - 1}. - .5)).rgb;
  c /= ${T.mb}.;` : "c = texture(tHDR, uv).rgb;"}
  c = aces(c);
  c = pow(c, vec3(1. / 2.2));
  // grade: cool shadows, warm highlights, contrast, saturation
  float l = dot(c, vec3(.2126, .7152, .0722));
  c *= mix(vec3(.97, 1., 1.02), vec3(1.04, 1., .95), smoothstep(.15, .75, l));
  c = mix(vec3(l), c, ${sat.toFixed(2)});
  c = mix(c, c * c * (3. - 2. * c), .18);
  vec2 d = uv - .5; c *= 1. - dot(d, d) * (.55 + uBoost * .4);
  c += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .025;
  gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
}` });
  let bloom = null;
  if (T.bloom) bloom = new UnrealBloomPass(new THREE.Vector2(w, h), .4, .5, 3.2);
  // הצללה בפינות: כמה מהסביבה הקרובה של כל נקודה חסומה (ספירלת דגימות על העומק)
  const aoMat = T.ao ? new THREE.ShaderMaterial({ depthTest: false, depthWrite: false,
    uniforms: { ...camU, tDepth: { value: rtScene.depthTexture }, uProj: { value: cam.projectionMatrix } }, vertexShader: QUAD_VS,
    fragmentShader: `#include <packing>
uniform sampler2D tDepth; uniform mat4 uProjInv, uProj; uniform float uNear, uFar; varying vec2 vUv;
vec3 vp(ivec2 c) { ivec2 sz = textureSize(tDepth, 0); c = clamp(c, ivec2(0), sz - 1); float z = perspectiveDepthToViewZ(texelFetch(tDepth, c, 0).x, uNear, uFar);
  vec4 v = uProjInv * vec4((vec2(c) + .5) / vec2(sz) * 2. - 1., 1., 1.); vec3 d = v.xyz / v.w; return d * (z / d.z); }
void main() {
  if (texture(tDepth, vUv).x >= 1.) { gl_FragColor = vec4(1.); return; }
  vec2 sz = vec2(textureSize(tDepth, 0)); ivec2 c0 = clamp(ivec2(vUv * sz + .01), ivec2(1), ivec2(sz) - 2);
  vec3 p = vp(c0); float D = -p.z; if (D > 170.) { gl_FragColor = vec4(1.); return; }
  vec3 a = vp(c0 + ivec2(1, 0)) - p, b = p - vp(c0 - ivec2(1, 0)), c = vp(c0 + ivec2(0, 1)) - p, d = p - vp(c0 - ivec2(0, 1));
  vec3 n = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(d.z) ? c : d));
  float R = 1.6, occ = 0., j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832;
  vec2 rs = vec2(uProj[0][0], uProj[1][1]) * .5 * R / D; rs *= min(1., .22 / max(rs.x, rs.y));
  for (int i = 0; i < ${T.ao}; i++) {
    float f = (float(i) + .5) / ${T.ao}., an = float(i) * 2.399963 + j; ivec2 q = c0 + ivec2(vec2(cos(an), sin(an)) * f * rs * sz);
    vec3 v = vp(q) - p; float l2 = dot(v, v);
    occ += max(0., dot(v, n) - .03 - .006 * D) / (l2 + .05) * smoothstep(R * R * 2.5, R * R * .5, l2);
  }
  float ao = max(0., 1. - occ * 1.7 / ${T.ao}.);
  gl_FragColor = vec4(vec3(mix(mix(.3, 1., ao), 1., smoothstep(90., 170., D))), 1.);
}` }) : null;
  const rts = [rtScene, rtCloud, rtHDR, rtCD, rtAO].filter(Boolean), mats = [cloudMat, compMat, finMat, cdMat, aoMat].filter(Boolean), q = m => m && new FullScreenQuad(m);
  const qCD = q(cdMat), qCloud = q(cloudMat), qComp = q(compMat), qFin = q(finMat), qAO = q(aoMat);
  compMat.uniforms.uFogC.value.setRGB(1.6, 1.45, 1.35);
  return { rtScene, compMat, finMat, cloudMat,
    cut() { cam.updateMatrixWorld(); prevVP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); },   // קפיצת מצלמה: בלי מריחה
    // mb = עוצמת טשטוש, boost = 0..1, camFog = כמה המצלמה בתוך ענן
    render(dt, { mb = .55, boost = 0, camFog = 0, noCloud = false } = {}) {
      atmos.install();   // גם אם מסך אחר שנסגר באיחור החזיר בינתיים את האובך הרגיל
      cam.updateMatrixWorld(); curVP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      r.setRenderTarget(rtScene); r.render(S, cam);
      r.setRenderTarget(rtCD); qCD.render(r);
      if (qAO) { r.setRenderTarget(rtAO); qAO.render(r); }
      r.setRenderTarget(rtCloud);
      if (noCloud) { r.setClearColor(0, 1); r.clear(); } else qCloud.render(r);
      compMat.uniforms.uCamFog.value = camFog;
      r.setRenderTarget(rtHDR); qComp.render(r);
      if (bloom) bloom.render(r, null, rtHDR, dt, false);
      finMat.uniforms.uMB.value = (1 / 60) / Math.max(dt, 1 / 240) * mb;
      finMat.uniforms.uBoost.value = boost;
      r.setRenderTarget(null); qFin.render(r);
      prevVP.copy(curVP);
    },
    dispose() { rts.forEach(t => { t.dispose(); if (t.depthTexture) t.depthTexture.dispose(); }); mats.forEach(m => m.dispose()); if (bloom) bloom.dispose(); } };
}

// ---------- מכונית: ממורכזת בדיוק מעל הצל שלה, עומדת על הכביש, עם צבע מבריק ----------
// החלק התחתון של הפח שחור (ספי פלסטיק ודיפיוזר), כדי שהמכונית תיראה יושבת על הכביש
const low = m => { m.onBeforeCompile = sh => {
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vCY;").replace("#include <project_vertex>", "#include <project_vertex>\nvCY = (modelMatrix * vec4(transformed, 1.)).y;");
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vCY;").replace("#include <color_fragment>", "#include <color_fragment>\nfloat sill = smoothstep(.42, .39, vCY); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012), sill);")
    .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .8, sill);").replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= 1. - sill;")
    .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\nmaterial.clearcoat *= 1. - sill;"); }; return m; };
// צל מגע: כהה מתחת למכונית וסביב הגלגלים, ונמוג החוצה
let contactT = null;
function contactTex() {
  if (contactT) return contactT; const c = document.createElement("canvas"); c.width = 128; c.height = 224; const x = c.getContext("2d");
  if ("filter" in x) { x.filter = "blur(9px)"; x.fillStyle = "rgba(0,0,0,.92)"; x.fillRect(24, 26, 80, 172); x.filter = "blur(4px)"; x.fillStyle = "#000"; for (const a of [22, 92]) for (const b of [42, 150]) x.fillRect(a, b, 14, 30); }
  else { x.fillStyle = "rgba(0,0,0,.09)"; for (let k = 0; k < 24; k++) x.fillRect(6 + k, 8 + k, 116 - 2 * k, 208 - 2 * k); }   // ספארי: בלי filter, מטשטשים בשכבות
  return contactT = new THREE.CanvasTexture(c);
}
export function dressCar(src, paint, shadow) {
  const blobMat = new THREE.MeshBasicMaterial({ map: contactTex(), transparent: true, depthWrite: false });
  const g = new THREE.Group(), body = new THREE.Group(), c = src;
  c.traverse(o => { if (!o.isMesh) return; o.castShadow = shadow; o.receiveShadow = false; const n = o.material.name || "";
    if (/Paint|Panel/.test(n)) o.material = low(new THREE.MeshPhysicalMaterial({ color: paint, metalness: .55, roughness: .3, clearcoat: 1, clearcoatRoughness: .12, envMapIntensity: .95 }));
    else if (/Glass/.test(n)) { o.material = o.material.clone(); o.material.color.set("#0e1318"); o.material.transparent = false; o.material.metalness = .9; o.material.roughness = .05; }
    else if (/^Tire/.test(n)) o.material = new THREE.MeshStandardMaterial({ color: "#0b0b0c", roughness: .92 });   // צמיג שחור
    else if (/^Rim/.test(n)) o.material = new THREE.MeshStandardMaterial({ color: "#4a4d52", metalness: .9, roughness: .35 });
    else if (!n) o.material = new THREE.MeshStandardMaterial({ color: "#0c0d0f", roughness: .7 });   // גומי מסביב לשמשות
    else if (/Mirror/.test(n)) o.material = new THREE.MeshStandardMaterial({ color: "#15181c", metalness: .9, roughness: .15 });
    else o.material = o.material.clone(); });
  // true = מדידה מדויקת לפי הקודקודים. בלי זה הגלגלים המסובבים נמדדים גדולים מדי והמכונית מרחפת
  const V = () => new THREE.Vector3(), bb = new THREE.Box3().setFromObject(c, true), sz = bb.getSize(V());
  c.scale.setScalar(4.6 / Math.max(sz.x, sz.z)); if (sz.x > sz.z) c.rotation.y = Math.PI / 2;
  const b2 = new THREE.Box3().setFromObject(c, true), m = b2.getCenter(V()); c.position.sub(new THREE.Vector3(m.x, b2.min.y, m.z));
  body.add(c); g.add(body);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 6.1).rotateX(-Math.PI / 2), blobMat); blob.position.y = .045; blob.renderOrder = 1; g.add(blob);
  g.userData.size = b2.getSize(V());
  return g;   // children[0] = הגוף (אפשר להטות אותו), children[1] = הצל הרך
}
