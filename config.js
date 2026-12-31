// ===================================================================
//  הגדרות — ימולא בשלב ההקמה מול Firebase
// ===================================================================

// הפרויקט של פורטל בוגרת: אותה כניסה ואותו אזור מוגן (30.12.2026). זה מזהה ציבורי, לא סיסמה.
export const firebaseConfig = {
  apiKey: "AIzaSyDytvmAX1Sm8KEKINOreUeRutDbnxinVXA",
  authDomain: "yudbet-almog.firebaseapp.com",
  databaseURL: "https://yudbet-almog-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "yudbet-almog",
  storageBucket: "yudbet-almog.firebasestorage.app",
  messagingSenderId: "933488998542",
  appId: "1:933488998542:web:c3a36396573c808ba071df",
};

// חברי הפורום — הסדר כאן הוא סדר הדוברים הקבוע במסמך.
// אין כאן כתובות מייל בכוונה: הריפו ציבורי. רשימת ההרשאות נמצאת
// רק בכללי Firebase בצד השרת.
export const ROLES = [
  { id: "noam",   name: "נועם מדאר",     role: "מנהל הפנימייה",                     color: "#7A4A24" },
  { id: "yuval",  name: "יובל גיאת",     role: "רכז שכבה בוגרת · טיולים · מובילים",  color: "#6B2E8F" },
  { id: "roi",    name: "רועי נמר",      role: "רכז שכבה צעירה ונעורים",             color: "#C0252B" },
  { id: "danit",  name: "דנית ברכה",     role: "רכזת אקדמיה",                       color: "#15719C" },
  { id: "paz",    name: "פז רוזן",       role: "רכזת מח\u05f4ם",                     color: "#C8401C" },
  { id: "hani",   name: "חני מירו",      role: "מנהלת מרכז למידה",                   color: "#1F7A4D" },
  { id: "roni",   name: "רוני לוי",      role: "מנהלת תחום טיפול",                   color: "#A61E64" },
  { id: "yossi",  name: "יוסי לוי",      role: "מנהל לוגיסטי",                      color: "#8A6612" },
  { id: "itzik",  name: "איציק רוזנברג", role: "מנהל ימאות",                        color: "#1F4E79" },
];

// סדר הסבב של ארוחת הבוקר. רק הסדר, בלי תאריכים: ישיבה שנדחתה פשוט מזיזה את התור
export const BREAKFAST = ["yuval", "noam", "danit", "roi", "roni", "hani", "itzik", "yossi", "paz"];
