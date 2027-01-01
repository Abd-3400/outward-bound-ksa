/**
 * The visitor guide: rural experiences reported by the press, and a small search that
 * reads plain Arabic. It runs on the page, so it has no quota and cannot make
 * up a fact: whatever the sources do not say is shown as unknown.
 */
import { MONTHS, monthsText } from "./seasons";

export const NEEDS = ["wheelchair", "stroller", "seating", "kids", "picking", "rose", "animals", "stay", "heritage"] as const;
export type Need = (typeof NEEDS)[number];

export const NEED_LABEL: Record<Need, string> = {
  wheelchair: "كرسي متحرك",
  stroller: "عربة طفل",
  seating: "جلسات",
  kids: "مناسب للأطفال",
  picking: "قطف الثمار",
  rose: "ورد طائفي",
  animals: "طيور وحيوانات",
  stay: "مبيت ريفي",
  heritage: "تراث",
};

/** What to ask the farm when the sources are silent about a need. */
export const ASK: Partial<Record<Need, string>> = {
  wheelchair: "هل الممرات مستوية وخالية من الدرج؟ وهل يوجد موقف قريب ودورة مياه مهيأة؟",
  stroller: "هل تمر العربة بين المزروعات؟ وهل الأرض مرصوفة أو ترابية؟",
  seating: "هل الجلسات مظللة وخاصة بالعائلات؟ وهل تحتاج إلى حجز؟",
  kids: "هل يوجد مكان آمن للأطفال بعيد عن أحواض المياه؟",
  picking: "ما الثمار الجاهزة للقطف هذا الأسبوع؟",
};

export const CROP_ART = ["rose", "strawberry", "fruit"] as const;

/** A rural experience, never a hotel, cafe or city sight on its own. */
export interface Experience {
  id: string;
  title: string;
  /** The farm or area that offers it. */
  place: string;
  /** The crop icon, shown until the farm sends its own photo. */
  art: (typeof CROP_ART)[number];
  /** Only a real photo of this very place, used with its owner's permission. Never a generated one. */
  photo?: { src: string; alt: string; credit: string };
  about: string;
  /** Only what a source says. A missing need is unknown, never "no". */
  facts: Partial<Record<Need, string>>;
  /** Harvest months, when a source ties the experience to them. */
  months: number[];
  unknown: string[];
  sources: { label: string; url: string }[];
}

const NATIONAL = { label: "The National (2021)", url: "https://www.thenationalnews.com/lifestyle/travel/saudi-arabia-s-city-of-roses-inside-the-bin-salman-farm-in-taif-in-pictures-1.1184494" };
const STRAWBERRY = { label: "Arab News (يوليو 2024)", url: "https://www.arabnews.pk/node/2553206" };
const OKAZ_JUNE = { label: "عكاظ (يونيو 2025)", url: "https://www.okaz.com.sa/english/na/2202594" };
const OKAZ_JULY = { label: "عكاظ (يوليو 2025)", url: "https://www.okaz.com.sa/news/local/2205151" };

export const EXPERIENCES: Experience[] = [
  {
    id: "rose-distilling",
    title: "مشاهدة الورد وتقطيره",
    place: "مزرعة بن سلمان، طريق الهدا",
    art: "rose",
    about: "تتجول بين الورد، وتشاهد العائلة وهي تستخرج ماء الورد ودهنه بالطريقة التقليدية.",
    facts: { seating: "في المزرعة نحو 30 جلسة", rose: "ترى الورد وتقطيره" },
    months: [3, 4],
    unknown: ["سعر الدخول", "أوقات العمل", "دورات المياه"],
    sources: [NATIONAL, { label: "Gulf News (2021)", url: "https://gulfnews.com/photos/news/in-pictures-taif-saudi-arabias-city-of-roses-1.1615981784516" }],
  },
  {
    id: "strawberry-picking",
    title: "قطف الفراولة",
    place: "مزرعة الفراولة، الهدا",
    art: "strawberry",
    about: "تقطف الفراولة بيدك. موسمها من أبريل إلى يونيو، والمزرعة تستقبل الزوار طوال العام. كان الدخول 35 ر.س في يوليو 2024.",
    facts: { seating: "فيها أماكن جلوس وكوخ", kids: "ذكر زائر أن أطفاله استمتعوا بالقطف", picking: "تقطف الفراولة بنفسك" },
    months: [4, 5, 6],
    unknown: ["السعر الحالي", "أوقات العمل", "دورات المياه"],
    sources: [STRAWBERRY],
  },
  {
    id: "feeding-birds",
    title: "إطعام الطيور والبط",
    place: "مزرعة الفراولة، الهدا",
    art: "strawberry",
    about: "حديقة طيور صغيرة وبحيرة للبط والسلاحف داخل المزرعة، مع نماذج أشجار ومعلومات عنها.",
    facts: { seating: "فيها أماكن جلوس وكوخ", kids: "وصفها زائر بأنها نشاط يناسب العائلة", animals: "تطعم البط والإوز والببغاوات" },
    months: [],
    unknown: ["السعر الحالي", "أوقات العمل", "دورات المياه"],
    sources: [STRAWBERRY],
  },
  {
    id: "fruit-picking",
    title: "قطف فواكه الموسم",
    place: "مزارع في الشفا والهدا، ولم يسمّ المصدر مزرعة",
    art: "fruit",
    about: "قطف الفواكه من أنشطة السياحة الريفية في الطائف، ومن محاصيلها التين والعنب والرمان.",
    facts: { picking: "قطف الفواكه من أنشطة مزارع الطائف" },
    months: [6, 7, 8],
    unknown: ["المزرعة التي تستقبلك", "الأسعار", "الثمار الجاهزة الآن"],
    sources: [OKAZ_JULY],
  },
  {
    id: "farm-stay",
    title: "المبيت في نزل ريفي",
    place: "مزارع الشفا، ولم يسمّ المصدر نزلاً",
    art: "fruit",
    about: "أنشأ أصحاب مزارع ورد وفواكه نزلاً داخل مزارعهم للإقامة بين المزروعات.",
    facts: { stay: "نزل داخل مزارع ورد وفواكه" },
    months: [],
    unknown: ["النزل المتاحة", "الأسعار", "تجهيز الغرف"],
    sources: [OKAZ_JUNE],
  },
  {
    id: "taasheer",
    title: "حصاد الورد مع التعشير",
    place: "مزارع ورد في الطائف، ولم يسمّ المصدر مزرعة",
    art: "rose",
    about: "أهازيج وأداء تراثي يرافق قطف الورد. تُستخدم فيه بنادق تقليدية وبارود، فتوقّع أصواتاً عالية.",
    facts: { rose: "تشاهد قطف الورد في موسمه", heritage: "التعشير أداء تراثي مرتبط بزراعة الورد" },
    months: [3, 4],
    unknown: ["المزرعة والموعد", "هل يحضره الزوار دون دعوة"],
    sources: [{ label: "Arab News عن واس (أبريل 2026)", url: "https://www.arabnews.pk/node/2638974" }],
  },
];

/** Drop vowel marks and unify letters that people type in different ways. */
export const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// Stems, already normalized. A word matches when it holds the stem after an
// optional prefix such as و / ب / ال / لل.
const WORDS: Record<Need, string[]> = {
  wheelchair: ["كرسي متحرك", "كراسي متحركه", "متحرك", "اعاقه", "معاق", "مقعد", "wheelchair"],
  stroller: ["عربه", "عربيه", "عربانه", "رضيع", "stroller"],
  seating: ["جلس", "نجلس", "قعده", "مظلل", "استراح", "عائل", "عايل", "اهلي", "seating", "family"],
  kids: ["طفل", "اطفال", "عيال", "اولاد", "بزران", "رضيع", "kids"],
  picking: ["قطف", "نقطف", "اقطف", "فراول", "فواكه", "فاكهه", "ثمار", "رمان", "عنب", "picking", "strawberr"],
  rose: ["ورد", "ورود", "تقطير", "عطر", "rose"],
  animals: ["طيور", "طير", "بط ", "البط ", "حيوان", "ببغاء", "animals", "birds"],
  stay: ["مبيت", "نبيت", "ابيت", "نزل ", "كوخ", "اكواخ", "اقامه ريفيه", "ننام"],
  heritage: ["تراث", "تعشير", "اهازيج", "شعبي", "تقاليد"],
};
const NEGATION = new Set(["بدون", "بلا", "دون", "غير", "لا", "ما", "مو", "مب", "ليس", "ابي غير"]);
const PREFIX = "(?:و|ف)?(?:ب|ل|ك)?(?:ال|ل)?";
const SEASON_MONTHS: Record<string, number[]> = { ربيع: [3, 4, 5], صيف: [6, 7, 8], خريف: [9, 10, 11], شتاء: [12, 1, 2], شتا: [12, 1, 2] };

/** Things this guide does not list: it covers rural experiences only. */
const ELSEWHERE = ["فندق", "فنادق", "مطعم", "مطاعم", "مقهي", "مقاهي", "كافي", "كوفي", "مول", "سينما", "ملاهي", "سوق", "اسواق", "متحف", "hotel", "restaurant", "cafe", "mall"];

export interface Query {
  needs: Need[];
  months: number[];
  /** The request names something outside rural experiences. */
  elsewhere: boolean;
}

export function understand(text: string): Query {
  const t = ` ${normalize(text)} `;
  const has = (stem: string) => {
    for (const m of t.matchAll(new RegExp(` ${PREFIX}${stem}`, "g"))) {
      const before = t.slice(0, m.index).trim().split(" ").at(-1) ?? "";
      if (!NEGATION.has(before)) return true;
    }
    return false;
  };
  const needs = NEEDS.filter((n) => WORDS[n].some(has));
  const months = new Set<number>();
  MONTHS.forEach((m, i) => has(`${normalize(m)} `) && months.add(i + 1));
  for (const [name, list] of Object.entries(SEASON_MONTHS)) if (has(`${name} `)) list.forEach((m) => months.add(m));
  return { needs, months: [...months].sort((a, b) => a - b), elsewhere: ELSEWHERE.some(has) };
}

export interface Match {
  item: Experience;
  /** Facts that answer the request. */
  reasons: string[];
  /** Requested needs that no source mentions. */
  missing: Need[];
}

export const SHOWN = 3;

/** The best supported experiences first. Ties keep the order above. */
export function search({ needs, months }: Pick<Query, "needs" | "months">): Match[] {
  const all = EXPERIENCES.map((item) => {
    const reasons = needs.filter((n) => item.facts[n]).map((n) => item.facts[n]!);
    const inSeason = item.months.filter((m) => months.includes(m));
    if (inSeason.length) reasons.push(`موسمها التقريبي يشمل ${monthsText(inSeason)}`);
    return { item, reasons, missing: needs.filter((n) => !item.facts[n]) };
  }).sort((a, b) => b.reasons.length - a.reasons.length);
  // Once something fits, leave out what does not.
  const fits = all.filter((m) => m.reasons.length);
  return (fits.length ? fits : all).slice(0, SHOWN);
}
