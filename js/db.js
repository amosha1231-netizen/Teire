// שכבת הנתונים: Supabase כשמוגדר, אחרת שמירה מקומית בדפדפן (localStorage).
(function () {
  const cfg = window.TEIRE_CONFIG;
  const useSupabase = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase);
  // חשבונות שחקנים (שם משתמש וסיסמה) דורשים Supabase, ואת עדכון 4 ב-SQL. מכבים עם ACCOUNTS: false ב-config.js.
  const accounts = useSupabase && cfg.ACCOUNTS !== false;

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // השאלות המובנות נקראות תמיד מ-content/torah.js, כך שתיקון שם מגיע לכולם.
  // ממסד הנתונים לוקחים רק שאלות שגולשים הציעו ומנהל אישר. (העותקים הישנים של השאלות המובנות שם מסומנים "צוות האתר" ומדולגים.)
  const SITE = "צוות האתר";
  const builtIn = place => window.TEIRE_SEED.map((q, i) => ({ ...q, id: "seed-" + i, status: "approved", author_name: SITE }))
    .filter(q => !place || q.place === place);
  const fromUsers = list => (list || []).filter(q => q.author_name !== SITE);

  // ---------- מצב מקומי ----------
  const LS_KEY = "teire.questions.v2";
  const local = {
    mode: "local",
    _all() {
      try {
        const raw = localStorage.getItem(LS_KEY);
        if (raw) return fromUsers(JSON.parse(raw));
      } catch (e) { /* ignore */ }
      return [];
    },
    _save(list) {
      try { localStorage.setItem(LS_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
    },
    async approved(place) {
      return builtIn(place).concat(this._all().filter(q => q.status === "approved" && (!place || q.place === place)));
    },
    async counts() {
      const c = {};
      (await this.approved()).forEach(q => { c[q.place] = (c[q.place] || 0) + 1; });
      return c;
    },
    async submit(q) {
      const list = this._all();
      const id = list.reduce((m, x) => Math.max(m, x.id), 0) + 1;
      list.push({ ...q, id, status: "pending", created_at: new Date().toISOString() });
      this._save(list);
    },
    async pending() { return this._all().filter(q => q.status === "pending"); },
    async allApproved() { return this._all().filter(q => q.status === "approved").reverse(); },
    async remove(id) { this._save(this._all().filter(q => q.id !== id)); },
    async setStatus(id, status) {
      const list = this._all();
      const q = list.find(x => x.id === id);
      if (q) q.status = status;
      this._save(list);
    },
    async update(id, fields) {
      const list = this._all();
      const q = list.find(x => x.id === id);
      if (q) Object.assign(q, fields);
      this._save(list);
    },
    // כניסת מנהל מקומית עם קוד
    _admin: sessionStorage.getItem("teire.admin") === "1",
    async isAdmin() { return this._admin; },
    async login(_email, pin) {
      if (pin !== cfg.LOCAL_ADMIN_PIN) throw new Error("קוד שגוי");
      this._admin = true; sessionStorage.setItem("teire.admin", "1");
    },
    async logout() { this._admin = false; sessionStorage.removeItem("teire.admin"); },
    // טבלת האלופים צריכה שרת משותף, אז במצב מקומי היא לא זמינה
    async leaderboard() { return null; },
    async submitScore() {},
    async leaveBoard() {},
    async addGameScore(game, name, score) {
      let list = [];
      try { list = JSON.parse(localStorage.getItem("teire.gamescores") || "[]"); } catch (e) { /* ignore */ }
      list.push({ game, name, score, created_at: new Date().toISOString() });
      try { localStorage.setItem("teire.gamescores", JSON.stringify(list.slice(-500))); } catch (e) { /* ignore */ }
    },
    async topGameScores(game) {
      let list = [];
      try { list = JSON.parse(localStorage.getItem("teire.gamescores") || "[]"); } catch (e) { /* ignore */ }
      return list.filter(x => x.game === game).sort((a, b) => b.score - a.score || a.created_at.localeCompare(b.created_at)).slice(0, 10);
    },
    async report(r) {
      let list = [];
      try { list = JSON.parse(localStorage.getItem("teire.reports") || "[]"); } catch (e) { /* ignore */ }
      list.push({ ...r, id: Date.now(), created_at: new Date().toISOString() });
      try { localStorage.setItem("teire.reports", JSON.stringify(list.slice(-200))); } catch (e) { /* ignore */ }
    },
    async reports() {
      try { return (JSON.parse(localStorage.getItem("teire.reports") || "[]")).reverse(); } catch (e) { return []; }
    },
    async dismissReport(id) {
      try { localStorage.setItem("teire.reports", JSON.stringify((JSON.parse(localStorage.getItem("teire.reports") || "[]")).filter(x => x.id !== id))); } catch (e) { /* ignore */ }
    },
    // סוג הטלפון של השחקנים (במצב מקומי: רק השחקנים בדפדפן הזה)
    async saveDevice(id, name, device, tester) {
      let list = [];
      try { list = JSON.parse(localStorage.getItem("teire.devices") || "[]"); } catch (e) { /* ignore */ }
      list = list.filter(x => x.id !== id).concat({ id, name, device, tester, updated_at: new Date().toISOString() });
      try { localStorage.setItem("teire.devices", JSON.stringify(list)); } catch (e) { /* ignore */ }
    },
    async devices() {
      try { return (JSON.parse(localStorage.getItem("teire.devices") || "[]")).map(({ id, ...r }) => r).reverse(); } catch (e) { return []; }
    },
    async signUp() { throw new Error("חשבונות זמינים רק כשהאתר מחובר לשרת"); },
    async signIn() { throw new Error("חשבונות זמינים רק כשהאתר מחובר לשרת"); },
    async currentUser() { return null; },
    async signOutPlayer() {},
    async loadProgress() { return null; },
    async saveProgress() {},
  };

  const playerEmail = u => u + "@players.teire-app.com";

  // ---------- מצב Supabase ----------
  const OLD_PLACES = ["gan-eden", "teiva", "ohel", "mitzrayim", "sinai", "midbar", "beit-midrash", "beit-knesset"];
  // שגיאה שאומרת שמסד הנתונים עוד לא קיבל את עדכון 2 (אין עמודת level, או שהתחנה לא מותרת)
  const needsUpdate = e => /level|questions_place_check|PGRST204|42703/.test((e.message || "") + " " + (e.code || ""));
  let sb = null;
  const remote = {
    mode: "supabase",
    async approved(place) {
      let query = sb.from("questions").select("*").eq("status", "approved");
      if (place) query = query.eq("place", place);
      // אם השרת לא עונה (רשת איטית או סינון), לא משאירים את השחקן על "טוען...": אחרי 6 שניות משחקים עם השאלות המובנות
      const { data, error } = await Promise.race([query, new Promise(r => setTimeout(() => r({ error: new Error("timeout") }), 6000))]);
      if (error) {
        // מסד הנתונים עוד לא הוקם או לא זמין: משחקים עם השאלות המובנות
        console.warn("Supabase לא זמין, משתמשים בשאלות המובנות", error);
        return builtIn(place);
      }
      return builtIn(place).concat(fromUsers(data));
    },
    async allApproved() {
      const { data, error } = await sb.from("questions").select("*").eq("status", "approved").order("created_at", { ascending: false });
      if (error) throw error;
      return fromUsers(data);
    },
    async remove(id) {
      const { error } = await sb.from("questions").delete().eq("id", id);
      if (error) throw error;
    },
    async counts() {
      const { data, error } = await sb.from("questions").select("place, author_name").eq("status", "approved");
      if (error) throw error;
      const c = {};
      builtIn().concat(fromUsers(data)).forEach(q => { c[q.place] = (c[q.place] || 0) + 1; });
      return c;
    },
    async submit(q) {
      // בלי select: משתמש אנונימי לא רשאי לקרוא שאלות שממתינות לאישור.
      // שדות ריקים לא נשלחים, כדי שמסד נתונים ישן (בלי עדכון 3) יקבל שאלות רגילות בלי שגיאה.
      const row = Object.fromEntries(Object.entries(q).filter(([, v]) => v != null && v !== ""));
      let { error } = await sb.from("questions").insert({ ...row, status: "pending" });
      if (error && needsUpdate(error)) {
        // מסד הנתונים עוד בלי עדכון 2: שאלה רגילה לשלב 1 עוברת גם בלי השדה level
        if ((row.level || 1) === 1 && OLD_PLACES.includes(row.place)) {
          const { level, ...rest } = row;
          ({ error } = await sb.from("questions").insert({ ...rest, status: "pending" }));
        } else throw new Error("כדי להציע שאלות לשלבים קשים, לתחנות החדשות, לכוללים או לפרשת השבוע, המנהל צריך להריץ ב-Supabase את הקובץ supabase/update-2.sql ואחריו את supabase/update-3.sql.");
      }
      if (error) throw error;
    },
    async pending() {
      const { data, error } = await sb.from("questions").select("*").eq("status", "pending").order("created_at");
      if (error) throw error;
      return data;
    },
    async setStatus(id, status) {
      const { error } = await sb.from("questions").update({ status }).eq("id", id);
      if (error) throw error;
    },
    async update(id, fields) {
      const { error } = await sb.from("questions").update(fields).eq("id", id);
      if (error && needsUpdate(error)) throw new Error("כדי לשמור שלב או תחנה חדשה צריך להריץ את הקובץ supabase/update-2.sql ב-Supabase.");
      if (error) throw error;
    },
    // ---- טבלת האלופים ----
    async leaderboard() {
      const { data, error } = await sb.rpc("get_leaderboard");
      if (error) { console.warn("טבלת האלופים לא זמינה", error); return null; }
      return data;
    },
    async submitScore(id, name, stars, souls) {
      const { error } = await sb.rpc("submit_score", { p_id: id, p_name: name, p_stars: stars, p_souls: souls });
      if (error) console.warn("עדכון הטבלה נכשל", error);
    },
    async leaveBoard(id) {
      const { error } = await sb.rpc("leave_board", { p_id: id });
      if (error) throw error;
    },
    async isAdmin() {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return false;
      const { data } = await sb.from("admins").select("email").eq("email", session.user.email);
      return !!(data && data.length);
    },
    async login(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw new Error("אימייל או סיסמה שגויים");
      if (!(await this.isAdmin())) {
        await sb.auth.signOut();
        throw new Error("המשתמש הזה אינו מוגדר כמנהל");
      }
    },
    async logout() { await sb.auth.signOut(); },
    // ---------- חשבונות שחקנים ----------
    // שם המשתמש הופך לכתובת דמה (שלא נשלחת לשום מקום) כדי שאפשר להשתמש ב-Supabase Auth
    async signUp(username, password) {
      const u = (username || "").trim().toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(u)) throw new Error("שם המשתמש: 3 עד 20 תווים, אנגלית, ספרות או קו תחתון");
      if ((password || "").length < 6) throw new Error("הסיסמה חייבת להיות לפחות 6 תווים");
      const { data, error } = await sb.auth.signUp({ email: playerEmail(u), password, options: { data: { username: u } } });
      if (error) throw new Error(/already|registered/i.test(error.message) ? "שם המשתמש הזה כבר תפוס" : error.message);
      if (!data.session) throw new Error("החשבון נוצר, אבל לא נכנסנו. צריך לכבות ב-Supabase את Confirm email");
      return u;
    },
    async signIn(username, password) {
      const u = (username || "").trim().toLowerCase();
      const { error } = await sb.auth.signInWithPassword({ email: playerEmail(u), password });
      if (error) throw new Error("שם משתמש או סיסמה שגויים");
      return u;
    },
    // החשבון של השחקן (לא של מנהל). מנהל בלי שם משתמש נחשב כלא מחובר לשחקן.
    async currentUser() {
      const { data: { session } } = await sb.auth.getSession();
      const name = session && session.user.user_metadata && session.user.user_metadata.username;
      return name ? { id: session.user.id, username: name } : null;
    },
    async signOutPlayer() { await sb.auth.signOut(); },
    async loadProgress() {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) throw new Error("לא מחוברים");
      const { data, error } = await sb.from("progress").select("data").eq("user_id", session.user.id).maybeSingle();
      if (error) throw error;
      return data ? data.data : null;
    },
    async addGameScore(game, name, score) {
      const { error } = await sb.from("game_scores").insert({ game, name, score });
      if (error) throw error;
    },
    async topGameScores(game) {
      const { data, error } = await sb.from("game_scores").select("name, score, created_at").eq("game", game).order("score", { ascending: false }).order("created_at", { ascending: true }).limit(10);
      if (error) throw error;
      return data || [];
    },
    async report(r) {
      const { error } = await sb.from("reports").insert(r);
      if (error) throw error;
    },
    async reports() {
      const { data, error } = await sb.from("reports").select("*").order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return data || [];
    },
    async dismissReport(id) {
      const { error } = await sb.from("reports").delete().eq("id", id);
      if (error) throw error;
    },
    // supabase/update-9.sql. השחקן מעדכן רק את השורה שלו (לפי המזהה הסודי), ורק מנהל קורא.
    async saveDevice(id, name, device, tester) {
      const { error } = await sb.rpc("set_device", { p_id: id, p_name: name, p_device: device, p_tester: !!tester });
      if (error) throw error;
    },
    async devices() {
      const { data, error } = await sb.from("player_devices").select("name, device, tester, updated_at").order("updated_at", { ascending: false }).limit(500);
      if (error) throw error;
      return data || [];
    },
    async saveProgress(player) {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return;
      const { error } = await sb.from("progress").upsert({ user_id: session.user.id, data: player, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
  };

  // ---------- 💬 דיון על שאלות (supabase/update-13.sql) ----------
  // שחקנים כותבים וקוראים רק דרך הפונקציות בשרת. המזהה הסודי (secret) מגביל קצב ומאפשר למנהל לחסום, ולא נשלח לאחרים.
  const DISCUSS_ERR = { "too fast": "רגע, אפשר לכתוב תגובה אחת כל 20 שניות", "too many": "הגעתם למספר התגובות להיום. נתראה מחר!", busy: "יש עכשיו עומס בדיונים, נסו שוב בעוד כמה דקות", duplicate: "כבר כתבתם את התגובה הזאת", blocked: "אי אפשר לכתוב תגובות מהמכשיר הזה", "bad length": "התגובה צריכה להיות בין 2 ל-500 תווים" };
  const discussError = e => {
    const m = (e && e.message) || "";
    const k = Object.keys(DISCUSS_ERR).find(x => m.includes(x));
    if (k) return new Error(DISCUSS_ERR[k]);
    // הפונקציות עוד לא קיימות בשרת: המנהל צריך להריץ את update-13.sql
    if (/discuss|PGRST202|PGRST205|42883|42P01|404/.test(m + " " + (e && e.code))) { const x = new Error("הדיונים עוד לא הופעלו בשרת"); x.notReady = true; return x; }
    return new Error("לא הצלחנו להתחבר, נסו שוב");
  };
  const remoteDiscuss = {
    async list(qkey) {
      const { data, error } = await sb.rpc("discuss_list", { p_qkey: qkey });
      if (error) throw discussError(error);
      return data || [];
    },
    async counts(keys) {
      if (!keys.length) return {};
      const { data, error } = await sb.rpc("discuss_counts", { p_keys: keys.slice(0, 50) });
      if (error) throw discussError(error);
      return Object.fromEntries((data || []).map(r => [r.qkey, Number(r.n)]));
    },
    async post(r) {
      const { data, error } = await sb.rpc("discuss_post", { p_qkey: r.qkey, p_place: r.place || "", p_question: r.question, p_name: r.name, p_body: r.body, p_kind: r.kind, p_client: r.client || null });
      if (error) throw discussError(error);
      return data;
    },
    async flag(id, client) {
      const { error } = await sb.rpc("discuss_flag", { p_id: id, p_client: client });
      if (error) throw discussError(error);
    },
    // ---- מנהל ----
    async adminList(which) {
      let q = sb.from("discussions").select("id, qkey, place, question, name, body, kind, status, is_team, resolved, flags, auto_held, created_at");
      if (which === "pending") q = q.eq("status", "pending").order("created_at");
      else if (which === "errors") q = q.eq("kind", "error").eq("resolved", false).neq("status", "hidden").order("created_at");
      else q = q.order("created_at", { ascending: false });
      const { data, error } = await q.limit(200);
      if (error) throw discussError(error);
      return data || [];
    },
    async setStatus(id, status) {
      const { error } = await sb.from("discussions").update({ status }).eq("id", id);
      if (error) throw error;
    },
    async resolve(id) {
      const { error } = await sb.from("discussions").update({ resolved: true }).eq("id", id);
      if (error) throw error;
    },
    async remove(id) {
      const { error } = await sb.from("discussions").delete().eq("id", id);
      if (error) throw error;
    },
    async block(id) {
      const { error } = await sb.rpc("discuss_block", { p_id: id });
      if (error) throw error;
    },
    async premod() {
      const { data, error } = await sb.from("discuss_settings").select("premod").eq("id", 1).maybeSingle();
      if (error) throw discussError(error);
      return data ? data.premod : true;
    },
    async setPremod(on) {
      const { error } = await sb.from("discuss_settings").update({ premod: !!on }).eq("id", 1);
      if (error) throw error;
    },
  };
  // מצב מקומי (בלי שרת): הכול נשמר בדפדפן הזה, לבדיקה
  const DKEY = "teire.discuss.local";
  const dAll = () => { try { return JSON.parse(localStorage.getItem(DKEY)) || []; } catch (e) { return []; } };
  const dSave = l => { try { localStorage.setItem(DKEY, JSON.stringify(l.slice(-500))); } catch (e) { /* ignore */ } };
  const dEdit = (id, f) => dSave(dAll().map(x => x.id === id ? { ...x, ...f } : x));
  const localDiscuss = {
    async list(qkey) { return dAll().filter(x => x.qkey === qkey && x.status === "visible"); },
    async counts(keys) { const c = {}; dAll().forEach(x => { if (x.status === "visible" && keys.includes(x.qkey)) c[x.qkey] = (c[x.qkey] || 0) + 1; }); return c; },
    async post(r) {
      const team = local._admin, list = dAll();
      const status = team ? "visible" : (localStorage.getItem(DKEY + ".premod") === "0" ? "visible" : "pending");
      list.push({ id: Date.now(), qkey: r.qkey, place: r.place, question: r.question, name: team ? "צוות האתר" : r.name, body: r.body, kind: r.kind, status, is_team: team, resolved: false, flags: 0, created_at: new Date().toISOString() });
      dSave(list);
      return status;
    },
    async flag(id) { const x = dAll().find(y => y.id === id); if (x) dEdit(id, { flags: x.flags + 1, status: x.flags + 1 >= 3 && !x.is_team ? "pending" : x.status }); },
    async adminList(which) {
      const l = dAll();
      if (which === "pending") return l.filter(x => x.status === "pending");
      if (which === "errors") return l.filter(x => x.kind === "error" && !x.resolved && x.status !== "hidden");
      return l.reverse();
    },
    async setStatus(id, status) { dEdit(id, { status }); },
    async resolve(id) { dEdit(id, { resolved: true }); },
    async remove(id) { dSave(dAll().filter(x => x.id !== id)); },
    async block(id) { dEdit(id, { status: "hidden" }); },
    async premod() { return localStorage.getItem(DKEY + ".premod") !== "0"; },
    async setPremod(on) { localStorage.setItem(DKEY + ".premod", on ? "1" : "0"); },
  };

  if (useSupabase) sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  window.TeireDB = useSupabase ? remote : local;
  window.TeireDB.accounts = accounts;
  window.TeireDB.discuss = useSupabase ? remoteDiscuss : localDiscuss;
  window.TeireDB.shuffle = shuffle;
  window.TeireDB.realtime = sb; // לדו-קרב בזמן אמת (null במצב מקומי)

  // ---------- יהלומים 💎 ----------
  // נשמרים רק בשרת (עדכון 10). כל מכשיר מקבל חשבון שקט (anonymous) בלי הרשמה, והיהלומים שייכים לו.
  // השרת לבדו מוסיף יהלומים (אחרי תשלום) ומוריד אותם (בקנייה), כך שאי אפשר לזייף מהדפדפן.
  async function session() {
    const { data: { session } } = await sb.auth.getSession();
    if (session) return session;
    const { data, error } = await sb.auth.signInAnonymously();
    if (error) throw new Error("לא הצלחנו להתחבר לשרת");
    return data.session;
  }
  // באפליקציית האנדרואיד יהלומים רק דרך Google Play Billing (RevenueCat). בלי מפתח אנדרואיד, אין יהלומים ואין מחירים באפליקציה.
  const androidNoBilling = !!(window.TeireNative && window.TeireNative.inApp && !cfg.REVENUECAT_ANDROID_KEY);
  window.TeireDB.gems = useSupabase && cfg.GEMS === true && !androidNoBilling ? {
    async userId() { return (await session()).user.id; },
    async state() {
      await session();
      const { data, error } = await sb.rpc("my_gems");
      if (error) throw error;
      return data;
    },
    async buy(itemId) {
      await session();
      const { data, error } = await sb.rpc("buy_gem_item", { p_item: itemId });
      if (error) throw new Error(/not enough/.test(error.message) ? "אין מספיק יהלומים" : "הקנייה נכשלה, נסו שוב");
      return data;
    },
    async deleteAccount() {
      await session();
      const { error } = await sb.rpc("delete_my_account");
      if (error) throw error;
      await sb.auth.signOut();
    },
  } : null;
})();
