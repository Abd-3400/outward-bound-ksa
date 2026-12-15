/** Questions shared by the public forms and the staff screens. */
export const INSTRUCTOR_ITEMS = [
  { key: "clarity", label: "وضوح الشرح" },
  { key: "safety", label: "الحرص على السلامة" },
  { key: "rapport", label: "التعامل مع المشاركين" },
  { key: "group_mgmt", label: "إدارة المجموعة" },
  { key: "motivation", label: "التحفيز" },
] as const;
export type InstructorItem = (typeof INSTRUCTOR_ITEMS)[number]["key"];

export const SELF_ITEMS = [
  { key: "teamwork", label: "العمل مع الفريق" },
  { key: "leadership", label: "القيادة واتخاذ المبادرة" },
  { key: "confidence", label: "الثقة بالنفس" },
  { key: "communication", label: "التواصل مع الآخرين" },
  { key: "responsibility", label: "تحمّل المسؤولية" },
] as const;
export type SelfItem = (typeof SELF_ITEMS)[number]["key"];

export const ACTIVITY_ITEMS = [
  { key: "benefit", label: "استفدت منه" },
  { key: "enjoyment", label: "استمتعت به" },
] as const;
