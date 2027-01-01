import "server-only";

/**
 * Who reads the photo and writes every text: OpenAI, unless AI_PROVIDER says
 * "gemini". The "after" picture always comes from Gemini, whatever this is.
 */
export const PROVIDER: Provider = process.env.AI_PROVIDER === "gemini" ? "gemini" : "openai";
export type Provider = "openai" | "gemini";
