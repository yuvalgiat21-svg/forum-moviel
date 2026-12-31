// ===================================================================
//  התראות לטלפון כששלב באישור הסתיים. כל אחד ואחת מפעילים פעם אחת בכל מכשיר.
//  המכשיר נרשם ב-secure/fprot_push/<תפקיד>/<מכשיר>: כותבים רק לעצמך, ואיש לא קורא מהאתר.
//  השליחה עצמה נעשית בשרת (מאגר bogeret, tools/push/fprot.mjs), כל כמה דקות.
// ===================================================================
import { getDatabase, ref, set, remove } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
const LIB = "https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging.js";
const VAPID = "BOQ6aLW_3pNxIj8JwWTH76OIv-uTAx68RxDsLx9oav1I0NOXJVF4W3oNuuyWcnMdggFj1kNSPk8AC9d96_o7Zk4";   // מפתח ציבורי
const PATH = "portal/bogeret/secure/fprot_push", KEY = "fm_push";
const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const home = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const can = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const mem = v => { try{ if(v === undefined) return localStorage.getItem(KEY) || ""; v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); }catch(e){} return ""; };

export function createNotify(btn, { app, role }){
  let busy = false;
  const db = getDatabase(app);
  const draw = () => {
    const on = can() && Notification.permission === "granted" && mem().startsWith(role() + "/");
    btn.hidden = !role(); btn.disabled = busy;
    btn.textContent = busy ? "רגע…" : on ? "🔔 התראות פעילות" : "🔔 הפעלת התראות";
    btn.setAttribute("aria-pressed", String(on)); return on;
  };
  async function off(){ const m = mem(); mem(""); if(m) await remove(ref(db, `${PATH}/${m}`)); }
  async function register(){
    const reg = await navigator.serviceWorker.register("firebase-messaging-sw.js", { scope: "./" });
    await navigator.serviceWorker.ready;
    const mm = await import(LIB);
    if(!(await mm.isSupported())) throw new Error("unsupported");
    const ms = mm.getMessaging(app), t = await mm.getToken(ms, { vapidKey: VAPID, serviceWorkerRegistration: reg });
    if(!t) throw new Error("no token");
    const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].slice(0, 12).map(x => x.toString(16).padStart(2, "0")).join("");
    const me = `${role()}/${h}`, old = mem();
    if(old !== me){
      await set(ref(db, `${PATH}/${me}`), { t, at: Date.now() });
      mem(me);
      if(old.startsWith(role() + "/")) remove(ref(db, `${PATH}/${old}`)).catch(() => {});
    }
    mm.onMessage(ms, p => { const n = (p && p.notification) || {}; if(n.title) toast(n.title); });
  }
  btn.onclick = async () => {
    if(busy) return;
    if(!can()){ alert(ios() && !home()
      ? "באייפון: פותחים את האתר בספארי, לוחצים על כפתור השיתוף ואז \"הוספה למסך הבית\". אחר כך נכנסים מהסמל החדש ולוחצים שוב על הכפתור."
      : "הדפדפן הזה לא תומך בהתראות. כדאי לנסות בכרום."); return; }
    if(draw() && !confirm("ההתראות פעילות במכשיר הזה. לכבות אותן?")) return;
    const was = draw(); busy = true; draw();
    try{
      if(was) await off();
      else if(await Notification.requestPermission() !== "granted") alert("ההתראות לא אושרו. אפשר לאשר אותן בהגדרות הדפדפן של האתר ולנסות שוב.");
      else { await register(); toast("ההתראות הופעלו. הודעת אישור תגיע לטלפון בדקות הקרובות, בין 08:00 ל-20:00."); }
    }catch(e){ console.error(e); alert("הפעולה לא הצליחה. בדקו את האינטרנט ונסו שוב."); }
    busy = false; draw();
  };
  return {
    start(){ if(draw()) register().catch(e => console.warn("push", e)); },
    // יציאה מהחשבון: המכשיר מפסיק לקבל. לא מעכבים את היציאה אם אין אינטרנט
    bye: () => Promise.race([off().catch(() => {}), new Promise(r => setTimeout(r, 2500))]),
  };
}
function toast(t){
  const d = document.createElement("div"); d.className = "ntf"; d.setAttribute("role", "status"); d.textContent = "🔔 " + t;
  d.onclick = () => d.remove(); document.body.appendChild(d); setTimeout(() => d.remove(), 9000);
}
