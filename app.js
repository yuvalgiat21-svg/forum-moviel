import { firebaseConfig, ROLES, BREAKFAST } from "./config.js?v=3";
import { createProtocolUI } from "./protocol.js?v=10";
import { renderProtocol, runsOf, staffRuns, partial, COLORS } from "./protocol-render.js?v=6";
import { sensHits, tasksIn, askText, readAnswer } from "./check.js?v=3";
import { createNotify } from "./notify.js?v=1";
import { createMail } from "./mail.js?v=2";
import { demoProtocol } from "./demo.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signOut, signInWithEmailAndPassword, sendPasswordResetEmail,
  setPersistence, browserLocalPersistence, getMultiFactorResolver, TotpMultiFactorGenerator } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getStore, collection, doc, setDoc, deleteDoc, onSnapshot, getDoc, getDocs, query, orderBy, watchConn } from "./store.js?v=2";

// אותו פרויקט ואותה כתובת אתר כמו פורטל בוגרת, ולכן מי שמחובר לפורטל כבר מחובר גם כאן.
const app  = initializeApp(firebaseConfig);
const auth = getAuth(app);
const fdb  = getStore(app);
const EMBED = window.top !== window;   // בתוך המסגרת של הפורטל: בלי הכותרת, היא כבר מופיעה שם
if(EMBED) document.documentElement.classList.add("embed");

const $  = id => document.getElementById(id);
const MONTHS = ["ינואר","פברואר","מרץ","אפריל","מאי","יוני","יולי","אוגוסט","ספטמבר","אוקטובר","נובמבר","דצמבר"];
const ST = [["done","✅"],["prog","🟡"],["no","❌"]];

let me = null;
let meetingId = null, unsubs = [];
let mem = {}, fu = [], tsk = [], arch = [];
let mbox = null, proto = null, apprs = {}, meRole = null, noamMail = "", meetingsList = [];
const DEMO = new URLSearchParams(location.search).has("demo");
const WANT = new URLSearchParams(location.search).get("m");

/* =================== פרוטוקול ואישורים =================== */
const pui = createProtocolUI($("protoBox"), {
  roles: ROLES,
  openMeeting: id => openMeeting(id),
  approve: async (roleId, data) => {
    if(DEMO){ window.__demoApprove(roleId, data); return; }
    if(!meetingId || !proto) throw new Error("no protocol");
    await setDoc(doc(fdb, `meetings/${meetingId}/approvals/${roleId}`), {
      ok: !!data.ok, comment: String(data.comment || "").slice(0, 2000),
      ...(data.sig ? { sig: data.sig } : {}), ...(data.proxy ? { proxy: true } : {}),
      ver: proto.ver || 1, at: Date.now(), by: (me && me.email) || ""
    });
  },
  saveStaff: async d => {
    if(DEMO) return;
    const id = meetingId, m = meetingsList.find(x => x.id === id) || {};
    await setDoc(doc(fdb, `meetings/${id}/protocol/main`), { ...d, ver: ((proto && proto.ver) || 0) + 1, participants: ["yuval", "noam"], deadline: 0, at: Date.now(),
      doc: { title: "עדכון לצוות על הנעשה בישיבת פורום מוביל", date: m.date || id } });
  },
  markSent: async () => { if(!DEMO) await setDoc(doc(fdb, `meetings/${meetingId}/protocol/main`), { sentAt: Date.now() }, { merge: true }); },
  markApproved: async () => {
    if(DEMO) return;
    await setDoc(doc(fdb, "meetings", meetingId), { approved: true, approvedAt: Date.now() }, { merge: true });
    const m = meetingsList.find(x => x.id === meetingId); if(m) m.approved = true;
    pui.update({ approvedList: meetingsList.filter(x => x.approved) });
  },
});
function meInfo(){
  return { role: meRole, admin: meRole === "yuval" || meRole === "noam",
    email: (me && me.email) || "", meeting: meetingId, noamMail };
}
async function whoAmI(){
  meRole = null;
  if(!me || !me.email) return;
  const s = await getDoc(doc(fdb, "config", "people"));   // תפקיד ← מייל (או כמה מיילים, מופרדים בפסיק)
  if(s.exists()) noamMail = String(s.data().noam || "").split(",")[0].trim();
  const em = me.email.toLowerCase();
  for(const [k, v] of Object.entries(s.exists() ? s.data() : {}))
    if(String(v).toLowerCase().split(",").map(x => x.trim()).includes(em)) meRole = k;
}

/* =================== כניסה: מייל וסיסמה =================== */
const say = (msg, ok) => { const e = $("gateErr"); e.textContent = msg; e.hidden = !msg; e.style.color = ok ? "#1F7A4D" : ""; };
function gate(msg){ $("gate").hidden = false; $("app").hidden = true; say(msg || ""); }

$("gateForm").onsubmit = async ev => {
  ev.preventDefault();
  const em = $("em").value.trim(), pw = $("pw").value;
  if(!em || !pw){ say("צריך לכתוב מייל וסיסמה."); return; }
  say(""); $("btnIn").disabled = true;
  try{
    await setPersistence(auth, browserLocalPersistence);
    try{ await signInWithEmailAndPassword(auth, em, pw); }
    catch(e){
      if(e?.code !== "auth/multi-factor-auth-required") throw e;   // מי שחיבר אפליקציית קודים
      const rs = getMultiFactorResolver(auth, e), c = (prompt("הקוד מאפליקציית הקודים (6 ספרות)") || "").replace(/\D/g, "");
      await rs.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(rs.hints[0].uid, c));
    }
    $("pw").value = "";
  }catch(e){
    const c = e?.code || "";
    say(/network/.test(c) ? "אין חיבור כרגע. בדקו את האינטרנט ונסו שוב."
      : /too-many/.test(c) ? "יותר מדי ניסיונות. נסו שוב בעוד כמה דקות."
      : /verification-code/.test(c) ? "הקוד לא נכון. נסו שוב."
      : "המייל או הסיסמה לא נכונים. פעם ראשונה, או ששכחתם? לחצו על הקישור למטה.");
  }finally{ $("btnIn").disabled = false; }
};
$("btnReset").onclick = async () => {
  const em = $("em").value.trim();
  if(!em){ say("כתבו קודם את המייל שלכם למעלה."); return; }
  try{ auth.languageCode = "he"; await sendPasswordResetEmail(auth, em); say("אם המייל רשום אצלנו, נשלח אליו קישור לבחירת סיסמה. כדאי לבדוק גם בספאם.", true); }
  catch(e){ say(/invalid-email/.test(e?.code || "") ? "כתובת המייל לא תקינה." : "השליחה לא הצליחה. נסו שוב בעוד כמה דקות."); }
};
$("btnOut").hidden = EMBED;   // בתוך הפורטל יוצאים מהכפתור של הפורטל
const ntf = createNotify($("btnNtf"), { app, role: () => DEMO ? null : meRole });
$("btnOut").onclick = async () => { await ntf.bye(); await signOut(auth); location.reload(); };

// פעילות כאן נחשבת גם במסך שמסביב, כדי שהוא לא יצא לבד באמצע הישיבה
let lastAct = 0;
const act = () => { const n = Date.now(); if(me && n - lastAct > 15000){ lastAct = n; try{ localStorage.setItem("bogeret_last_act", String(n)); }catch(e){} } };
for(const ev of ["pointerdown", "keydown", "input", "wheel", "touchstart"]) document.addEventListener(ev, act, { passive: true, capture: true });

if(DEMO) runDemo(); else onAuthStateChanged(auth, async u => {
  if(!u || !u.email){ me = null; gate(); return; }
  if(me && me.uid === u.uid) return;
  me = u;
  try{ await whoAmI(); }
  catch(e){ if(!/permission/i.test(String(e))){ gate("אין חיבור כרגע. בדקו את האינטרנט ורעננו את הדף."); return; } }
  if(!meRole){ gate("החשבון שמחובר עכשיו לא מוגדר כחבר/ת פורום. אם זו טעות, כתבו ליובל."); return; }
  boot();
});

/* =================== עלייה =================== */
async function boot(){
  $("gate").hidden = true;
  $("app").hidden = false;
  $("who").textContent = (ROLES.find(r => r.id === meRole) || {}).name || me.email;
  // ההרשאות נאכפות גם בצד השרת.
  $("btnNew").hidden = $("archAdd").hidden = !meInfo().admin;
  drawRoles();
  pui.update({ me: meInfo() });
  ntf.start();
  mbox = createMail($("mailBox"), { app, onInfo: mail => pui.update({ mail }), signed: () => {
    const v = proto && proto.kind === "staff" && proto.ver, y = apprs && apprs.yuval, n = apprs && apprs.noam;
    return v && y && y.ok && y.ver === v && n && n.ok && n.ver === v ? { id: meetingId, ver: v, at: n.at, date: String((proto.doc || {}).date || meetingId).split("-").reverse().map(Number).join(".") } : null; } });
  mbox.start(meRole);
  await loadMeetings();
  watchArchive();
  watchConn(fdb, on => { online = on; showConn(); });
}

async function loadMeetings(){
  let snap;
  try{
    snap = await getDocs(query(collection(fdb,"meetings"), orderBy("date","desc")));
  }catch(e){ $("conn").textContent = "אין גישה לנתונים"; return; }
  const list = snap.docs.map(d => ({ id:d.id, ...d.data() }));
  meetingsList = list;
  pui.update({ approvedList: list.filter(m => m.approved) });
  if(!list.length){
    $("conn").textContent = meInfo().admin ? "עדיין לא נפתחה ישיבה — לחצו על \"ישיבה חדשה\"" : "עדיין לא נפתחה ישיבה";
    return;
  }
  const sel = $("msel");
  sel.innerHTML = "";
  for(const m of list){
    const o = document.createElement("option");
    o.value = m.id; o.textContent = m.title || m.id;
    sel.appendChild(o);
  }
  sel.onchange = () => openMeeting(sel.value);
  openMeeting(list.some(m => m.id === WANT) ? WANT : list[0].id);
  if(WANT && location.hash === "#proto") setTimeout(() => $("proto").scrollIntoView(), 300);
}

$("btnNew").onclick = () => newMeeting();

async function newMeeting(){
  try{
  const d = new Date();
  const dd = d.getDate(), mm = d.getMonth()+1, yy = d.getFullYear();
  const id = `${yy}-${String(mm).padStart(2,"0")}-${String(dd).padStart(2,"0")}`;
  const title = `פורום מוביל · ${dd}.${mm}.${yy}`;
  await setDoc(doc(fdb,"meetings",id), { title, date:id, createdAt:Date.now() }, { merge:true });
  const had = meetingsList.find(x => x.id === id);
  if(!(had && had.brk) && brkGuess(id)) await setDoc(doc(fdb,"meetings",id), { brk: brkGuess(id) }, { merge:true }).catch(() => {});
  try{ await pullTasks(id); }catch(e){ /* אפשר למשוך אחר כך בכפתור */ }
  await loadMeetings();
  }catch(e){ alert("רק נועם או יובל יכולים לפתוח ישיבה חדשה."); }
}

// מה עובר מישיבה לישיבה: המשימות החדשות של הקודמת, וכל מה שהיה בה במעקב ועוד לא בוצע.
// רק מוסיף מה שחסר, ולכן אפשר להפעיל שוב בלי כפילויות ובלי לאבד סטטוס שכבר סומן
async function pullTasks(id){
  const all = await getDocs(collection(fdb,"meetings"));
  const before = all.docs.map(x => x.id).filter(x => x < id).sort().pop();
  if(!before) return { before: "", n: 0, seen: 0 };
  const [ts, pf, cf] = await Promise.all([`meetings/${before}/tasks`, `meetings/${before}/followup`, `meetings/${id}/followup`].map(p => getDocs(collection(fdb, p))));
  const cur = cf.docs.map(d => ({ id: d.id, ...d.data() })), key = v => String(v.title || "").trim();
  const src = [...pf.docs.map(d => ({ id: d.id, ...d.data() })).filter(v => v.status !== "done").sort((a, b) => (a.n||0) - (b.n||0)),
               ...ts.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.at||0) - (b.at||0))].filter(key);
  let n = Math.max(0, ...cur.map(v => v.n || 0)), added = 0;
  for(const v of src){
    if(cur.some(c => c.id === v.id || key(c) === key(v))) continue;
    cur.push(v); added++;
    await setDoc(doc(fdb, `meetings/${id}/followup/${v.id}`), { n: ++n, title: v.title, who: v.who || "", due: v.due || "", status: "" });
  }
  return { before, n: added, seen: src.length };
}

/* =================== סבב ארוחת בוקר =================== */
const nameOf = id => (ROLES.find(r => r.id === id) || {}).name || "";
const brkNext = id => BREAKFAST[(BREAKFAST.indexOf(id) + 1) % BREAKFAST.length];
// לפי הסבב: מי שאחרי מי שהביא/ה בישיבה האחרונה שנרשמה. אם אין רישום, לא מנחשים
function brkGuess(mid){
  const last = meetingsList.filter(m => m.id < mid && BREAKFAST.includes(m.brk)).sort((a, b) => a.id < b.id ? 1 : -1)[0];
  return last ? brkNext(last.brk) : "";
}
function drawBrk(){
  const m = meetingsList.find(x => x.id === meetingId), box = $("brk");
  box.hidden = !m; if(!m) return;
  const adm = meInfo().admin, sel = $("brkSel"), now = BREAKFAST.includes(m.brk) ? m.brk : "", g = now ? "" : brkGuess(m.id);
  if(!sel.options.length) for(const id of ["", ...BREAKFAST]) sel.add(new Option(id ? nameOf(id) : "לא נרשם", id));
  sel.value = now; sel.hidden = !adm;
  $("brkWho").hidden = adm; $("brkWho").textContent = now ? nameOf(now) : "לא נרשם";
  $("brkNext").textContent = now ? "בפעם הבאה: " + nameOf(brkNext(now)) : g ? "לפי הסבב: " + nameOf(g) : "";
  const ol = $("brkList"); ol.textContent = "";
  for(const id of BREAKFAST){
    const li = document.createElement("li"); li.textContent = nameOf(id) + (id === now ? " · היום" : now && id === brkNext(now) ? " · הבא בתור" : "");
    if(id === now) li.className = "now"; ol.appendChild(li);
  }
}
$("brkSel").onchange = () => {
  const m = meetingsList.find(x => x.id === meetingId), v = $("brkSel").value; if(!m) return;
  const old = m.brk; m.brk = v; drawBrk(); drawLive();
  setDoc(doc(fdb, "meetings", m.id), { brk: v }, { merge: true })
    .then(() => { savedAt = Date.now(); failed = false; showConn(); }, () => { m.brk = old; drawBrk(); drawLive(); saveFail(); });
};

function openMeeting(id){
  if(meetingId === id) return;
  flushAll();   // מה שהוקלד ברגע האחרון נשמר לישיבה הקודמת
  meetingId = id;
  $("msel").value = id;
  for(const u of unsubs){ try{ u(); }catch(e){} }
  unsubs = [];
  mem = {}; fu = []; tsk = [];
  proto = null; apprs = {};
  drawAtt(); drawRoles(); drawTasks(); drawBrk(); $("fuMsg").textContent = $("aiMsg").textContent = "";
  $("aiBack").hidden = $("aiAsk").hidden = true; drawAi();
  $("fuAdd").hidden = !meInfo().admin;
  pui.reset(); pui.update({ proto: null, approvals: {}, me: meInfo() });

  const base = `meetings/${id}`;
  let first = true;
  unsubs.push(onSnapshot(doc(fdb, base), s => {   // מי הביא/ה ארוחת בוקר, גם כשמישהו אחר שינה
    const m = meetingsList.find(x => x.id === id); if(m && s.exists()){ m.brk = s.data().brk || ""; drawBrk(); drawLive(); }
  }, () => {}));
  unsubs.push(onSnapshot(collection(fdb,`${base}/members`), s => {
    mem = {}; s.forEach(d => mem[d.id] = d.data());
    if(first){ first = false; restoreDrafts(id); }
    // עדכון חי מאחרים לא דורס מה שהוקלד כאן ועוד לא אושר בשרת
    for(const p of Object.values(pend)) if(p.mid === id) mem[p.id] = { ...(mem[p.id] || {}), items: p.items };
    drawAtt(); drawRoles(); showConn();
  }, () => { failed = true; showConn(); }));
  unsubs.push(onSnapshot(collection(fdb,`${base}/followup`), s => {
    fu = s.docs.map(d => ({ id:d.id, ...d.data() })); drawFu();
  }));
  unsubs.push(onSnapshot(collection(fdb,`${base}/tasks`), s => {
    tsk = s.docs.map(d => ({ id:d.id, ...d.data() })); drawTasks();
  }));
  unsubs.push(onSnapshot(doc(fdb,`${base}/protocol/main`), s => {
    proto = s.exists() ? s.data() : null; pui.update({ proto }); if(mbox) mbox.refresh();
  }, () => pui.update({ proto: null })));
  unsubs.push(onSnapshot(collection(fdb,`${base}/approvals`), s => {
    apprs = {}; s.forEach(d => apprs[d.id] = d.data()); pui.update({ approvals: apprs }); if(mbox) mbox.refresh();
  }, () => {}));
}

/* =================== נוכחות =================== */
function drawAtt(){
  drawLive();
  const box = $("att");
  if(!box.dataset.built){
    for(const r of ROLES){
      const b = document.createElement("button");
      b.className = "chip"; b.type = "button"; b.dataset.id = r.id;
      b.textContent = r.name.split(" ")[0];
      b.setAttribute("aria-pressed","false");
      b.onclick = () => savePresent(r.id, !(mem[r.id]||{}).present);
      box.appendChild(b);
    }
    box.dataset.built = "1";
  }
  const here = [], away = [];
  for(const b of box.children){
    const on = !!(mem[b.dataset.id]||{}).present;
    b.setAttribute("aria-pressed", on ? "true" : "false");
    (on ? here : away).push(b.textContent);
  }
  const line = $("attline");
  line.textContent = "";
  if(!here.length){ line.textContent = "—"; return; }
  const b = document.createElement("b"); b.textContent = "נוכחים: ";
  line.appendChild(b);
  line.appendChild(document.createTextNode(
    here.join(", ") + (away.length ? "  (" + away.join(", ") + ")" : "")
  ));
}

/* =================== כרטיסים =================== */
function autoGrow(ta){ ta.style.height = "auto"; ta.style.height = (ta.scrollHeight + 2) + "px"; }

// פריט עם h:true הוא כותרת. העדכונים שאחריו, עד הכותרת הבאה, שייכים אליה
function itemNode(id, idx, it){
  if(it.h) return headNode(it);
  const d = document.createElement("div");
  d.className = "it" + (it.s && !partial(it) ? " sens" : "");
  const ta = editor(it);
  const row = document.createElement("div"); row.className = "row";
  const lb = document.createElement("label"); lb.className = "lbl";
  const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = !!it.s && !partial(it);
  lb.append(cb, document.createTextNode("כל הסעיף להנהלה בלבד"));
  const del = document.createElement("button");
  del.className = "del"; del.type = "button"; del.textContent = "מחק";
  row.append(lb, ...tools("הסעיף"), del); row.querySelector(".ins").after(mkBtn("ins insh", "+ כותרת", "הוספת כותרת חדשה מתחת")); d.append(ta, row);
  return d;
}
/* ---------- טקסט עם הדגשות ---------- */
const hex = c => {   // צבע מהדפדפן, בכל צורה, אל המספר שלו ברשימה
  const m = String(c || "").match(/\d+/g), s = /^#/.test(c) ? c : m && m.length >= 3 ? "#" + m.slice(0, 3).map(x => (+x).toString(16).padStart(2, "0")).join("") : "";
  return (Object.entries(COLORS).find(([, v]) => v.toLowerCase() === s.toLowerCase()) || [""])[0];
};
function readRuns(root, raw){
  const out = [];
  const add = (t, f) => { const l = out[out.length - 1]; if(l && l[1] === f) l[0] += t; else if(t) out.push([t, f]); };
  const walk = (n, b, u, c, m) => {
    for(const x of n.childNodes){
      if(x.nodeType === 3){ add(x.data.replace(/\u00a0/g, " "), (b ? "b" : "") + (u ? "u" : "") + c + (m ? "x" : "")); continue; }
      if(x.nodeType !== 1) continue;
      if(x.tagName === "BR"){ add("\n", ""); continue; }
      if(/^(DIV|P)$/.test(x.tagName) && out.length) add("\n", "");
      const w = x.style.fontWeight, d = x.style.textDecorationLine || x.style.textDecoration || "", col = x.getAttribute("color") || x.style.color;
      walk(x, w ? /bold|[6-9]00/.test(w) : b || /^(B|STRONG)$/.test(x.tagName), u || x.tagName === "U" || d.includes("underline"), col ? hex(col) : c, m || x.tagName === "MARK");
    }
  };
  walk(root, false, false, "", false);
  if(raw) return out;
  // הדפדפן מוסיף ירידת שורה אחת בסוף רק כדי שהסמן ייראה
  const l = out[out.length - 1];
  if(l && l[0].endsWith("\n")){ l[0] = l[0].slice(0, -1); if(!l[0]) out.pop(); }
  return out;
}
const hasX = r => r.some(([t, f]) => f.includes("x") && t.trim());
const packRuns = r => ({ t: r.map(x => x[0]).join(""), r: r.some(x => x[1]) ? r : undefined });
function paintRuns(root, it){
  root.textContent = "";
  const R = runsOf(it);
  for(const [t, f] of R){
    if(!t) continue;
    let n = document.createTextNode(t); const c = COLORS[(f.match(/[123]/) || [])[0]];
    const wrap = (tag, col) => { const e = document.createElement(tag); if(col) e.setAttribute("color", col); e.appendChild(n); n = e; };
    if(c) wrap("font", c); if(f.includes("u")) wrap("u"); if(f.includes("b")) wrap("b"); if(f.includes("x")) wrap("mark");
    root.appendChild(n);
  }
  if(String(it.t || "").endsWith("\n")) root.appendChild(document.createElement("br"));
}
const sameText = (a, b) => JSON.stringify(runsOf(a)) === JSON.stringify(runsOf(b));
function editor(it){
  const e = document.createElement("div");
  e.className = "tx ed"; e.contentEditable = "true"; e.dir = "rtl";
  e.setAttribute("role", "textbox"); e.setAttribute("aria-multiline", "true"); e.setAttribute("aria-label", "תוכן הסעיף");
  e.dataset.ph = "מה לכתוב בעדכון…";
  Object.defineProperty(e, "value", { get: () => packRuns(readRuns(e)).t });
  paintRuns(e, it);
  // הדבקה וגרירה נכנסות כטקסט נקי, בלי עיצוב ממקומות אחרים
  const plain = s => document.execCommand("insertText", false, String(s || "").replace(/\r/g, ""));
  // מילים שהיו מוסתרות מהצוות נשארות מוסתרות גם אחרי גזירה והדבקה
  const took = () => { const s = selOf(e); if(s) lastX = s.some ? norm(getSelection().toString()) : ""; };
  e.addEventListener("copy", took); e.addEventListener("cut", took);
  e.addEventListener("paste", x => {
    x.preventDefault(); const s = x.clipboardData.getData("text/plain"); plain(s);
    if(lastX && norm(s) === lastX){ const r = getSelection().getRangeAt(0), b = offOf(e, r.startContainer, r.startOffset); setX(e, b - s.replace(/\r/g, "").length, b, true); }
  });
  e.addEventListener("drop", x => x.preventDefault());
  e.addEventListener("keydown", x => { if(x.key === "Enter" && !x.isComposing){ x.preventDefault(); document.execCommand("insertLineBreak"); } });
  e.addEventListener("beforeinput", x => { if(/^format(?!Bold|Underline|FontColor)/.test(x.inputType)) x.preventDefault(); });
  return e;
}
// סרגל אחד קבוע לכל כרטיס. הוא לא נפתח ונסגר, כדי שהכפתורים לא יזוזו בזמן לחיצה
function fmtBar(card){
  let e = null;
  card.addEventListener("focusin", x => { if(x.target.isContentEditable) e = x.target; });
  const bar = document.createElement("div"); bar.className = "fmt"; bar.setAttribute("role", "toolbar"); bar.setAttribute("aria-label", "עיצוב המילים המסומנות");
  const put = (cls, txt, label, cmd, val) => {
    const b = mkBtn(cls, txt, label);
    b.addEventListener("pointerdown", x => x.preventDefault());   // כדי שהסימון של המילים לא ייעלם
    b.addEventListener("mousedown", x => x.preventDefault());
    b.onclick = () => {
      if(!e || !e.isConnected) return;
      if(document.activeElement !== e || !e.contains(getSelection().anchorNode)) caretEnd(e);
      document.execCommand("styleWithCSS", false, false);
      document.execCommand(cmd, false, val ? val() : null);
    };
    bar.appendChild(b); return b;
  };
  const h = mkBtn("fx", "🔒 להנהלה", "הסתרת המילים המסומנות מהצוות, או ביטול ההסתרה");
  for(const v of ["pointerdown", "mousedown"]) h.addEventListener(v, x => x.preventDefault());
  h.onclick = () => {
    const s = e && e.isConnected && selOf(e);
    if(!s){ h.textContent = "סמנו קודם מילים"; setTimeout(() => { h.textContent = "🔒 להנהלה"; }, 1800); return; }
    setX(e, s.a, s.b, !s.all);
  };
  put("fb", "B", "הדגשה", "bold"); put("fu", "U", "קו תחתון", "underline");
  for(const [k, n] of [[1, "אדום"], [2, "כחול"], [3, "ירוק"]]) put("fc", "", "צבע " + n, "foreColor", () => COLORS[k]).style.setProperty("--c", COLORS[k]);
  put("fn", "ללא צבע", "החזרה לצבע הרגיל", "foreColor", () => "#000000");
  bar.appendChild(h);
  return bar;
}

/* ---------- הצעות: אולי רגיש ---------- */
// it.nx = סיבות שכבר נדחו בסעיף הזה. נשמר עם הסעיף, כדי שההצעה לא תחזור אצל אף אחד
function openHits(it){
  if(it.s && !partial(it)) return [];
  const hid = []; let o = 0;
  for(const [t, f] of runsOf(it)){ if(f.includes("x")) hid.push([o, o + t.length]); o += t.length; }
  // מוסתר רק אם כל האותיות של המילה מוסתרות
  const covered = h => { let c = 0; for(const [a, b] of hid) c += Math.max(0, Math.min(b, h.b) - Math.max(a, h.a)); return c >= h.b - h.a; };
  return sensHits(it.t).filter(h => !(it.nx || []).includes(h.why) && !covered(h));
}
const uniq = a => [...new Set(a)];
function drawHint(n, r, i){
  const it = itemsOf(r.id)[i]; if(!it) return;
  hitsSoon();
  const hits = openHits(it), why = uniq(hits.map(h => h.why)), words = uniq(hits.map(h => it.t.slice(h.a, h.b).trim()));
  const row = n.querySelector(".row"), ta = n.querySelector(".tx");
  const box = (cls, key, fill) => {
    let b = n.querySelector("." + cls);
    if((b ? b.dataset.k : "") === key) return;
    const nb = key && document.createElement("div");
    if(nb){ nb.className = cls + " tipx"; nb.dataset.k = key; fill(nb); }
    if(b) nb ? b.replaceWith(nb) : b.remove(); else if(nb) it.h ? n.appendChild(nb) : row.before(nb);
  };
  const say = (b, txt) => { const s = document.createElement("span"); s.textContent = txt; b.appendChild(s); };
  const act = (b, txt, fn, cls) => {
    const x = mkBtn("tipb" + (cls || ""), txt);
    for(const v of ["pointerdown", "mousedown"]) x.addEventListener(v, e => e.preventDefault());   // הסימון של המילים נשאר
    x.onclick = fn; b.appendChild(x);
  };
  box("tip", why.length ? why.join() + "|" + words.join() : "", b => {
    say(b, (it.h ? "כותרת מופיעה גם אצל הצוות. " : "") + `אולי רגיש (${why.join(", ")}): ` + words.map(w => `"${w}"`).join(", "));
    if(!it.h){
      act(b, "🔒 את המסומן רק להנהלה", () => {
        const s = selOf(ta), now = openHits(itemsOf(r.id)[i]);   // סימנתם מילים בעצמכם? רק הן יוסתרו
        const x = withX(readRuns(ta), s ? [[s.a, s.b]] : now.map(h => [h.a, h.b]), true);
        paintRuns(ta, packRuns(x)); ta.dispatchEvent(new Event("input"));
      }, " main");
      act(b, "את כל הסעיף", () => setWhole(r.id, i, true));
    }
    act(b, "זה בסדר", () => { const a = itemsOf(r.id); a[i] = { ...a[i], nx: uniq([...(a[i].nx || []), ...why]) }; saveItems(r.id, a); });
  });
  const st = partial(it) ? staffRuns(it).map(x => x[0]).join("").trim() || "כלום, הסעיף לא יופיע" : "";
  box("seen", st, b => {
    say(b, "הצוות יראה: " + st);
    act(b, "ביטול ההסתרה", () => setWhole(r.id, i, false));
  });
}
// צביעת המילים עצמן. הצבע הוא רק על המסך: הוא לא נכנס לטקסט ולא נשמר
let hitRaf = 0;
const hitsSoon = () => { if(!hitRaf) hitRaf = requestAnimationFrame(() => { hitRaf = 0; paintHits(); }); };
function paintHits(){
  if(!window.Highlight || !CSS.highlights) return;
  const all = [];
  for(const r of ROLES) document.querySelectorAll(`#roles [data-r="${r.id}"] .it`).forEach((n, i) => {
    const it = itemsOf(r.id)[i], e = n.querySelector(".ed"); if(!it || !e || e.value !== it.t) return;
    for(const h of openHits(it)) all.push(rangeOf(e, h.a, h.b));
  });
  CSS.highlights.set("sens", new Highlight(...all));
}

/* ---------- הצעות למשימות: רק יובל ונועם מאשרים ---------- */
// הצעה שטופלה נשמרת ליד הכרטיס בשדה נפרד (tno), ולכן אישור לא נוגע במה שמישהו כותב באותו רגע
const sugDone = {};
const same = (a, b) => String(a || "").trim() === String(b || "").trim();
function suggestions(){
  // אחרי בדיקה של קלוד מוצג מה שהוא מצא, במקום ההצעות לפי מילים
  const ai = aiGet();
  if(ai) return ai.tasks.filter(x => !tsk.some(t => same(t.title, x.t))).map(x => ({ ...x, id: "ai", from: "", warn: uniq(sensHits(x.t).map(h => h.why)) }));
  const names = ROLES.map(r => r.name.split(" ")[0]), out = [];
  for(const r of ROLES){
    const m = mem[r.id] || {}, no = [...(m.tno || []), ...(sugDone[meetingId + r.id] || [])];
    for(const it of m.items || []){
      if(it.h) continue;
      const vis = it.s ? staffRuns(it).map(x => x[0]).join("") : it.t;   // משימות מגיעות גם לצוות: רק ממה שהצוות רואה
      for(const x of tasksIn(vis, names))
        if(!no.includes(x.t) && !tsk.some(t => same(t.title, x.t)) && !out.some(o => o.t === x.t))
          out.push({ ...x, id: r.id, from: r.name.split(" ")[0], who: x.who || r.name.split(" ")[0], warn: uniq(openHits({ t: x.t, nx: it.nx }).map(h => h.why)) });
    }
  }
  return out;
}
const aiKey = mid => "fm_ai:" + mid;   // תשובת הבדיקה נשמרת רק במכשיר הזה, עד שמאשרים או מוחקים
function aiGet(mid = meetingId){ try{ return JSON.parse(localStorage.getItem(aiKey(mid))); }catch(e){ return null; } }
function aiSet(v, mid = meetingId){ try{ v ? localStorage.setItem(aiKey(mid), JSON.stringify(v)) : localStorage.removeItem(aiKey(mid)); }catch(e){} }
function aiDrop(mid, t){ const a = aiGet(mid); if(a){ a.tasks = a.tasks.filter(x => x.t !== t); aiSet(a, mid); } }
function drawAi(){
  const adm = !DEMO && !!meetingId && meInfo().admin; $("ai").hidden = !adm; if(!adm) return;
  const a = aiGet(), box = $("aiSens"); box.textContent = ""; box.hidden = !(a && a.sens.length); $("aiClear").hidden = !a;
  if(!box.hidden){
    const b = document.createElement("b"); b.textContent = "אולי רגיש, כדאי לבדוק בסעיפים עצמם:"; const ul = document.createElement("ul");
    for(const s of a.sens){ const li = document.createElement("li"); li.textContent = s; ul.appendChild(li); }
    box.append(b, ul);
  }
}
$("aiGo").onclick = () => {
  const secs = [];
  for(const r of ROLES){   // רק מה שהצוות רואה. מה שמוסתר לא יוצא מכאן
    const lines = [], a = (mem[r.id] || {}).items || [];
    a.forEach((it, i) => {
      if(it.h){ let j = i + 1, any = false; for(; j < a.length && !a[j].h; j++) if(seen(a[j])) any = true; if(any && it.t) lines.push("[" + it.t.trim() + "]"); }
      else if(seen(it)) lines.push("- " + seen(it));
    });
    if(lines.length) secs.push({ name: r.name, lines });
  }
  const say = t => { $("aiMsg").textContent = t; };
  if(!secs.length){ say("עוד לא נכתב כלום בישיבה הזו."); return; }
  const open = ROLES.reduce((n, r) => n + ((mem[r.id] || {}).items || []).filter(x => openHits(x).length).length, 0);
  if(!confirm("הבקשה תכלול את מה שהצוות רואה בפרוטוקול, ותודבק על ידך בקלוד. מה שסומן להנהלה בלבד לא נכלל." + (open ? `\n\nשימו לב: יש ${open} סעיפים שאולי רגישים ועוד לא הוחלט לגביהם. הם ייכללו.` : "") + "\n\nלהמשיך?")) return;
  const t = $("aiAsk"); t.value = askText(secs, [...tsk, ...fu.filter(x => x.status !== "done")].map(x => x.title).filter(Boolean)); t.hidden = false; t.focus(); t.select();
  let ok = false; try{ ok = document.execCommand("copy"); }catch(e){}
  if(ok) t.hidden = true;
  $("aiBack").hidden = false; $("aiAns").value = "";
  say(ok ? "הבקשה הועתקה. עכשיו: 1. פותחים את קלוד. 2. מדביקים ושולחים. 3. מעתיקים את התשובה ומדביקים אותה כאן למטה." : "העתיקו את הטקסט שמסומן, פתחו את קלוד והדביקו שם. את התשובה הדביקו כאן למטה.");
};
const seen = it => (it.s ? staffRuns(it).map(x => x[0]).join("") : String(it.t || "")).trim();
$("aiAns").addEventListener("input", () => {
  const v = $("aiAns").value; if(!v.trim()) return;
  const a = readAnswer(v), say = t => { $("aiMsg").textContent = t; };
  if(!a.tasks.length && !a.sens.length){ say("לא זיהיתי משימות בטקסט הזה. ודאו שהעתקתם את כל התשובה של קלוד."); return; }
  aiSet(a); $("aiAns").value = ""; $("aiBack").hidden = $("aiAsk").hidden = true;
  drawSug(); drawAi();
  say(`נמצאו ${a.tasks.length} הצעות למשימות. הן מחכות לאישור שלך ב"משימות חדשות".`);
  if(!$("sug").hidden) $("sug").scrollIntoView({ block: "center" });
});
$("aiClear").onclick = () => { aiSet(null); $("aiMsg").textContent = ""; for(const n of document.querySelectorAll("#sug .sg")) n.remove(); drawSug(); drawAi(); };
let sugT = 0;
const sugSoon = () => { clearTimeout(sugT); sugT = setTimeout(drawSug, 900); };   // לא קופץ באמצע מילה
function drawSug(){
  const host = $("sug"), list = DEMO || !meetingId || !meInfo().admin ? [] : suggestions();
  // הצעה שמישהו עורך עכשיו נשארת, גם אם הסעיף שממנו באה השתנה בינתיים
  const old = new Map([...host.querySelectorAll(".sg")].map(n => [n.dataset.k, n]));
  for(const [k, n] of old) if(!list.some(s => s.id + s.t === k) && !(n.dataset.mid === meetingId && (n.dataset.dirty || n.contains(document.activeElement)))) n.remove();
  for(const s of list){
    const k = s.id + s.t; if(old.has(k)) continue;
    const d = document.createElement("div"); d.className = "sg"; d.dataset.k = k; d.dataset.mid = meetingId;
    const inp = (cls, v, ph) => { const x = document.createElement("input"); x.className = cls; x.value = v; x.placeholder = ph; x.setAttribute("aria-label", ph); x.oninput = () => { d.dataset.dirty = "1"; }; return x; };
    const t = inp("t", s.t, "המשימה"), who = inp("w", s.who, "אחריות"), due = inp("d", s.due, "יעד");
    const end = () => {
      if(s.id === "ai"){ aiDrop(d.dataset.mid, s.t); d.remove(); drawSug(); return; }
      const key = d.dataset.mid + s.id; sugDone[key] = [...(sugDone[key] || []), s.t];
      const tno = uniq([...((mem[s.id] || {}).tno || []), ...sugDone[key]]);
      setDoc(doc(fdb, `meetings/${d.dataset.mid}/members/${s.id}`), { tno }, { merge: true }).catch(() => {});
      d.remove(); drawSug();
    };
    const ok = mkBtn("sgok", "✓ אישור"), no = mkBtn("sgno", "מחיקה");
    ok.onclick = () => { if(!t.value.trim()){ t.focus(); return; } putTask(t.value.trim(), who.value.trim(), due.value.trim()); end(); };
    no.onclick = end;
    const from = document.createElement("div"); from.className = "from";
    from.textContent = (s.id === "ai" ? "מהבדיקה של קלוד" : "מתוך מה שכתב/ה " + s.from) + (s.warn.length ? ` · ⚠️ אולי רגיש (${s.warn.join(", ")}). משימות מופיעות גם אצל הצוות` : "");
    if(s.warn.length) d.classList.add("warn");
    d.append(t, who, due, ok, no, from); host.querySelector(".sgl").appendChild(d);
  }
  const n = host.querySelectorAll(".sg").length;
  host.hidden = !n; host.querySelector(".sgn").textContent = n;
}

const mkBtn = (cls, txt, label) => {
  const b = document.createElement("button"); b.type = "button"; b.className = cls; b.textContent = txt;
  if(label){ b.title = label; b.setAttribute("aria-label", label); }
  return b;
};
// הוספת סעיף בדיוק כאן, והזזה למעלה ולמטה. אותם כפתורים בסעיף ובכותרת
const tools = what => [mkBtn("ins", "+ סעיף", "הוספת סעיף חדש מתחת"),
  mkBtn("mv up", "▲", `הזזת ${what} למעלה`), mkBtn("mv dn", "▼", `הזזת ${what} למטה`)];
function headNode(it){
  const d = document.createElement("div"); d.className = "it ithd";
  const ta = document.createElement("textarea");
  ta.className = "tx"; ta.value = it.t || ""; ta.rows = 1; ta.placeholder = "כותרת, למשל: כללי"; ta.setAttribute("aria-label", "כותרת");
  d.append(ta, ...tools("הכותרת וכל מה שתחתיה"), mkBtn("del", "מחק"));
  requestAnimationFrame(() => autoGrow(ta));
  return d;
}
/* ---------- הסתרת חלק מהסעיף מהצוות ---------- */
let lastX = "";
const norm = s => String(s || "").replace(/\r/g, "").trim();
const rawLen = f => readRuns(f, true).reduce((s, x) => s + x[0].length, 0);
function offOf(e, node, off){ const r = document.createRange(); r.selectNodeContents(e); r.setEnd(node, off); return rawLen(r.cloneContents()); }
// המילים שמסומנות עכשיו בתוך הסעיף: מאיפה עד איפה, ואם הן כבר מוסתרות
function selOf(e){
  const s = getSelection(); if(!s.rangeCount || s.isCollapsed) return null;
  const r = s.getRangeAt(0); if(!e.contains(r.startContainer) || !e.contains(r.endContainer)) return null;
  let a = offOf(e, r.startContainer, r.startOffset), b = offOf(e, r.endContainer, r.endOffset);
  const v = e.value, sp = c => !c || /\s/.test(c), wd = c => !!c && /[\p{L}\p{M}\d]/u.test(c);
  if(b <= a || !v.slice(a, b).trim()) return null;
  while(sp(v[a])) a++;
  while(sp(v[b - 1])) b--;
  while(wd(v[a]) && wd(v[a - 1])) a--;   // תמיד מילים שלמות, כדי שלא יישאר אצל הצוות שבר של מילה
  while(wd(v[b - 1]) && wd(v[b])) b++;
  let o = 0, all = true, some = false;
  for(const [t, f] of readRuns(e)){ const p = o; o += t.length; if(p < b && o > a && t.slice(Math.max(0, a - p), b - p).trim()){ if(f.includes("x")) some = true; else all = false; } }
  return { a, b, all, some };
}
function withX(runs, list, on){
  const cuts = list.flat(), out = []; let o = 0;
  for(const [t, f] of runs){
    const pts = [0, ...new Set(cuts.map(c => c - o).filter(c => c > 0 && c < t.length))].sort((x, y) => x - y);
    pts.forEach((p, i) => {
      const s = t.slice(p, pts[i + 1]), hit = list.some(([a, b]) => o + p >= a && o + p < b), g = f.replace("x", "");
      const w = (hit ? on : f.includes("x")) ? g + "x" : g, l = out[out.length - 1];
      if(l && l[1] === w) l[0] += s; else out.push([s, w]);
    });
    o += t.length;
  }
  return out;
}
function posAt(e, k){   // מקום בטקסט אל מקום בדף
  const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT); let n, o = 0, last = [e, 0];
  while((n = w.nextNode())){
    if(n.nodeType === 3){ if(k <= o + n.data.length) return [n, k - o]; o += n.data.length; last = [n, n.data.length]; }
    else if(n.tagName === "BR") o++;
  }
  return last;
}
const rangeOf = (e, a, b) => { const r = document.createRange(); r.setStart(...posAt(e, a + 1).map((v, i) => i ? v - 1 : v)); r.setEnd(...posAt(e, b)); return r; };
function setX(e, a, b, on){
  const r = withX(readRuns(e), [[a, b]], on); paintRuns(e, { ...packRuns(r) });
  if(document.activeElement === e){ const s = getSelection(); s.collapse(...posAt(e, b)); }
  e.dispatchEvent(new Event("input"));
}
function setWhole(id, i, on){   // כל הסעיף: הסימון של החלקים כבר לא נחוץ
  const a = itemsOf(id), r = runsOf(a[i]).map(([t, f]) => [t, f.replace("x", "")]);
  a[i] = { ...a[i], ...packRuns(r), s: on }; if(!a[i].r) delete a[i].r;
  if(document.activeElement && document.activeElement.isContentEditable) document.activeElement.blur();
  saveItems(id, a);
}

const itemsOf = id => ((mem[id] || {}).items || []).slice();
function caretEnd(e, opt){
  e.focus(opt);
  if(e.isContentEditable){ const s = getSelection(); s.selectAllChildren(e); s.collapseToEnd(); }
}
function focusItem(id, i){
  const n = document.querySelectorAll(`#roles [data-r="${id}"] .it`)[i];
  if(n) caretEnd(n.querySelector(".tx"));
}

function drawRoles(){
  drawLive();
  const host = $("roles");
  for(const r of ROLES){
    let c = host.querySelector(`[data-r="${r.id}"]`);
    if(!c){
      c = document.createElement("section");
      c.className = "rc"; c.dataset.r = r.id;
      c.style.setProperty("--ac", r.color);
      const hd = document.createElement("div"); hd.className = "hd";
      const nm = document.createElement("span"); nm.className = "nm"; nm.textContent = r.name;
      const wh = document.createElement("span"); wh.className = "who2"; wh.textContent = r.role;
      hd.append(nm, wh);
      const body = document.createElement("div"); body.className = "body";
      const add = document.createElement("button");
      add.className = "add"; add.type = "button"; add.textContent = "+ הוסף סעיף";
      add.onclick = () => {
        const m = mem[r.id] || {};
        const items = (m.items || []).slice();
        items.push({ t:"", s:false });
        saveItems(r.id, items);
      };
      const addH = document.createElement("button");
      addH.className = "add addh"; addH.type = "button"; addH.textContent = "+ הוסף כותרת";
      addH.onclick = () => {
        const items = itemsOf(r.id); items.push({ t:"", s:false, h:true });
        saveItems(r.id, items); focusItem(r.id, items.length - 1);
      };
      const adds = document.createElement("div"); adds.className = "adds";
      adds.append(add, addH); body.appendChild(adds);
      c.append(hd, fmtBar(c), body);
      host.appendChild(c);
    }
    const body = c.querySelector(".body"), add = body.querySelector(".adds");
    const items = (mem[r.id] || {}).items || [];
    const nodes = [...body.querySelectorAll(".it")];
    for(let i = 0; i < items.length; i++){
      let n = nodes[i];
      if(n && n.classList.contains("ithd") !== !!items[i].h){   // במקום הזה יש עכשיו פריט מסוג אחר
        const x = itemNode(r.id, i, items[i]); n.replaceWith(x); n = x;
      }
      if(!n){ n = itemNode(r.id, i, items[i]); body.insertBefore(n, add); }
      const ta = n.querySelector(".tx"), cb = n.querySelector("input[type=checkbox]");
      if(document.activeElement !== ta){
        if(items[i].h){ if(ta.value !== (items[i].t || "")){ ta.value = items[i].t || ""; autoGrow(ta); } }
        else if(!sameText(packRuns(readRuns(ta)), items[i])) paintRuns(ta, items[i]);
      }
      const whole = !!items[i].s && !partial(items[i]);
      if(cb && cb.checked !== whole){
        cb.checked = whole; n.classList.toggle("sens", cb.checked);
      }
      drawHint(n, r, i);
      ta.oninput = () => {
        if(items[i].h){ autoGrow(ta); queue(r.id, i, { t: ta.value }); drawHint(n, r, i); return; }
        const v = packRuns(readRuns(ta));
        if(!v.t && ta.firstChild && !ta.textContent) ta.textContent = "";
        // s נגזר מהסימון: כל עוד יש קטע מוסתר הסעיף שמור כרגיש, וכשהוא נמחק הסעיף חוזר להיות רגיל
        const was = partial(itemsOf(r.id)[i]), x = hasX(readRuns(ta));
        if(x) v.s = true; else if(was) v.s = false;
        queue(r.id, i, v); if(cb){ cb.checked = !!itemsOf(r.id)[i].s && !x; n.classList.toggle("sens", cb.checked); }
        drawHint(n, r, i);
      };
      if(cb) cb.onchange = () => { n.classList.toggle("sens", cb.checked); setWhole(r.id, i, cb.checked); };
      // סעיף זז מקום אחד. כותרת זזה עם כל הסעיפים שתחתיה, אל מעבר לקבוצה השכנה
      const next = k => { let j = k + 1; while(j < items.length && !items[j].h) j++; return j; };
      const len = items[i].h ? next(i) - i : 1, last = i + len >= items.length;
      const prev = () => { let j = i - 1; while(j > 0 && !items[j].h) j--; return j; };
      const move = (to, dir) => {
        const a = itemsOf(r.id); if(to < 0 || to >= a.length) return;
        ta.blur(); a.splice(to, 0, ...a.splice(i, len)); saveItems(r.id, a);
        const x = body.querySelectorAll(".it")[to], b = x.querySelector(dir);   // הסמן עובר עם מה שהוזז
        b.disabled ? caretEnd(x.querySelector(".tx"), { preventScroll: true }) : b.focus({ preventScroll: true });
        x.scrollIntoView({ block: "nearest" });
      };
      const below = h => {
        const a = itemsOf(r.id); a.splice(i + 1, 0, h === true ? { t:"", s:false, h:true } : { t:"", s:false });
        ta.blur(); saveItems(r.id, a); focusItem(r.id, i + 1);
      };
      const up = n.querySelector(".up"), dn = n.querySelector(".dn");
      up.onclick = () => move(items[i].h ? prev() : i - 1, ".up"); up.disabled = i === 0;
      dn.onclick = () => move(items[i].h ? next(i + len) - len : i + 1, ".dn"); dn.disabled = last;
      n.querySelector(".ins").onclick = () => below();
      const insH = n.querySelector(".insh"); if(insH) insH.onclick = () => below(true);
      if(items[i].h) ta.onkeydown = e => {   // Enter בכותרת פותח סעיף חדש מתחתיה
        if(e.key === "Enter" && !e.isComposing){ e.preventDefault(); below(); }
      };
      n.querySelector(".del").onclick = () => {
        const m = mem[r.id] || {};
        const a = (m.items || []).slice(); a.splice(i, 1);
        saveItems(r.id, a);
      };
    }
    for(let i = items.length; i < nodes.length; i++) nodes[i].remove();
    c.querySelector(".fmt").hidden = !items.some(x => !x.h);
  }
}

/* =================== תצוגת מסמך חיה =================== */
let lvView = "full", lvRaf = 0, lvAt = null;
const lvWide = matchMedia("(min-width:980px)");
let lvOn = true; try{ lvOn = localStorage.getItem("fm_live") !== "0"; }catch(e){}
function drawLive(role){
  if(role) lvAt = role;
  if(lvRaf) return;
  lvRaf = requestAnimationFrame(() => { lvRaf = 0; paintLive(); });
}
function paintLive(){
  const m = meetingsList.find(x => x.id === meetingId) || {};
  const here = r => !!(mem[r.id] || {}).present;
  const d = {
    breakfast: m.brk || "", title: m.title || "פרוטוקול פורום מוביל", date: m.date || meetingId || "",
    present: ROLES.filter(here).map(r => r.id), absent: ROLES.filter(r => !here(r)).map(r => r.id),
    sections: ROLES.map(r => ({ role: r.id, points: (mem[r.id] || {}).items || [] })),
    tasks: tsk.map(t => ({ t: t.title, who: t.who, due: t.due })),
    followup: fu.map(t => ({ t: t.title, who: t.who, status: t.status })),
  };
  $("liveDoc").innerHTML = renderProtocol(d, ROLES, { staff: lvView === "staff", live: true });
  const left = ROLES.reduce((s, r) => s + ((mem[r.id] || {}).items || []).filter(x => openHits(x).length).length, 0);
  $("liveWarn").hidden = !left;
  $("liveWarn").textContent = left === 1 ? "יש סעיף אחד שאולי רגיש ועוד לא הוחלט לגביו." : `יש ${left} סעיפים שאולי רגישים ועוד לא הוחלט לגביהם.`;
  sugSoon();
  // גוללים רק את חלון המסמך, אל החלק שנכתב עכשיו
  const box = $("liveScroll"), s = lvAt && box.querySelector(`[data-role="${lvAt}"]`);
  lvAt = null;
  if(s){
    const a = s.getBoundingClientRect(), b = box.getBoundingClientRect();
    if(a.bottom > b.bottom || a.top < b.top) box.scrollTop += a.height > b.height ? a.bottom - b.bottom + 12 : a.top - b.top - 12;
  }
}
function showLive(open){   // במסך רחב: עמודה קבועה. במסך צר: חלון שנפתח בכפתור
  const wide = lvWide.matches;
  $("lay").classList.toggle("two", wide && lvOn);
  $("live").hidden = wide ? !lvOn : !open;
  $("liveFab").hidden = wide || !!open;
  $("liveTgl").setAttribute("aria-pressed", String(lvOn));
  document.documentElement.classList.toggle("lvopen", !wide && !!open);
  if(!$("live").hidden) drawLive();
}
$("liveTgl").onclick = () => { lvOn = !lvOn; try{ localStorage.setItem("fm_live", lvOn ? "1" : "0"); }catch(e){} showLive(); };
$("liveX").onclick = () => { if(lvWide.matches) $("liveTgl").onclick(); else { showLive(false); $("liveFab").focus(); } };
$("liveFab").onclick = () => { showLive(true); $("liveX").focus(); };
document.addEventListener("keydown", e => { if(e.key === "Escape" && !lvWide.matches && !$("live").hidden) $("liveX").onclick(); });
lvWide.addEventListener("change", () => showLive());
for(const b of document.querySelectorAll("[data-lv]")) b.onclick = () => {
  lvView = b.dataset.lv;
  for(const x of document.querySelectorAll("[data-lv]")) x.setAttribute("aria-pressed", String(x === b));
  drawLive();
};
showLive();

/* =================== שמירה =================== */
// pend = מה שהוקלד כאן והשרת עוד לא אישר. עד לאישור יש ממנו עותק במכשיר, למקרה שהדף נסגר או שהאינטרנט נופל.
const pend = {}, timers = {};
let online = true, failed = false, savedAt = 0, seq = 0;
const pk = (mid, id) => `fm_draft:${mid}:${id}`;
function showConn(){
  const n = Object.keys(pend).length, e = $("conn");
  e.textContent = failed ? "⚠️ השמירה נכשלה. לא לסגור את הדף, ולהעתיק את מה שכתבתם"
    : !online ? (n ? "⚠️ אין אינטרנט. מה שכתבתם יישמר כשהחיבור יחזור. לא לסגור את הדף" : "⚠️ אין אינטרנט")
    : n ? "שומר…"
    : savedAt ? "✓ נשמר ב-" + new Date(savedAt).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : "מחובר · נשמר אוטומטית";
  e.classList.toggle("bad", failed || !online);
}
function saveFail(){ failed = true; showConn(); }
function hold(id, items){
  const k = pk(meetingId, id), base = (pend[k] || {}).base ?? ((mem[id] || {}).at || 0);
  mem[id] = { ...(mem[id] || {}), items };
  pend[k] = { id, mid: meetingId, items, base, v: ++seq };
  try{ localStorage.setItem(k, JSON.stringify({ items, base })); }catch(e){}
  showConn(); drawLive(id);
  return k;
}
function queue(id, idx, patch){
  if(!meetingId) return;
  const items = ((mem[id] || {}).items || []).slice();
  items[idx] = { ...(items[idx] || { t:"", s:false }), ...patch };
  const k = hold(id, items);
  clearTimeout(timers[k]);
  timers[k] = setTimeout(() => flush(k), 550);
}
function saveItems(id, items){
  if(!meetingId) return;
  const k = hold(id, items);
  drawRoles(); flush(k);
}
function flush(k){
  clearTimeout(timers[k]); delete timers[k];
  const p = pend[k]; if(!p) return;
  const v = p.v;
  setDoc(doc(fdb, `meetings/${p.mid}/members/${p.id}`), { items: p.items, at: Date.now() }, { merge: true })
    .then(() => {
      if(pend[k] && pend[k].v === v){ delete pend[k]; try{ localStorage.removeItem(k); }catch(e){} }
      savedAt = Date.now(); failed = false; showConn();
    }, saveFail);
}
function flushAll(){ for(const k of Object.keys(timers)) flush(k); }
function savePresent(id, present){
  if(!meetingId) return;
  mem[id] = { ...(mem[id] || {}), present }; drawAtt();
  setDoc(doc(fdb, `meetings/${meetingId}/members/${id}`), { present, at: Date.now() }, { merge: true })
    .then(() => { savedAt = Date.now(); failed = false; showConn(); }, saveFail);
}
// הדף נסגר לפני שהשרת אישר? בפתיחה הבאה מה שנשאר במכשיר חוזר ונשמר
function restoreDrafts(mid){
  const pre = `fm_draft:${mid}:`;
  let keys = []; try{ keys = Object.keys(localStorage).filter(k => k.startsWith(pre)); }catch(e){}
  for(const k of keys){
    if(pend[k]) continue;
    let d = null; try{ d = JSON.parse(localStorage.getItem(k)); }catch(e){}
    const id = k.slice(pre.length); if(!d || !Array.isArray(d.items)) continue;
    const srv = (mem[id] || {}).items || [];
    // אם הכרטיס השתנה בינתיים במקום אחר, לא דורסים: רק מוסיפים את מה שחסר
    const items = ((mem[id] || {}).at || 0) <= d.base ? d.items
      : [...srv, ...d.items.filter(x => x && x.t && !srv.some(y => (y.t || "").includes(x.t)))];
    flush(hold(id, items));
  }
}
addEventListener("pagehide", flushAll);
document.addEventListener("visibilitychange", () => { if(document.hidden) flushAll(); });
addEventListener("beforeunload", e => { flushAll(); if(Object.keys(pend).length && !online){ e.preventDefault(); e.returnValue = ""; } });

/* =================== מעקב משימות =================== */
function drawFu(){
  drawLive();
  const tb = $("fu");
  tb.textContent = "";
  if(!fu.length){
    const tr = document.createElement("tr"), td = document.createElement("td");
    td.colSpan = 5; td.className = "empty"; td.textContent = "אין משימות מהפורום הקודם.";
    tr.appendChild(td); tb.appendChild(tr); return;
  }
  fu.sort((a,b) => (a.n||0) - (b.n||0));
  for(const r of fu){
    const tr = document.createElement("tr");
    const cell = (txt, cls) => {
      const td = document.createElement("td");
      td.textContent = txt == null ? "" : String(txt);
      if(cls) td.className = cls; return td;
    };
    const td5 = document.createElement("td");
    const box = document.createElement("div"); box.className = "sts";
    for(const [k, em] of ST){
      const b = document.createElement("button"); b.type = "button"; b.textContent = em;
      b.setAttribute("aria-pressed", r.status === k ? "true" : "false");
      b.onclick = () => setDoc(
        doc(fdb, `meetings/${meetingId}/followup/${r.id}`),
        { n:r.n, title:r.title, who:r.who, due:r.due, status: r.status === k ? "" : k }
      ).catch(saveFail);
      box.appendChild(b);
    }
    if(meInfo().admin){
      const x = mkBtn("del", "✕", "הסרה מהמעקב");
      x.onclick = () => { if(confirm("להסיר מהמעקב את: " + r.title + "?")) deleteDoc(doc(fdb, `meetings/${meetingId}/followup/${r.id}`)).catch(saveFail); };
      box.appendChild(x);
    }
    td5.appendChild(box);
    tr.append(cell(r.n,"w"), cell(r.title), cell(r.who,"w"), cell(r.due,"w"), td5);
    tb.appendChild(tr);
  }
}

function addFu(){
  const t = $("ft").value.trim(); if(!t || !meetingId) return;
  setDoc(doc(fdb, `meetings/${meetingId}/followup/f${Date.now()}`), { n: Math.max(0, ...fu.map(x => x.n || 0)) + 1, title: t, who: $("fw").value.trim(), due: $("fd").value.trim(), status: "" }).catch(saveFail);
  $("ft").value = $("fw").value = $("fd").value = ""; $("ft").focus();
}
$("fb").onclick = addFu;
for(const i of ["ft","fw","fd"]) $(i).addEventListener("keydown", e => { if(e.key === "Enter") addFu(); });
$("fuPull").onclick = async () => {
  const id = meetingId, say = t => { if(id === meetingId) $("fuMsg").textContent = t; }; if(!id) return;
  $("fuPull").disabled = true; say("בודק…");
  try{
    const r = await pullTasks(id), d = r.before.split("-").reverse().map(Number).join(".");
    say(!r.before ? "אין ישיבה קודמת." : r.n ? `נוספו ${r.n} משימות מהישיבה של ${d}.` : r.seen ? "כל המשימות הפתוחות כבר כאן." : `בישיבה של ${d} לא נרשמו משימות באתר.`);
  }catch(e){ say("המשיכה לא הצליחה. נסו שוב."); }
  $("fuPull").disabled = false;
};

/* =================== משימות חדשות =================== */
function drawTasks(){
  drawLive(); drawSug();
  const h = $("tasks"); h.textContent = "";
  if(!tsk.length){
    const d = document.createElement("div"); d.className = "empty";
    d.textContent = "עדיין אין משימות חדשות."; h.appendChild(d); return;
  }
  for(const t of tsk){
    const d = document.createElement("div"); d.className = "tsk";
    const a = document.createElement("div"); a.className = "tt"; a.textContent = t.title || "";
    const m = document.createElement("div"); m.className = "mt";
    m.textContent = [t.who, t.due].filter(Boolean).join(" · ");
    const x = document.createElement("button"); x.className = "del"; x.type = "button";
    x.textContent = "מחק";
    x.onclick = () => deleteDoc(doc(fdb, `meetings/${meetingId}/tasks/${t.id}`));
    d.append(a, m, x); h.appendChild(d);
  }
}
function putTask(title, who, due, fail){
  if(!meetingId) return;
  setDoc(doc(fdb, `meetings/${meetingId}/tasks/t${Date.now()}`), { title, who, due, at: Date.now() }).catch(() => { saveFail(); if(fail) fail(); });
}
function addTask(){
  const t = $("nt").value.trim(); if(!t || !meetingId) return;
  const who = $("nw").value.trim(), due = $("nd").value.trim();
  putTask(t, who, due, () => { if(!$("nt").value){ $("nt").value = t; $("nw").value = who; $("nd").value = due; } });
  $("nt").value = ""; $("nw").value = ""; $("nd").value = ""; $("nt").focus();
}
$("nb").onclick = addTask;
for(const i of ["nt","nw","nd"])
  $(i).addEventListener("keydown", e => { if(e.key === "Enter") addTask(); });

/* =================== ארכיון =================== */
function watchArchive(){
  onSnapshot(collection(fdb,"archive"), s => {
    arch = s.docs.map(d => ({ id:d.id, ...d.data() }));
    drawArch();
  }, () => {});
}
function drawArch(){
  const host = $("arch"); host.textContent = "";
  if(!arch.length){
    const d = document.createElement("div"); d.className = "empty";
    d.textContent = "הארכיון ריק."; host.appendChild(d); return;
  }
  const by = {};
  for(const a of arch){
    const y = a.y|0, m = a.m|0;
    by[y] = by[y] || {};
    by[y][m] = (by[y][m] || []).concat(a);
  }
  const years = Object.keys(by).map(Number).sort((a,b) => b-a);
  years.forEach((y, yi) => {
    const det = document.createElement("details"); det.className = "yr";
    if(yi === 0) det.open = true;
    const sum = document.createElement("summary");
    sum.appendChild(document.createTextNode(String(y)));
    const ct = document.createElement("span"); ct.className = "ct";
    ct.textContent = Object.values(by[y]).reduce((a,b) => a + b.length, 0) + " עדכונים";
    sum.appendChild(ct); det.appendChild(sum);
    const pad = document.createElement("div"); pad.className = "mo";
    for(const m of Object.keys(by[y]).map(Number).sort((a,b) => b-a)){
      const h = document.createElement("h4"); h.textContent = MONTHS[m-1] || ("חודש " + m);
      pad.appendChild(h);
      for(const a of by[y][m].sort((x,z) => (z.d|0) - (x.d|0))){
        const el = document.createElement("a"); el.className = "doc";
        el.target = "_blank"; el.rel = "noopener";
        if(String(a.url||"").startsWith("https://")) el.href = a.url;
        const dt = document.createElement("span"); dt.className = "dt";
        dt.textContent = (a.d|0) + "." + (a.m|0);
        const nm = document.createElement("span"); nm.className = "nm2";
        nm.textContent = a.title || "עדכון לצוות";
        const go = document.createElement("span"); go.className = "go"; go.textContent = "פתח ↗";
        el.append(dt, nm, go); pad.appendChild(el);
      }
    }
    det.appendChild(pad); host.appendChild(det);
  });
}
$("ab").onclick = async () => {
  const url = $("au").value.trim(), d = $("ad").value.trim();
  const m = d.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if(!url.startsWith("https://") || !m){ alert("קישור https ותאריך בפורמט 17.12.2026"); return; }
  const [, dd, mm, yy] = m;
  try{
    await setDoc(doc(fdb, `archive/a${yy}${mm.padStart(2,"0")}${dd.padStart(2,"0")}`), {
      y:+yy, m:+mm, d:+dd, url, title:"עדכון לצוות על הנעשה בישיבת פורום מוביל"
    });
    $("au").value = ""; $("ad").value = "";
  }catch(e){ alert("רק נועם או יובל יכולים לערוך את הארכיון."); }
};

/* =================== מצב הדגמה (?demo=1&as=danit) — בלי Firebase =================== */
function runDemo(){
  $("gate").hidden = true; $("app").hidden = false;
  const b = document.createElement("div"); b.className = "demo-banner";
  b.textContent = "מצב הדגמה — נתונים מומצאים, שום דבר לא נשמר";
  document.body.prepend(b);
  const as = new URLSearchParams(location.search).get("as") || "danit";
  $("who").textContent = "הדגמה: " + ((ROLES.find(r => r.id === as) || {}).name || as);
  $("conn").textContent = "הדגמה";
  drawRoles(); drawAtt();
  const D = demoProtocol(new URLSearchParams(location.search).get("stage") || "team");
  proto = D.proto; apprs = D.approvals; meetingId = "demo";
  const store = { proto, approvals: apprs };
  const up = () => pui.update({ proto: store.proto, approvals: { ...store.approvals } });
  pui.update({ me: { role: as, admin: as === "yuval" || as === "noam", anon: as === "anon", email: as === "anon" ? "" : "demo" },
    approvedList: [{ id: "demo", date: D.proto.doc.date, title: D.proto.doc.title }] });
  // במצב הדגמה הפעולות נשמרות רק בזיכרון
  window.__demoApprove = (roleId, data) => { store.approvals[roleId] = { ...data, ver: store.proto.ver, at: Date.now() }; up(); };
  up();
}
