// ===================================================================
//  העדכון לצוות כקובץ מוכן: הצגה, הודעה לנועם שמחכה לו אישור, ושליחה לקבוצת הצוות.
//  האתר לא שולח לבד: הכפתורים פותחים וואטסאפ או מייל, והלחיצה האחרונה היא של אדם.
//  המסמך שמור רק באזור המוגן. בהודעה לנועם יש קישור בלבד, בלי תוכן.
// ===================================================================
import { esc, heDate } from "./protocol-render.js?v=6";

export const GROUP = "הודעות פורום מוביל לצוות עבודה";
export const isStaffFile = p => !!(p && p.kind === "staff" && typeof p.pdf === "string");
export const quiet = (d = new Date()) => { const h = +d.toLocaleString("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", hour12: false }) % 24; return h >= 20 || h < 8; };

const isPic = s => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(String(s));
const dateOf = p => heDate((p.doc && p.doc.date) || "");
const fileOf = p => {
  const m = /^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/.exec(p.pdf); if(!m) return null;
  return new File([Uint8Array.from(atob(m[1]), c => c.charCodeAt(0))], String(p.file || "עדכון לצוות.pdf"), { type: "application/pdf" });
};

export const pagesHtml = p => (p.pages || []).filter(isPic).map((s, i) => `<img class="su-pg" src="${s}" alt="עמוד ${i + 1}">`).join("");
export const barHtml = () => `<div class="pr-bar"><b>העדכון לצוות</b><button type="button" class="pr-print" id="suPdf">⬇️ הורדת הקובץ (PDF)</button></div>`;

// העלאה מהמכשיר ישר לאזור המוגן. הקובץ נקרא בדפדפן בלבד, והעמודים נשמרים גם כתמונות כדי שייראו בכל טלפון.
export const upHtml = p => `<div class="su-up"><button type="button" class="pr-fix" id="suUp">📎 ${isStaffFile(p) ? "החלפת הקובץ של העדכון לצוות" : "העלאת העדכון לצוות (PDF)"}</button>
  <input type="file" id="suFile" accept="application/pdf,.pdf" hidden><span id="suUpMsg" role="status"></span></div>`;
export async function readPdf(f){
  if(f.size > 6e6) throw new Error("הקובץ גדול מדי (עד 6 מגה).");
  const buf = new Uint8Array(await f.arrayBuffer());
  if(String.fromCharCode(...buf.slice(0, 5)) !== "%PDF-") throw new Error("זה לא קובץ PDF.");
  let bin = ""; for(let i = 0; i < buf.length; i += 32768) bin += String.fromCharCode(...buf.subarray(i, i + 32768));
  const pdf = "data:application/pdf;base64," + btoa(bin);
  const lib = await import("./vendor/pdf.min.mjs");
  lib.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;
  const task = lib.getDocument({ data: buf, isEvalSupported: false }), d = await task.promise, pages = [];
  if(d.numPages > 20) throw new Error("יותר מדי עמודים (עד 20).");
  for(let i = 1; i <= d.numPages; i++){
    const pg = await d.getPage(i), v = pg.getViewport({ scale: 1200 / pg.getViewport({ scale: 1 }).width });
    const c = document.createElement("canvas"); c.width = Math.round(v.width); c.height = Math.round(v.height);
    await pg.render({ canvasContext: c.getContext("2d"), viewport: v }).promise;
    pages.push(c.toDataURL("image/jpeg", .82)); c.width = c.height = 0;
  }
  await task.destroy();
  return { pdf, pages };
}
export function bindUp({ p, saveStaff, act }){
  const b = document.getElementById("suUp"), inp = document.getElementById("suFile"); if(!b) return;
  b.onclick = () => inp.click();
  inp.onchange = async () => {
    const f = inp.files[0]; inp.value = ""; if(!f) return;
    if(/טיוטה/.test(f.name) && !confirm("בשם הקובץ כתוב \"טיוטה\". להעלות בכל זאת?")) return;
    if(p && !confirm("כבר יש מסמך בישיבה הזו. להחליף אותו? אישורים שכבר ניתנו יצטרכו להינתן מחדש.")) return;
    const m = document.getElementById("suUpMsg"); b.disabled = true; m.textContent = "קורא את הקובץ…";
    try{ const r = await readPdf(f); await act(() => saveStaff({ kind: "staff", file: f.name.slice(0, 150), ...r })); }
    catch(e){ console.error(e); alert(/[א-ת]/.test(e.message) ? e.message : "הקובץ לא נקרא. נסו קובץ אחר."); }
    const m2 = document.getElementById("suUpMsg"), b2 = document.getElementById("suUp"); if(m2) m2.textContent = ""; if(b2) b2.disabled = false;
  };
}

export function askNoamHtml(){
  return `<div class="pr-act"><div class="pr-act-t">להודיע לנועם שהעדכון מחכה לאישור</div>
    <div class="pr-btns"><button type="button" class="pr-ok" id="suWa">📲 הודעה בוואטסאפ</button>
    <button type="button" class="pr-fix" id="suMail">✉️ הודעה במייל</button></div>
    <div class="pr-why">ההודעה נפתחת מוכנה, עם קישור לכאן. צריך רק לבחור את נועם וללחוץ שליחה.</div></div>`;
}
export function sendHtml(p){
  return `<div class="pr-act"><div class="pr-act-t">${p.sentAt ? "העדכון סומן כנשלח לצוות" : "שליחה לכל הצוות"}</div>
    <div class="pr-btns"><button type="button" class="pr-ok" id="suSend">📤 שליחה לקבוצת הצוות</button>
    ${p.sentAt ? "" : `<button type="button" class="pr-fix" id="suSent">✔️ נשלח לקבוצה</button>`}</div>
    <div class="pr-why" id="suMsg" role="status">בוחרים בוואטסאפ את הקבוצה "${esc(GROUP)}" ולוחצים שליחה. אחר כך מסמנים כאן שנשלח.</div></div>`;
}

export function bindStaff({ p, meetingId, noamMail, markSent, act }){
  const on = (id, f) => { const b = document.getElementById(id); if(b) b.onclick = f; };
  const okNow = () => !quiet() || confirm("עכשיו שעות השקט (20:00 עד 08:00). להמשיך בכל זאת?");
  const link = `${location.origin}${location.pathname}?m=${encodeURIComponent(meetingId)}#proto`;
  const ask = `היי נועם, העדכון לצוות מישיבת פורום מוביל (${dateOf(p)}) מחכה לאישור שלך:\n${link}`;
  const post = `שלום לכולם,\nמצורף העדכון לצוות על הנעשה בישיבת פורום מוביל, ${dateOf(p)}.\nבעמוד האחרון יש טבלת משימות לביצוע.`;
  const save = () => {
    const f = fileOf(p); if(!f){ alert("הקובץ לא נפתח. כדאי לכתוב ליובל."); return; }
    const u = URL.createObjectURL(f), a = document.createElement("a");
    a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  };
  on("suPdf", save);
  on("suWa", () => { if(okNow()) window.open("https://wa.me/?text=" + encodeURIComponent(ask), "_blank", "noopener"); });
  on("suMail", () => { if(okNow()) location.href = `mailto:${encodeURIComponent(noamMail || "")}?subject=${encodeURIComponent("עדכון לצוות מחכה לאישור שלך")}&body=${encodeURIComponent(ask)}`; });
  on("suSend", async () => {
    if(!okNow()) return;
    const f = fileOf(p), data = f && { files: [f], text: post };
    if(data && navigator.canShare && navigator.canShare(data)){
      try{ await navigator.share(data); return; }
      catch(e){ if(e && e.name === "AbortError") return; }
    }
    // מחשב בלי שיתוף קבצים: הקובץ יורד, והנוסח מועתק
    save();
    let copied = true; try{ await navigator.clipboard.writeText(post); }catch(e){ copied = false; }
    const m = document.getElementById("suMsg");
    if(m) m.textContent = `הקובץ ירד למחשב${copied ? " והנוסח הועתק" : ""}. פתחו בוואטסאפ את הקבוצה "${GROUP}", צרפו את הקובץ${copied ? " והדביקו את הנוסח" : ""}.`;
  });
  on("suSent", () => { if(confirm(`לסמן שהעדכון נשלח לקבוצה "${GROUP}"?`)) act(markSent); });
}
