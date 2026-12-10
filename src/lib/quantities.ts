import type { Item } from "./types";

/** Default quantity for an item, from its rule and the course size. */
export function defaultQty(item: Pick<Item, "rule_type" | "rule_value">, participants: number, teams: number): number {
  const v = Number(item.rule_value) || 0;
  switch (item.rule_type) {
    case "per_participant":
      return Math.ceil(participants * (v || 1));
    case "per_team":
      return Math.ceil(teams * (v || 1));
    case "per_x_participants":
      return v > 0 ? Math.ceil(participants / v) : 0;
    case "fixed":
      return Math.max(0, Math.round(v));
  }
}
