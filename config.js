// ===================================================================
//  הגדרות — ימולא בשלב ההקמה מול Firebase
// ===================================================================

// מתוך Firebase Console → Project settings → Your apps → Web app → SDK setup
export const firebaseConfig = {
  apiKey: "AIzaSyALAEjfGCBnue77mwYZZvEKm5YIQfggV3g",
  authDomain: "forum-moviel-mevoot-yam.firebaseapp.com",
  projectId: "forum-moviel-mevoot-yam",
  storageBucket: "forum-moviel-mevoot-yam.firebasestorage.app",
  messagingSenderId: "665224257814",
  appId: "1:665224257814:web:cfe93b4e4bd4cd68edb037",
};

// חברי הפורום — הסדר כאן הוא סדר הדוברים הקבוע במסמך.
// אין כאן כתובות מייל בכוונה: הריפו ציבורי. רשימת ההרשאות נמצאת
// רק בכללי Firestore בצד השרת.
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
