// ===================================================================
//  store.js — הנתונים של הפורום באזור המוגן של פורטל בוגרת.
//  portal/bogeret/secure/fprot/<נתיב>, Realtime Database. מי שמורשה נקבע בכללי Firebase בצד השרת.
//  הפונקציות כאן בנויות כמו של Firestore, כדי ש-app.js לא ישתנה.
//    meetings/<id>                 → כותרת ותאריך
//    meetings/<id>/<אוסף>/<מסמך>   → נשמר ב-mdata/<id>/... (כדי שרשימת הישיבות תישאר קלה)
// ===================================================================
import { getDatabase, ref, get, set, update, remove, onValue }
  from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";

export const ROOT = "portal/bogeret/secure/fprot";
export const mapPath = p => p.replace(/^meetings\/([^/]+)\//, "mdata/$1/");

export function getStore(app){ return getDatabase(app); }
const R = (db, parts) => ref(db, `${ROOT}/${mapPath(parts.join("/"))}`);
export const doc = (db, ...parts) => ({ r: R(db, parts), one: true });
export const collection = (db, ...parts) => ({ r: R(db, parts) });
export const orderBy = (field, dir) => ({ field, dir });
export const query = (c, o) => ({ ...c, o });

const clean = v => JSON.parse(JSON.stringify(v));   // בלי undefined
const oneSnap = (id, v) => ({ id, exists: () => v != null, data: () => v });
function manySnap(v, o){
  let docs = Object.entries(v || {}).map(([id, x]) => oneSnap(id, x));
  if(o) docs.sort((a, b) => String((a.data() || {})[o.field] || "").localeCompare(String((b.data() || {})[o.field] || "")) * (o.dir === "desc" ? -1 : 1));
  return { docs, forEach: f => docs.forEach(f) };
}
const wrap = (x, s) => x.one ? oneSnap(s.key, s.val()) : manySnap(s.val(), x.o);

export const getDoc = async x => wrap(x, await get(x.r));
export const getDocs = getDoc;
export const setDoc = (x, data, opt) => (opt && opt.merge ? update : set)(x.r, clean(data));
// מצב החיבור לשרת, בזמן אמת
export const watchConn = (db, f) => onValue(ref(db, ".info/connected"), s => f(s.val() === true));
export const deleteDoc = x => remove(x.r);
export const onSnapshot = (x, ok, bad) => onValue(x.r, s => ok(wrap(x, s)), bad || (() => {}));
