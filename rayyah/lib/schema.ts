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

export const contentRequest = z.object({
  farm: farmSchema,
  facilities: facilitiesSchema,
  ticket: z.number().min(0).max(1e5),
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
