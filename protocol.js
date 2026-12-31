// ===================================================================
//  פרוטוקול ואישורים — הסעיף שבו הפרוטוקול הסופי עובר סבב אישורים.
//  Claude בונה את המסמך מהרישומים של המשתתפים ושומר ב-meetings/<id>/protocol/main.
//  כאן: הצגה, שעון של שעתיים, אישורי הצוות, אישור יובל, חתימת נועם.
//  הקובץ לא יודע כלום על Firebase: app.js מעביר נתונים ופעולות.
// ===================================================================
import { renderProtocol, renderSignoff, PROTOCOL_CSS, esc, heDate } from "./protocol-render.js?v=6";
import { isStaffFile, pagesHtml, barHtml, askNoamHtml, sendHtml, bindStaff, upHtml, bindUp } from "./staff-update.js?v=2";

const HOUR = 3600e3;

export function createProtocolUI(host, { roles, approve, markApproved, markSent, saveStaff, openMeeting }){
  const R = Object.fromEntries(roles.map(r => [r.id, r]));
  const nm = id => (R[id] ? R[id].name : id);
  const first = id => nm(id).split(" ")[0];
  let S = { proto: null, approvals: {}, me: {}, approvedList: [] };
  let view = "full", tick = null, busy = false, keepCmt = "", keepSig = null;

  if(!document.getElementById("pr-css")){
    const st = document.createElement("style"); st.id = "pr-css"; st.textContent = PROTOCOL_CSS;
    document.head.appendChild(st);
  }

  /* ---------- מצב הסבב ---------- */
  function state(){
    const p = S.proto;
    if(!p) return null;
    const ver = p.ver || 1;
    const cur = id => { const a = S.approvals[id]; return a && (a.ver || 1) === ver ? a : null; };
    const team = (p.participants || []).filter(id => id !== "yuval" && id !== "noam");
    const answered = team.filter(id => cur(id));
    const now = Date.now();
    const timeUp = now >= (p.deadline || 0);
    const teamDone = timeUp || answered.length === team.length;
    const y = cur("yuval"), n = cur("noam");
    let stage = "team";
    if(teamDone) stage = "yuval";
    if(y && y.ok) stage = "noam";
    if(y && y.ok && n && n.ok) stage = "done";
    return { p, ver, cur, team, answered, timeUp, teamDone, y, n, stage, now };
  }

  function left(ms){
    if(ms <= 0) return "0:00:00";
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  /* ---------- ציור ---------- */
  function draw(){
    // שומרים מה שכבר נכתב/נחתם, כדי שעדכון חי מאחרים לא ימחק אותו
    const oldC = document.getElementById("prCmt"), oldP = document.getElementById("prPad");
    keepCmt = oldC ? oldC.value : keepCmt;
    if(oldP && oldP.dataset.used) keepSig = oldP.toDataURL("image/png");
    clearInterval(tick); tick = null;
    const st = state();
    if(!st){
      host.innerHTML = `<div class="panel pr-empty">עוד אין פרוטוקול לישיבה הזו.<br>
        <span>אחרי הישיבה הרישומים של כולם מחוברים לפרוטוקול אחד, והוא יופיע כאן לאישור.</span></div>`
        + ((S.me || {}).role === "yuval" && S.me.meeting ? upHtml(null) : "") + approvedHtml();
      bindApproved(); bindUp({ p: null, saveStaff, act });
      return;
    }
    const { p, team, cur, stage, timeUp } = st, sf = isStaffFile(p);
    const me = S.me || {};
    const steps = [
      ...(sf ? [] : [["team", `סבב הצוות`]]),
      ["yuval", `אישור ${first("yuval")}`],
      ["noam", `חתימת ${first("noam")}`],
      ["done", "אושר להפצה"],
    ];
    const order = steps.map(s => s[0]);
    const si = order.indexOf(stage);
    let h = `<div class="pr-steps">` + steps.map(([k, t], i) =>
      `<div class="pr-step${i < si ? " ok" : ""}${i === si ? " now" : ""}"><i>${i < si || stage === "done" ? "✓" : i + 1}</i><span>${t}</span></div>`
    ).join("") + `</div>`;

    // שעון
    if(stage === "team"){
      h += `<div class="pr-clock"><div class="pr-clk-n" id="prClk">${left(p.deadline - Date.now())}</div>
        <div class="pr-clk-t">נשאר לסבב הצוות. מי שלא מגיב/ה עד הסוף — נחשב/ת כמאשר/ת.</div></div>`;
    }else if(stage === "done"){
      const sent = p.sentAt ? ` · נשלח לצוות ב-${esc(new Date(p.sentAt).toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" }))}` : " · ממתין לשליחה לצוות";
      h += `<div class="pr-done">✅ ${sf ? "העדכון לצוות" : "הפרוטוקול"} אושר ונחתם${sent}</div>`;
    }

    // מצב הצוות
    h += `<div class="pr-team">`;
    for(const id of team){
      const a = cur(id);
      let cls = "wait", txt = "⏳ ממתין/ה";
      if(a && a.ok){ cls = "ok"; txt = a.proxy ? "✅ אישר/ה (נרשם ע״י יובל)" : "✅ אישר/ה"; }
      else if(a && !a.ok){ cls = "fix"; txt = "✏️ ביקש/ה תיקון"; }
      else if(timeUp){ cls = "silent"; txt = "לא הגיב/ה · נחשב/ת כמאשר/ת"; }
      h += `<div class="pr-tm ${cls}" style="--ac:${esc(R[id] ? R[id].color : "#888")}"><b>${esc(nm(id))}</b><span>${txt}</span>`;
      if(me.admin && !a && stage === "team") h += `<button type="button" class="pr-lnk" data-proxy="${esc(id)}">סימון כמאשר/ת</button>`;
      h += `</div>`;
    }
    h += `</div>`;

    // הערות
    const notes = [...team, "yuval", "noam"].map(id => [id, cur(id)]).filter(([, a]) => a && a.comment);
    if(notes.length){
      h += `<div class="pr-notes"><b>הערות לפרוטוקול</b>`;
      for(const [id, a] of notes) h += `<div class="pr-nt${a.ok ? "" : " fix"}"><span>${esc(nm(id))}:</span> ${esc(a.comment)}</div>`;
      h += `</div>`;
    }

    // מה אני יכול/ה לעשות
    h += actionHtml(st);

    if(sf && me.role === "yuval" && stage === "noam") h += askNoamHtml();
    if(sf && me.admin && stage === "done") h += sendHtml(p);

    if(me.role === "yuval" && (!sf || stage !== "done")) h += upHtml(p);

    // המסמך
    if(sf) h += barHtml() + `<div class="su-doc">${pagesHtml(p)}</div>`;
    else h += `<div class="pr-bar">
      <div class="pr-tabs" role="tablist">
        <button type="button" data-view="full" aria-pressed="${view === "full"}">גרסה מלאה (הנהלה)</button>
        <button type="button" data-view="staff" aria-pressed="${view === "staff"}">גרסה לצוות</button>
      </div>
      <button type="button" class="pr-print" id="prPrint">🖨️ הדפסה / PDF</button>
    </div>`;
    if(!sf && view === "staff") h += `<p class="hint">כך ייראה הפרוטוקול לצוות: בלי הסעיפים והמילים שסומנו להנהלה בלבד.</p>`;
    if(!sf) h += `<div class="pr-paper"><div class="pr-doc" id="prDoc">${renderProtocol(p.doc, roles, { staff: view === "staff" })}${renderSignoff(S.approvals, roles, p)}</div></div>`;
    if((p.ver || 1) > 1) h += `<p class="pr-ver">גרסה ${p.ver} של המסמך · אישורים שניתנו לגרסה קודמת צריך לתת מחדש.</p>`;
    h += approvedHtml();
    host.innerHTML = h;
    const nc = document.getElementById("prCmt"); if(nc) nc.value = keepCmt;
    bind(st);

    if(stage === "team"){
      tick = setInterval(() => {
        const el = document.getElementById("prClk");
        if(!el){ clearInterval(tick); return; }
        const ms = p.deadline - Date.now();
        el.textContent = left(ms);
        if(ms <= 0) draw();
      }, 1000);
    }
  }

  function actionHtml(st){
    const me = S.me || {};
    const { stage, cur, team, p } = st, sf = isStaffFile(p);
    const box = (title, body) => `<div class="pr-act"><div class="pr-act-t">${title}</div>${body}</div>`;
    const note = `<textarea id="prCmt" rows="2" placeholder="הערה או תיקון (לא חובה לאישור)"></textarea>`;
    if(!me.role) return S.me.email ? `<p class="pr-info">החשבון הזה לא משויך לאחד מחברי הפורום, ולכן אפשר רק לצפות.</p>` : "";
    const r = me.role, mine = cur(r);

    if(team.includes(r)){
      if(stage !== "team") return mine ? `<p class="pr-info">${mine.ok ? "✅ אישרת את הפרוטוקול." : "✏️ שלחת בקשת תיקון."} תודה!</p>` : `<p class="pr-info">סבב הצוות הסתיים.</p>`;
      const done = mine ? `<p class="pr-info">${mine.ok ? "✅ אישרת." : "✏️ שלחת בקשת תיקון."} אפשר לשנות עד שהשעון נגמר.</p>` : "";
      return box(`${esc(first(r))}, הפרוטוקול מחכה לאישור שלך`, done + note +
        `<div class="pr-btns"><button type="button" class="pr-ok" data-act="ok">✅ מאשר/ת</button>
         <button type="button" class="pr-fix" data-act="fix">✏️ יש לי תיקון</button></div>`);
    }
    if(r === "yuval"){
      if(stage === "team") return `<p class="pr-info">תורך מגיע אחרי סבב הצוות (כשהשעון נגמר או כשכולם הגיבו).</p>`;
      if(stage === "yuval") return box(sf ? "תורך: אישור העדכון לצוות" : "תורך: אישור הפרוטוקול", note +
        `<div class="pr-btns"><button type="button" class="pr-ok" data-act="ok">✅ מאשר ומעביר לנועם</button></div>`);
      return `<p class="pr-info">✅ אישרת. ${stage === "done" ? "" : "ממתין לחתימת נועם."}</p>`;
    }
    if(r === "noam"){
      if(stage === "team" || stage === "yuval") return `<p class="pr-info">החתימה שלך תיפתח אחרי ${sf ? "" : "סבב הצוות ו"}אישור יובל.</p>`;
      if(stage === "noam") return box("תורך: חתימה ואישור להפצה", note +
        `<div class="pr-padw"><canvas id="prPad" width="600" height="180" aria-label="משטח חתימה"></canvas>
         <button type="button" class="pr-lnk" id="prClr">ניקוי</button></div>
         <div class="pr-btns"><button type="button" class="pr-ok" data-act="sign">✍️ חתימה ואישור להפצה</button>${sf ? `<button type="button" class="pr-fix" data-act="fix">✏️ יש לי תיקון</button>` : ""}</div>
         <div class="pr-why">${sf ? (S.mail && S.mail.on ? `אחרי החתימה העדכון יישלח אוטומטית במייל ל-${+S.mail.n || 0} אנשי צוות, וייפתח כאן גם כפתור לשליחה לקבוצה.` : "אחרי החתימה ייפתח כאן כפתור לשליחה לקבוצת הצוות.") : "אחרי החתימה הפרוטוקול נשלח לכל צוות הפנימייה, בגרסה בלי הסעיפים הרגישים."}</div>`);
      return `<p class="pr-info">✅ חתמת ואישרת להפצה.</p>`;
    }
    return "";
  }

  function approvedHtml(){
    const L = S.approvedList || [];
    if(!L.length) return "";
    return `<div class="pr-arch"><b>📚 פרוטוקולים מאושרים</b>` +
      L.map(m => `<button type="button" class="pr-am" data-m="${esc(m.id)}">${esc(heDate(m.date || m.id))} · ${esc(m.title || "")}</button>`).join("") + `</div>`;
  }
  function bindApproved(){
    host.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { openMeeting(b.dataset.m); host.scrollIntoView({ behavior: "smooth" }); });
  }

  /* ---------- חתימה ---------- */
  function pad(){
    const c = document.getElementById("prPad"); if(!c) return null;
    const ctx = c.getContext("2d"); ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.strokeStyle = "#1F2A44";
    const mark = v => { if(v) c.dataset.used = "1"; else delete c.dataset.used; };
    let on = false;
    const pt = e => { const b = c.getBoundingClientRect(); return [(e.clientX - b.left) * c.width / b.width, (e.clientY - b.top) * c.height / b.height]; };
    c.onpointerdown = e => { e.preventDefault(); on = true; mark(1); c.setPointerCapture(e.pointerId); const [x, y] = pt(e); ctx.beginPath(); ctx.moveTo(x, y); };
    c.onpointermove = e => { if(!on) return; const [x, y] = pt(e); ctx.lineTo(x, y); ctx.stroke(); };
    c.onpointerup = c.onpointercancel = () => { on = false; };
    document.getElementById("prClr").onclick = () => { ctx.clearRect(0, 0, c.width, c.height); mark(0); keepSig = null; };
    let saved = keepSig;
    try{ saved = saved || localStorage.getItem("fm_sig"); }catch(e){}
    if(saved){ const im = new Image(); im.onload = () => { ctx.drawImage(im, 0, 0); mark(1); }; im.src = saved; }
    return () => c.dataset.used ? c.toDataURL("image/png") : null;
  }

  function bind(st){
    host.querySelectorAll("[data-view]").forEach(b => b.onclick = () => { view = b.dataset.view; draw(); });
    const pb = document.getElementById("prPrint"); if(pb) pb.onclick = () => printDoc();
    if(isStaffFile(st.p)) bindStaff({ p: st.p, meetingId: S.me.meeting, noamMail: S.me.noamMail, markSent, act });
    bindUp({ p: st.p, saveStaff, act });
    bindApproved();
    const getSig = pad();
    host.querySelectorAll("[data-proxy]").forEach(b => b.onclick = async () => {
      if(!confirm(`לרשום ש${nm(b.dataset.proxy)} אישר/ה את הפרוטוקול (למשל בטלפון)?`)) return;
      await act(() => approve(b.dataset.proxy, { ok: true, proxy: true, comment: "" }));
    });
    host.querySelectorAll("[data-act]").forEach(b => b.onclick = async () => {
      const cmt = (document.getElementById("prCmt") || {}).value || "";
      const k = b.dataset.act;
      if(k === "fix" && !cmt.trim()){ alert("כתבו בתיבה מה צריך לתקן."); return; }
      if(k === "sign"){
        const sig = getSig && getSig();
        if(!sig){ alert("צריך לחתום במשטח החתימה."); return; }
        try{ localStorage.setItem("fm_sig", sig); }catch(e){}
        await act(async () => { await approve("noam", { ok: true, comment: cmt.trim(), sig }); await markApproved(); });
        return;
      }
      await act(() => approve(S.me.role, { ok: k !== "fix", comment: cmt.trim() }));
    });
  }

  async function act(fn){
    if(busy) return; busy = true;
    host.querySelectorAll("button").forEach(b => b.disabled = true);
    try{
      await fn();
      keepCmt = ""; keepSig = null;
      const c = document.getElementById("prCmt"); if(c) c.value = "";
      const p = document.getElementById("prPad"); if(p) delete p.dataset.used;
    }
    catch(e){ alert("השמירה נכשלה. ייתכן שאין הרשאה לפעולה הזו, או שאין חיבור."); console.error(e); }
    finally{ busy = false; draw(); }
  }

  function printDoc(){
    const p = S.proto; if(!p) return;
    const w = window.open("", "_blank");
    if(!w){ alert("הדפדפן חסם חלון חדש. אפשרו חלונות קופצים לאתר."); return; }
    const staff = view === "staff";
    w.document.write(`<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8">
      <title>${esc((p.doc && p.doc.title) || "פרוטוקול פורום מוביל")}</title>
      <link href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;700;800&display=swap" rel="stylesheet">
      <style>${PROTOCOL_CSS} body{margin:0;padding:24px;background:#fff} @page{size:A4;margin:16mm}
      .logo{height:42px;float:left}</style></head><body>
      <img class="logo" src="${new URL("logo.png", location.href).href}" alt="">
      <div class="pr-doc">${renderProtocol(p.doc, roles, { staff })}${renderSignoff(S.approvals, roles, p)}</div>
      <script>window.onload=()=>setTimeout(()=>window.print(),400)<\/script></body></html>`);
    w.document.close();
  }

  return {
    update(patch){ S = { ...S, ...patch }; if(busy) return; draw(); },
    reset(){ view = "full"; },
  };
}
