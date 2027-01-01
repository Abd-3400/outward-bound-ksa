import "server-only";
import { BlobPreconditionFailedError, get, put } from "@vercel/blob";

export const PER_VISITOR = 2;
export const PER_DAY = 20;

/** One small file holds the whole count. No pictures, names or addresses. */
export interface Usage {
  day: string;
  site: number;
  /** Random visitor id: pictures made so far, and the last day used. */
  visitors: Record<string, [count: number, last: string]>;
}

export type Refusal = "visitor_limit" | "day_limit";

export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date());

export function take(u: Usage | null, id: string, day: string): { usage: Usage; left: number } | Refusal {
  const site = u?.day === day ? u.site : 0;
  const mine = u?.visitors[id]?.[0] ?? 0;
  if (mine >= PER_VISITOR) return "visitor_limit";
  if (site >= PER_DAY) return "day_limit";
  return { usage: { day, site: site + 1, visitors: { ...u?.visitors, [id]: [mine + 1, day] } }, left: PER_VISITOR - mine - 1 };
}

export function giveBack(u: Usage, id: string, day: string): Usage {
  const [count, last] = u.visitors[id] ?? [0, day];
  return { day: u.day, site: u.day === day ? Math.max(0, u.site - 1) : u.site, visitors: { ...u.visitors, [id]: [Math.max(0, count - 1), last] } };
}

const FILE = "limits/images.json";
let local: Usage | null = null;

async function read(): Promise<{ usage: Usage | null; etag?: string }> {
  // Off Vercel there is no store, and one process is enough to count in memory.
  if (!process.env.VERCEL) return { usage: local };
  const file = await get(FILE, { access: "private", useCache: false });
  if (!file || file.statusCode !== 200) return { usage: null };
  return { usage: JSON.parse(await new Response(file.stream).text()), etag: file.blob.etag };
}

async function write(usage: Usage, etag?: string) {
  if (!process.env.VERCEL) return void (local = usage);
  await put(FILE, JSON.stringify(usage), { access: "private", contentType: "application/json", cacheControlMaxAge: 60, ...(etag ? { ifMatch: etag, allowOverwrite: true } : { allowOverwrite: false }) });
}

/** Read, change, and write only if nobody else wrote in between. */
async function change<T>(step: (u: Usage | null) => { usage: Usage; result: T } | { stop: T }): Promise<T> {
  for (let i = 0; ; i++) {
    const { usage, etag } = await read();
    const next = step(usage);
    if ("stop" in next) return next.stop;
    try {
      await write(next.usage, etag);
      return next.result;
    } catch (err) {
      // Two people at once: count again from the new numbers.
      if (i >= 4 || (etag && !(err instanceof BlobPreconditionFailedError))) throw err;
      await new Promise((r) => setTimeout(r, 100 + Math.random() * 300));
    }
  }
}

/** Count a picture before paying for it. Returns how many this visitor has left. */
export const reserve = (id: string) =>
  change<number | Refusal>((u) => {
    const r = take(u, id, today());
    return typeof r === "string" ? { stop: r } : { usage: r.usage, result: r.left };
  });

/** Undo a count for a picture that was never made. */
export const release = (id: string) => change<void>((u) => (u ? { usage: giveBack(u, id, today()), result: undefined } : { stop: undefined }));
