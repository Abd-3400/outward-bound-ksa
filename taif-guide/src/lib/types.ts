export type Interest = "heritage" | "nature" | "roses" | "family" | "shopping" | "museum" | "adventure" | "photo";
export type Companion = "solo" | "couple" | "family" | "friends";
export type Transport = "car" | "taxi" | "walk";

export interface StoryFact { id: string; text: string; topics: string[]; sourceId: string }
export interface StorySource { id: string; title: string; publisher: string; url: string; accessed: string; note?: string }
export interface Story { facts: StoryFact[]; sources: StorySource[] }

export interface Place {
  id: string; name: string; area: string; category: string;
  interests: Interest[]; art: string; description: string;
  coords: { lat: number; lng: number };
  /** رابط مصدر الإحداثيات، أو null إن كانت تقديرية. */
  coordsSource: string | null;
  /** "HH:MM". إذا كان الإغلاق ≤ الفتح فالمكان يغلق بعد منتصف الليل؛ 00:00–00:00 = على مدار اليوم. */
  hours: { open: string; close: string };
  costPerPerson: number; visitMinutes: number;
  goodFor: Companion[]; keywords: string[]; note: string | null;
  verified: { coords: boolean; hours: boolean; cost: boolean };
  cameraLandmark: boolean; visualHints: string | null;
  /** null = لا يوجد نص موثق بعد. */
  story: Story | null;
}

export interface Prefs {
  budget: number; durationMin: number; stops: number; start: string;
  companion: Companion; people: number; transport: Transport;
  interests: Interest[]; note: string;
}

export interface Stop {
  placeId: string;
  travelMin: number; travelKm: number; travelCost: number;
  waitMin: number;
  /** دقائق من منتصف ليل يوم الرحلة */
  start: number; end: number;
  entryCost: number;
}
export type IssueKind = "budget" | "time" | "closed" | "walk";
export interface Issue { kind: IssueKind; message: string; placeId?: string }
export interface Schedule {
  stops: Stop[]; startMin: number; endMin: number;
  totalMin: number; entryCost: number; travelCost: number; totalCost: number;
  issues: Issue[];
}
export interface Suggestion { label: string; patch: Partial<Prefs> }
export interface Trip {
  prefs: Prefs; stopIds: string[]; closedIds: string[];
  reasons: Record<string, string>;
  /** من أين جاء اختيار المحطات */
  source: "ai" | "rules" | "manual";
  shortfall: { message: string; suggestions: Suggestion[] } | null;
  aiNote?: string;
  /** ما طلبه الزائر في نصه ولا تغطيه بياناتنا */
  unmet?: string[];
}
