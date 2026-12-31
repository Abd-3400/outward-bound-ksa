import "server-only";
import OpenAI from "openai";

const MODEL = process.env.OPENAI_MODEL?.trim() || "gpt-6-luna";
const EFFORT = process.env.OPENAI_REASONING_EFFORT ?? "low";
let client: OpenAI | null = null;

/** يعيد مخرجات مطابقة للمخطط، أو null عند غياب المفتاح أو أي خطأ — فيعمل البديل بالقواعد. */
export async function askJson<T>(o: { name: string; schema: Record<string, unknown>; system: string; user: string; image?: string; timeoutMs?: number }): Promise<T | null> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  client ??= new OpenAI({ apiKey, maxRetries: 0 });
  try {
    const res = await client.responses.create({
      model: MODEL, store: false, max_output_tokens: 3000,
      ...(EFFORT ? { reasoning: { effort: EFFORT as "low" } } : {}),
      input: [
        { role: "system", content: o.system },
        { role: "user", content: [{ type: "input_text", text: o.user }, ...(o.image ? [{ type: "input_image" as const, image_url: o.image, detail: "auto" as const }] : [])] },
      ],
      text: { format: { type: "json_schema", name: o.name, schema: o.schema, strict: true } },
    }, { timeout: o.timeoutMs ?? 20000 });
    return res.output_text ? (JSON.parse(res.output_text) as T) : null;
  } catch (e) {
    console.error(`[openai:${o.name}]`, e instanceof Error ? e.message : "unknown error");
    return null;
  }
}
