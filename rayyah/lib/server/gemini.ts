import "server-only";
import { z } from "zod";
import { AiFailure, type JsonRequest } from "./ai";

export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-helium";
const BASE = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";

/**
 * Gemini builds a state machine from the schema and rejects large ones. Its docs
 * advise dropping bounds and checking them in code, which `generateJson` does.
 */
export function geminiSchema(schema: z.ZodType): unknown {
  const drop = new Set(["$schema", "minimum", "maximum", "minItems", "maxItems"]);
  const clean = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(clean);
    if (!v || typeof v !== "object") return v;
    return Object.fromEntries(Object.entries(v).filter(([k]) => !drop.has(k)).map(([k, x]) => [k, clean(x)]));
  };
  return clean(z.toJSONSchema(schema));
}

/** Ask Gemini through the Interactions API and return the raw JSON text. */
export async function askGemini(req: JsonRequest): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiFailure("missing_key");
  const res = await fetch(`${BASE}/v1beta/interactions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key, "Api-Revision": "2026-05-20" },
    signal: AbortSignal.timeout(req.timeoutMs),
    body: JSON.stringify({
      model: GEMINI_MODEL,
      system_instruction: req.instructions,
      input: [
        { type: "text", text: req.text },
        ...(req.images ?? []).map((b) => ({ type: "image", data: b.toString("base64"), mime_type: "image/jpeg" })),
      ],
      generation_config: { thinking_level: req.effort },
      response_format: { type: "text", mime_type: "application/json", schema: geminiSchema(req.schema) },
      store: false,
    }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw geminiFailure(res.status, body);
  if (body?.status !== "completed") {
    console.error("Gemini did not finish", { status: body?.status });
    throw new AiFailure("bad_output");
  }
  type Step = { type: string; content?: { type: string; text?: string }[] };
  return ((body.steps ?? []) as Step[])
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content ?? [])
    .map((c) => (c.type === "text" ? c.text ?? "" : ""))
    .join("");
}

function geminiFailure(status: number, body: { error?: { code?: unknown; status?: unknown; message?: unknown } } | null): AiFailure {
  const message = String(body?.error?.message ?? "");
  // Log the reason, never the key or the farm's data.
  console.error("Gemini error", { status, code: body?.error?.status ?? body?.error?.code, message: message.slice(0, 300) });
  const all = JSON.stringify(body?.error ?? "");
  if (status === 401 || /API[_ ]KEY[_ ]INVALID|API key not valid|API key expired|reported as leaked/i.test(all)) return new AiFailure("bad_key");
  if (/must be verified|VERIFICATION_REQUIRED/i.test(all)) return new AiFailure("verify");
  if (status === 402) return new AiFailure("quota");
  if (status === 403) return new AiFailure("no_access");
  if (status === 404) return new AiFailure("no_model");
  if (status === 429) return new AiFailure("free_limit");
  if (status === 503) return new AiFailure("busy");
  if (status === 504) return new AiFailure("timeout");
  return new AiFailure("upstream");
}
