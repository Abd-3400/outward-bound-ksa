import { z } from "zod";
import { ASSUMPTIONS, type Assumptions } from "./economics";
import { MAX_CROPS } from "./crops";
import { ELEMENT_TYPES, KINDS, LIMITS, ROAD_SIDES, TIERS } from "./plan";

// ---- What the browser sends ----

export const farmSchema = z
  .object({
    name: z.string().trim().max(60),
    widthM: z.number().min(LIMITS.minSide).max(LIMITS.maxSide),
    lengthM: z.number().min(LIMITS.minSide).max(LIMITS.maxSide),
    crops: z.array(z.string().trim().min(2).max(40)).min(1).max(MAX_CROPS),
    budget: z.number().min(LIMITS.minBudget).max(LIMITS.maxBudget),
    roadSide: z.enum(ROAD_SIDES),
    notes: z.string().trim().max(400),
  })
  .refine((f) => Math.max(f.widthM / f.lengthM, f.lengthM / f.widthM) <= LIMITS.maxAspect);

export type Farm = z.infer<typeof farmSchema>;

export const assumptionsSchema = z.object(
  Object.fromEntries(ASSUMPTIONS.map((a) => [a.key, z.number().min(0).max(a.max)])),
) as unknown as z.ZodType<Assumptions>;

export const planRequest = z.object({
  farm: farmSchema,
  terrain: z.array(z.string().max(24)).max(24),
  assumptions: assumptionsSchema,
});

export const analyzeRequest = z.object({
  crops: farmSchema.shape.crops,
  cols: z.number().int().min(4).max(24),
  rows: z.number().int().min(4).max(24),
});

const facilitiesSchema = z.array(z.object({ type: z.enum(ELEMENT_TYPES), label: z.string().max(120) })).min(1).max(80);

export const imageRequest = z.object({
  crops: farmSchema.shape.crops,
  moves: z.number().int().min(0).max(100),
  facilities: facilitiesSchema,
  width: z.number().int(),
  height: z.number().int(),
});

export const SEASONS = ["any", "spring", "summer", "autumn", "winter"] as const;
export type Season = (typeof SEASONS)[number];
export const SEASON_LABEL: Record<Season, string> = { any: "لم أحدد بعد", spring: "الربيع", summer: "الصيف", autumn: "الخريف", winter: "الشتاء" };
export const MAX_PLACE = 300;

export const contentRequest = z.object({
  farm: farmSchema,
  season: z.enum(SEASONS),
  place: z.string().trim().max(MAX_PLACE),
  /** What the analysis saw in the photo, already shown to the owner. */
  observations: z.array(z.string().max(400)).max(8),
  facilities: facilitiesSchema,
  ticket: z.number().min(0).max(1e5),
});

const month = z.number().int().min(1).max(12);
export const seasonsRequest = z.object({
  crops: farmSchema.shape.crops,
  /** Harvest months per crop, published or entered by the owner. */
  calendar: z.record(z.string().max(40), z.array(month).max(12)),
  place: z.string().trim().max(MAX_PLACE),
  facilities: facilitiesSchema,
});

// ---- What the model must return (Structured Outputs, strict) ----

/** The grid size is part of the schema, so the reply always has every cell. */
export const aiAnalysis = (cols: number, rows: number) =>
  z.object({
    suitable: z.boolean(),
    issue: z.string(),
    observations: z.array(z.string()),
    roadSide: z.enum(ROAD_SIDES),
    rows: z.array(z.object({ y: z.number().int(), cells: z.array(z.enum(KINDS)).length(cols) })).length(rows),
  });

export const aiPlan = z.object({
  options: z.array(
    z.object({
      tier: z.enum(TIERS),
      summary: z.string(),
      relocations: z.array(
        z.object({
          label: z.string(),
          x: z.number().int(),
          y: z.number().int(),
          w: z.number().int(),
          h: z.number().int(),
          toX: z.number().int(),
          toY: z.number().int(),
          reason: z.string(),
        }),
      ),
      elements: z.array(
        z.object({
          type: z.enum(ELEMENT_TYPES),
          label: z.string(),
          x: z.number().int(),
          y: z.number().int(),
          w: z.number().int(),
          h: z.number().int(),
          builtAreaM2: z.number(),
          reason: z.string(),
        }),
      ),
    }),
  ),
});
export type AiPlan = z.infer<typeof aiPlan>;

export const aiContent = z.object({
  // First, so the texts below are written for these visitors.
  audience: z.array(z.object({ name: z.string(), who: z.string(), need: z.string(), appeal: z.string(), basis: z.string() })).min(2).max(3),
  description: z.string(),
  post: z.string(),
  hashtags: z.array(z.string()),
  booking: z.object({
    headline: z.string(),
    subtitle: z.string(),
    highlights: z.array(z.string()),
    visitNotes: z.array(z.string()),
  }),
});
export type Content = z.infer<typeof aiContent>;

export const aiSeasonPlans = z.object({
  plans: z.array(z.object({ season: z.enum(["spring", "summer", "autumn", "winter"]), customer: z.string().min(1), attract: z.string().min(1), experience: z.string().min(1) })).length(4),
});
export type SeasonPlan = z.infer<typeof aiSeasonPlans>["plans"][number];
