// צילומים אמיתיים במקום מרקמים מצוירים: אבן, רעפים, אדמה, דשא, סלע ושמיים.
// מקור: Poly Haven (polyhaven.com), רישיון CC0, מותר לכל שימוש. הקבצים ב-assets/real, אחרי יישור צבע והקטנה.
// העולם נבנה קודם עם המרקמים המצוירים (build.js), ומחליפים אותם כשהצילום הגיע. בלי רשת או במצב חסכוני נשארים עם המצוירים.
import * as THREE from "../../vendor/three/three.module.min.js";
import { facadePhoto } from "./build.js";
import { groundPhotos } from "./real.js";

const DIR = new URL("../../assets/real/", import.meta.url).href;
const image = n => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = DIR + n + ".webp"; });
// בטלפון מקטינים לחצי: פחות זיכרון, ולמסך קטן זה מספיק
function shrink(i, k) { if (k === 1) return i; const c = document.createElement("canvas"); c.width = i.width * k; c.height = i.height * k; const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(i, 0, 0, c.width, c.height); return c; }
function texture(i, srgb, aniso = 8) {
  const t = new THREE.Texture(i); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
const swap = (m, map, normalMap, rough) => { const old = [m.map, m.normalMap, m.roughnessMap]; m.map = map; m.normalMap = normalMap; m.roughnessMap = m.metalnessMap = rough; old.forEach(t => t && t.dispose()); };

let job = null;
// skyU = המשתנים של שיידר השמיים. מחזיר הבטחה שמסתיימת כשהכול הוחלף (גם אם חלק מהקבצים נכשלו)
export function photos(M, quality, skyU) {
  if (job || !quality) return job || Promise.resolve();
  const k = quality > 1 ? 1 : .5, one = async (f, ...n) => { try { f(...await Promise.all(n.map(image))); } catch { /* נשאר המרקם המצויר */ } };
  const px = v => { const t = new THREE.DataTexture(new Uint8Array([255, v, 0, 255]), 1, 1); t.needsUpdate = true; return t; };
  const wall = (m, n, v) => one((c, b) => swap(m, texture(shrink(c, k), true), texture(shrink(b, k), false), px(v)), n, n + "-n");
  return job = Promise.all([
    wall(M.herod, "herod", 215), wall(M.roof, "roof", 200), wall(M.basalt, "basalt", 220), wall(M.mudbrick, "mud", 240),
    one((c, b) => { swap(M.stone, texture(shrink(c, k), true), texture(shrink(b, k), false), px(225)); facadePhoto(M.facade[0], 0, c, b); }, "stone", "stone-n"),
    one((c, b) => facadePhoto(M.facade[1], 1, c, b), "wall", "wall-n"),
    one((c, b) => facadePhoto(M.facade[2], 2, c, b), "brick", "brick-n"),
    one((s, t, r) => groundPhotos(...[s, t, r].map(i => texture(shrink(i, k), false))), "soil", "turf", "rock"),
    one(i => { const t = texture(shrink(i, k === 1 ? 1 : 2 / 3), false, 1); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapT = THREE.ClampToEdgeWrapping; skyU.ph.value = t; skyU.pk.value = 1; }, "sky"),
  ]);
}
