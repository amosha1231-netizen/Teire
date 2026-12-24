// סדר הברכות: על מה מברכים קודם, כשכמה מאכלים לפניך ורוצים לאכול מכולם.
// הכללים לפי שולחן ערוך אורח חיים סימן רי"א (וסימן קס"ח, א) והמשנה ברורה שם, במיוחד ס"ק ד, ט, יח, לה.
// סדר המעלות (משנה ברורה ס"ק לה): המוציא, מזונות מחיטים, מזונות משעורים, הגפן, זיתים, תמרים, ענבים, תאנה, רימון,
// אחריהם העץ והאדמה, ובסוף שהכל. "וכל המאוחר מחבירו הוא גרוע מחבירו", ובכל אלה לא הולכים אחרי החביב.
// רק בין העץ להאדמה הולכים אחרי החביב, אפילו כשהשני משבעת המינים. אם שניהם חביבים באותה מידה, מין שבעה קודם,
// ואם אף אחד מהם אינו מין שבעה, העץ קודם. שניים בברכה אחת: מין שבעה קודם אפילו לחביב ואפילו הוא חצי פרי (ס"ק ד).
// ואם שניהם אינם מין שבעה, השלם קודם, ואפילו החצי חביב יותר (ס"ק ד). אחרת, החביב קודם.
// "חביב" לפי מנהג אשכנז (ס"ק לה): המאכל שהוא תמיד חביב עליך, ולא מה שמתחשק לך עכשיו.
// לימוד בלבד: למעשה שואלים רב. לפי מרן המחבר, כשהברכות שונות אפשר להקדים איזה שרוצים (סעיף א, ג).
(function () {
  // kind: hamotzi | mezW (מזונות מחיטה) | mezB (מזונות משעורה) | gefen | etz | adama | shehakol
  // sp: מין משבעת המינים (פרי העץ): v = מספר המילה אחרי "ארץ", e = איזו "ארץ" (1 = ארץ קמא, 2 = ארץ בתרא)
  const BRACHA = {
    hamotzi: "המוציא", mezW: "בורא מיני מזונות", mezB: "בורא מיני מזונות", gefen: "בורא פרי הגפן",
    etz: "בורא פרי העץ", adama: "בורא פרי האדמה", shehakol: "שהכל",
  };
  // ציורים קטנים לפירות שאין להם אימוג'י
  const svg = body => `<svg viewBox="0 0 40 40" width="1em" height="1em" aria-hidden="true">${body}</svg>`;
  const ICON = {
    date: svg(`<ellipse cx="14" cy="22" rx="6" ry="11" fill="#92400e" transform="rotate(-18 14 22)"/><ellipse cx="26" cy="20" rx="6" ry="11" fill="#b45309" transform="rotate(14 26 20)"/><ellipse cx="24" cy="15" rx="1.6" ry="4" fill="#fbbf24" opacity=".55" transform="rotate(14 24 15)"/>`),
    fig: svg(`<path d="M20 6 C 17 12, 7 17, 8 27 C 9 35, 31 35, 32 27 C 33 17, 23 12, 20 6 Z" fill="#7e22ce"/><path d="M20 6 l -1 -3 h 3 z" fill="#4d7c0f"/><path d="M14 25 q 6 6 12 0" stroke="#f0abfc" stroke-width="2" fill="none"/>`),
    pom: svg(`<circle cx="20" cy="23" r="13" fill="#dc2626"/><path d="M15 11 l 2 -6 l 3 4 l 3 -4 l 2 6 z" fill="#991b1b"/><circle cx="15" cy="19" r="3" fill="#fca5a5" opacity=".6"/>`),
  };
  const FOODS = [
    { id: "bread", name: "לחם", icon: "🍞", kind: "hamotzi" },
    { id: "pita", name: "פיתה", icon: "🫓", kind: "hamotzi" },
    { id: "baguette", name: "באגט", icon: "🥖", kind: "hamotzi" },
    { id: "cake", name: "עוגה", icon: "🍰", kind: "mezW" },
    { id: "cookies", name: "עוגיות", icon: "🍪", kind: "mezW" },
    { id: "pasta", name: "פסטה", icon: "🍝", kind: "mezW" },
    { id: "croissant", name: "קרואסון", icon: "🥐", kind: "mezW" },
    { id: "barley", name: "מרק גריסים (שעורים)", icon: "🥣", kind: "mezB" },
    { id: "wine", name: "יין", icon: "🍷", kind: "gefen" },
    { id: "gjuice", name: "מיץ ענבים", icon: "🧃", kind: "gefen" },
    { id: "olives", name: "זיתים", icon: "🫒", kind: "etz", sp: { v: 1, e: 2, word: "זית" } },
    { id: "dates", name: "תמרים", icon: ICON.date, kind: "etz", sp: { v: 2, e: 2, word: "דבש (תמרים)" } },
    { id: "grapes", name: "ענבים", icon: "🍇", kind: "etz", sp: { v: 3, e: 1, word: "גפן" } },
    { id: "figs", name: "תאנים", icon: ICON.fig, kind: "etz", sp: { v: 4, e: 1, word: "תאנה" } },
    { id: "pom", name: "רימון", icon: ICON.pom, kind: "etz", sp: { v: 5, e: 1, word: "רמון" } },
    { id: "apple", name: "תפוח", icon: "🍎", kind: "etz" },
    { id: "orange", name: "תפוז", icon: "🍊", kind: "etz" },
    { id: "pear", name: "אגס", icon: "🍐", kind: "etz" },
    { id: "peach", name: "אפרסק", icon: "🍑", kind: "etz" },
    { id: "cherries", name: "דובדבנים", icon: "🍒", kind: "etz" },
    { id: "mango", name: "מנגו", icon: "🥭", kind: "etz" },
    { id: "banana", name: "בננה", icon: "🍌", kind: "adama" },
    { id: "watermelon", name: "אבטיח", icon: "🍉", kind: "adama" },
    { id: "melon", name: "מלון", icon: "🍈", kind: "adama" },
    { id: "cucumber", name: "מלפפון", icon: "🥒", kind: "adama" },
    { id: "strawberry", name: "תותים", icon: "🍓", kind: "adama" },
    { id: "tomato", name: "עגבנייה", icon: "🍅", kind: "adama" },
    { id: "carrot", name: "גזר", icon: "🥕", kind: "adama" },
    { id: "chocolate", name: "שוקולד", icon: "🍫", kind: "shehakol" },
    { id: "cheese", name: "גבינה", icon: "🧀", kind: "shehakol" },
    { id: "egg", name: "ביצה קשה", icon: "🥚", kind: "shehakol" },
    { id: "milk", name: "כוס חלב", icon: "🥛", kind: "shehakol" },
    { id: "candy", name: "סוכרייה", icon: "🍬", kind: "shehakol" },
  ];
  const byId = Object.fromEntries(FOODS.map(f => [f.id, f]));
  // חצי פרי: רק לפירות ולירקות שאפשר לחתוך
  const CAN_HALF = new Set(["apple", "orange", "pear", "peach", "mango", "watermelon", "melon", "cucumber", "tomato", "pom"]);

  // סדר שבעת המינים בפסוק: קרוב יותר ל"ארץ" קודם, ובשוויון ארץ קמא קודמת (שו"ע רי"א, ד)
  // חיטה 1, זית 2, שעורה 3, תמר 4, ענבים 5, תאנה 6, רימון 7
  const spOrder = s => (s.v - 1) * 2 + (s.e === 1 ? 1 : 2);
  // דרגה בסדר המעלות של המשנה ברורה (ס"ק לה). העץ והאדמה באותה דרגה (11): ביניהם מכריעים החביב, מין שבעה, והעץ.
  function rank(f) {
    if (f.sp) return 5 + spOrder(f.sp) / 2; // בין הגפן (4) לשאר הפירות (11): זית, תמר, ענבים, תאנה, רימון
    return { hamotzi: 1, mezW: 2, mezB: 3, gefen: 4, etz: 11, adama: 11, shehakol: 12 }[f.kind];
  }

  const nm = (f, c) => (c.half === f.id ? "חצי " : "") + f.name;
  const S = {
    hamotzi: "רמ\"א או\"ח רי\"א, ה; משנה ברורה רי\"א, ס\"ק לה",
    mez: "רמ\"א רי\"א, ד; שו\"ע רי\"א, ו; משנה ברורה רי\"א, ס\"ק כד-כו, לה",
    wheatBarley: "שו\"ע רי\"א, ד; משנה ברורה רי\"א, ס\"ק לה",
    gefen: "רמ\"א רי\"א, ד; משנה ברורה רי\"א, ס\"ק לה",
    verse: "שו\"ע רי\"א, ד; משנה ברורה רי\"א, ס\"ק כ-כג",
    sevenSame: "שו\"ע רי\"א, א; משנה ברורה רי\"א, ס\"ק ד-ה",
    whole: "משנה ברורה רי\"א, ס\"ק ד",
    chavivSame: "שו\"ע רי\"א, א; משנה ברורה רי\"א, ס\"ק ו, לה",
    chavivDiff: "רמ\"א רי\"א, א; משנה ברורה רי\"א, ס\"ק ט, יח, לה",
    sevenDiff: "משנה ברורה רי\"א, ס\"ק ט, לה",
    etzAdama: "שו\"ע רי\"א, ג; משנה ברורה רי\"א, ס\"ק יח, לה",
    shehakol: "שו\"ע רי\"א, ג; משנה ברורה רי\"א, ס\"ק יד-טז, לה",
  };
  const ord = n => ["", "הראשונה", "השנייה", "השלישית", "הרביעית", "החמישית"][n];

  // מי קודם, a או b? מחזיר { first, rule, why, src } או null כשאין סדר ברור (במשחק לא שמים מאכלים כאלה יחד).
  // c = { chaviv: id של המאכל שתמיד חביב עליך, half: id של מאכל שהוא רק חצי }
  function compare(a, b, c = {}) {
    const res = (first, why, src) => ({ first: first.id, why, src });
    const other = f => f === a ? b : a;
    const fruit = f => f.kind === "etz" || f.kind === "adama";
    if (a.id === b.id) return null;
    if (fruit(a) && fruit(b)) {
      if (a.kind === b.kind) { // ברכה אחת
        const br = BRACHA[a.kind];
        if (a.sp && b.sp) {
          if (c.half === a.id || c.half === b.id) return null; // שני מינים משבעה ואחד חצי: לא נכנסים לזה
          const f = spOrder(a.sp) < spOrder(b.sp) ? a : b, o = other(f);
          return res(f, `שניהם משבעת המינים, והסדר נקבע לפי הפסוק "ארץ חטה ושעורה וגפן ותאנה ורמון, ארץ זית שמן ודבש". "${f.sp.word}" היא המילה ${ord(f.sp.v)} אחרי "ארץ" ${f.sp.e === 1 ? "הראשונה" : "השנייה"}, ו"${o.sp.word}" היא המילה ${ord(o.sp.v)} אחרי "ארץ" ${o.sp.e === 1 ? "הראשונה" : "השנייה"}. מה שקרוב יותר ל"ארץ" קודם${c.chaviv === o.id ? `, אפילו ש${o.name} חביב עליך יותר` : ""}.`, S.verse);
        }
        if (a.sp || b.sp) {
          const f = a.sp ? a : b, o = other(f);
          const extra = [c.chaviv === o.id ? `אפילו ש${o.name} חביב עליך יותר` : "", c.half === f.id ? `ואפילו יש לך רק חצי ${f.name}` : ""].filter(Boolean).join(", ");
          return res(f, `שניהם "${br}", ו${f.name} משבעת המינים, ולכן מברכים עליו קודם${extra ? ", " + extra : ""}.`, S.sevenSame);
        }
        if ((c.half === a.id) !== (c.half === b.id)) {
          const f = c.half === a.id ? b : a, o = other(f);
          return res(f, `שניהם "${br}" ואין ביניהם משבעת המינים. השלם קודם לחצי${c.chaviv === o.id ? ", ואפילו החצי חביב עליך יותר" : ""}.`, S.whole);
        }
        if (c.chaviv === a.id || c.chaviv === b.id) {
          const f = c.chaviv === a.id ? a : b;
          return res(f, `שניהם "${br}" ואין ביניהם משבעת המינים, ולכן מקדימים את החביב: ${f.name}.`, S.chavivSame);
        }
        return null;
      }
      // העץ מול האדמה: ברכות שונות
      if (c.half === a.id || c.half === b.id) return null;
      if (c.chaviv === a.id || c.chaviv === b.id) {
        const f = c.chaviv === a.id ? a : b, o = other(f);
        return res(f, `הברכות שונות ("${BRACHA[f.kind]}" ו"${BRACHA[o.kind]}"), ולכן מקדימים את מה שתמיד חביב עליך: ${f.name}${o.sp ? `, אפילו ש${o.name} משבעת המינים` : ""}.`, S.chavivDiff);
      }
      if (a.sp || b.sp) {
        const f = a.sp ? a : b, o = other(f);
        return res(f, `הברכות שונות, ושניהם חביבים עליך באותה מידה. לכן מקדימים את ${f.name}, שהוא משבעת המינים, לפני ${o.name}.`, S.sevenDiff);
      }
      const f = a.kind === "etz" ? a : b, o = other(f);
      return res(f, `שניהם חביבים עליך באותה מידה ואינם משבעת המינים. לכן "בורא פרי העץ" (${f.name}) קודמת ל"בורא פרי האדמה" (${o.name}).`, S.etzAdama);
    }
    if (c.half === a.id || c.half === b.id) return null; // חצי רק בין פירות
    const ra = rank(a), rb = rank(b);
    if (ra === rb) {
      if (a.kind === "shehakol" && (c.chaviv === a.id || c.chaviv === b.id)) {
        const f = c.chaviv === a.id ? a : b;
        return res(f, `שניהם "שהכל", ולכן מקדימים את החביב: ${f.name}.`, "משנה ברורה רי\"א, ס\"ק לה");
      }
      return null;
    }
    const f = ra < rb ? a : b, o = other(f);
    const ch = c.chaviv === o.id ? `, אפילו ש${o.name} חביב עליך יותר` : "";
    if (f.kind === "hamotzi") return res(f, `על ${f.name} מברכים "המוציא", והיא קודמת לכל הברכות${ch}. (ובסעודה עם לחם, "המוציא" פוטרת את רוב המאכלים שבסעודה.)`, S.hamotzi);
    if (f.kind === "mezW" && o.kind === "mezB") return res(f, `שניהם "בורא מיני מזונות". ${f.name} מחיטה ו${o.name} משעורה, והחיטה קודמת לשעורה בפסוק "ארץ חטה ושעורה".`, S.wheatBarley);
    if (f.kind === "mezW" || f.kind === "mezB") return res(f, `"בורא מיני מזונות" חשובה יותר, כי מחמשת מיני דגן עושים לחם. לכן מברכים על ${f.name} לפני ${o.name}${ch}.`, S.mez);
    if (f.kind === "gefen") return res(f, `ל${f.name} יש ברכה מיוחדת משלו, "בורא פרי הגפן", ולכן מברכים עליו לפני ${o.name}${o.sp ? `, אפילו ש${o.name} משבעת המינים` : ""}${ch}.`, S.gefen);
    // נשאר: פרי (העץ או האדמה) מול שהכל
    return res(f, `"${BRACHA[f.kind]}" אומרת בדיוק על מה מברכים, ו"שהכל" כוללת הכל. לכן מברכים על ${f.name} לפני ${o.name}${ch}.`, S.shehakol);
  }

  // מסדרים שולחן: מחזיר את הסדר הנכון ואת ההסבר בין כל שניים, או null אם יש זוג בלי סדר ברור.
  function solve(items, c = {}) {
    const n = items.length, wins = new Array(n).fill(0);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const r = compare(items[i], items[j], c);
      if (!r) return null;
      wins[r.first === items[i].id ? i : j]++;
    }
    const order = items.map((f, i) => [f, wins[i]]).sort((x, y) => y[1] - x[1]).map(x => x[0]);
    // בודקים שהסדר עקבי: כל אחד קודם לכל מי שאחריו
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (compare(order[i], order[j], c).first !== order[i].id) return null;
    return { order, steps: order.slice(0, -1).map((f, i) => compare(f, order[i + 1], c)) };
  }

  // ---- יצירת שולחנות ----
  const pick = (arr, r) => arr[Math.floor(r() * arr.length)];
  function shuffle(a, r = Math.random) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const ofKind = k => FOODS.filter(f => f.kind === k && !f.sp);
  const SEVEN = FOODS.filter(f => f.sp);
  const ETZ = ofKind("etz"), ADAMA = ofKind("adama"), SHEHAKOL = ofKind("shehakol");
  // מקרים של חביב ושלם: כל תבנית מחזירה { items, c }
  const TWISTS = [
    r => { const s = pick(SEVEN, r), e = pick(ETZ, r); return { items: [s, e], c: { chaviv: e.id } }; },                    // מין שבעה מול חביב, אותה ברכה
    r => { const [x, y] = shuffle(ETZ, r); return { items: [x, y], c: { chaviv: x.id } }; },                                 // שניים העץ, אחד חביב
    r => { const e = pick(ETZ, r), a = pick(ADAMA, r); return { items: [e, a], c: { chaviv: a.id } }; },                    // העץ מול האדמה החביב
    r => { const s = pick(SEVEN, r), a = pick(ADAMA, r); return { items: [s, a], c: { chaviv: a.id } }; },                  // מין שבעה מול האדמה החביב
    r => { const s = pick(SEVEN, r), a = pick(ADAMA, r); return { items: [s, a], c: {} }; },                                // מין שבעה מול האדמה, שווים
    r => { const h = pick(SHEHAKOL, r), a = pick([...ADAMA, ...ETZ], r); return { items: [h, a], c: { chaviv: h.id } }; },  // שהכל חביב
    r => { const s = pick(SEVEN.filter(x => CAN_HALF.has(x.id)), r), e = pick(ETZ, r); return { items: [s, e], c: { half: s.id, chaviv: e.id } }; }, // חצי רימון מול תפוח
    r => { const [x, y] = shuffle([...ETZ.filter(f => CAN_HALF.has(f.id))], r); return { items: [x, y], c: { half: x.id, chaviv: x.id } }; }, // חצי חביב מול שלם
    r => { const [x, y] = shuffle(ADAMA.filter(f => CAN_HALF.has(f.id)), r); return { items: [x, y], c: { half: x.id } }; }, // חצי מול שלם באדמה
    r => { const m = pick(ofKind("mezW"), r), f = pick([...SEVEN, ...ETZ, ...ADAMA], r); return { items: [m, f], c: { chaviv: f.id } }; }, // מזונות מול פרי חביב
    r => { const [x, y] = shuffle(ADAMA, r); return { items: [x, y], c: { chaviv: y.id } }; },                               // שניים האדמה, אחד חביב
    r => { const [x, y] = shuffle(SHEHAKOL, r); return { items: [x, y], c: { chaviv: x.id } }; },                           // שניים שהכל, אחד חביב
  ];
  // שלבים: 1 שש הברכות, 2 שבעת המינים, 3 חביב ושלם, 4 שולחן מלא
  const STAGES = [
    { id: 1, name: "שש הברכות", icon: "🍽️", text: "המוציא, מזונות, הגפן, העץ, האדמה, שהכל. כל המאכלים חביבים עליך באותה מידה." },
    { id: 2, name: "שבעת המינים", icon: "🌾", text: "חיטה, שעורה, יין, זית, תמר, ענבים, תאנה ורימון. הסדר נקבע לפי הפסוק." },
    { id: 3, name: "חביב ושלם", icon: "💛", text: "מה שתמיד חביב עליך, פרי שלם וחצי פרי. מתי החביב קודם, ומתי לא?" },
    { id: 4, name: "שולחן מלא", icon: "🎉", text: "הכל יחד: חמישה מאכלים על השולחן." },
  ];
  // שולחן חדש לשלב. size = כמה מאכלים (לא חובה)
  function table(stage, r = Math.random, size) {
    for (let t = 0; t < 200; t++) {
      let items, c = {};
      if (stage === 1) {
        const kinds = shuffle(["hamotzi", "mezW", "gefen", "etz", "adama", "shehakol"], r).slice(0, size || 3 + Math.floor(r() * 2));
        items = kinds.map(k => pick(ofKind(k), r));
      } else if (stage === 2) {
        const pool = [...SEVEN, pick(ofKind("mezW"), r), byId.barley, pick(ofKind("gefen"), r)];
        items = shuffle(pool, r).slice(0, size || 3 + Math.floor(r() * 2));
      } else if (stage === 3) {
        ({ items, c } = pick(TWISTS, r)(r));
        // לפעמים מוסיפים עוד מאכל שהסדר שלו ברור
        if (!size && r() < .5) {
          const extra = pick(FOODS.filter(f => !items.includes(f) && !f.sp && (f.kind === "shehakol" || f.kind === "gefen" || f.kind === "mezW")), r);
          items = [...items, extra];
        }
      } else {
        const n = size || 5;
        items = shuffle(FOODS, r).slice(0, n);
        if (r() < .5) c = { chaviv: pick(items, r).id };
      }
      if (size && items.length !== size) continue;
      const s = solve(items, c);
      if (s) return { items: shuffle(items, r), c, ...s };
    }
    return table(1, r, 3);
  }

  // ---- שאלות מחלוקת: "לפי הרב פלוני, על מה מברכים קודם?" (שאלה קשה יותר, 3 נקודות) ----
  // מאכלים שמופיעים רק בשאלות המחלוקת
  const EXTRA = [
    { id: "kernels", name: "קליות חיטה", icon: "🌾", kind: "adama" },
    { id: "oats", name: "דייסת שיבולת שועל", icon: "🥣", kind: "mezB" },
  ];
  EXTRA.forEach(f => { byId[f.id] = f; });
  // כל מחלוקת: מאכלים, מצב (c: chaviv = תמיד חביב, now = מתחשק עכשיו), והדעות. answer = id או "any" (איזה שרוצים).
  const DISPUTES = [
    { items: ["olives", "cucumber"], c: {}, views: [
      { posek: "מרן המחבר (השולחן ערוך)", answer: "any", why: "כשהברכות שונות, אף אחת מהן לא פוטרת את השנייה, ולכן אין קדימה ומברכים על איזה שרוצים, אפילו שהזית משבעת המינים.", src: "שו\"ע רי\"א, א; משנה ברורה ס\"ק ז" },
      { posek: "הרמ\"א והמשנה ברורה", answer: "olives", why: "גם כשהברכות שונות יש קדימה. כששניהם חביבים עליך באותה מידה, מקדימים את מין שבעת המינים.", src: "רמ\"א רי\"א, א; משנה ברורה ס\"ק ט, לה" },
    ] },
    { items: ["olives", "banana"], c: { chaviv: "banana" }, views: [
      { posek: "מרן המחבר (השולחן ערוך)", answer: "any", why: "הברכות שונות, ולכן מברכים על איזה שרוצים, ואפילו אינו חביב.", src: "שו\"ע רי\"א, א" },
      { posek: "הרמ\"א והמשנה ברורה", answer: "banana", why: "כשהברכות שונות מקדימים את החביב, ולא את מין שבעת המינים.", src: "רמ\"א רי\"א, א; משנה ברורה ס\"ק ט, לה" },
    ] },
    { items: ["olives", "apple"], c: { now: "apple" }, views: [
      { posek: "הרמב\"ם", answer: "apple", why: "לדעת הרמב\"ם מקדימים את מה שחביב עליך באותה שעה, אפילו כשהברכות שוות והשני משבעת המינים.", src: "שו\"ע רי\"א, ב; משנה ברורה ס\"ק יב-יג" },
      { posek: "הדעה הראשונה בשולחן ערוך (רוב הפוסקים)", answer: "olives", why: "כשהברכות שוות, מין שבעת המינים קודם, אפילו שהשני חביב עליך יותר.", src: "שו\"ע רי\"א, א; משנה ברורה ס\"ק ה, יג" },
    ] },
    { items: ["apple", "pear"], c: { chaviv: "apple", now: "pear" }, views: [
      { posek: "הרא\"ש (מנהג אשכנז)", answer: "apple", why: "\"חביב\" הוא מה שרגיל להיות תמיד חביב עליך. מברכים על התפוח, טועמים ממנו קצת, ואחר כך אוכלים את מה שמתחשק.", src: "שו\"ע רי\"א, א; משנה ברורה ס\"ק ו, י, לה" },
      { posek: "הט\"ז", answer: "pear", why: "\"חביב\" הוא מה שחביב עליך עכשיו. המשנה ברורה כותב שמי שעושה כך \"יש לו על מי לסמוך\".", src: "משנה ברורה רי\"א, ס\"ק יא" },
    ] },
    { items: ["kernels", "olives"], c: {}, views: [
      { posek: "המגן אברהם", answer: "kernels", why: "החיטה קודמת לזית בפסוק (\"ארץ חטה\"), ולכן מקדימים אותה גם כשמברכים עליה \"האדמה\".", src: "משנה ברורה רי\"א, ס\"ק כז, לה" },
      { posek: "הגר\"א", answer: "any", why: "כשהברכות שונות לא הולכים אחרי מין שבעה, ולכן גם לא אחרי מה שמוקדם בפסוק. מברכים על איזה שרוצים.", src: "משנה ברורה רי\"א, ס\"ק כז" },
    ] },
    { items: ["oats", "olives"], c: {}, views: [
      { posek: "המגן אברהם", answer: "olives", why: "שיבולת שועל לא כתובה בפסוק בפירוש, והזית מוקדם בפסוק, ולכן הזיתים קודמים.", src: "משנה ברורה רי\"א, ס\"ק לד-לו" },
      { posek: "הלבוש והרבה אחרונים", answer: "oats", why: "\"בורא מיני מזונות\" קודמת לכל הפירות, גם מזונות משיבולת שועל.", src: "משנה ברורה רי\"א, ס\"ק כה, לו" },
    ] },
    { items: ["apple", "carrot"], c: {}, views: [
      { posek: "הדעה הראשונה בשולחן ערוך", answer: "any", why: "\"העץ\" ו\"האדמה\" הן ברכות שונות, ולכן מברכים על איזה שרוצים.", src: "שו\"ע רי\"א, ג" },
      { posek: "ה\"יש אומרים\" בשולחן ערוך, שהאחרונים הסכימו לנהוג כמותם", answer: "apple", why: "כששניהם חביבים באותה מידה, \"בורא פרי העץ\" קודמת.", src: "שו\"ע רי\"א, ג; משנה ברורה ס\"ק יח" },
    ] },
  ];
  // שאלת מחלוקת אקראית: { items, c, posek, answer, why, src, other: [{posek, answer}] }
  function dispute(r = Math.random) {
    const d = DISPUTES[Math.floor(r() * DISPUTES.length)], v = d.views[Math.floor(r() * d.views.length)];
    return { items: shuffle(d.items.map(id => byId[id]), r), c: d.c, ...v, other: d.views.filter(x => x !== v) };
  }

  window.TEIRE_KDIMA = { BRACHA, FOODS, byId, STAGES, DISPUTES, compare, solve, table, dispute, nm, rank };
})();
