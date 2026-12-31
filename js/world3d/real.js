// ריאליזם: תוספות לחומרים הרגילים של three.js, כדי שהעולם לא ייראה "פלסטיק".
//   קיר: כתמי גיל, נזילות ולכלוך ליד הקרקע. קרקע: דשא, חצץ ובליטות. עלים: אור שעובר דרכם.
//   אנשים: שפת אור ועור רך. מים: רדוד ועמוק, קצף בחוף והשתקפות לפי הזווית.
//   לכולם: ערפל אוויר שמוזהב לכיוון השמש, וצללי עננים שזזים.
// הכול בתוך השיידר (בלי מעברי ציור נוספים), ולכן מתאים גם לטלפון. ההצללה בפינות (AO) רק באיכות מלאה.
import * as THREE from "../../vendor/three/three.module.min.js";
import { Pass, FullScreenQuad } from "../../vendor/three/Pass.js";
const { floor } = Math;
import { materials, tex, rnd } from "./build.js";

export const time = { value: 0 };
export const level = { v: 2, n: 0 }; // כמו האיכות ב-main.js: 2 = הכול, 1 = טלפון (פחות דגימות), 0 = חסכוני (רק ערפל)
// לילה (night.js): n=1 ב-level. הפנסים הקרובים, ופנסי הרכב (מיקום+עוצמה, כיוון)
export const lamps = { pos: { value: [] }, col: { value: [] }, car: { value: new THREE.Vector4(0, -99, 0, 0) }, dir: { value: new THREE.Vector3(0, 0, 1) }, mir: { value: null }, mm: { value: new THREE.Matrix4() }, on: { value: 0 } };
export const initLamps = n => { while (lamps.pos.value.length < n) { lamps.pos.value.push(new THREE.Vector4(0, -99, 0, 0)); lamps.col.value.push(new THREE.Color(0, 0, 0)); } };
const NHEAD = n => `
uniform vec4 rL[${n}];uniform vec3 rLc[${n}];uniform vec4 rCar;uniform vec3 rCarD;uniform sampler2D rMir;uniform mat4 rMm;uniform float rMon;float rPud=0.;
`;
// חלונות: היכן שהמרקם "מתכתי" (זכוכית). קרקע: רטובה, ובשקעים שלוליות
const NSURF = {
  wall: w => w ? `
#ifdef USE_METALNESSMAP
{ float gl=smoothstep(.55,.75,texture2D(metalnessMap,vMetalnessMapUv).b);vec2 ce=floor(vMetalnessMapUv*${w}.)+floor(vR.xz/37.)*7.;float h=fract(sin(dot(ce,vec2(12.99,78.23)))*43758.5);
  totalEmissiveRadiance+=mix(vec3(1.,.50,.17),vec3(1.,.72,.40),fract(h*7.))*gl*step(${w > 1 ? ".62" : ".34"},h)*(.35+.65*fract(h*13.))*(.7+.6*texture2D(rN,vR.xy*.4+vR.z*.3).r)*${w > 1 ? ".55" : ".95"}; }
#endif
diffuseColor.rgb*=.86;roughnessFactor*=.72;` : "diffuseColor.rgb*=.86;roughnessFactor*=.72;",
  ground: () => `{ float up=smoothstep(.93,.985,normalize((vec4(vNormal,0.)*viewMatrix).xyz).y);rPud=smoothstep(.45,.56,texture2D(rN,vR.xz*.031).r*.72+texture2D(rN,vR.xz*.13).r*.28)*up;
    diffuseColor.rgb*=mix(.60,.40,rPud);roughnessFactor=mix(.60,.10,rPud);vec3 rp=texture2D(rB,vR.xz*.9+vec2(rT*.31,-rT*.23)).xyz+texture2D(rB,vR.zx*.7+vec2(-rT*.27,rT*.19)).xyz-1.;
    normal=normalize(mix(normal,normalize(vNormal+(viewMatrix*vec4(rp.x,0.,rp.y,0.)).xyz*.07),.40+rPud*.55)); }`,
  leaf: () => "roughnessFactor*=.7;", plain: () => "roughnessFactor*=.8;", man: () => "", water: () => "diffuseColor.rgb*=.5;",
};
const NLIT = (n, kind) => `{ vec3 wN=normalize((vec4(normal,0.)*viewMatrix).xyz),wV=normalize(cameraPosition-vR),wR=reflect(-wV,wN);
  for(int i=0;i<${n};i++){ vec3 d=rL[i].xyz-vR;float q=dot(d,d);vec3 l=d*inversesqrt(q+.001);vec3 e=rLc[i]*rL[i].w;
    reflectedLight.directDiffuse+=diffuseColor.rgb*e*2.6/(1.+q*.10)*max(dot(wN,l)*.75+.25,0.)*(1.-smoothstep(300.,900.,q));
    ${/ground|water/.test(kind) ? `float s=max(dot(wR,l),0.);reflectedLight.directSpecular+=e*(pow(s,${kind === "water" ? "180." : "mix(28.,700.,rPud)"})*${kind === "water" ? "1.2" : "mix(.05,1.5,rPud)"});` : ""} }
  if(rCar.w>0.){ vec3 d=vR-rCar.xyz;float q=dot(d,d);vec3 l=d*inversesqrt(q+.001);float c=smoothstep(.80,.985,dot(l,rCarD));reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,.93,.80)*rCar.w*c*9./(1.+q*.022)*max(dot(wN,-l)*.6+.4,0.)*smoothstep(.2,1.4,q); } }`;
// השתקפות של הרחוב בקרקע הרטובה (מחשב): אותה מצלמה הפוכה של המים
const NMIR = "if(rMon>0.){vec4 k=rMm*vec4(vR,1.);vec2 u=k.xy/k.w+(normal.xy-normalize(vNormal).xy)*.10;float f=pow(1.-max(dot(normal,normalize(vViewPosition)),0.),3.);outgoingLight=mix(outgoingLight,texture2D(rMir,clamp(u,.002,.998)).rgb,(rPud*(.22+.70*f)+(1.-rPud)*f*.16)*rMon);}";
const NFOG = n => `
{ vec3 ry=vR-cameraPosition;float dd=length(ry);vec3 rd=ry/dd;float f=max(1.-exp(-dd*.0055*(.35+.9*exp(-max(vR.y,0.)*.05))),smoothstep(fogNear,fogFar,dd));if(fogNear>1000.)f=0.;
  gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(.095,.088,.115),f*FOGK);
#if RL>1
  // האור שהגשם והאדים מפזרים בדרך אל העין (פתרון סגור לכל פנס)
  for(int i=0;i<${n};i++){vec3 q=cameraPosition-rL[i].xyz;float b=dot(rd,q),s=inversesqrt(max(dot(q,q)-b*b,.05));gl_FragColor.rgb+=rLc[i]*rL[i].w*s*(atan((dd+b)*s)-atan(b*s))*.016;}
#endif
}
`;
const HEAD = `
varying vec3 vR,vB;varying float vG;uniform float rT;uniform vec3 rSun;uniform sampler2D rN,rB;
float rCloud(){
#if !defined(USE_FOG) || RL<1
return 1.;
#elif RL<2
return mix(.50,1.,smoothstep(.40,.56,texture2D(rN,vR.xz*.0021+vec2(rT*.0011,rT*.0006)).b));
#else
return mix(.50,1.,smoothstep(.40,.56,texture2D(rN,vR.xz*.0021+vec2(rT*.0011,rT*.0006)).b*.65+texture2D(rN,vR.xz*.009).r*.35));
#endif
}
`;
const FOG = `
{ vec3 ry=vR-cameraPosition;float dd=length(ry);float s=pow(max(dot(ry/dd,rSun),0.),5.);
  float f=fogNear>1000.?0.:max(1.-exp(-dd*.0019*(.30+.90*exp(-max(vR.y,0.)*.07))),smoothstep(fogNear,fogFar,dd));
  gl_FragColor.rgb=mix(gl_FragColor.rgb,mix(vec3(.66,.72,.78),vec3(1.12,.86,.58),s*.8),f*FOGK); }
`;
const NRM = {
  wall: `{ vec3 an=abs(normalize(cross(dFdx(vR),dFdy(vR))));vec2 q=an.y>.7?vR.xz:an.x>an.z?vR.zy:vR.xy;vec3 b=texture2D(rB,q*.9).xyz*2.-1.;float fd=1.-smoothstep(6.,34.,length(vViewPosition));
    vec3 w=an.y>.7?vec3(b.x,0.,b.y):an.x>an.z?vec3(0.,b.y,b.x):vec3(b.x,b.y,0.);normal=normalize(normal+(viewMatrix*vec4(w,0.)).xyz*.42*fd); }`,
};
const COL = {
  wall: `{ vec2 u=abs(normalize(cross(dFdx(vR),dFdy(vR))).y)>.8?vR.xz*vec2(1.,3.):vec2(vR.x+vR.z,vR.y);
#if RL>1
float a=texture2D(rN,u*.031).r,b=texture2D(rN,u*vec2(.31,.024)+.37).r,c=texture2D(rN,u*.37).g;
#else
float a=texture2D(rN,u*.031).r,b=texture2D(rN,u*vec2(.31,.024)+.37).r,c=.45;
#endif

    diffuseColor.rgb*=mix(.70,1.22,a)*mix(.84,1.14,c);
    diffuseColor.rgb*=mix(vec3(1.),vec3(.62,.56,.47),smoothstep(.47,.70,b)*.55);
    float g=1.-smoothstep(0.,1.7,vG+(a-.45)*2.2);diffuseColor.rgb*=mix(vec3(1.),vec3(.52,.47,.37),g*.70)*mix(.62,1.,smoothstep(-.05,.42,vG)); }`,
  ground: `{ float gr=smoothstep(.02,.16,(diffuseColor.g-diffuseColor.r)/max(diffuseColor.g,.02)+(texture2D(rN,vR.xz*.13).r-.45)*.30);
    float fd=1.-smoothstep(14.,70.,length(vR-cameraPosition));
#if RL>1
vec3 t=texture2D(rTurf,vR.xz*.42).rgb*.6+texture2D(rTurf,vR.zx*.171).rgb*.4,p=texture2D(rGrav,vR.xz*.36).rgb*.62+texture2D(rGrav,vR.zx*.147).rgb*.38;
#else
vec3 t=texture2D(rTurf,vR.xz*.42).rgb,p=texture2D(rGrav,vR.xz*.36).rgb;
#endif

    diffuseColor.rgb*=mix(vec3(1.),mix(p*1.72,t*2.5,gr),fd*.92);
    if(rPh>.5){ vec3 gn=abs(normalize(cross(dFdx(vR),dFdy(vR))));float st=smoothstep(.13,.34,1.-gn.y);
      if(st>.01){ vec2 q=gn.x>gn.z?vR.zy:vR.xy;vec3 k=texture2D(rRock,q*.13).rgb*2.;float l=dot(diffuseColor.rgb,vec3(.3,.5,.2));diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb,vec3(l)*vec3(1.22,1.,.78),.6)*k,st*.9); } }
    if(vR.y<.05){ vec2 q=vR.xz*.16;float k=abs(texture2D(rN,q+rT*.012).r-texture2D(rN,q*1.3-rT*.010).r);diffuseColor.rgb*=.72;diffuseColor.rgb+=vec3(.30,.42,.38)*pow(max(1.-k*7.,0.),4.)*smoothstep(.05,-.35,vR.y)*smoothstep(-2.6,-.3,vR.y); } }`,
};
NRM.man = `{ float sk=smoothstep(.04,.16,diffuseColor.r-diffuseColor.b)*smoothstep(.5,.72,diffuseColor.g/max(diffuseColor.r,.01));vec3 b=texture2D(rB,vB.xy*vec2(.95,.42)+vB.z*.6).xyz*2.-1.;vec3 b2=texture2D(rB,vB.xy*7.+vB.z*5.).xyz*2.-1.;normal=normalize(normal+vec3(b.x,b.y,0.)*.34*(1.-sk)+vec3(b2.xy,0.)*mix(.03,.03,sk)); }`;
COL.man = `diffuseColor.rgb*=mix(.88,1.10,texture2D(rN,vB.xy*vec2(.9,.4)+vB.z*.6).r)*mix(.96,1.03,texture2D(rN,vB.xy*9.+vB.z*7.).g);`;
const LIT = {
  leaf: `{ vec3 V=normalize(vViewPosition),L=(viewMatrix*vec4(rSun,0.)).xyz;float t=pow(max(dot(-V,L),0.),3.);reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.10,1.,.42)*(t*.95+.10)*rc; }`,
  man: `{ vec3 V=normalize(vViewPosition),L=(viewMatrix*vec4(rSun,0.)).xyz;float nl=dot(normal,L),fr=pow(1.-max(dot(normal,V),0.),3.);
    float sk=smoothstep(.04,.16,diffuseColor.r-diffuseColor.b)*smoothstep(.5,.72,diffuseColor.g/max(diffuseColor.r,.01));reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(.95,.34,.20)*(clamp((nl+.45)/1.45,0.,1.)-clamp(nl,0.,1.))*.75*sk;
    reflectedLight.indirectDiffuse+=(diffuseColor.rgb*.5+.12)*vec3(.62,.76,1.)*fr*(.55+.45*(viewMatrix*vec4(0.,1.,0.,0.)).y); }`,
};
let shared = null;
// מרקם צפוף לקרקע: כיוון = דשא (קווים) או חצץ (אבנים עם צל). הממוצע אפור 50%, כי מכפילים בו את צבע הקרקע
function groundTex(turf) {
  const n = 512, c = document.createElement("canvas"); c.width = c.height = n; const x = c.getContext("2d"); x.fillStyle = turf ? "#8f8f86" : "#c9c4bb"; x.fillRect(0, 0, n, n);
  const wrap = (X, Y, r, f) => { for (const i of [0, X < r ? n : X > n - r ? -n : 0]) for (const j of [0, Y < r ? n : Y > n - r ? -n : 0]) { if ((i || j) || true) { x.save(); x.translate(X + i, Y + j); f(); x.restore(); } if (!j && Y >= r && Y <= n - r) break; } };
  if (turf) for (let i = 0; i < 9500; i++) { const v = 62 + rnd() * 170 | 0, l = 7 + rnd() * 15, a = rnd() * 6.3, w = .8 + rnd() * 1.3; wrap(rnd() * n, rnd() * n, 24, () => { x.rotate(a); x.strokeStyle = `rgba(${v * .96 | 0},${v},${v * .74 | 0},.75)`; x.lineWidth = w; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(l * .5, l * .22, l, 0); x.stroke(); }); }
  else {
    // אדמה מפוררת: כתמים רכים, גרגרים, ופה ושם אבן קטנה בעלת פינות
    for (let i = 0; i < 260; i++) { const r = 12 + rnd() * 46, v = rnd() < .5 ? "70,56,40" : "250,244,230", A = .05 + rnd() * .10; wrap(rnd() * n, rnd() * n, 60, () => { const g = x.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, `rgba(${v},${A})`); g.addColorStop(1, `rgba(${v},0)`); x.fillStyle = g; x.fillRect(-r, -r, 2 * r, 2 * r); }); }
    for (let i = 0; i < 15000; i++) { x.fillStyle = rnd() < .55 ? `rgba(66,52,36,${rnd() * .34})` : `rgba(255,250,238,${rnd() * .34})`; x.fillRect(rnd() * n, rnd() * n, .7 + rnd() * 1.7, .7 + rnd() * 1.4); }
    for (let i = 0; i < 520; i++) { const r = 1.4 + rnd() * rnd() * rnd() * 9, v = 150 + rnd() * 80 | 0, w = rnd() * 16 - 6, m = 5 + floor(rnd() * 3), P = [...Array(m)].map((_, k) => { const t = (k + rnd() * .6) / m * 6.283, q = r * (.7 + rnd() * .4); return [Math.cos(t) * q, Math.sin(t) * q * .8]; }), poly = (k, ox, oy) => { x.beginPath(); P.forEach((p, j) => x[j ? "lineTo" : "moveTo"](p[0] * k + ox, p[1] * k + oy)); x.fill(); };
      wrap(rnd() * n, rnd() * n, 14, () => { x.fillStyle = "rgba(40,31,21,.36)"; poly(1.12, r * .22, r * .26); x.fillStyle = `rgb(${v + w | 0},${v},${v - w | 0})`; poly(1, 0, 0); x.fillStyle = "rgba(255,250,238,.16)"; poly(.6, -r * .14, -r * .14); }); }
  }
  return tex(c);
}
// צילומים של אדמה, דשא וסלע במקום הציור (photos.js). אותו ממוצע בהירות, ולכן הצבעים של המפה נשמרים
let pending = null;
export function groundPhotos(soil, turf, rock) { pending = [soil, turf, rock]; if (shared) { shared.rGrav.value = soil; shared.rTurf.value = turf; shared.rRock.value = rock; shared.rPh.value = 1; } }
export function realize(mat, kind, sun) {
  if (!mat || !mat.isMeshStandardMaterial || mat.userData.real) return mat;
  const M = materials(1); shared = shared || { rT: time, rSun: { value: sun }, rN: { value: M.noise }, rB: { value: M.noiseN }, rTurf: { value: null }, rGrav: { value: null }, rRock: { value: null }, rPh: { value: 0 } }; if (pending) groundPhotos(...pending);
  if (kind === "ground" && !shared.rTurf.value) { shared.rTurf.value = groundTex(true); shared.rGrav.value = shared.rRock.value = groundTex(false); }
  const prev = mat.onBeforeCompile, key = kind + "|" + prev.toString(); mat.userData.real = kind; mat.customProgramCacheKey = () => level.v + "n" + level.n + (mat.userData.win || 0) + (mat.userData.flake || 0) + key;
  mat.onBeforeCompile = (s, r) => {
    prev.call(mat, s, r); Object.assign(s.uniforms, shared); const flake = mat.userData.flake && level.v ? "{ vec3 c=floor(vB*230.);vec3 h=fract(sin(vec3(dot(c,vec3(12.9,78.2,37.7)),dot(c,vec3(39.3,11.1,83.1)),dot(c,vec3(73.1,52.2,9.1))))*43758.5)-.5;normal=normalize(normal+h*.22*(1.-smoothstep(3.,14.,length(vViewPosition)))); }" : ""; const N = level.n && Math.min(lamps.pos.value.length, [3, 5, 8][level.v]), fog = (N ? NFOG(N) : FOG).replace("FOGK", kind === "water" ? ".85" : "1.");
    // גם ביום: three שומר את שתי הגרסאות של השיידר, ומשתמש לשתיהן באותם משתנים
    Object.assign(s.uniforms, { rL: lamps.pos, rLc: lamps.col, rCar: lamps.car, rCarD: lamps.dir, rMir: lamps.mir, rMm: lamps.mm, rMon: lamps.on });
    s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\nvarying vec3 vR,vB;varying float vG;${kind === "wall" ? "attribute float aG;" : ""}`)
      .replace("#include <project_vertex>", `#include <project_vertex>\nvB=position;{vec4 w=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nw=instanceMatrix*w;\n#endif\nvR=(modelMatrix*w).xyz;vG=${kind === "wall" ? "aG" : "9."};}`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n#define RL ${level.v}\n` + HEAD + (N ? NHEAD(N) : "") + (kind === "ground" ? "uniform sampler2D rTurf,rGrav,rRock;uniform float rPh;" : ""))
      .replace("#include <color_fragment>", "#include <color_fragment>\n" + (level.v ? COL[kind] || "" : ""))
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + (level.v > (kind === "wall" ? 1 : 0) ? NRM[kind] || "" : "") + flake)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n" + (N ? `#ifdef USE_FOG\n${NSURF[kind](mat.userData.win)}\n#endif\n` : ""))
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>\nfloat rc=rCloud();reflectedLight.directDiffuse*=rc;reflectedLight.directSpecular*=rc;${level.v ? LIT[kind] || "" : ""}${N ? `\n#ifdef USE_FOG\n${NLIT(N, kind)}\n#endif\n` : ""}`)
      .replace("#include <opaque_fragment>", (N && kind === "ground" && level.v > 1 ? "#ifdef USE_FOG\n" + NMIR + "\n#endif\n" : "") + "#include <opaque_fragment>\n#ifdef USE_FOG\n" + fog + "#endif\n").replace("#include <fog_fragment>", "");
  };
  mat.needsUpdate = true; return mat;
}
// כל מה שבסצנה. מה שיש לו גובה מעל הקרקע (aG) הוא מבנה
export function realizeAll(root, sun) {
  root.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material)) realize(m, o.isSkinnedMesh ? "man" : m.alphaTest > 0 ? "leaf" : o.geometry.attributes.aG ? "wall" : "plain", sun); });
}

// ---------- הצללה בפינות (SSAO) מתוך מפת העומק. חצי רזולוציה, טשטוש ששומר על קצוות ----------
const VS = "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";
const DEPTH = "uniform sampler2D tDepth;uniform vec2 nf,pj;varying vec2 vUv;float vz(vec2 u){float d=texture2D(tDepth,u).x;return nf.x*nf.y/(nf.y-d*(nf.y-nf.x));}vec3 vp(vec2 u){vec2 R=vec2(textureSize(tDepth,0));u=(floor(u*R)+.5)/R;float z=vz(u);return vec3((u*2.-1.)*pj*z,-z);}";
// ובאותו מעבר גם קרני אור מהשמש וטשטוש תנועה ברכיבה (move = כמה חזק)
export class AOPass extends Pass {
  constructor(cam, sun) {
    super(); this.cam = cam; this.nf = { value: new THREE.Vector2() }; this.pj = { value: new THREE.Vector2() }; this.px = { value: new THREE.Vector2() }; this.d = { value: null };
    const u = () => ({ tDepth: this.d, nf: this.nf, pj: this.pj, px: this.px }), o = { type: THREE.UnsignedByteType, depthBuffer: false }; this.a = new THREE.WebGLRenderTarget(2, 2, o); this.b = new THREE.WebGLRenderTarget(2, 2, o);
    const m = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
    this.m1 = m(u(), DEPTH + `uniform vec2 px;void main(){vec3 p=vp(vUv);if(-p.z>90.){gl_FragColor=vec4(1.);return;}
      vec3 r=vp(vUv+vec2(px.x,0.))-p,l=p-vp(vUv-vec2(px.x,0.)),t=vp(vUv+vec2(0.,px.y))-p,b=p-vp(vUv-vec2(0.,px.y));vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b));
      float R=1.15,k=min(R/(-p.z)/pj.y*.5,.16),a0=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283,s=0.;
      for(int i=0;i<14;i++){float f=(float(i)+.5)/14.,a=a0+f*24.;vec2 o=vec2(cos(a)*pj.y/pj.x,sin(a))*k*f;vec3 v=vp(vUv+o)-p;float q=dot(v,v);s+=max(0.,dot(v,n)-.012*-p.z*.12-.015)/(q+.05)*max(0.,1.-q/(R*R));}
      gl_FragColor=vec4(vec3(clamp(1.-s*.26,0.,1.)),1.);}`);
    this.m2 = m({ ...u(), tA: { value: this.a.texture } }, DEPTH + `uniform vec2 px;uniform sampler2D tA;void main(){float z=vz(vUv),s=0.,w=0.;for(int i=-2;i<2;i++)for(int j=-2;j<2;j++){vec2 u=vUv+(vec2(float(i),float(j))+.5)*px;float k=1./(.02+abs(vz(u)-z)/z);s+=texture2D(tA,u).r*k;w+=k;}gl_FragColor=vec4(vec3(s/w),1.);}`);
    this.m3 = m({ tC: { value: null }, tA: { value: this.b.texture } }, DEPTH + `uniform sampler2D tC,tA,tR;uniform float ray,mb;uniform mat4 inv,pv;void main(){vec4 c=texture2D(tC,vUv);
      if(mb>0.){vec3 p=vp(vUv);vec4 q=pv*(inv*vec4(p,1.));vec2 v=(vUv-q.xy/q.w*.5-.5)*mb*smoothstep(9.,16.,-p.z);float l=length(v);if(l>.045)v*=.045/l;for(int i=1;i<8;i++)c+=texture2D(tC,vUv-v*float(i)/7.);c/=8.;}
      c.rgb+=texture2D(tR,vUv).rgb*vec3(1.,.86,.62)*ray;float a=texture2D(tA,vUv).r;float l=dot(c.rgb,vec3(.3,.59,.11));gl_FragColor=vec4(c.rgb*mix(vec3(1.),mix(vec3(a*.96,a*.98,a),vec3(1.),smoothstep(1.2,3.,l)),1.),c.a);}`);
    this.c = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false }); this.move = 0; this.rays = 1; this.prev = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.sun = sun;
    this.m4 = m({ ...u(), tC: { value: null }, sp: { value: new THREE.Vector2() } }, DEPTH + `uniform sampler2D tC;uniform vec2 sp;void main(){vec2 d=(sp-vUv)/28.*.85,u=vUv+d*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));vec3 s=vec3(0.);float w=1.;
      for(int i=0;i<28;i++){vec2 q=clamp(u,0.,1.);if(texture2D(tDepth,q).x>.99999)s+=clamp(texture2D(tC,q).rgb-.62,0.,1.6)*w;w*=.955;u+=d;}gl_FragColor=vec4(s/28.,1.);}`);
    Object.assign(this.m3.uniforms, u(), { tR: { value: this.c.texture }, ray: { value: 0 }, mb: { value: 0 }, inv: { value: new THREE.Matrix4() }, pv: { value: this.prev } });
    this.q = new FullScreenQuad();
  }
  setSize(w, h) { const W = Math.max(2, w >> 1), H = Math.max(2, h >> 1); this.a.setSize(W, H); this.b.setSize(W, H); this.c.setSize(W, H); this.px.value.set(1 / W, 1 / H); }
  render(r, write, read) {
    const c = this.cam; this.d.value = read.depthTexture; this.nf.value.set(c.near, c.far); const t = Math.tan(c.fov * Math.PI / 360); this.pj.value.set(t * c.aspect, t);
    const go = (m, to) => { this.q.material = m; r.setRenderTarget(to); this.q.render(r); }; go(this.m1, this.a); go(this.m2, this.b);
    // השמש על המסך. הקרניים נראות רק כשמסתכלים לכיוון שלה
    const U = this.m3.uniforms, f = this.f = this.f || new THREE.Vector3(), s = this.s = this.s || new THREE.Vector4(); this.vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); c.getWorldDirection(f);
    const k = Math.max(0, f.x * this.sun.x + f.z * this.sun.z - .1) * .34 * this.rays; U.ray.value = k; if (k > 0) { s.set(this.sun.x, this.sun.y, this.sun.z, 0).applyMatrix4(this.vp); this.m4.uniforms.sp.value.set(s.x / s.w * .5 + .5, Math.min(s.y / s.w * .5 + .5, 1.6)); this.m4.uniforms.tC.value = read.texture; go(this.m4, this.c); }
    U.mb.value = this.move; U.inv.value.copy(c.matrixWorld);
    this.m3.uniforms.tC.value = read.texture; go(this.m3, this.renderToScreen ? null : write); this.prev.copy(this.vp);
  }
  dispose() { this.a.dispose(); this.b.dispose(); this.c.dispose(); this.m4.dispose(); this.m1.dispose(); this.m2.dispose(); this.m3.dispose(); this.q.dispose(); }
}
