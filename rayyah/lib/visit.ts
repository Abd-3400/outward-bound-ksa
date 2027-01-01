/**
 * The visitor guide: places reported by the press, and a small search that
 * reads plain Arabic. It runs on the page, so it has no quota and cannot make
 * up a fact: whatever the sources do not say is shown as unknown.
 */
export const NEEDS = ["wheelchair", "stroller", "seating", "kids", "picking", "rose", "drinks"] as const;
export type Need = (typeof NEEDS)[number];

export const NEED_LABEL: Record<Need, string> = {
  wheelchair: "كرسي متحرك",
  stroller: "عربة طفل",
  seating: "جلسات",
  kids: "مناسب للأطفال",
  picking: "قطف الثمار",
  rose: "ورد طائفي",
  drinks: "مقهى أو مشروبات",
};

/** What to ask the farm when the sources are silent about a need. */
export const ASK: Partial<Record<Need, string>> = {
  wheelchair: "هل الممرات مستوية وخالية من الدرج؟ وهل يوجد موقف قريب ودورة مياه مهيأة؟",
  stroller: "هل تمر العربة بين المزروعات؟ وهل الأرض مرصوفة أو ترابية؟",
  seating: "هل الجلسات مظللة وخاصة بالعائلات؟ وهل تحتاج إلى حجز؟",
  kids: "هل يوجد مكان آمن للأطفال بعيد عن أحواض المياه؟",
  picking: "ما الثمار الجاهزة للقطف هذا الأسبوع؟",
};

export interface Place {
  id: string;
  name: string;
  area: string;
  image: string;
  imageAlt: string;
  about: string;
  /** Only what a source says. A missing need is unknown, never "no". */
  facts: Partial<Record<Need, string>>;
  /** Harvest months a source gives for this place. */
  months: number[];
  unknown: string[];
  sources: { label: string; url: string }[];
}

export const PLACES: Place[] = [
  {
    id: "bin-salman",
    name: "مزرعة بن سلمان للورد",
    area: "طريق الهدا",
    image: "/img/rose.webp",
    imageAlt: "رسم تخيلي لجلسة مظللة أمام مدرجات ورد وجبال",
    about: "مزرعة عائلية تفتح أبوابها للزوار، وتعرض تقطير ماء الورد ودهنه.",
    facts: { seating: "فيها نحو 30 جلسة", rose: "يشاهد الزائر الورد وتقطيره", drinks: "فيها مقهى ومتجر" },
    months: [3, 4],
    unknown: ["سعر الدخول", "أوقات العمل", "دورات المياه"],
    sources: [
      { label: "The National (2021)", url: "https://www.thenationalnews.com/lifestyle/travel/saudi-arabia-s-city-of-roses-inside-the-bin-salman-farm-in-taif-in-pictures-1.1184494" },
      { label: "Gulf News (2021)", url: "https://gulfnews.com/photos/news/in-pictures-taif-saudi-arabias-city-of-roses-1.1615981784516" },
    ],
  },
  {
    id: "strawberry",
    name: "مزرعة الفراولة",
    area: "الهدا",
    image: "/img/berry.webp",
    imageAlt: "رسم تخيلي لصفوف فراولة على مدرجات حجرية",
    about: "تستقبل الزوار طوال العام لقطف الفراولة وإطعام الطيور. كان الدخول 35 ر.س في يوليو 2024.",
    facts: {
      seating: "فيها أماكن جلوس وكوخ",
      kids: "فيها حديقة طيور وبحيرة للبط، وذكر زائر أن أطفاله استمتعوا",
      picking: "يقطف الزائر الفراولة بنفسه",
      drinks: "فيها أكشاك مثلجات ومشروبات",
    },
    months: [4, 5, 6],
    unknown: ["السعر الحالي", "أوقات العمل", "دورات المياه"],
    sources: [{ label: "Arab News (يوليو 2024)", url: "https://www.arabnews.pk/node/2553206" }],
  },
  {
    id: "shafa",
    name: "مزارع الشفا الريفية",
    area: "الشفا، وهي منطقة مزارع لا مزرعة واحدة",
    image: "/img/orchard.webp",
    imageAlt: "رسم تخيلي لبستان أشجار مثمرة بين الجبال",
    about: "مزارع ورد وفواكه تحوّل كثير منها إلى وجهات للزوار، وانتشرت فيها النزل الريفية.",
    facts: { rose: "فيها مزارع ورد ونباتات عطرية", picking: "قطف الفواكه من أنشطة مزارع الطائف", drinks: "انتشرت فيها المقاهي" },
    months: [],
    unknown: ["اسم المزرعة الأنسب لك", "الأسعار", "دورات المياه"],
    sources: [
      { label: "عكاظ (يونيو 2025)", url: "https://www.okaz.com.sa/english/na/2202594" },
      { label: "عكاظ (يوليو 2025)", url: "https://www.okaz.com.sa/news/local/2205151" },
    ],
  },
];

export const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

const MEWA = { label: "وزارة البيئة والمياه والزراعة (2024)", url: "https://www.mewa.gov.sa/ar/Documents/marketing/Harvestdatesfmostifruit.pdf" };
export const SEASONS_CALENDAR = [
  { crop: "ورد طائفي", color: "#b63f68", months: [3, 4], region: "", source: { label: "TRT World", url: "https://www.trtworld.com/article/17632304" } },
  { crop: "فراولة", color: "#c2362f", months: [4, 5, 6], region: "مزرعة الفراولة في الهدا", source: { label: "Arab News (2024)", url: "https://www.arabnews.pk/node/2553206" } },
  { crop: "عنب", color: "#6b4a86", months: [6, 7], region: "منطقة مكة المكرمة", source: MEWA },
  { crop: "تفاح", color: "#6f7f2f", months: [6, 7], region: "منطقة مكة المكرمة", source: MEWA },
  { crop: "رمان", color: "#9a3b22", months: [7, 8], region: "منطقة مكة المكرمة", source: MEWA },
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
  drinks: ["قهوه", "مقهي", "كافي", "كوفي", "مشروب", "ايس كريم", "مثلجات", "cafe", "coffee"],
};
const NEGATION = new Set(["بدون", "بلا", "دون", "غير", "لا", "ما", "مو", "مب", "ليس", "ابي غير"]);
const PREFIX = "(?:و|ف)?(?:ب|ل|ك)?(?:ال|ل)?";
const SEASON_MONTHS: Record<string, number[]> = { ربيع: [3, 4, 5], صيف: [6, 7, 8], خريف: [9, 10, 11], شتاء: [12, 1, 2], شتا: [12, 1, 2] };

export interface Query {
  needs: Need[];
  months: number[];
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
  return { needs, months: [...months].sort((a, b) => a - b) };
}

export interface Match {
  place: Place;
  /** Facts that answer the request. */
  reasons: string[];
  /** Requested needs that no source mentions. */
  missing: Need[];
}

/** All places, best supported first. Ties keep the order above. */
export function search({ needs, months }: Query): Match[] {
  return PLACES.map((place) => {
    const known = needs.filter((n) => place.facts[n]);
    const reasons = known.map((n) => place.facts[n]!);
    const inSeason = place.months.filter((m) => months.includes(m));
    if (inSeason.length) reasons.push(`موسم القطف فيها يشمل ${inSeason.map((m) => MONTHS[m - 1]).join(" و")}`);
    return { place, reasons, missing: needs.filter((n) => !place.facts[n]), score: reasons.length };
  })
    .sort((a, b) => b.score - a.score)
    .map(({ place, reasons, missing }) => ({ place, reasons, missing }));
}
