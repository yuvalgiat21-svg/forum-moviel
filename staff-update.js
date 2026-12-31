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
