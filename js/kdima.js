// היכל סדר הברכות: שלושה משחקים על קדימה בברכות (הכללים והמאכלים ב-content/kdima.js).
// "t" סדר השולחן: מקישים על המאכלים לפי הסדר שבו מברכים. 4 שלבים, 3 חיים. אחרי כל שולחן רואים את הסדר הנכון ולמה.
// "f" המקרר: מוציאים מהמקרר מאכל אחרי מאכל לפי הסדר, נגד השעון. מקרר ריק = מקרר חדש ועוד זמן. 3 חיים לטעויות.
// "q" מי ראשון?: שני מאכלים, מקישים מהר על זה שמברכים עליו קודם. הזמן מתקצר ככל שממשיכים.
(function () {
  const K = window.TEIRE_KDIMA;
  const LIVES = 3;
  const FRIDGE_TIME = 90, FRIDGE_BONUS = 5; // שניות
  const PER_STAGE = 3; // שולחנות בכל שלב לפני שעוברים לשלב הבא
  const VERSE = `<div class="kd-verse">"<b class="kd-eretz">ארץ</b> חִטָּה וּשְׂעֹרָה וְגֶפֶן וּתְאֵנָה וְרִמּוֹן, <b class="kd-eretz">ארץ</b> זֵית שֶׁמֶן וּדְבָשׁ" <small>(דברים ח, ח)</small></div>`;
  const STAGE_INTRO = {
    1: `<p>כשכמה מאכלים לפניך ורוצים לאכול מכולם, מברכים לפי סדר החשיבות:</p>
      <div class="kd-ladder"><span>🍞 המוציא</span><span>🍰 מזונות</span><span>🍷 הגפן</span><span>🍎 העץ</span><span>🍌 האדמה</span><span>🍫 שהכל</span></div>
      <p class="small muted">מקור: שו"ע או"ח רי"א, ג-ה; משנה ברורה רי"א, ס"ק לה. בשלב הזה כל המאכלים חביבים עליך באותה מידה.</p>`,
    2: `<p>שבעת המינים חשובים, והסדר ביניהם נקבע לפי הפסוק. מה שקרוב יותר למילה "ארץ" קודם, ובשוויון "ארץ" הראשונה קודמת:</p>${VERSE}
      <div class="kd-ladder"><span>🌾 חיטה</span><span>🫒 זית</span><span>🌾 שעורה</span><span>🌴 תמר</span><span>🍇 ענבים</span><span>🟣 תאנה</span><span>🔴 רימון</span></div>
      <p class="small muted">מזונות (מחיטה ומשעורה) והיין קודמים לפירות של שבעת המינים. מקור: שו"ע רי"א, ד-ו; משנה ברורה ס"ק כ-כו, לה.</p>`,
    3: `<p><b>💛 חביב</b> = מה שתמיד חביב עליך (ולא מה שמתחשק לך דווקא עכשיו).</p>
      <ul class="kd-rules">
        <li>באותה ברכה, מין משבעת המינים קודם, אפילו לחביב ואפילו הוא רק חצי פרי.</li>
        <li>באותה ברכה בלי שבעת המינים, <b>השלם</b> קודם לחצי, אפילו אם החצי חביב. אחר כך החביב קודם.</li>
        <li>בין "העץ" ל"האדמה" החביב קודם, אפילו אם השני משבעת המינים.</li>
        <li>המוציא, מזונות והגפן קודמים לכל פרי, ופרי קודם לשהכל, גם אם השני חביב עליך יותר.</li>
      </ul>
      <p class="small muted">מקור: שו"ע רי"א, א-ג; משנה ברורה ס"ק ד-ו, ט, יד, יח, לה.</p>`,
    4: `<p>עכשיו הכל יחד: חמישה מאכלים על השולחן. לפעמים אחד מהם חביב עליך במיוחד.</p>`,
  };

  function start(el, opt) {
    const esc = opt.esc;
    const r = Math.random;
    let lives = LIVES, score = 0, over = false;
    const timers = [];
    const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
    let tick = null;
    const hearts = () => "❤️".repeat(Math.max(0, lives)) + "🤍".repeat(LIVES - Math.max(0, lives));
    const tags = (f, c) => [c.chaviv === f.id ? `<em class="kd-tag love">💛 תמיד חביב עליך</em>` : "", c.half === f.id ? `<em class="kd-tag half">½ רק חצי</em>` : "", c.now === f.id ? `<em class="kd-tag now">😋 מתחשק לך עכשיו</em>` : ""].join("");
    const card = (f, c, extra = "") => `<button class="kd-food ${f.sp ? "sp" : ""} ${c.chaviv === f.id ? "love" : ""}" data-id="${f.id}" ${extra}>
        <span class="kd-ico">${f.icon}</span><b>${esc(K.nm(f, c))}</b>${tags(f, c)}<i class="kd-num"></i></button>`;
    const why = s => `<div class="kd-why">💡 ${esc(s.why)}<small>מקור: ${esc(s.src)}</small></div>`;
    const orderList = t => `<ol class="kd-order">${t.order.map((f, i) => `<li><span class="kd-ico">${f.icon}</span><b>${esc(K.nm(f, t.c))}</b> <small>${esc(K.BRACHA[f.kind])}</small></li>${t.steps[i] ? why(t.steps[i]) : ""}`).join("")}</ol>`;
    // שאלת מחלוקת: "לפי הרב פלוני, על מה מברכים קודם?" נכון = 3 נקודות, טעות לא מורידה חיים
    const DISPUTE_POINTS = 3;
    const ansText = (d, a) => a === "any" ? "מברכים על איזה שרוצים" : `${K.byId[a].icon} ${esc(K.byId[a].name)} קודם`;
    function disputeRound(then) {
      const d = K.dispute(r);
      el.innerHTML = `<div class="kd-game kd-dispute">
        <div class="arena-top"><span>${hearts()}</span><span class="pill kd-dbadge">⚖️ שאלת מחלוקת · ${DISPUTE_POINTS} נקודות</span><span class="pill dark">⭐ ${score}</span></div>
        <p class="kd-ask">לפי <b>${esc(d.posek)}</b>: על מה מברכים <b>קודם</b>?</p>
        <div class="kd-duel">${d.items.map(f => card(f, d.c)).join(`<span class="kd-vs">או</span>`)}</div>
        <button class="btn ghost big-btn kd-any" data-id="any">🤷 איזה שרוצים</button>
        <div id="kdres"></div></div>`;
      const btns = [...el.querySelectorAll(".kd-food, .kd-any")];
      btns.forEach(b => b.onclick = () => {
        const ok = b.dataset.id === d.answer;
        btns.forEach(x => { x.disabled = true; if (x.dataset.id === d.answer) x.classList.add("good"); else if (x === b) x.classList.add("bad"); });
        if (ok) { score += DISPUTE_POINTS; if (opt.onSpark) opt.onSpark(); }
        el.querySelector(".arena-top .pill.dark").textContent = "⭐ " + score;
        el.querySelector("#kdres").innerHTML = `
          <div class="food-result ${ok ? "ok" : "no"}">${ok ? `🏆 מצוין! +${DISPUTE_POINTS} נקודות` : "לא הפעם, זו הייתה שאלה קשה. אין הורדת חיים."}</div>
          <div class="kd-why">💡 לפי ${esc(d.posek)}: ${ansText(d, d.answer)}. ${esc(d.why)}<small>מקור: ${esc(d.src)}</small></div>
          ${d.other.map(o => `<div class="kd-why other">⚖️ ולפי ${esc(o.posek)}: ${ansText(d, o.answer)}. ${esc(o.why)}<small>מקור: ${esc(o.src)}</small></div>`).join("")}
          <button class="btn gold big-btn" id="kdnext">ממשיכים ▶</button>`;
        const nb = el.querySelector("#kdnext"); nb.scrollIntoView({ block: "nearest" });
        nb.onclick = then;
      });
    }
    function end() {
      if (over) return; over = true;
      clearInterval(tick); timers.forEach(clearTimeout);
      opt.onEnd(score);
    }

    // ---------- סדר השולחן ----------
    function playTable() {
      let stage = opt.stage || 1, done = 0, t = null, picks = [], played = 0;
      function intro() {
        const st = K.STAGES[stage - 1];
        el.innerHTML = `<div class="kd-game">
          <div class="arena-top"><span>${hearts()}</span><span class="pill dark">⭐ ${score}</span></div>
          <div class="kd-stage"><div class="kd-stage-ico">${st.icon}</div><h2>שלב ${stage}: ${esc(st.name)}</h2>${STAGE_INTRO[stage]}
          <button class="btn gold big-btn" id="kgo">מסדרים את השולחן!</button></div></div>`;
        el.querySelector("#kgo").onclick = round;
        if (opt.onStage) opt.onStage(stage);
      }
      function round() {
        t = K.table(stage, r); picks = [];
        const st = K.STAGES[stage - 1];
        el.innerHTML = `<div class="kd-game">
          <div class="arena-top"><span>${hearts()}</span><span class="pill">${st.icon} שלב ${stage} · שולחן ${Math.min(done, PER_STAGE) + 1}${stage < 4 ? "/" + PER_STAGE : ""}</span><span class="pill dark">⭐ ${score}</span></div>
          <p class="kd-ask">הקישו על המאכלים <b>לפי הסדר שבו מברכים</b>:</p>
          <div class="kd-table">${t.items.map(f => card(f, t.c)).join("")}</div>
          <div class="row center-row"><button class="btn ghost" id="kclear">↺ מההתחלה</button><button class="btn gold" id="kcheck" disabled>בודקים ✔</button></div>
          <div id="kres"></div></div>`;
        const btns = [...el.querySelectorAll(".kd-food")];
        const sync = () => {
          btns.forEach(b => { const i = picks.indexOf(b.dataset.id); b.classList.toggle("picked", i >= 0); b.querySelector(".kd-num").textContent = i >= 0 ? i + 1 : ""; });
          el.querySelector("#kcheck").disabled = picks.length !== t.items.length;
        };
        btns.forEach(b => b.onclick = () => {
          const id = b.dataset.id, i = picks.indexOf(id);
          if (i >= 0) picks.splice(i); else picks.push(id);
          sync();
          if (picks.length === t.items.length) el.querySelector("#kcheck").focus();
        });
        el.querySelector("#kclear").onclick = () => { picks = []; sync(); };
        el.querySelector("#kcheck").onclick = check;
      }
      function check() {
        const ok = t.order.every((f, i) => picks[i] === f.id);
        el.querySelectorAll(".kd-food").forEach(b => { b.disabled = true; const i = picks.indexOf(b.dataset.id); b.classList.add(t.order[i] && t.order[i].id === b.dataset.id ? "good" : "bad"); });
        el.querySelector(".row").remove();
        played++;
        if (ok) { score++; done++; if (opt.onSpark) opt.onSpark(); } else lives--;
        el.querySelector(".arena-top span").textContent = hearts();
        el.querySelector(".arena-top .pill.dark").textContent = "⭐ " + score;
        const next = lives <= 0 ? "סיום" : (stage < 4 && done >= PER_STAGE ? "לשלב הבא ▶" : "השולחן הבא ▶");
        el.querySelector("#kres").innerHTML = `
          <div class="food-result ${ok ? "ok" : "no"}">${ok ? "🎉 נכון! תיקנתם ניצוץ קדושה ✨" : `😅 לא בדיוק. ${lives > 0 ? "נשארו " + lives + " חיים." : "נגמרו החיים."}`}</div>
          <h3 style="margin:10px 0 4px">הסדר הנכון:</h3>${orderList(t)}
          <button class="btn gold big-btn" id="knext">${next}</button>`;
        const nb = el.querySelector("#knext");
        nb.scrollIntoView({ block: "nearest" });
        nb.onclick = () => {
          if (lives <= 0) return end();
          if (stage < 4 && done >= PER_STAGE) { stage++; done = 0; return intro(); }
          if (stage >= 2 && played % 2 === 0) return disputeRound(round);
          round();
        };
      }
      intro();
    }

    // ---------- המקרר ----------
    function playFridge() {
      let left = FRIDGE_TIME, t = null, next = 0, fridges = 0;
      el.innerHTML = `<div class="kd-game kd-fridge-game">
        <div class="arena-top"><span id="klives">${hearts()}</span><span class="pill" id="ktime">⏱️ ${left}</span><span class="pill dark" id="kscore">⭐ 0</span></div>
        <div class="timebar"><span id="ktb"></span></div>
        <p class="kd-ask">הוציאו מהמקרר <b>לפי הסדר שבו מברכים</b>. מהר!</p>
        <div class="kd-fridge"><div class="kd-fridge-door"></div><div class="kd-shelves" id="kshelves"></div></div>
        <div id="khint" class="kd-hint"></div></div>`;
      const shelves = el.querySelector("#kshelves"), hint = el.querySelector("#khint");
      const show = () => {
        el.querySelector("#klives").textContent = hearts();
        el.querySelector("#kscore").textContent = "⭐ " + score;
        el.querySelector("#ktime").textContent = "⏱️ " + Math.ceil(left);
        el.querySelector("#ktb").style.width = Math.min(100, left / FRIDGE_TIME * 100) + "%";
      };
      function fill() {
        const st = [1, 2, 4, 4][Math.floor(r() * 4)];
        t = K.table(st, r, st === 4 ? 5 : 4); next = 0;
        shelves.innerHTML = t.items.map(f => card(f, t.c)).join("");
        shelves.classList.remove("open"); void shelves.offsetWidth; shelves.classList.add("open");
        shelves.querySelectorAll(".kd-food").forEach(b => b.onclick = () => take(b));
      }
      function take(b) {
        if (over) return;
        const want = t.order[next];
        if (b.dataset.id === want.id) {
          next++; score++;
          b.classList.add("out"); b.disabled = true;
          hint.innerHTML = "";
          if (next === t.order.length) {
            fridges++; left += FRIDGE_BONUS;
            if (opt.onSpark) opt.onSpark();
            hint.innerHTML = `<div class="food-result ok">🧊 המקרר התרוקן! +${FRIDGE_BONUS} שניות ✨</div>`;
            later(fill, 450);
          }
        } else {
          lives--;
          b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake");
          const s = K.compare(want, K.byId[b.dataset.id], t.c);
          hint.innerHTML = `<div class="food-result no">❌ קודם מברכים על ${want.icon} <b>${esc(K.nm(want, t.c))}</b></div>${s ? why(s) : ""}`;
          if (lives <= 0) { show(); return later(end, 2200); }
        }
        show();
      }
      const t0 = Date.now(); let last = t0;
      tick = setInterval(() => {
        const now = Date.now(); left -= (now - last) / 1000; last = now;
        if (left <= 0) { left = 0; show(); clearInterval(tick); hint.innerHTML = `<div class="food-result no">⏰ נגמר הזמן!</div>`; return later(end, 1400); }
        show();
      }, 200);
      fill(); show();
      opt.fridges = () => fridges;
    }

    // ---------- מי ראשון? ----------
    function playQuick() {
      let streak = 0, t = null, deadline = 0, locked = false, n = 0;
      let duel, hint, tb;
      function playQuickBoard() {
        el.innerHTML = `<div class="kd-game">
          <div class="arena-top"><span id="klives">${hearts()}</span><span class="pill" id="kstreak">🔥 ${streak}</span><span class="pill dark" id="kscore">⭐ ${score}</span></div>
          <div class="timebar"><span id="ktb"></span></div>
          <p class="kd-ask">על מה מברכים <b>קודם</b>?</p>
          <div class="kd-duel" id="kduel"></div>
          <div id="khint"></div></div>`;
        duel = el.querySelector("#kduel"); hint = el.querySelector("#khint"); tb = el.querySelector("#ktb");
      }
      playQuickBoard();
      const limit = () => Math.max(3, 7 - streak * .25) * 1000;
      function round() {
        if (++n % 6 === 0) { locked = true; return disputeRound(() => { playQuickBoard(); round(); }); }
        locked = false; hint.innerHTML = "";
        const st = [1, 2, 3, 3, 4][Math.floor(r() * 5)];
        t = K.table(st, r, 2);
        duel.innerHTML = t.items.map(f => card(f, t.c)).join(`<span class="kd-vs">או</span>`);
        duel.querySelectorAll(".kd-food").forEach(b => b.onclick = () => answer(b.dataset.id));
        deadline = Date.now() + limit();
      }
      function answer(id) {
        if (locked || over) return; locked = true;
        const ok = id === t.order[0].id;
        duel.querySelectorAll(".kd-food").forEach(b => { b.disabled = true; b.classList.add(b.dataset.id === t.order[0].id ? "good" : "bad"); });
        if (ok) {
          score++; streak++;
          if (streak % 5 === 0 && opt.onSpark) opt.onSpark();
          hint.innerHTML = `<div class="food-result ok">✔ נכון!${streak >= 3 ? " 🔥 " + streak + " ברצף" : ""}</div>`;
          later(round, 650);
        } else {
          lives--; streak = 0;
          hint.innerHTML = `<div class="food-result no">${id ? "❌ לא הפעם" : "⏰ נגמר הזמן"}</div>${why(t.steps[0])}
            <button class="btn gold big-btn" id="kcont">${lives > 0 ? "ממשיכים ▶" : "סיום"}</button>`;
          el.querySelector("#kcont").onclick = () => lives > 0 ? round() : end();
          el.querySelector("#kcont").scrollIntoView({ block: "nearest" });
        }
        el.querySelector("#klives").textContent = hearts();
        el.querySelector("#kscore").textContent = "⭐ " + score;
        el.querySelector("#kstreak").textContent = "🔥 " + streak;
      }
      tick = setInterval(() => {
        if (locked || over) return;
        const left = deadline - Date.now();
        tb.style.width = Math.max(0, left / limit() * 100) + "%";
        if (left <= 0) answer("");
      }, 100);
      round();
    }

    if (opt.mode === "f") playFridge(); else if (opt.mode === "q") playQuick(); else playTable();
    return { stop() { over = true; clearInterval(tick); timers.forEach(clearTimeout); } };
  }

  // ---------- בסוף המשחק: כל סדר הברכות בשורה, והמצלמה עוברת עליהם משמאל לימין ----------
  const RUNGS = [
    { kind: "hamotzi", label: "המוציא" }, { kind: "mezW", label: "מזונות מחיטה" }, { id: "barley", label: "מזונות משעורה" },
    { kind: "gefen", label: "הגפן" }, { id: "olives", label: "זית" }, { id: "dates", label: "תמר" }, { id: "grapes", label: "ענבים" },
    { id: "figs", label: "תאנה" }, { id: "pom", label: "רימון" }, { kind: "etz", label: "העץ" }, { kind: "adama", label: "האדמה" },
    { kind: "shehakol", label: "שהכל" },
  ];
  function showcase(el, esc) {
    const pickOne = r => r.id ? K.byId[r.id] : (l => l[Math.floor(Math.random() * l.length)])(K.FOODS.filter(f => f.kind === r.kind && !f.sp));
    const foods = RUNGS.map(r => ({ f: pickOne(r), label: r.label }));
    el.innerHTML = `<div class="kd-show">
      <h3>🎬 סדר הברכות מההתחלה עד הסוף</h3>
      <div class="kd-cam"><div class="kd-track" dir="ltr">${foods.map((x, i) => `
        <div class="kd-shot ${x.f.sp ? "sp" : ""}"><span class="kd-n">${i + 1}</span><span class="kd-ico">${x.f.icon}</span><b>${esc(x.f.name)}</b><small>${esc(x.label)}</small></div>`).join("")}
      </div></div>
      <button class="btn ghost" id="kreplay">🎬 שוב</button></div>`;
    const cam = el.querySelector(".kd-cam"), track = el.querySelector(".kd-track"), shots = [...el.querySelectorAll(".kd-shot")];
    let raf = 0;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    function run() {
      cancelAnimationFrame(raf);
      if (still) { cam.classList.add("still"); return; }
      const pad = Math.max(0, cam.clientWidth / 2 - 55) + "px";
      track.style.paddingLeft = track.style.paddingRight = pad;
      const span = Math.max(0, track.scrollWidth - cam.clientWidth), dur = shots.length * 900, wait = 600;
      let t0 = null;
      const frame = now => {
        if (t0 == null) t0 = now;
        const p = Math.max(0, Math.min(1, (now - t0 - wait) / dur));
        const e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        const x = span * e;
        track.style.transform = `translateX(${-x}px)`;
        const mid = x + cam.clientWidth / 2;
        shots.forEach(s => { const c = s.offsetLeft + s.offsetWidth / 2, d = Math.min(1, Math.abs(c - mid) / s.offsetWidth); s.style.transform = `scale(${1.25 - d * .3})`; s.style.opacity = 1 - d * .45; });
        if (p < 1) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }
    el.querySelector("#kreplay").onclick = run;
    run();
    return { stop() { cancelAnimationFrame(raf); } };
  }

  window.TeireKdima = { start, showcase, FRIDGE_TIME };
})();
