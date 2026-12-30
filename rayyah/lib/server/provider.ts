import "server-only";

/** Who answers the AI requests. Gemini has a free tier; OpenAI also edits photos. */
export const PROVIDER = process.env.AI_PROVIDER === "openai" ? "openai" : "gemini";

/** Google's image models have no free tier, so only OpenAI makes the "after" photo. */
export const MAKES_PHOTOS = PROVIDER === "openai";
