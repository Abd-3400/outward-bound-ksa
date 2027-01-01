import "server-only";
import { z } from "zod";
import { AiFailure, type JsonRequest } from "./ai";

/**
 * All free. Google often answers 503 when a model is in high demand, and free
 * limits are counted per model, so the next one can usually still answer.
 */
const MODELS = process.env.GEMINI_MODEL?.split(",").map((m) => m.trim()).filter(Boolean) ?? [];
if (!MODELS.length) MODELS.push("gemini-helium", "gemini-3.8-flash", "gemini-3.5-flash-lite");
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

const timedOut = (err: unknown) => (err instanceof AiFailure && err.code === "timeout") || (err instanceof DOMException && err.name === "TimeoutError");

/**
 * Try each model once, then go round again after a short wait. A model that
 * hangs may use only half of the time left, so the next one still gets a turn.
 */
export async function askGemini(req: JsonRequest): Promise<string> {
  const deadline = Date.now() + req.timeoutMs;
  let last: unknown;
  const hung = new Set<string>();
  for (const pause of [0, 3000]) {
    if (pause) await new Promise((r) => setTimeout(r, pause));
    for (const [i, model] of MODELS.entries()) {
      if (hung.has(model)) continue;
      const left = deadline - Date.now();
      const timeoutMs = i < MODELS.length - 1 ? Math.floor(left / 2) : left;
      if (left < 10_000) throw last ?? new AiFailure("timeout");
      try {
        const text = await askModel(model, { ...req, timeoutMs });
        if (model !== MODELS[0]) console.warn(`Gemini: ${model} answered instead of ${MODELS[0]}`);
        return text;
      } catch (err) {
        if (timedOut(err)) {
          hung.add(model);
          console.warn(`Gemini: ${model} gave no answer in ${Math.round(timeoutMs / 1000)}s`);
        } else if (!(err instanceof AiFailure && (err.code === "busy" || err.code === "free_limit"))) throw err;
        last = err;
      }
    }
  }
  throw last;
}

/** One request through the Interactions API. Returns the raw JSON text. */
async function askModel(model: string, req: JsonRequest): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiFailure("missing_key");
  const res = await fetch(`${BASE}/v1beta/interactions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key, "Api-Revision": "2026-05-20" },
    signal: AbortSignal.timeout(req.timeoutMs),
    body: JSON.stringify({
      model,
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
  const body = await res.json().catch((err) => {
    if (timedOut(err)) throw err;
    return null;
  });
  if (!res.ok) throw geminiFailure(model, res.status, body);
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

function geminiFailure(model: string, status: number, body: { error?: { code?: unknown; status?: unknown; message?: unknown } } | null): AiFailure {
  const message = String(body?.error?.message ?? "");
  // Log the reason, never the key or the farm's data.
  console.error("Gemini error", { model, status, code: body?.error?.status ?? body?.error?.code, message: message.slice(0, 300) });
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
