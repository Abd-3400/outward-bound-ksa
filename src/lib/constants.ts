import type { CriterionKey, ItemCategory, OrderStatus, QtyRule, Role } from "./types";

export const ROLE_LABELS: Record<Role, string> = {
  admin: "مدير",
  warehouse: "مسؤول المستودع",
  trainer: "المدرب",
  bus_supervisor: "مشرف الباص",
  coordinator: "منسق",
};

export const CRITERIA: { key: CriterionKey; label: string }[] = [
  { key: "teamwork", label: "العمل الجماعي" },
  { key: "leadership", label: "القيادة" },
  { key: "communication", label: "التواصل" },
  { key: "responsibility", label: "المسؤولية" },
  { key: "resilience", label: "المرونة والتحمل" },
];

export const CORE_VALUES = [
  { label: "التعلّم التجريبي في الطبيعة", icon: "mountain" },
  { label: "القيادة", icon: "compass" },
  { label: "المرونة والصمود", icon: "flame" },
  { label: "العمل الجماعي", icon: "users" },
  { label: "احترام البيئة", icon: "leaf" },
] as const;

export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  individual: "فردية",
  group: "جماعية",
  consumable: "مستهلكات",
};

export const RULE_LABELS: Record<QtyRule, string> = {
  per_participant: "لكل مشارك",
  per_team: "لكل فريق",
  per_x_participants: "1 لكل X مشاركين",
  fixed: "عدد ثابت",
};

export const STATUS_LABELS: Record<OrderStatus, string> = {
  issued: "صُرف",
  received: "استُلم",
  returned: "أُرجع",
  verified: "تمت المطابقة",
};

export const STATUS_STEPS: OrderStatus[] = ["issued", "received", "returned", "verified"];

export const RATING_LABELS = ["", "ضعيف", "يحتاج دعم", "جيد", "متميز", "استثنائي"];

export const LOW_RATING = 2;
