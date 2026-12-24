// 💬 דיון על כל שאלה באתר: תגובות של שחקנים, דיווח "יש כאן טעות", ותשובות של צוות האתר.
// כל שאלה מזוהה לפי נוסח השאלה בלבד, כך שאותה שאלה מקבלת אותו דיון בכל מקום (תחנה, דו-קרב, עלמא).
// בטיחות: בהתחלה כל תגובה מחכה לאישור מנהל, אין קישורים/טלפון/אימייל, הגבלת קצב בשרת, סימון תגובה פוגענית, וחסימה.
(function () {
  const db = () => window.TeireDB;
  let cfg = { who: () => ({ name: "", secret: "" }), toast: t => console.log(t) };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const qText = q => String(q.question || q.text || "").trim();
  const key = q => qText(q).replace(/\s+/g, " ").slice(0, 500);

  // אותה בדיקה שהשרת עושה, כדי להסביר לשחקן מיד למה לא שולחים
  function problem(body) {
    if (body.length < 2) return "כתבו לפחות כמה מילים";
    if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|co|il|net|org|me|ly|io|app|gg|tv)\b|t\.me|wa\.me)/i.test(body)) return "אי אפשר לשתף קישורים בדיון";
    if (/[^ @]+@[^ @]+\.[a-z]/i.test(body)) return "אי אפשר לשתף כתובת אימייל בדיון";
    if (/[0-9]{7,}/.test(body.replace(/[ \-.()+]/g, ""))) return "אי אפשר לשתף מספרי טלפון בדיון";
    return "";
  }

  // התגובות שלי שעוד מחכות לאישור: נשמרות רק אצלי, כדי שאראה שהן נשלחו
  const MINE = "teire.discuss.mine";
  const mine = () => { try { return JSON.parse(localStorage.getItem(MINE)) || {}; } catch (e) { return {}; } };
  function addMine(k, item) {
    const all = mine();
    all[k] = (all[k] || []).concat(item).slice(-10);
    const keys = Object.keys(all);
    if (keys.length > 100) delete all[keys[0]];
    try { localStorage.setItem(MINE, JSON.stringify(all)); } catch (e) { /* ignore */ }
  }
  const FLAGGED = "teire.discuss.flagged";
  const flagged = () => { try { return JSON.parse(localStorage.getItem(FLAGGED)) || []; } catch (e) { return []; } };

  // ---- מספר התגובות על הכפתור: כל הבקשות של אותו רגע יוצאות לשרת בבת אחת, ונשמרות לדקה ----
  const cache = new Map();
  let waiting = new Map(), timer = null;
  function countFor(k) {
    const c = cache.get(k);
    if (c && Date.now() - c.at < 60000) return Promise.resolve(c.n);
    return new Promise(res => {
      (waiting.get(k) || waiting.set(k, []).get(k)).push(res);
      if (!timer) timer = setTimeout(flush, 30);
    });
  }
  async function flush() {
    const batch = waiting; waiting = new Map(); timer = null;
    let got = {};
    try { got = await db().discuss.counts([...batch.keys()]); } catch (e) { /* בלי מספר */ }
    batch.forEach((list, k) => {
      const n = got[k] || 0;
      cache.set(k, { n, at: Date.now() });
      list.forEach(r => r(n));
    });
  }
  const label = n => `💬 דיון על השאלה${n ? ` (${n})` : ""}`;

  // כפתור "דיון" מתחת לשאלה שכבר ענו עליה
  function mount(el, q, opts) {
    if (!el || !q || !qText(q)) return;
    const b = document.createElement("button");
    b.type = "button"; b.className = "discuss-btn"; b.textContent = label(0);
    b.onclick = () => open(q, opts);
    el.appendChild(b);
    countFor(key(q)).then(n => { b.textContent = label(n); });
    return b;
  }

  // בסוף משחק מהיר (דו-קרב, מרוץ, עלמא): רשימה מקופלת של השאלות מהמשחק
  function mountList(el, items) {
    const list = [];
    const seen = new Set();
    (items || []).forEach(q => { if (q && qText(q) && !seen.has(key(q))) { seen.add(key(q)); list.push(q); } });
    if (!el || !list.length) return;
    const box = document.createElement("details");
    box.className = "discuss-list";
    box.innerHTML = `<summary>💬 לדון בשאלות מהמשחק (${list.length})</summary><div class="discuss-rows"></div>`;
    const rows = box.querySelector(".discuss-rows");
    list.slice(0, 30).forEach(q => {
      const r = document.createElement("button");
      r.type = "button"; r.className = "discuss-row";
      r.innerHTML = `<span>${esc(qText(q))}</span><b>💬</b>`;
      r.onclick = () => open(q);
      rows.appendChild(r);
    });
    box.addEventListener("toggle", () => {
      if (!box.open || box.dataset.counted) return;
      box.dataset.counted = "1";
      rows.querySelectorAll(".discuss-row").forEach((r, i) => countFor(key(list[i])).then(n => { if (n) r.querySelector("b").textContent = "💬 " + n; }));
    });
    el.appendChild(box);
  }

  function when(iso) {
    const d = new Date(iso), mins = Math.round((Date.now() - d) / 60000);
    if (mins < 1) return "עכשיו";
    if (mins < 60) return `לפני ${mins} דק׳`;
    if (mins < 60 * 24) return `לפני ${Math.round(mins / 60)} שע׳`;
    return d.toLocaleDateString("he-IL", { day: "numeric", month: "numeric", year: "2-digit" });
  }

  function commentHTML(c, isMine) {
    const flags = flagged();
    return `<div class="dz-c ${c.is_team ? "team" : ""} ${c.kind === "error" ? "err" : ""} ${isMine ? "mine" : ""}">
      <div class="dz-meta"><b>${c.is_team ? "✅ " : ""}${esc(c.name)}</b>${c.kind === "error" ? `<span class="dz-tag">🚩 טעות?</span>` : ""}${c.resolved ? `<span class="dz-tag ok">✓ הצוות בדק</span>` : ""}<span class="muted">${isMine ? "⏳ מחכה לאישור (רק אתם רואים)" : when(c.created_at)}</span></div>
      <div class="dz-body" data-noi18n>${esc(c.body)}</div>
      ${!isMine && !c.is_team && c.id ? `<button class="dz-flag" data-flag="${esc(c.id)}" ${flags.includes(c.id) ? "disabled" : ""}>${flags.includes(c.id) ? "סומן, תודה" : "⚑ תגובה לא בסדר"}</button>` : ""}
    </div>`;
  }

  let ov = null;
  function close() { if (ov) { ov.remove(); ov = null; document.removeEventListener("keydown", onKey); } }
  const onKey = ev => { if (ev.key === "Escape") close(); };

  async function open(q, opts) {
    close();
    opts = opts || {};
    const k = key(q), who = cfg.who() || {};
    const right = Array.isArray(q.answers) && q.answers[q.correct] != null ? q.answers[q.correct] : q.right;
    let kind = opts.error ? "error" : "comment";
    ov = document.createElement("div");
    ov.className = "dz-ov";
    ov.innerHTML = `
      <div class="dz-card card" role="dialog" aria-modal="true" aria-label="דיון על השאלה">
        <div class="dz-head"><h3>💬 דיון על השאלה</h3><button class="dz-x" data-close aria-label="סגירה">✕</button></div>
        <div class="dz-q" data-noi18n>${esc(qText(q))}${right ? `<div class="small">התשובה באתר: <b>${esc(right)}</b></div>` : ""}</div>
        <div class="dz-list" id="dzlist"><p class="muted center small">טוען...</p></div>
        <form class="dz-form" id="dzform">
          <div class="dz-kinds">
            <button type="button" class="dz-kind" data-kind="comment">💬 תגובה או שאלה</button>
            <button type="button" class="dz-kind" data-kind="error">🚩 נראה לי שיש טעות</button>
          </div>
          <textarea id="dzbody" rows="3" maxlength="500" required placeholder="מה דעתכם? אם יש טעות, כתבו מה לא נכון ומה המקור"></textarea>
          <div class="dz-send"><span class="small muted">בשם: <b id="dzname">${esc(who.name || "אורח")}</b></span><button class="btn small" type="submit" id="dzsend">שליחה</button></div>
          <div id="dzmsg"></div>
          <p class="dz-rules small muted">כותבים בכבוד ובשפה נקייה, בלי קישורים ובלי פרטים אישיים (טלפון, כתובת, בית ספר). צוות האתר קורא את התגובות ומוריד כל מה שלא מתאים.</p>
        </form>
      </div>`;
    document.body.appendChild(ov);
    document.addEventListener("keydown", onKey);
    ov.addEventListener("click", ev => { if (ev.target === ov || ev.target.closest("[data-close]")) close(); });
    const setKind = v => { kind = v; ov.querySelectorAll(".dz-kind").forEach(b => b.classList.toggle("on", b.dataset.kind === v)); };
    ov.querySelectorAll(".dz-kind").forEach(b => b.onclick = () => setKind(b.dataset.kind));
    setKind(kind);
    const listEl = ov.querySelector("#dzlist"), msg = ov.querySelector("#dzmsg"), here = ov;

    let notReady = false;
    async function load() {
      let rows = [];
      try { rows = await db().discuss.list(k); } catch (e) { notReady = !!e.notReady; if (!notReady) { listEl.innerHTML = `<p class="muted center small">${esc(e.message)}</p>`; return; } }
      if (ov !== here) return;
      cache.set(k, { n: rows.length, at: Date.now() });
      const bodies = new Set(rows.map(r => r.body));
      const pend = (mine()[k] || []).filter(m => !bodies.has(m.body) && Date.now() - m.at < 14 * 864e5);
      listEl.innerHTML = rows.map(c => commentHTML(c)).join("") + pend.map(m => commentHTML({ ...m, name: who.name || "אורח" }, true)).join("")
        || `<p class="muted center small">${notReady ? "הדיון ייפתח בקרוב. כבר עכשיו אפשר לדווח על טעות, והצוות יבדוק." : "עוד אין תגובות. אתם הראשונים!"}</p>`;
      listEl.querySelectorAll("[data-flag]").forEach(b => b.onclick = async () => {
        const id = Number(b.dataset.flag);
        b.disabled = true; b.textContent = "סומן, תודה";
        try { localStorage.setItem(FLAGGED, JSON.stringify(flagged().concat(id).slice(-300))); } catch (e) { /* ignore */ }
        try { await db().discuss.flag(id, who.secret); } catch (e) { /* לא נורא */ }
      });
    }
    load();
    // מנהל מחובר כותב בשם צוות האתר
    Promise.resolve(db().isAdmin()).then(a => { const n = here.querySelector("#dzname"); if (a && n) n.textContent = "צוות האתר"; }).catch(() => {});

    ov.querySelector("#dzform").onsubmit = async ev => {
      ev.preventDefault();
      const ta = here.querySelector("#dzbody"), btn = here.querySelector("#dzsend");
      const body = ta.value.replace(/\s+/g, " ").trim();
      const bad = problem(body);
      if (bad) { msg.innerHTML = `<div class="notice err small">${esc(bad)}</div>`; return; }
      btn.disabled = true; msg.innerHTML = "";
      const fresh = cfg.who() || {};
      const row = { qkey: k, place: q.place || "", question: qText(q).slice(0, 400), name: (fresh.name || "אורח").slice(0, 20), body, kind, client: fresh.secret };
      try {
        const status = await db().discuss.post(row);
        ta.value = "";
        if (status === "visible") { cache.delete(k); msg.innerHTML = `<div class="notice ok small">התגובה נוספה 👍</div>`; }
        else { addMine(k, { body, kind, at: Date.now() }); msg.innerHTML = `<div class="notice ok small">תודה! התגובה תופיע אחרי שהצוות יבדוק אותה.</div>`; }
        load();
      } catch (e) {
        if (e.notReady && kind === "error") {
          // עד שהמנהל מריץ את update-13.sql, דיווח על טעות נשלח לרשימת הדיווחים הישנה
          try {
            await db().report({ place: q.place || "", question: qText(q).slice(0, 400), qkey: k.slice(0, 500), reason: body.slice(0, 400) });
            ta.value = ""; msg.innerHTML = `<div class="notice ok small">תודה! נבדוק את השאלה.</div>`;
          } catch (e2) { msg.innerHTML = `<div class="notice err small">לא הצלחנו לשלוח, נסו שוב</div>`; }
        } else msg.innerHTML = `<div class="notice err small">${esc(e.notReady ? "הדיון ייפתח בקרוב. בינתיים אפשר לבחור \"נראה לי שיש טעות\" ולדווח לצוות." : e.message)}</div>`;
      }
      btn.disabled = false;
    };
    if (opts.focus !== false) setTimeout(() => { const t = here.querySelector("#dzbody"); if (t && matchMedia("(hover: hover)").matches) t.focus(); }, 50);
  }

  window.TeireDiscuss = { setup(o) { cfg = { ...cfg, ...o }; }, key, mount, mountList, open, close, problem };
})();
