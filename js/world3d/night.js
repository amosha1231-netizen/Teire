// לילה גשום: ירח ועננים, חלונות ופנסים דולקים, שלטי ניאון, גשם, וקרקע רטובה שמשקפת.
// מדליקים בכפתור הירח שבמסך (main.js). ביום אין לכל זה שום מחיר: השיידרים נבנים מחדש רק במעבר (level.n ב-real.js).
import * as THREE from "../../vendor/three/three.module.min.js";
import { level, lamps, time } from "./real.js";
import { tex } from "./build.js";

const KEY = "teire.w3.night"; // לביקור הזה בלבד: תמיד מתחילים ביום, כי הלילה כבד יותר
export const isNight = () => level.n === 1;
export function readNight() { let v = "0"; try { v = sessionStorage.getItem(KEY) || "0"; } catch { /* מצב פרטי */ } level.n = v === "1" ? 1 : 0; }
export function saveNight(on) { level.n = on ? 1 : 0; try { sessionStorage.setItem(KEY, on ? "1" : "0"); } catch { /* מצב פרטי */ } }

// שלטי ניאון רק במקומות של משחק ושוק. לא ליד מקומות קדושים
const NEON = { shuk: "#ff4f8b", race: "#29d3ff", swipe: "#ffb52e", piano: "#c26bff", kdima: "#5dff9b", debate: "#ff7a3c", duel: "#29d3ff", "crown-heights": "#ff4f8b", sea: "#29d3ff", olama: "#5dff9b", library: "#ffb52e" };
function sign(text, c) {
  const S = 2, cv = document.createElement("canvas"); let x = cv.getContext("2d"); const F = `800 ${44 * S}px Rubik, Arial, sans-serif`; x.font = F; const w = cv.width = Math.ceil(x.measureText(text).width) + 56 * S, h = cv.height = 84 * S;
  x = cv.getContext("2d"); x.fillStyle = "#0b0d14"; x.fillRect(0, 0, w, h); x.font = F; x.textAlign = "center"; x.textBaseline = "middle"; x.lineJoin = "round"; x.strokeStyle = c; x.shadowColor = c;
  for (const [b, l] of [[26, 5], [12, 4]]) { x.shadowBlur = b * S; x.lineWidth = l * S; x.strokeRect(12 * S, 12 * S, w - 24 * S, h - 24 * S); x.strokeText(text, w / 2, h / 2 + 3 * S); }
  x.shadowBlur = 0; x.fillStyle = "#fff"; x.fillText(text, w / 2, h / 2 + 3 * S); const t = tex(cv, true, false), H = .95, W = H * w / h;
  const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(1.25, 1.25, 1.25), toneMapped: true }), iron = new THREE.MeshStandardMaterial({ color: "#1c1f26", metalness: .7, roughness: .4 });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), m), back = face.clone(); face.position.set(0, 2.9, .05); back.position.set(0, 2.9, -.05); back.rotation.y = Math.PI; g.add(face, back);
  for (const q of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.035, .045, 2.45, 6), iron); p.position.set(q * W * .4, 1.22, 0); g.add(p); }
  return g;
}

// נקרא בסוף בניית העולם. B.lights = כל הפנסים והאש שנבנו
export function nightWorld(S, spots, B, T, height, free) {
  const L = [], add = (x, y, z, c, p, h = 1) => { if (!L.some(q => Math.hypot(q.x - x, q.z - z) < 3.2 && Math.abs(q.y - y) < 3)) L.push({ x, y, z, c: new THREE.Color(c), p, h }); };
  const g = new THREE.Group(); g.visible = false; S.add(g);
  for (const s of spots) { const c = NEON[s.id]; if (!c || s.exit) continue; const n = sign(T(s.name), c), o = [-3.4, 3.4, -4.6, 4.6].find(q => free(s.dx + q, s.dz)); if (o === undefined) continue; n.position.set(s.dx + o, height(s.dx + o, s.dz), s.dz); n.rotation.y = o < 0 ? .22 : -.22; g.add(n); add(s.dx + o, n.position.y + 2.9, s.dz + .7, c, .95, 0); }
  for (const s of spots) if (!NEON[s.id] && s.kind !== "ship") add(s.dx, height(s.dx, s.dz) + 2.7, s.dz + .3, "#ffb765", .75, 0); // אור חם ליד כל כניסה
  for (const q of B.lights) add(...q, "#ffb765", 1.7);
  for (const f of B.fx) if (f.kind === "fire") add(f.at[0], f.at[2] + 1, f.at[1], "#ff8a3a", 2.2);
  // הילה סביב כל פנס: האור שתלוי באוויר הלח
  const H = L.filter(q => q.h), geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(H.flatMap(q => [q.x, q.y, q.z]), 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(H.flatMap(q => q.c.toArray()), 3));
  const halo = new THREE.Points(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { px: { value: 600 } }, vertexShader: "attribute vec3 color;varying vec3 c;varying float f;uniform float px;void main(){c=color;vec4 p=modelViewMatrix*vec4(position,1.);f=1.-smoothstep(60.,170.,-p.z);p.z+=.35;gl_Position=projectionMatrix*p;gl_PointSize=min(px*3.6/max(-p.z,.5),700.);}", fragmentShader: "varying vec3 c;varying float f;void main(){float d=length(gl_PointCoord-.5)*2.;float a=pow(max(1.-d,0.),2.6);gl_FragColor=vec4(c*a*f*.42,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" }));
  halo.frustumCulled = false; halo.renderOrder = 4; g.add(halo); return { g, L, halo };
}

// הפנסים הקרובים לשחקן נכנסים לשיידרים של כל החומרים
export function pickLamps(N, P, yaw) {
  const cx = P.x - Math.sin(yaw) * 7, cz = P.z - Math.cos(yaw) * 7, n = lamps.pos.value.length, a = N.L; for (const q of a) q.d = Math.hypot(q.x - cx, q.z - cz); a.sort((p, q) => p.d - q.d);
  for (let i = 0; i < n; i++) { const q = a[i], v = lamps.pos.value[i]; if (!q) { v.set(0, -99, 0, 0); continue; } v.set(q.x, q.y, q.z, q.p * (1 - Math.min(1, Math.max(0, (q.d - 38) / 16)))); lamps.col.value[i].copy(q.c); }
}

// גשם: פסים דקים בקופסה שזזה עם המצלמה, הכול בכרטיס המסך
export function makeRain(n) {
  const g = new THREE.InstancedBufferGeometry(), s = new Float32Array(n * 3); for (let i = 0; i < s.length; i++) s[i] = Math.random();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute("seed", new THREE.InstancedBufferAttribute(s, 3)); g.instanceCount = n;
  const N = lamps.pos.value.length, m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { t: time, L: lamps.pos, C: lamps.col },
    vertexShader: `attribute vec3 seed;uniform float t;uniform vec4 L[${N}];uniform vec3 C[${N}];varying vec3 c;varying float a;
      void main(){vec3 B=vec3(26.,15.,26.),v=vec3(1.1,-(15.+seed.x*5.),.5);vec3 p=mod(seed*B*vec3(7.3,1.,3.1)+v*t-cameraPosition,B)-B*.5+cameraPosition;
      c=vec3(.10,.13,.19);for(int i=0;i<${N};i++){vec3 d=L[i].xyz-p;c+=C[i]*L[i].w*1.5/(1.+dot(d,d)*.35);}
      vec3 e=p-cameraPosition;float z=length(e);a=smoothstep(.8,2.5,z)*(1.-smoothstep(9.,13.,z));vec3 u=normalize(v),r=normalize(cross(e,u));p+=u*position.y*(.42+seed.y*.3)+r*position.x*(.0026+z*.0005);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
    fragmentShader: "varying vec3 c;varying float a;void main(){gl_FragColor=vec4(c*a*.34,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}" }));
  m.frustumCulled = false; m.renderOrder = 5; return m;
}
