// ===================================================================
//  הצגת מסמך הפרוטוקול — משותף לאתר ולכלי ההפקה (PDF) של Claude.
//  אין כאן תוכן ישיבות: התוכן נשמר רק ב-Firestore.
//  staff=true → גרסת הצוות: בלי סעיפים וקטעים שסומנו להנהלה בלבד.
// ===================================================================

export const esc = s => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// הדגשות: t הוא תמיד הטקסט הנקי. r = [[קטע, סימון],...], b מודגש, u קו תחתון, 1/2/3 צבע.
// אם הקטעים לא מרכיבים בדיוק את t (למשל אחרי עריכה בגרסה ישנה של הדף), מתעלמים מהם ומציגים טקסט רגיל
export const COLORS = { 1: "#C0252B", 2: "#1565C0", 3: "#1E7B45" };
export function runsOf(p){
  const t = String((p && p.t) || ""), r = p && p.r;
  return Array.isArray(r) && r.every(Array.isArray) && r.map(x => x[0]).join("") === t ? r.map(x => [String(x[0]), String(x[1] || "")]) : [[t, ""]];
}
// סימון x = הקטע להנהלה בלבד. סעיף כזה שמור תמיד גם עם s:true, וכך כל מי שלא מכיר את x
// (גרסה ישנה של הדף, או טקסט שהשתנה בלי הסימון) מסתיר מהצוות את הסעיף כולו ולא מדליף
export const partial = p => !!(p && !p.h && p.s && runsOf(p).some(([t, f]) => f.includes("x") && t.trim()));
/** מה שהצוות רואה מסעיף עם חלק מוסתר, בלי רווחים כפולים במקום שממנו הוסר הקטע */
export function staffRuns(p){
  if(!p || (p.s && !partial(p))) return [];
  const out = [];
  for(let [t, f] of runsOf(p)){
    if(f.includes("x")) continue;
    const l = out[out.length - 1];
    if(!l || /\s$/.test(l[0])) t = t.replace(/^ +/, "");
    if(l && /^[,.;:!?)]/.test(t)) l[0] = l[0].replace(/ +$/, "");
    if(t) out.push([t, f]);
  }
  return /[\p{L}\d]/u.test(out.map(x => x[0]).join("")) ? out : [];
}
const rich = (p, staff) => (staff && p.s ? staffRuns(p) : runsOf(p)).map(([t, f]) => {
  let h = esc(t); const c = COLORS[(f.match(/[123]/) || [])[0]];
  if(c) h = `<span style="color:${c}">${h}</span>`;
  if(f.includes("u")) h = `<u>${h}</u>`;
  if(f.includes("b")) h = `<b>${h}</b>`;
  if(f.includes("x")) h = `<mark class="pr-x">${h}</mark>`;
  return h;
}).join("");

const keep = (staff) => p => p && String(p.t || "").trim() && !(staff && p.s);
const keepPt = staff => p => keep(staff)(p) || !!(staff && partial(p) && staffRuns(p).length);
// נקודה עם h:true היא כותרת. כותרת שלא נשארו תחתיה נקודות לא מוצגת, וכך גרסת הצוות לא חושפת נושא שכולו רגיש
function points(list, k, live){
  const a = (list || []).filter(p => k(p) || (p && p.h && String(p.t || "").trim()));
  if(live) return a;   // בתצוגה החיה רואים כותרת מיד, גם לפני שכתבו תחתיה
  return a.filter((p, i) => !p.h || (a[i + 1] && !a[i + 1].h));
}
const sensTag = (p, staff) => (!staff && p.s) ? ` <span class="pr-sens">🔒 ${partial(p) ? "המסומן להנהלה בלבד" : "להנהלה בלבד"}</span>` : "";

export function heDate(iso){
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${+m[3]}.${+m[2]}.${m[1]}` : String(iso || "");
}

/** doc = המסמך שבנה Claude; roles = ROLES מ-config.js */
export function renderProtocol(doc, roles, { staff = false, live = false } = {}){
  if(!doc) return "";
  const R = Object.fromEntries(roles.map(r => [r.id, r]));
  const nm = id => (R[id] ? R[id].name : id);
  const k = keep(staff);
  let h = "";

  h += `<div class="pr-head"><div class="pr-ttl">${esc(doc.title || "פרוטוקול פורום מוביל")}</div>`;
  h += `<div class="pr-meta">${esc(heDate(doc.date))}${staff ? " · גרסה להפצה לצוות" : " · גרסה מלאה להנהלה"}</div></div>`;

  if((doc.present || []).length){
    h += `<p class="pr-att"><b>נוכחים:</b> ${esc(doc.present.map(nm).join(", "))}`;
    if((doc.absent || []).length) h += ` · <b>לא נכחו:</b> ${esc(doc.absent.map(nm).join(", "))}`;
    h += `</p>`;
  }
  if(!staff && R[doc.breakfast]) h += `<p class="pr-att"><b>🥐 ארוחת בוקר:</b> ${esc(nm(doc.breakfast))}</p>`;
  if(doc.summary) h += `<div class="pr-sum">${esc(doc.summary).replace(/\n/g, "<br>")}</div>`;

  const secs = (doc.sections || []).map(s => ({ ...s, points: points(s.points, keepPt(staff), live && !staff) }))
    .filter(s => s.points.length || (s.title && !s.role));
  if(secs.length){
    h += `<h3 class="pr-h">סבב עדכונים</h3>`;
    for(const s of secs){
      const r = R[s.role];
      const col = r ? r.color : "#8E033C";
      h += `<section class="pr-sec"${live ? ` data-role="${esc(s.role)}"` : ""} style="--ac:${esc(col)}"><div class="pr-who">${esc(s.title || nm(s.role))}`;
      if(r) h += ` <span>${esc(r.role)}</span>`;
      h += `</div>`;
      let ul = false;
      for(const p of s.points){
        if(p.h){ h += `${ul ? "</ul>" : ""}<div class="pr-sub">${esc(p.t)}</div>`; ul = false; continue; }
        h += `${ul ? "" : "<ul>"}<li>${rich(p, staff)}${sensTag(p, staff)}</li>`; ul = true;
      }
      h += `${ul ? "</ul>" : ""}</section>`;
    }
  }

  const dec = (doc.decisions || []).filter(k);
  if(dec.length){
    h += `<h3 class="pr-h">החלטות</h3><ol class="pr-dec">`;
    for(const p of dec) h += `<li>${esc(p.t)}${sensTag(p, staff)}</li>`;
    h += `</ol>`;
  }

  const tasks = (doc.tasks || []).filter(t => t && String(t.t || "").trim() && !(staff && t.s));
  if(tasks.length){
    h += `<h3 class="pr-h">משימות</h3><table class="pr-tbl"><thead><tr><th>#</th><th>משימה</th><th>אחריות</th><th>יעד</th></tr></thead><tbody>`;
    tasks.forEach((t, i) => {
      h += `<tr><td>${i + 1}</td><td>${esc(t.t)}${sensTag(t, staff)}</td><td>${esc(t.who)}</td><td>${esc(t.due)}</td></tr>`;
    });
    h += `</tbody></table>`;
  }

  const fu = (doc.followup || []).filter(t => t && String(t.t || "").trim() && !(staff && t.s));
  if(fu.length){
    const ST = { done: "✅ בוצע", prog: "🟡 בתהליך", no: "❌ לא בוצע" };
    h += `<h3 class="pr-h">מעקב משימות מהפורום הקודם</h3><table class="pr-tbl"><thead><tr><th>#</th><th>משימה</th><th>אחריות</th><th>סטטוס</th></tr></thead><tbody>`;
    fu.forEach((t, i) => {
      h += `<tr><td>${i + 1}</td><td>${esc(t.t)}${t.note ? `<div class="pr-note">${esc(t.note)}</div>` : ""}</td><td>${esc(t.who)}</td><td>${esc(ST[t.status] || t.status || "")}</td></tr>`;
    });
    h += `</tbody></table>`;
  }

  if(doc.next) h += `<p class="pr-next"><b>הישיבה הבאה:</b> ${esc(doc.next)}</p>`;
  return h;
}

/** שורת אישורים לתחתית המסמך המודפס */
export function renderSignoff(approvals, roles, proto){
  const R = Object.fromEntries(roles.map(r => [r.id, r]));
  const a = approvals || {};
  let h = `<div class="pr-sign">`;
  const y = a.yuval, n = a.noam;
  if(y && y.ok) h += `<div><b>אושר ע״י ${esc(R.yuval ? R.yuval.name : "")}</b> · ${esc(new Date(y.at).toLocaleDateString("he-IL"))}</div>`;
  if(n && n.ok){
    h += `<div><b>נחתם ואושר להפצה ע״י ${esc(R.noam ? R.noam.name : "")}, ${esc(R.noam ? R.noam.role : "")}</b> · ${esc(new Date(n.at).toLocaleDateString("he-IL"))}`;
    if(n.sig && /^data:image\/png;base64,/.test(n.sig)) h += `<br><img class="pr-sigimg" src="${n.sig}" alt="חתימה">`;
    h += `</div>`;
  }
  return h + `</div>`;
}

/** עיצוב המסמך — גם באתר וגם בהדפסה */
export const PROTOCOL_CSS = `
.pr-doc{font-family:Heebo,system-ui,sans-serif;color:#2A2225;line-height:1.6;text-align:justify}
.pr-head{border-bottom:3px solid #8E033C;padding-bottom:8px;margin-bottom:12px}
.pr-ttl{font-size:21px;font-weight:800;color:#8E033C}
.pr-meta{font-size:13px;color:#6A6064}
.pr-att{font-size:14px;margin:8px 0}
.pr-sum{background:#FBF7F5;border-right:4px solid #FC5028;border-radius:8px;padding:10px 13px;margin:10px 0;font-size:14.5px}
.pr-h{font-size:16px;font-weight:800;color:#8E033C;margin:18px 0 8px}
.pr-sec{border-right:4px solid var(--ac);padding:2px 12px 2px 0;margin:0 0 12px;break-inside:avoid}
.pr-who{font-weight:800;color:var(--ac);font-size:15px}
.pr-who span{font-weight:400;color:#8C8488;font-size:12.5px}
.pr-sec ul,.pr-dec{padding-right:20px;margin:4px 0;font-size:14.5px}
.pr-sub{font-weight:800;font-size:17px;line-height:1.35;color:var(--ac);background:#F4EEEC;border-bottom:2px solid var(--ac);
  border-radius:5px 5px 0 0;padding:5px 10px;margin:14px 0 6px;break-after:avoid;text-align:start;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.pr-sec li,.pr-dec li{white-space:pre-line;margin:3px 0}
.pr-sens{display:inline-block;font-size:11.5px;font-weight:700;color:#C0252B;background:rgba(192,37,43,.1);border-radius:999px;padding:0 7px;margin-right:4px;white-space:nowrap}
.pr-x{background:#F9D9DB;color:inherit;border-radius:3px;padding:0 2px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.pr-tbl{width:100%;border-collapse:collapse;font-size:13.5px;margin:4px 0 8px;text-align:right}
.pr-tbl th{background:#8E033C;color:#fff;padding:6px 8px;font-size:12.5px}
.pr-tbl td{padding:6px 8px;border-bottom:1px solid #E8E0E3;vertical-align:top}
.pr-note{font-size:12.5px;color:#6A6064}
.pr-next{margin-top:14px;font-size:14px}
.pr-sign{margin-top:22px;padding-top:10px;border-top:1px solid #E8E0E3;font-size:13.5px;display:flex;flex-direction:column;gap:6px}
.pr-sigimg{height:64px;margin-top:4px}
`;
