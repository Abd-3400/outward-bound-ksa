import { z } from "zod";
import { ASSUMPTIONS, type Assumptions } from "./economics";
import { ELEMENT_TYPES, LIMITS, ROAD_SIDES, TIERS } from "./plan";

// ---- What the browser sends ----

export const farmSchema = z
  .object({
    name: z.string().trim().max(60),
    widthM: z.number().min(LIMITS.minSide).max(LIMITS.maxSide),
    lengthM: z.number().min(LIMITS.minSide).max(LIMITS.maxSide),
    crop: z.string().trim().min(2).max(80),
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
  mask: z.array(z.string().max(16)).max(24),
  assumptions: assumptionsSchema,
});

const facilitiesSchema = z.array(z.object({ type: z.enum(ELEMENT_TYPES), label: z.string().max(120) })).min(1).max(80);

export const imageRequest = z.object({
  crop: z.string().trim().min(2).max(80),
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

export const aiPlan = z.object({
  options: z.array(
    z.object({
      tier: z.enum(TIERS),
      summary: z.string(),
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
