// תיאור העולמות: מפת ארץ ישראל והערים. כאן קובעים איפה יש ים, הרים ודרכים, ואיזה מבנה עומד בכל מקום.
// המקומות עצמם, השמות והקישורים מגיעים מ-js/city.js ומ-js/towns.js. המידות כאן הן בפיקסלים של המפה, כמו שם.
// מקום חדש שמוסיפים למפה מופיע כאן לבד (בניין "hall"), ואפשר לבחור לו מבנה אחר ב-KIND.
import * as THREE from "../../vendor/three/three.module.min.js";
import { KINDS, box, rnd, fbm } from "./build.js";

export const K = .22; // מטרים לפיקסל
const { hypot, min, max, abs, sin, cos, PI } = Math;
const seg = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = max(0, min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return hypot(x - a[0] - dx * t, y - a[1] - dy * t); };
const line = (x, y, p) => { let d = 1e9; for (let i = 1; i < p.length; i++) d = min(d, seg(x, y, p[i - 1], p[i])); return d; };
function poly(x, y, p) { let d = 1e9, c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { d = min(d, seg(x, y, p[j], p[i])); if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; } return c ? d : -d; }
const ellipse = (x, y, cx, cy, rx, ry) => (1 - hypot((x - cx) / rx, (y - cy) / ry)) * min(rx, ry);
const bump = (x, y, cx, cy, r) => { const t = max(0, 1 - hypot(x - cx, y - cy) / r); return t * t * (3 - 2 * t); };
// דרך מתפתלת קצת בין שתי נקודות
function curve(a, b, k = .12) { const n = max(4, Math.round(hypot(b[0] - a[0], b[1] - a[1]) / 26)), s = ((a[0] * 7 + b[1] * 13) % 2 < 1 ? 1 : -1) * k, dx = b[0] - a[0], dy = b[1] - a[1], o = []; for (let i = 0; i <= n; i++) { const t = i / n, q = sin(t * PI) * s; o.push([a[0] + dx * t - dy * q, a[1] + dy * t + dx * q]); } return o; }

const KIND = {
  meron: "tomb", tzfat: "tzfat", tzipori: "yeshiva", tiberias: "arena", souls: "souls", shechem: "tomb", shilo: "mishkan", yafo: "cluster", "bnei-brak": "yeshiva", yavne: "yeshiva",
  torah: "city", parasha: "parasha", jerusalem: "jerusalem", shuk: "market", hebron: "machpela", mailbox: "mailbox", "beer-sheva": "beersheva", sinai: "tents", sura: "babylon", nehardea: "babylon", pumbedita: "babylon", mechoza: "babylon",
  vilna: "castle", volozhin: "woodshul", radin: "woodshul", mezhibozh: "woodshul", breslov: "woodshul", prague: "castle", baghdad: "babylon", morocco: "riad", fustat: "egypt", olama: "globe", sea: "port", "port-europe": "port", "port-mizrach": "port", "port-america": "port", "crown-heights": "america", miriam: "well",
};
const TOWN_KIND = {
  jerusalem: { kotel: "none", mikdash: "none", "beit-midrash": "yeshiva", hurva: "hall", arena: "arena", david: "tomb", shiloach: "pool", zeitim: "none", "torah-city": "city", shuk: "market" },
  hebron: { machpela: "machpela", mamre: "tree", tel: "tomb" },
  tzfat: { ari: "shul", karo: "yeshiva", abuhav: "shul", lecha: "pavilion", cemetery: "tomb", "meron-road": "gate" },
  tiberias: { arena: "arena", rambam: "tomb", meir: "tomb", akiva: "tomb", sanhedrin: "yeshiva" },
  meron: { rashbi: "tomb", hadlaka: "bonfire", hillel: "cave", mearah: "cave", "tzfat-road": "gate" },
  torah: { library: "library", debate: "hall", swipe: "arena", race: "racing", aramaic: "yeshiva", piano: "souls", kdima: "market", "k-yigal": "yeshiva", "k-ovadia": "yeshiva", "k-yitzhak": "yeshiva", "k-david": "yeshiva", "k-orlezion": "yeshiva" },
  parasha: { sefer: "none", verse: "hall" },
  sea: { "sail-europe": "ship", "sail-mizrach": "ship", "sail-america": "ship", yona: "ship", shira: "none", zevulun: "port" },
  miriam: { well: "well", zchut: "shul", pi: "shul", shira: "shul", tiberias: "gate" },
  "crown-heights": { "770": "seven70", rebbe: "seven70", tanya: "yeshiva", tefillin: "shul", ohel: "tomb" },
};
KINDS.pavilion = KINDS.souls;

const doorOf = s => [s.ax != null ? s.ax : s.x, s.ay != null ? s.ay : s.y + 62];
const spotList = (spots, kinds) => spots.map(s => ({ id: s.id, name: s.name, x: s.x, y: s.y, color: s.color, door: doorOf(s), exit: !!s.exit, kind: s.exit ? "gate" : (kinds && kinds[s.id]) || "hall" }));

// ---------- מפת הארץ ----------
export function landMap(C) {
  const spots = spotList(C.LOCATIONS, KIND), at = id => { const s = spots.find(q => q.id === id); return s && s.door; };
  const links = [["meron", "tzfat"], ["meron", "tzipori"], ["tzfat", "miriam"], ["tzfat", "tiberias"], ["tzipori", "tiberias"], ["tzipori", "souls"], ["souls", "shechem"], ["tiberias", "shechem"], ["shechem", "shilo"], ["shilo", "torah"], ["shilo", "jerusalem"], ["torah", "jerusalem"], ["souls", "yafo"], ["yafo", "bnei-brak"], ["bnei-brak", "shuk"], ["bnei-brak", "yavne"], ["yavne", "parasha"], ["yavne", "sea"], ["shuk", "jerusalem"], ["shuk", "mailbox"], ["parasha", "mailbox"], ["jerusalem", "hebron"], ["hebron", "beer-sheva"], ["hebron", "olama"], ["mailbox", "beer-sheva"], ["beer-sheva", "sinai"],
    ["torah", "pumbedita"], ["sura", "nehardea"], ["nehardea", "pumbedita"], ["pumbedita", "mechoza"], ["mechoza", "baghdad"], ["sura", "port-europe"], ["baghdad", "morocco"], ["morocco", "fustat"], ["port-mizrach", "baghdad"], ["port-mizrach", "fustat"],
    ["vilna", "volozhin"], ["volozhin", "radin"], ["radin", "mezhibozh"], ["mezhibozh", "breslov"], ["breslov", "prague"], ["breslov", "port-europe"], ["prague", "port-europe"], ["crown-heights", "port-america"]];
  const paths = links.map(([a, b]) => at(a) && at(b) && { p: curve(at(a), at(b)), w: 15 }).filter(Boolean);
  const LANDS = [C.LAND, C.SINAI, C.BAVEL, C.EUROPE, C.MIZRACH, C.AMERICA];
  const JORDAN = [[712, 432], [721, 560], [711, 720], [718, 860], [712, 1000], [716, 1110]];
  const region = (x, y) => poly(x, y, C.EUROPE) > -40 ? "europe" : poly(x, y, C.AMERICA) > -40 ? "america" : poly(x, y, C.BAVEL) > -40 ? "babel" : poly(x, y, C.MIZRACH) > -40 || poly(x, y, C.SINAI) > -30 || y > 1400 ? "desert" : y > 1130 ? "dry" : "green";
  return {
    id: "land", W: C.W, H: C.H, margin: 0, spots, paths, amp: 7, start: [C.START.x, C.START.y], sea: true,
    land(x, y) {
      let d = -1e9; for (const p of LANDS) d = max(d, poly(x, y, p) + 16);
      for (const s of spots) d = max(d, 78 - hypot(x - s.x, y - s.y - 14)); for (const q of paths) d = max(d, 24 - line(x, y, q.p));
      d += (fbm(x / 34, y / 34, 3) - .45) * 14;
      const lakes = max(ellipse(x, y, 706, 1215, 25, 100), ellipse(x, y, 716, 400, 29, 40)); return min(d, -lakes + 2);
    },
    dip: (x, y) => max(0, 1 - line(x, y, JORDAN) / 11),
    hill: (x, y) => bump(x, y, 748, 70, 110) * 34 + bump(x, y, 560, 150, 95) * 17 + bump(x, y, 300, 1590, 120) * 44 * (.75 + fbm(x / 18, y / 18, 3) * .5) + bump(x, y, 200, 1700, 80) * 20 + bump(x, y, 655, 1090, 50) * 8,
    snow: (x, y) => bump(x, y, 748, 70, 110), region,
    ground: { green: [112, 122, 66], dry: [164, 142, 92], desert: [200, 164, 112], babel: [172, 148, 94], europe: [92, 116, 60], america: [98, 122, 66] },
    flora: { green: [["olive", .42], ["oak", .24], ["cypress", .22], ["bush", .12]], dry: [["olive", .4], ["bush", .42], ["cypress", .1], ["rock", .08]], desert: [["rock", .42], ["bush", .38], ["palm", .2]], babel: [["palm", .55], ["bush", .35], ["olive", .1]], europe: [["pine", .6], ["oak", .34], ["bush", .06]], america: [["oak", .65], ["pine", .2], ["bush", .15]] },
    trees: 1000, build() {},
    paint(P) { for (const q of paths) P.road(q.p, q.w); for (const s of spots) P.plaza(s.x, s.y + 22, 46, 44); },
  };
}

// ---------- הערים ----------
const wallRun = (B, x0, z0, x1, z1, h = 7) => { // קטע חומה עם שיני אבן, בקואורדינטות עולם
  const along = abs(x1 - x0) > abs(z1 - z0), L = along ? abs(x1 - x0) : abs(z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  B.put(B.M.herod, box(along ? L : 1.8, h, along ? 1.8 : L, 4), cx, h / 2, cz); B.crenel(L, h, cz, cx, along); B.solid(cx, cz, along ? L : 1.8, along ? 1.8 : L, h + 1);
};
const tower = (B, x, z, h = 10) => { B.put(B.M.herod, box(4.4, h, 4.4, 4), x, h / 2, z); for (const q of [-1.8, 1.8]) { B.crenel(4.4, h, z + q, x); B.crenel(4.4, h, z, x + q, false); } B.solid(x, z, 4.4, 4.4, h); };
const T = {
  jerusalem: {
    paths: [{ p: [[120, 250], [160, 360], [175, 470], [235, 526]], w: 24 }, { p: [[235, 526], [410, 526], [555, 526]], w: 22 }, { p: [[410, 330], [410, 470], [430, 600], [405, 680], [394, 790]], w: 22 }, { p: [[394, 790], [360, 900], [330, 942]], w: 24 }, { p: [[330, 942], [240, 1010], [120, 1102]], w: 24 }, { p: [[394, 800], [520, 850], [660, 907]], w: 20 }, { p: [[660, 907], [760, 1000], [870, 1122]], w: 22 }, { p: [[660, 907], [830, 800], [900, 640], [910, 492]], w: 20 }],
    region: (x, y) => x > 820 ? "dry" : "green", amp: 5, trees: 260,
    hill: (x, y) => bump(x, y, 985, 330, 190) * 24 + bump(x, y, 230, 900, 90) * 4 - bump(x, y, 835, 330, 70) * 3,
    flat: (x, y) => poly(x, y, [[225, 280], [815, 280], [815, 800], [225, 800]]),
    paint(P) { P.stones([[250, 300], [800, 300], [800, 780], [250, 780]], [206, 192, 162], 1.1); P.stones([[448, 456], [582, 456], [582, 640], [448, 640]], [224, 214, 190], 1.8); },
    build(B) {
      const X0 = 250 * K, X1 = 800 * K, Z0 = 300 * K, Z1 = 780 * K, gz = 526 * K, gx = 394 * K;
      wallRun(B, X0, Z0, X1, Z0); wallRun(B, X1, Z0, X1, Z1); wallRun(B, X0, Z0, X0, gz - 4); wallRun(B, X0, gz + 4, X0, Z1); wallRun(B, X0, Z1, gx - 4, Z1); wallRun(B, gx + 4, Z1, X1, Z1);
      for (const [x, z] of [[X0, Z0], [X1, Z0], [X0, Z1], [X1, Z1], [X0, gz - 5.4], [X0, gz + 5.4], [gx - 5.4, Z1], [gx + 5.4, Z1]]) tower(B, x, z, 9.5);
      // הר הבית: רחבה מוגבהת. לא עולים אליה, ובית המקדש מופיע כמראה של אור
      const mx = (585 + 785) / 2 * K, mz = (318 + 622) / 2 * K, mw = 200 * K, md = 304 * K, M = B.M;
      B.put(M.herod, box(mw, 11, md, 4), mx, 5.5, mz); B.solid(mx, mz, mw, md, 11); B.crenel(md, 11, mz, mx - mw / 2 + .4, false, M.herod); for (const q of [-1, 1]) B.crenel(mw, 11, mz + q * (md / 2 - .4), mx, true, M.herod);
      const g = M.vision; B.at(mx, 11, mz + 4, 0, () => { B.put(g, box(16, 1, 30), 0, .5, 0); B.put(g, box(13, 17, 20), 0, 9.5, -3); B.put(g, box(20, 21, 4), 0, 11.5, 8); for (const q of [-1, 1]) { B.put(g, new THREE.CylinderGeometry(.9, 1, 13, 16), q * 4, 7.5, 11.5); B.put(g, new THREE.SphereGeometry(1.4, 14, 10), q * 4, 14.6, 11.5); } B.put(g, box(7, 11, .6), 0, 6.5, 10.2); for (let i = 0; i < 9; i++) B.put(g, box(1.1, 1.6, 1), -8 + i * 2, 22.6, 8); });
      B.fx.push({ kind: "glow", at: [mx, mz, 26], s: 46, c: "#ffd98a" });
      // הכותל: אבנים גדולות, שיחי צלף בין הנדבכים, ומחיצה נמוכה ברחבה
      const kx = 585 * K, kz = 545 * K; for (let i = 0; i < 15; i++) B.put(M.leafVine, new THREE.IcosahedronGeometry(.35 + rnd() * .4, 1), kx - .1, 3.4 + rnd() * 6, kz - 17 + rnd() * 30, rnd() * 3); B.put(M.white, box(12, 1.3, .12), kx - 7.4, .65, kz + 14.5); B.solid(kx - 7.4, kz + 14.5, 12, .3, 1.3);
      for (const z of [-10, -4, 2, 8]) { B.put(M.wood, box(.9, 1.05, .6, 2), kx - 3.4, .52, kz + z); B.solid(kx - 3.4, kz + z, 1, .7, 1); }
      // בתי הרובע
      for (const [x, y, w, k] of [[300, 345, 8, 0], [305, 440, 7, 1], [475, 345, 8, 2], [530, 345, 7, 0], [310, 600, 9, 1], [305, 700, 8, 2], [490, 720, 9, 0], [570, 700, 8, 1], [650, 700, 9, 2], [735, 715, 8, 0], [345, 750, 6, 0], [500, 680, 6, 1], [480, 400, 6, 1]]) B.house(x * K, y * K, w, 6.4, 5 + rnd() * 3.6, k);
    },
  },
  hebron: {
    paths: [{ p: [[120, 1002], [250, 830], [330, 700], [420, 560], [530, 480], [640, 442]], w: 26 }, { p: [[420, 560], [370, 460], [300, 392]], w: 22 }], region: (x, y) => "dry", amp: 7, trees: 230,
    hill: (x, y) => bump(x, y, 120, 180, 230) * 15 + bump(x, y, 880, 160, 200) * 14,
    paint() {},
    build(B) { vineyard(B, 720, 640, 5, 6); for (const [x, y, k] of [[470, 700, 0], [540, 660, 1], [600, 720, 0], [510, 770, 2], [470, 250, 1], [880, 470, 0], [820, 520, 1]]) B.house(x * K, y * K, 6.6, 6, 4.6 + rnd() * 2.4, k); },
  },
  tzfat: {
    paths: [{ p: [[870, 1042], [700, 1000], [520, 930], [470, 800], [400, 700], [290, 562]], w: 20 }, { p: [[290, 562], [400, 590], [560, 560], [720, 532]], w: 20 }, { p: [[470, 590], [500, 470], [500, 392]], w: 20 }, { p: [[720, 532], [790, 400], [830, 292]], w: 18 }, { p: [[290, 562], [190, 440], [120, 322]], w: 18 }, { p: [[470, 800], [320, 830], [180, 822]], w: 18 }],
    region: () => "green", amp: 7, trees: 260, hill: (x, y) => bump(x, y, 520, 90, 190) * 17,
    paint(P) { P.stones([[230, 280], [780, 280], [780, 640], [230, 640]], [200, 188, 162], 1); },
    build(B) { for (const [x, y] of [[380, 370], [390, 450], [600, 340], [610, 430], [400, 510], [600, 500], [330, 660], [560, 650], [640, 640], [820, 480], [840, 560], [230, 420], [560, 760], [640, 820], [350, 260], [650, 250], [730, 640], [880, 420]]) B.house(x * K, y * K, 5.6 + rnd() * 1.4, 5.4, 4.4 + rnd() * 3.4, Math.floor(rnd() * 3), 0, "#2f6fb5"); for (let r = 0; r < 4; r++) for (let c = 0; c < 7; c++) { const x = (70 + c * 34) * K, z = (880 + r * 30) * K; B.put(B.M.color("#6fa3d8", .7, 0), box(1.4, .5, 2.6), x, .3, z); B.solid(x, z, 1.4, 2.6, .6); } },
  },
  tiberias: {
    paths: [{ p: [[110, 1012], [330, 800], [480, 660], [560, 582]], w: 26 }, { p: [[560, 582], [600, 440], [580, 300], [470, 242]], w: 22 }, { p: [[560, 582], [560, 720], [590, 882]], w: 22 }, { p: [[330, 362], [280, 480], [200, 582]], w: 18 }, { p: [[470, 242], [400, 300], [330, 362]], w: 18 }, { p: [[200, 582], [280, 700], [330, 800]], w: 18 }],
    region: x => x < 260 ? "dry" : "green", amp: 6, trees: 230, wall: "basalt", land: (x, y) => 715 + sin(y / 90) * 22 - x, hill: (x, y) => bump(x, y, 40, 440, 250) * 20,
    paint() {}, build(B) { for (const [x, y, k] of [[440, 420, 0], [400, 560, 1], [450, 800, 2], [380, 900, 0], [640, 340, 1], [650, 700, 0]]) B.house(x * K, y * K, 6.6, 6, 4.6 + rnd() * 2, k); for (const y of [420, 640]) { B.put(B.M.pier, box(17, .3, 2.6, 2), 760 * K, .75, y * K); B.at(800 * K, -.3, y * K + 5, 0, () => KINDS.ship(B, "#0891b2")); } },
    piers: [[[690, 420], [796, 420]], [[690, 640], [796, 640]]],
  },
  meron: {
    paths: [{ p: [[110, 962], [220, 780], [300, 640], [420, 480], [560, 392]], w: 26 }, { p: [[560, 392], [690, 380], [800, 322]], w: 24 }, { p: [[560, 392], [690, 520], [780, 682], [880, 922]], w: 24 }, { p: [[300, 582], [310, 640]], w: 20 }],
    region: () => "green", amp: 9, trees: 430, hill: (x, y) => bump(x, y, 560, 60, 230) * 30, paint() {}, build(B) { for (const [x, y, k] of [[450, 330, 0], [670, 260, 1], [430, 420, 0], [180, 700, 2], [640, 640, 0]]) B.house(x * K, y * K, 6.4, 6, 5, k); },
  },
  torah: {
    paths: [{ p: [[80, 262], [500, 262], [920, 262]], w: 34, c: 1 }, { p: [[500, 262], [500, 500]], w: 34, c: 1 }, { p: [[500, 640], [500, 960]], w: 34, c: 1 }, { p: [[120, 560], [420, 560]], w: 30, c: 1 }, { p: [[580, 560], [880, 560], [860, 482]], w: 30, c: 1 }, { p: [[180, 492], [180, 560]], w: 24, c: 1 }, { p: [[220, 742], [360, 760], [500, 822]], w: 24, c: 1 }, { p: [[300, 922], [400, 900], [500, 880]], w: 24, c: 1 }, { p: [[120, 992], [300, 940]], w: 24, c: 1 }, { p: [[500, 880], [690, 920], [830, 962]], w: 24, c: 1 }, { p: [[780, 742], [640, 720], [500, 700]], w: 24, c: 1 }],
    region: () => "green", amp: 2.5, trees: 190, hill: () => 0,
    paint(P) { P.stones([[430, 500], [570, 500], [600, 570], [570, 640], [430, 640], [400, 570]], [214, 204, 182], 1.4); P.asphalt([[650, 600], [910, 600], [910, 640], [650, 640]]); },
    build(B) {
      const M = B.M; for (let i = 0; i < 9; i++) for (const y of [232, 292]) if (i !== 4) B.lampPost((110 + i * 97) * K, y * K);
      B.at(500 * K, 0, 570 * K, 0, () => { B.put(M.stone, new THREE.CylinderGeometry(5, 5.2, .9, 36, 1, true), 0, .45, 0); B.put(M.color("#2b86a8", .06, .3), new THREE.CircleGeometry(4.9, 36), 0, .7, 0, 0, -PI / 2); B.put(M.white, new THREE.CylinderGeometry(.5, .8, 2.6, 16), 0, 1.3, 0); B.put(M.white, new THREE.CylinderGeometry(1.8, .4, .5, 24), 0, 2.7, 0); B.round(0, 0, 5.3, 2); }); B.fx.push({ kind: "water", at: [500 * K, 570 * K, 3], s: 1.6 });
      for (const [x, y, h, k] of [[60, 60, 26, 0], [310, 40, 34, 2], [530, 30, 30, 1], [750, 40, 38, 0], [950, 70, 26, 2], [960, 330, 22, 1], [40, 330, 24, 2]]) { B.put(M.tower[k], box(9, h, 8, 6), x * K, h / 2, y * K); B.solid(x * K, y * K, 9, 8, h); }
    },
  },
  parasha: {
    paths: [{ p: [[500, 985], [500, 540]], w: 60, c: 2 }, { p: [[120, 992], [300, 940], [500, 930]], w: 30, c: 1 }], region: () => "green", amp: 0, trees: 120, hill: () => 0,
    paint(P) { P.stones([[40, 40], [960, 40], [960, 975], [40, 975]], [222, 206, 172], 2); P.carpet([[462, 560], [538, 560], [538, 740], [462, 740]]); },
    build(B) {
      const M = B.M; for (const x of [40, 960]) { wallRun(B, x * K, 40 * K, x * K, 970 * K, 6); } wallRun(B, 40 * K, 40 * K, 960 * K, 40 * K, 6);
      for (const x of [290, 380, 620, 710]) for (let i = 0; i < 6; i++) { const z = (360 + i * 74) * K; if (abs(z / K - 560) < 0) continue; B.put(M.white, new THREE.CylinderGeometry(.75, .85, 8, 20), x * K, 4, z); B.put(M.gold, new THREE.CylinderGeometry(1.1, .75, .8, 20), x * K, 8.3, z); B.put(M.white, box(2.3, .4, 2.3), x * K, .2, z); B.round(x * K, z, 1, 9); }
      for (const x of [290, 380, 620, 710]) B.put(M.white, box(1.8, .9, 390 * K), x * K, 9.1, 545 * K);
      // הבימה וספר התורה
      B.at(500 * K, 0, 470 * K, 0, () => { B.put(M.wood, new THREE.CylinderGeometry(4.4, 4.8, .8, 40), 0, .4, 0); B.put(M.darkwood, box(4.4, 1.3, 2.2, 2), 0, 1.4, 0); B.round(0, 0, 4.8, 5); B.at(0, 2.3, .1, 0, () => { B.put(M.cloth, new THREE.PlaneGeometry(3, 1.9), 0, .5, .2, 0, -.9); for (const q of [-1, 1]) { B.put(M.cloth, new THREE.CylinderGeometry(.32, .32, 2, 18), q * 1.6, .5, .1, 0, -.9 + PI); B.put(M.gold, new THREE.CylinderGeometry(.09, .09, 3.1, 10), q * 1.6, .5, .1, 0, -.9 + PI); } }); }); B.fx.push({ kind: "glow", at: [500 * K, 470 * K, 4], s: 13, c: "#ffdf9a" });
      for (const x of [340, 660]) for (const y of [430, 700]) B.lampPost(x * K, y * K);
    },
  },
  sea: {
    paths: [], region: () => "desert", amp: 0, trees: 26, hill: () => 0, land: (x, y) => y - 735 + sin(x / 80) * 14,
    piers: [[[500, 960], [500, 232]], [[250, 745], [250, 292]], [[750, 745], [750, 292]], [[500, 482], [380, 482]], [[250, 622], [200, 622]], [[750, 622], [800, 622]], [[250, 640], [750, 640]]], shipOffset: 1,
    paint() {},
    build(B) { const M = B.M; B.at(200 * K, 0, 545 * K, 0, () => { for (const q of [-1, 1]) for (let i = 0; i < 5; i++) B.put(M.glow("#2b8fc0", .15), box(1.6 - i * .16, 7, 2.4), q * (3.6 + i * .5), 3 - i * .2, 4 - i * 2.4, 0, 0, q * -.14); B.solid(-4.4, 0, 3, 12, 8); B.solid(4.4, 0, 3, 12, 8); }); for (const [x, z] of [[440, 800], [560, 800], [440, 900], [560, 900]]) B.lampPost(x * K, z * K); },
  },
  miriam: {
    paths: [{ p: [[500, 980], [500, 760], [500, 610]], w: 30, c: 1 }, { p: [[120, 992], [300, 900], [500, 880]], w: 22 }, { p: [[500, 880], [350, 840], [200, 762], [130, 560], [200, 362], [350, 210], [500, 190], [650, 210], [800, 362], [870, 560], [800, 762], [650, 840], [500, 880]], w: 22 }],
    region: () => "green", amp: 5, trees: 230, hill: () => 0, paint(P) { P.stones([[420, 400], [580, 400], [600, 480], [580, 640], [420, 640], [400, 480]], [210, 200, 178], 1.2); },
    land: (x, y) => max(-ellipse(x, y, 500, 480, 280, 215), 105 - hypot(x - 500, y - 520), 24 - abs(x - 500) - max(0, 520 - y)), build(B) { B.fx.push({ kind: "water", at: [500 * K, 470 * K, 1.4], s: 2.2 }, { kind: "glow", at: [500 * K, 470 * K, 3], s: 12, c: "#9fe4ff" }); },
  },
  "crown-heights": {
    paths: [{ p: [[-40, 595], [500, 595], [1040, 595]], w: 104, c: 3 }, { p: [[0, 400], [500, 400], [1000, 400]], w: 38, c: 1 }, { p: [[500, 262], [500, 540]], w: 44, c: 1 }, { p: [[500, 650], [500, 960]], w: 44, c: 1 }, { p: [[120, 992], [270, 850], [730, 850]], w: 26, c: 1 }],
    region: () => "america", amp: 0, trees: 120, hill: () => 0, paint() {},
    build(B) { const M = B.M; let s = 0; for (const y of [-20, 60]) for (let i = 0; i < 8; i++) { const x = 40 + i * 132; if (x > 330 && x < 680) continue; const h = 14 + ((s++ * 7) % 5) * 6; B.put(s % 3 ? M.brick : M.tower[s % 3], box(13, h, 12, s % 3 ? 3 : 6), x * K, h / 2, y * K); B.solid(x * K, y * K, 13, 12, h); if (s % 3) for (let f = 1; f < h / 3.2; f++) for (const q of [-4.5, -1.5, 1.5, 4.5]) B.put(rnd() < .3 ? M.lamp : M.dark, box(1.4, 1.9, .1), x * K + q, f * 3.2 - .2, y * K + 6.05); } for (let i = 0; i < 9; i++) for (const y of [540, 650]) if (abs(i - 4) > .5) B.lampPost((60 + i * 110) * K, y * K); },
    cars: 1,
  },
};
function vineyard(B, x, y, c, r) { const M = B.M; for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) { const X = (x + j * 48) * K, Z = (y + i * 44) * K; B.put(M.darkwood, new THREE.CylinderGeometry(.06, .08, 1.7, 6), X, .85, Z); for (let k = 0; k < 4; k++) B.put(M.leafVine, new THREE.IcosahedronGeometry(.62, 1).scale(1.5, .7, .8), X - 2.6 + k * 1.7, 1.45 + rnd() * .2, Z, rnd()); for (let k = 0; k < 4; k++) B.put(M.grape, new THREE.IcosahedronGeometry(.17, 1).scale(1, 1.5, 1), X - 2 + k * 1.3, .95, Z + .3); B.solid(X, Z, 7, 1, 1.6); } }

export function townMap(town) {
  const R = T[town.id] || { paths: [], region: () => "green", amp: 4, trees: 160, hill: () => 0, paint() {}, build() {} };
  const spots = spotList(town.spots, TOWN_KIND[town.id]); if (R.shipOffset) for (const s of spots) if (s.kind === "ship") { s.dy = -1.2; }
  if (!T[town.id]) R.paths = spots.map(s => ({ p: curve([town.start.x, town.start.y], s.door), w: 20 }));
  const piers = R.piers || [];
  return {
    id: town.id, W: town.W, H: town.H, margin: 300, spots, paths: R.paths, amp: R.amp, start: [town.start.x, town.start.y], sea: !!R.land, wall: R.wall, piers, cars: R.cars,
    land: R.land ? (x, y) => { let d = R.land(x, y); if (town.id === "sea") return d; for (const s of spots) d = max(d, 74 - hypot(x - s.x, y - s.y - 20)); return d; } : () => 999,
    dip: () => 0, snow: () => 0, flat: R.flat, region: R.region,
    // מחוץ לעיר הקרקע עולה לגבעות, כדי שלא יראו את סוף העולם
    hill: (x, y) => R.hill(x, y) + (R.land && R.land(x, y) < 40 ? 0 : max(0, max(-x, x - town.W, -y, y - town.H) - 20) * .075 * (.5 + fbm(x / 90 + 5, y / 90 + 5, 3))),
    ground: { green: [116, 124, 70], dry: [168, 146, 98], desert: [212, 184, 134], america: [98, 122, 66] },
    flora: { green: [["olive", .42], ["oak", .22], ["cypress", .26], ["bush", .1]], dry: [["olive", .5], ["bush", .28], ["cypress", .16], ["rock", .06]], desert: [["palm", .8], ["bush", .2]], america: [["oak", .9], ["bush", .1]] },
    trees: R.trees, build: R.build,
    paint(P) { for (const q of R.paths) if (q.c === 3) P.street(q.p, q.w); else if (q.c === 1) P.road(q.p, q.w, [206, 196, 174]); else if (q.c !== 2) P.road(q.p, q.w); for (const s of spots) if (s.kind !== "none" && s.kind !== "ship" && s.kind !== "bonfire") P.plaza(s.x, s.y + 22, 44, 42); R.paint(P); },
  };
}
