#!/usr/bin/env node
// ===================================================================
//  fp.mjs — הכלי של Claude לפרוטוקול פורום מוביל.
//  משתמש בכניסה של firebase-tools במחשב (firebase login), ולכן אין כאן שום סיסמה או מפתח.
//  אין כאן תוכן ישיבות: הכל נקרא ונכתב ישירות ב-Firestore.
//
//  node tools/fp.mjs pull [meetingId]              → JSON של הישיבה (נוכחות, רישומים, משימות, פרוטוקול קיים)
//  node tools/fp.mjs push <meetingId> <doc.json>    → שומר פרוטוקול ופותח סבב אישורים של שעתיים
//        [--hours 2] [--keep-clock]                   (--keep-clock: עדכון גרסה בלי לאפס את השעון)
//  node tools/fp.mjs status [meetingId|all]        → שלב הסבב, מי אישר, האם נשלח
//  node tools/fp.mjs pending                       → ישיבות שנועם אישר ועוד לא נשלחו לצוות
//  node tools/fp.mjs pdf <meetingId> <out.pdf>      → PDF של גרסת הצוות (בלי סעיפים רגישים)
//  node tools/fp.mjs sent <meetingId>              → מסמן שהפרוטוקול נשלח לצוות במייל
//  node tools/fp.mjs people <people.json>          → פעם אחת: שיוך מייל לכל חבר/ת פורום (config/people)
// ===================================================================
import { execSync, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const PROJECT = "forum-moviel-mevoot-yam";
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const SITE = "https://yuvalgiat21-svg.github.io/forum-moviel/";

const { ROLES } = await import(pathToFileURL(path.join(ROOT, "config.js")).href);
const { renderProtocol, renderSignoff, PROTOCOL_CSS, heDate } = await import(pathToFileURL(path.join(ROOT, "protocol-render.js")).href);

/* ---------- כניסה ---------- */
let TOKEN = null;
async function token(){
  if(TOKEN) return TOKEN;
  const npmRoot = execSync("npm root -g", { encoding: "utf8" }).trim();
  const require = createRequire(import.meta.url);
  const auth = require(path.join(npmRoot, "firebase-tools", "lib", "auth"));
  const acct = auth.getGlobalDefaultAccount();
  if(!acct) die("אין כניסה ל-firebase במחשב הזה. להריץ פעם אחת: firebase login");
  TOKEN = (await auth.getAccessToken(acct.tokens.refresh_token, [])).access_token;
  return TOKEN;
}
function die(m){ console.error("❌ " + m); process.exit(1); }

/* ---------- המרה ל/מ Firestore ---------- */
function fromFs(v){
  if(v == null) return null;
  if("stringValue" in v) return v.stringValue;
  if("integerValue" in v) return Number(v.integerValue);
  if("doubleValue" in v) return v.doubleValue;
  if("booleanValue" in v) return v.booleanValue;
  if("nullValue" in v) return null;
  if("timestampValue" in v) return v.timestampValue;
  if("arrayValue" in v) return (v.arrayValue.values || []).map(fromFs);
  if("mapValue" in v) return fields(v.mapValue.fields || {});
  return null;
}
const fields = f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, fromFs(v)]));
function toFs(x){
  if(x === null || x === undefined) return { nullValue: null };
  if(typeof x === "string") return { stringValue: x };
  if(typeof x === "boolean") return { booleanValue: x };
  if(typeof x === "number") return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if(Array.isArray(x)) return { arrayValue: { values: x.map(toFs) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).map(([k, v]) => [k, toFs(v)])) } };
}

async function api(url, opt = {}){
  const r = await fetch(url, { ...opt, headers: { Authorization: "Bearer " + await token(), "Content-Type": "application/json", ...(opt.headers || {}) } });
  if(r.status === 404) return null;
  if(!r.ok) die(`Firestore ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
}
const getDoc = async p => { const d = await api(`${BASE}/${p}`); return d ? fields(d.fields || {}) : null; };
async function list(p){
  const out = []; let tok = "";
  do{
    const d = await api(`${BASE}/${p}?pageSize=300${tok ? "&pageToken=" + tok : ""}`);
    for(const x of (d && d.documents) || []) out.push({ id: x.name.split("/").pop(), ...fields(x.fields || {}) });
    tok = d && d.nextPageToken;
  }while(tok);
  return out;
}
async function setDoc(p, data, merge = false){
  const body = JSON.stringify({ fields: toFs(data).mapValue.fields });
  const mask = merge ? "?" + Object.keys(data).map(k => "updateMask.fieldPaths=" + encodeURIComponent(k)).join("&") : "";
  return api(`${BASE}/${p}${mask}`, { method: "PATCH", body });
}

/* ---------- ישיבות ---------- */
async function meetings(){ return (await list("meetings")).sort((a, b) => String(b.date || b.id).localeCompare(String(a.date || a.id))); }
async function pickMeeting(id){
  if(id) return id;
  const m = await meetings();
  if(!m.length) die("אין ישיבות באתר.");
  return m[0].id;
}

async function pull(id){
  id = await pickMeeting(id);
  const [meeting, members, followup, tasks, protocol, approvals] = await Promise.all([
    getDoc(`meetings/${id}`), list(`meetings/${id}/members`), list(`meetings/${id}/followup`),
    list(`meetings/${id}/tasks`), getDoc(`meetings/${id}/protocol/main`), list(`meetings/${id}/approvals`)]);
  if(!meeting) die(`לא נמצאה ישיבה ${id}`);
  const byRole = Object.fromEntries(members.map(m => [m.id, m]));
  return {
    meetingId: id, title: meeting.title, date: meeting.date,
    roles: ROLES.map(r => ({ id: r.id, name: r.name, role: r.role })),
    present: ROLES.filter(r => (byRole[r.id] || {}).present).map(r => r.id),
    notes: ROLES.map(r => ({ role: r.id, items: ((byRole[r.id] || {}).items || []).filter(i => String(i.t || "").trim()) })).filter(x => x.items.length),
    followup: followup.sort((a, b) => (a.n || 0) - (b.n || 0)),
    newTasks: tasks,
    existingProtocol: protocol, approvals,
  };
}

function stage(p, ap){
  if(!p) return { stage: "none" };
  const ver = p.ver || 1;
  const A = Object.fromEntries(ap.map(a => [a.id, a]));
  const cur = id => A[id] && (A[id].ver || 1) === ver ? A[id] : null;
  const team = (p.participants || []).filter(x => x !== "yuval" && x !== "noam");
  const answered = team.filter(cur);
  const teamDone = Date.now() >= (p.deadline || 0) || answered.length === team.length;
  const y = cur("yuval"), n = cur("noam");
  const s = (y && y.ok && n && n.ok) ? "done" : (y && y.ok) ? "noam" : teamDone ? "yuval" : "team";
  return {
    stage: s, ver, deadline: new Date(p.deadline).toLocaleString("he-IL"),
    minutesLeft: Math.max(0, Math.round((p.deadline - Date.now()) / 60000)),
    team: team.map(id => ({ id, status: cur(id) ? (cur(id).ok ? "approved" : "fix") : (Date.now() >= p.deadline ? "silent=approved" : "waiting"), comment: (cur(id) || {}).comment || "" })),
    yuval: y ? { ok: y.ok, comment: y.comment || "" } : null,
    noam: n ? { ok: n.ok, comment: n.comment || "" } : null,
    sentAt: p.sentAt ? new Date(p.sentAt).toLocaleString("he-IL") : null,
  };
}

async function status(id){
  const ids = id === "all" ? (await meetings()).map(m => m.id) : [await pickMeeting(id)];
  const out = [];
  for(const m of ids){
    const p = await getDoc(`meetings/${m}/protocol/main`);
    if(!p && id === "all") continue;
    out.push({ meetingId: m, ...stage(p, await list(`meetings/${m}/approvals`)) });
  }
  return out;
}

function checkDoc(doc){
  const ids = new Set(ROLES.map(r => r.id));
  if(!doc || typeof doc !== "object") die("קובץ הפרוטוקול ריק או לא JSON.");
  for(const k of ["present", "absent"]) for(const x of doc[k] || []) if(!ids.has(x)) die(`מזהה לא מוכר ב-${k}: ${x}`);
  for(const s of doc.sections || []) if(s.role && !ids.has(s.role)) die(`מזהה לא מוכר בסעיף: ${s.role}`);
  if(!(doc.present || []).length) die("חסרה רשימת נוכחים (present).");
}

async function push(id, file, hours, keepClock){
  if(!id || !file) die("שימוש: push <meetingId> <doc.json>");
  const doc = JSON.parse(fs.readFileSync(file, "utf8"));
  checkDoc(doc);
  const old = await getDoc(`meetings/${id}/protocol/main`);
  const now = Date.now();
  const p = {
    ver: old ? (old.ver || 1) + 1 : 1,
    createdAt: now,
    deadline: keepClock && old ? old.deadline : now + hours * 3600e3,
    participants: doc.present,
    doc,
  };
  await setDoc(`meetings/${id}/protocol/main`, p);
  return { ok: true, meetingId: id, ver: p.ver, deadline: new Date(p.deadline).toLocaleString("he-IL"),
    link: `${SITE}?m=${encodeURIComponent(id)}#proto`,
    approvers: doc.present.filter(x => x !== "yuval" && x !== "noam").map(x => (ROLES.find(r => r.id === x) || {}).name) };
}

async function pending(){
  const out = [];
  for(const m of await meetings()){
    if(!m.approved) continue;
    const p = await getDoc(`meetings/${m.id}/protocol/main`);
    if(!p || p.sentAt) continue;
    const s = stage(p, await list(`meetings/${m.id}/approvals`));
    if(s.stage === "done") out.push({ meetingId: m.id, title: (p.doc || {}).title || m.title, date: (p.doc || {}).date || m.date });
  }
  return out;
}

function browser(){
  const c = process.platform === "darwin"
    ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"]
    : ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
       "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome"];
  return c.find(x => fs.existsSync(x)) || die("לא נמצא Chrome או Edge להפקת PDF.");
}

async function pdf(id, out){
  if(!id || !out) die("שימוש: pdf <meetingId> <out.pdf>");
  const p = await getDoc(`meetings/${id}/protocol/main`);
  if(!p) die("אין פרוטוקול לישיבה הזו.");
  const ap = await list(`meetings/${id}/approvals`);
  const A = Object.fromEntries(ap.filter(a => (a.ver || 1) === (p.ver || 1)).map(a => [a.id, a]));
  const logo = "data:image/png;base64," + fs.readFileSync(path.join(ROOT, "logo.png")).toString("base64");
  const html = `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8">
<title>${(p.doc && p.doc.title) || "פרוטוקול פורום מוביל"}</title>
<link href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;700;800&display=swap" rel="stylesheet">
<style>${PROTOCOL_CSS} body{margin:0;background:#fff} @page{size:A4;margin:14mm} .logo{height:40px;float:left}</style>
</head><body><img class="logo" src="${logo}" alt=""><div class="pr-doc">${renderProtocol(p.doc, ROLES, { staff: true })}${renderSignoff(A, ROLES, p)}</div></body></html>`;
  const tmp = path.join(os.tmpdir(), `fp-${Date.now()}.html`);
  fs.writeFileSync(tmp, html, "utf8");
  const outAbs = path.resolve(out);
  execFileSync(browser(), ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", "--virtual-time-budget=8000",
    `--print-to-pdf=${outAbs}`, pathToFileURL(tmp).href], { stdio: "ignore" });
  fs.unlinkSync(tmp);
  if(!fs.existsSync(outAbs)) die("הפקת ה-PDF נכשלה.");
  return { ok: true, pdf: outAbs, title: (p.doc && p.doc.title) || "", date: heDate((p.doc || {}).date) };
}

async function sent(id){
  if(!id) die("שימוש: sent <meetingId>");
  await setDoc(`meetings/${id}/protocol/main`, { sentAt: Date.now() }, true);
  return { ok: true };
}

async function people(file){
  const ppl = JSON.parse(fs.readFileSync(file, "utf8"));
  const ids = new Set(ROLES.map(r => r.id));
  for(const k of Object.keys(ppl)) if(!ids.has(k)) die("מזהה לא מוכר: " + k);
  const clean = Object.fromEntries(Object.entries(ppl).map(([k, v]) => [k, String(v).trim().toLowerCase()]));
  await setDoc("config/people", clean);
  return { ok: true, count: Object.keys(clean).length };
}

/* ---------- ראשי ---------- */
const [cmd, ...a] = process.argv.slice(2);
const flag = n => a.includes(n);
const opt = (n, d) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : d; };
const pos = a.filter((x, i) => !x.startsWith("--") && !(i > 0 && a[i - 1] === "--hours"));
const show = x => console.log(JSON.stringify(x, null, 2));
switch(cmd){
  case "pull": show(await pull(pos[0])); break;
  case "push": show(await push(pos[0], pos[1], Number(opt("--hours", 2)), flag("--keep-clock"))); break;
  case "status": show(await status(pos[0])); break;
  case "pending": show(await pending()); break;
  case "pdf": show(await pdf(pos[0], pos[1])); break;
  case "sent": show(await sent(pos[0])); break;
  case "people": show(await people(pos[0])); break;
  default: console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 18).join("\n"));
}
