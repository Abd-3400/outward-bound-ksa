import type { ElementType, Kind } from "./plan";

// The image prompt names these colours, so keep the two in step.
export const TYPE_COLOR: Record<ElementType, string> = {
  entrance: "#7d2445",
  parking: "#8b8b86",
  path: "#ecd28f",
  seating: "#eba6bb",
  cafe: "#c8385f",
  restroom: "#3f8587",
  garden: "#9a6fb0",
};

export const KIND_COLOR: Record<Kind, string> = { P: "#4c7a2c", B: "#e9c98a", R: "#6f6f6b", S: "#7d2445", O: "#26291d", U: "#c8385f" };
