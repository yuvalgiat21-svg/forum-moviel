// ===================================================================
//  רשימת התפוצה לצוות: רק יובל רואה ומנהל. נשמר ב-secure/fprot_mail, לא בקוד.
//  השליחה עצמה בשרת (מאגר bogeret, tools/push/fprot-mail.mjs), רק אחרי שיובל אישר ונועם חתם.
//  מקובץ אקסל נקראים שם ומייל בלבד. טלפונים ותפקידים לא נשמרים.
// ===================================================================
import { getDatabase, ref, set, update, remove, onValue } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import { esc } from "./protocol-render.js?v=6";
const P = "portal/bogeret/secure/fprot_mail";
const okMail = e => /^[^\s@<>,;:"()[\]\\]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(e) && e.length < 120;
const key = async e => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e)))].slice(0, 12).map(x => x.toString(16).padStart(2, "0")).join("");

// קורא אקסל פשוט (xlsx הוא קובץ zip של טבלאות XML), בלי ספרייה חיצונית
export async function readXlsx(f){
  if(f.size > 3e6) throw new Error("הקובץ גדול מדי.");
  const b = new Uint8Array(await f.arrayBuffer()), v = new DataView(b.buffer), files = {};
  let e = b.length - 22; while(e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if(e < 0) throw new Error("זה לא קובץ אקסל.");
  let o = v.getUint32(e + 16, true);
  for(let i = v.getUint16(e + 10, true); i-- && v.getUint32(o, true) === 0x02014b50;){
    const n = v.getUint16(o + 28, true), name = new TextDecoder().decode(b.subarray(o + 46, o + 46 + n)), lo = v.getUint32(o + 42, true);
    if(/^xl\/(sharedStrings|worksheets\/sheet1)\.xml$/.test(name)){
      const s = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), raw = b.subarray(s, s + v.getUint32(o + 20, true));
      files[name] = v.getUint16(o + 10, true) ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text() : new TextDecoder().decode(raw);
    }
    o += 46 + n + v.getUint16(o + 30, true) + v.getUint16(o + 32, true);
  }
  const x = s => new DOMParser().parseFromString(s || "<a/>", "text/xml"), tx = n => [...n.getElementsByTagNameNS("*", "t")].map(t => t.textContent).join("");
  const ss = [...x(files["xl/sharedStrings.xml"]).getElementsByTagNameNS("*", "si")].map(tx);
  return [...x(files["xl/worksheets/sheet1.xml"]).getElementsByTagNameNS("*", "row")].map(r => {
    const out = [];
    for(const c of r.getElementsByTagNameNS("*", "c")){
      const i = [...String(c.getAttribute("r") || "").replace(/\d/g, "")].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1, val = c.getElementsByTagNameNS("*", "v")[0];
      out[i < 0 ? out.length : i] = c.getAttribute("t") === "s" ? ss[+val?.textContent] || "" : c.getAttribute("t") === "inlineStr" ? tx(c) : val ? val.textContent : "";
    }
    return out;
  });
}
export function peopleOf(rows){
  const at = rows.findIndex(r => r.some(c => /פרטי|מייל|דוא/.test(c || ""))), H = rows[at] || [], col = re => H.findIndex(c => re.test(c || ""));
  const f = col(/פרטי/), l = col(/משפחה/), good = [], bad = [];
  for(const r of rows.slice(at + 1)){
    const e = String(r.find(c => String(c || "").includes("@")) || "").trim().toLowerCase(), n = [r[f], r[l]].map(c => String(c || "").trim()).filter(Boolean).join(" ").slice(0, 60);
    if(!e && !n) continue;
    if(okMail(e)){ if(!good.some(g => g.e === e)) good.push({ n: n || e, e }); } else bad.push(n || e);
  }
  return { good, bad };
}

export function createMail(host, { app, onInfo, signed }){
  const db = getDatabase(app), r = p => ref(db, `${P}/${p}`); let S = null, open = false, busy = false, msg = "";
  const list = () => Object.entries((S || {}).list || {}).filter(([, x]) => x && x.e).sort((a, b) => a[1].n.localeCompare(b[1].n, "he"));
  const act = async (f, done) => { if(busy) return; busy = true; try{ await f(); msg = done || ""; }catch(e){ console.error(e); msg = /[א-ת]/.test(e.message) ? e.message : "הפעולה לא נשמרה. נסו שוב."; } busy = false; draw(); };
  const info = (on, n) => set(r("info"), { on: !!on, n });
  function draw(){
    const L = list(), on = !!S.on, t = S.test, keep = ["mlN", "mlE"].map(i => (document.getElementById(i) || {}).value || "");
    const g = signed(), gr = g && (S.res || {})[g.id], now = g && L.length && !(gr && gr.ver === g.ver) && !(on && S.on < g.at) && Date.now() - g.at < 3 * 864e5;
    const last = Object.entries(S.res || {}).sort().pop(), fails = last ? Object.entries(((S.sent || {})[last[0]] || {})[last[1].ver] || {}).filter(([, x]) => x.s !== "ok").map(([k]) => ((S.list || {})[k] || {}).n || "כתובת שנמחקה") : [];
    host.hidden = false;
    host.innerHTML = `<details${open ? " open" : ""}><summary><b>📧 רשימת התפוצה לצוות</b> · ${L.length} אנשים · ${on ? "שליחה אוטומטית פועלת" : "שליחה אוטומטית כבויה"}</summary>
      <p class="hint">רק יובל רואה את הרשימה. כשהשליחה פועלת, כל אחד ואחת מקבלים מייל נפרד עם העדכון לצוות, כמה דקות אחרי שנועם חותם.</p>
      <div class="su-up"><button type="button" class="pr-fix" id="mlX">📎 טעינה מקובץ אקסל</button><input type="file" id="mlF" accept=".xlsx" hidden>
      <button type="button" class="pr-fix" id="mlT">✉️ מייל ניסיון אליי</button>
      <button type="button" class="${on ? "pr-fix" : "pr-ok"}" id="mlO">${on ? "כיבוי השליחה האוטומטית" : "הפעלת השליחה האוטומטית"}</button></div>
      ${now ? `<div class="su-up"><button type="button" class="pr-ok" id="mlNow">📤 שליחת העדכון שנחתם במייל ל-${L.length} אנשים</button></div>` : g && on && S.on < g.at && !(gr && gr.ver === g.ver) ? `<p class="hint">⏳ העדכון שנחתם מחכה לשליחה: כמה דקות, ולא בין 20:00 ל-08:00.</p>` : ""}
      <p role="status" class="ml-msg">${esc(msg)}</p>
      ${t ? `<p class="hint">מייל ניסיון: ${t.ok === true ? "✅ נשלח" : t.ok === false ? "❌ לא נשלח, צריך לבדוק את חיבור התיבה" : "⏳ מחכה לשרת (כמה דקות, לא בין 20:00 ל-08:00)"}</p>` : ""}
      ${last ? `<p class="hint">שליחה אחרונה: ${last[1].ok} נשלחו${last[1].bad ? `, ${last[1].bad} לא נשלחו: ${esc(fails.join(", "))}` : ""}</p>` : ""}
      <div class="newrow"><input id="mlN" placeholder="שם" aria-label="שם"><input id="mlE" type="email" dir="ltr" placeholder="מייל" aria-label="מייל"><button id="mlA" type="button">הוסף</button></div>
      <ul class="ml-l">${L.map(([k, x]) => `<li><span>${esc(x.n)}</span><span dir="ltr">${esc(x.e)}</span><button type="button" data-ml="${esc(k)}" aria-label="הסרת ${esc(x.n)}">✕</button></li>`).join("")}</ul></details>`;
    const $ = i => document.getElementById(i); [$("mlN").value, $("mlE").value] = keep;
    host.querySelector("details").ontoggle = e => { open = e.target.open; };
    $("mlX").onclick = () => $("mlF").click();
    $("mlF").onchange = async e => { const f = e.target.files[0]; if(!f) return; await act(async () => {
      const { good, bad } = peopleOf(await readXlsx(f)); if(!good.length) throw new Error("לא מצאתי כתובות מייל בקובץ.");
      const add = {}, have = (S.list || {}); for(const g of good) add[await key(g.e)] = g;
      const n = Object.keys(add).filter(k => !have[k]).length;
      if(!confirm(`בקובץ ${good.length} כתובות, מהן ${n} חדשות. לשמור ברשימה? מי שכבר ברשימה יישאר.`)) { msg = ""; throw new Error("לא נשמר."); }
      await update(r("list"), add); await info(S.on, list().length);
      msg = ""; S.note = `נשמרו ${good.length} כתובות.` + (bad.length ? ` בלי מייל תקין: ${bad.join(", ")}.` : "");
    }); if(S.note){ msg = S.note; S.note = ""; draw(); } };
    $("mlA").onclick = () => act(async () => {
      const n = $("mlN").value.trim().slice(0, 60), e = $("mlE").value.trim().toLowerCase(); if(!n || !okMail(e)) throw new Error("צריך שם וכתובת מייל תקינה.");
      await set(r("list/" + await key(e)), { n, e }); $("mlN").value = $("mlE").value = ""; await info(S.on, list().length);
    }, "נוסף לרשימה.");
    host.querySelectorAll("[data-ml]").forEach(b => b.onclick = () => { const x = S.list[b.dataset.ml]; if(confirm(`להסיר את ${x.n} מרשימת התפוצה?`)) act(async () => { await remove(r("list/" + b.dataset.ml)); await info(S.on, list().length); }, "הוסר מהרשימה."); });
    if($("mlNow")) $("mlNow").onclick = () => { if(confirm(`העדכון לצוות של הישיבה ${g.date}, שנועם חתם עליו, יישלח במייל ל-${L.length} אנשים. אי אפשר לבטל אחרי השליחה. גם השליחה האוטומטית תופעל לפעמים הבאות. לשלוח?`))
      act(async () => { await set(r("on"), g.at - 1); await info(true, L.length); }, "השליחה אושרה. המיילים יוצאים בדקות הקרובות. בין 20:00 ל-08:00 הם מחכים לבוקר."); };
    $("mlT").onclick = () => act(() => set(r("test"), { at: Date.now() }), "הבקשה נשמרה. המייל יגיע אליך בעוד כמה דקות.");
    $("mlO").onclick = () => {
      if(!on && !L.length) return act(() => { throw new Error("הרשימה ריקה."); });
      if(confirm(on ? "לכבות את השליחה האוטומטית לצוות?" : `מעכשיו, כל עדכון לצוות שנועם חותם עליו יישלח במייל ל-${L.length} אנשים. חתימות שכבר ניתנו לא יישלחו. להפעיל?`))
        act(async () => { await set(r("on"), on ? 0 : Date.now()); await info(!on, L.length); });
    };
  }
  return { refresh(){ if(S && !busy) draw(); }, start(role){
    onValue(r("info"), s => onInfo(s.val() || {}), () => {});
    if(role === "yuval") onValue(ref(db, P), s => { S = s.val() || {}; draw(); }, () => { host.hidden = true; });
  } };
}
