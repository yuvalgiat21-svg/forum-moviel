// נתוני הדגמה מומצאים לגמרי — רק כדי לראות את מסך האישורים בלי Firebase (?demo=1).
export function demoProtocol(stage){
  const now = Date.now();
  const doc = {
    title: "פרוטוקול פורום מוביל · הדגמה",
    date: new Date(now).toISOString().slice(0, 10),
    present: ["noam", "yuval", "roi", "danit", "paz", "hani", "roni", "yossi"],
    absent: ["itzik"],
    summary: "זהו מסמך הדגמה. כאן תופיע פסקת פתיחה קצרה: הנושאים המרכזיים שעלו בישיבה וההחלטות העיקריות.",
    sections: [
      { role: "noam", points: [{ t: "עדכון כללי לדוגמה על לוח הזמנים של החודש הקרוב." }, { t: "סעיף רגיש לדוגמה — מופיע רק בגרסה להנהלה.", s: true }] },
      { role: "yuval", points: [{ t: "סעיף לדוגמה: תכנון פעילות שכבתית." }] },
      { role: "roi", points: [{ t: "סעיף לדוגמה מהשכבה הצעירה." }] },
      { role: "danit", points: [{ t: "סעיף לדוגמה מהאקדמיה." }] },
      { role: "hani", points: [{ t: "סעיף לדוגמה ממרכז הלמידה." }] },
    ],
    decisions: [{ t: "החלטה לדוגמה: לקבוע מועד לישיבת המשך." }],
    tasks: [{ t: "משימה לדוגמה", who: "יובל", due: "יום ראשון" }, { t: "משימה רגישה לדוגמה", who: "נועם", due: "השבוע", s: true }],
    followup: [{ t: "משימה מהפורום הקודם לדוגמה", who: "פז", status: "done" }],
    next: "יום חמישי הבא, 09:00",
  };
  const participants = doc.present;
  const ap = {};
  let deadline = now + 1.7 * 3600e3;
  ap.roi = { ok: true, ver: 1, at: now - 600e3, comment: "" };
  ap.hani = { ok: false, ver: 1, at: now - 300e3, comment: "הערה לדוגמה: לתקן את שם הפעילות בסעיף שלי." };
  if(stage !== "team"){
    deadline = now - 60e3;
    ap.danit = { ok: true, ver: 1, at: now - 900e3, comment: "" };
  }
  if(stage === "noam" || stage === "done") ap.yuval = { ok: true, ver: 1, at: now - 120e3, comment: "" };
  if(stage === "done") ap.noam = { ok: true, ver: 1, at: now - 60e3, comment: "" };
  return { proto: { ver: 1, createdAt: now - 1800e3, deadline, participants, doc, ...(stage === "done" ? { sentAt: now - 30e3 } : {}) }, approvals: ap };
}
