import "server-only";
import { timingSafeEqual } from "node:crypto";
import { caller } from "@/lib/server";
import type { Profile, Role } from "@/lib/types";

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** The scheduler (pg_cron) authenticates with CRON_SECRET. */
export function isCron(req: Request) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  return !!secret && !!got && safeEqual(got, secret);
}

export async function staff(req: Request, roles: Role[] = ["admin", "coordinator"]): Promise<Profile | null> {
  const me = await caller(req);
  return me && roles.includes(me.profile.role) ? me.profile : null;
}
