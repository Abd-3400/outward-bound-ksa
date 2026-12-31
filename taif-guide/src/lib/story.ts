import { normalizeAr } from "./format";
import type { Story, StoryFact } from "./types";

/** النص كما يُنطق: نفس الحقائق مع كتابة الرموز المختصرة كاملة. */
export const spokenText = (s: Story) =>
  s.facts.map((f) => f.text).join(" ")
    .replace(/(\d)هـ/g, "$1 هجرية").replace(/(\d)م(?=[\s)،.]|$)/g, "$1 ميلادية").replace(/ﷺ/g, "صلى الله عليه وسلم");

const STOP = new Set(["ما", "هل", "في", "من", "عن", "على", "الى", "هو", "هي", "هذا", "هذه", "كان", "كانت", "تم", "كم", "متى", "اين", "لماذا", "كيف", "قصر", "مسجد", "سوق", "شبرا", "عكاظ", "الطائف", "المكان", "ال", "الذي", "التي", "عبدالله", "بن", "عباس", "التاريخي"]);
const strip = (w: string) => w.replace(/^(وال|بال|فال|لل|ال)/, "");

/**
 * مطابقة بالكلمات عند غياب الذكاء الاصطناعي: تعيد حقائق موثقة حرفيًا أو قائمة فارغة.
 * متحفظة عمدًا: «غير موثق» أفضل من جواب لا يخص السؤال.
 */
export function matchFacts(story: Story, question: string): StoryFact[] {
  const q = normalizeAr(question), words = q.split(" ").filter((w) => w.length > 2 && !STOP.has(w)).map(strip);
  const has = (topic: string) => {
    const t = normalizeAr(topic);
    return t.includes(" ") ? q.includes(t) : words.some((w) => w === strip(t));
  };
  const scored = story.facts
    .map((f) => ({ f, s: f.topics.reduce((n, t) => n + (has(t) ? (t.includes(" ") ? 3 : 1) : 0), 0) }))
    .filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  if (!scored.length) return [];
  return scored.filter((x) => x.s === scored[0].s).slice(0, 2).map((x) => x.f);
}
