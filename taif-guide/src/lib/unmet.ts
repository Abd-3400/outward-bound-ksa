/** طلبات في نص الزائر لا تغطيها بياناتنا. نخبره بها بدل تجاهلها. */
import { normalizeAr } from "./format";

/** أنواع لا توجد لها أي وجهة في places.json. إذا أضفت وجهة من نوع منها فاحذف سطره. */
const MISSING: Record<string, string[]> = {
  "مقهى": ["قهوه", "مقهي", "مقاهي", "كافيه", "كافيهات", "كوفي"],
  "مطعم": ["مطعم", "مطاعم", "غداء", "غدا", "نتغدي", "اتغدي", "نتعشي", "اتعشي", "فطور", "نفطر", "اكل", "ناكل"],
  "سكن": ["فندق", "فنادق", "شاليه", "شاليهات", "منتجع"],
  "سينما": ["سينما", "فيلم"],
  "مجمع تجاري": ["مول", "مولات"],
  "مسبح": ["مسبح", "مسابح", "سباحه", "نسبح"],
  "بحر": ["بحر", "شاطي", "كورنيش"],
};
const NEGATION = new Set(["بدون", "بلا", "دون", "لا", "ما", "مو", "غير", "مانبي", "ماابي", "ليس"]);
const bare = (w: string) => w.replace(/^(وال|بال|فال|لل|ال)/, "");

const typeOf = (word: string) => {
  const forms = [word, bare(word), word.replace(/^[وبل]/, "")];
  return Object.keys(MISSING).find((label) => forms.some((f) => MISSING[label].includes(f)));
};

/** aiTerms: عبارات اقترحها النموذج، ولا تُقبل إلا إن وردت حرفيًا في نص الزائر. */
export function findUnmet(note: string, aiTerms: string[] = []): string[] {
  const text = normalizeAr(note), words = text.split(" ");
  const found = new Set<string>();
  words.forEach((w, i) => {
    const label = typeOf(w);
    if (label && !words.slice(Math.max(0, i - 2), i).some((x) => NEGATION.has(x))) found.add(label);
  });
  for (const term of aiTerms) {
    const t = normalizeAr(term);
    if (t.length < 3 || t.length > 40 || !` ${text} `.includes(` ${t} `)) continue;
    if (!t.split(" ").some(typeOf)) found.add(term.trim());
  }
  return [...found].slice(0, 4);
}

export const unmetMessage = (items: string[]) => `طلبت: ${items.join("، ")}. لا يتوفر ذلك في بياناتنا حاليًا، فلم نضفه إلى الخطة.`;

export const sanitizeUnmet = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string" && x.trim().length > 0 && x.length <= 40).slice(0, 4) : [];
