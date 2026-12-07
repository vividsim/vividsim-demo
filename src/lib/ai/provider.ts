/**
 * Model provider behind ONE interface. To add another provider (OpenAI, Anthropic, a local model...):
 * 1. create src/lib/ai/<name>.ts exporting a class that implements AIProvider,
 * 2. add a case for it in getProvider() below and set AI_PROVIDER=<name>.
 * Nothing else in the app changes: routes only call getProvider().
 */
import type { ZodType } from "zod";

export interface ChatMessage { role: "user" | "assistant"; text: string }

export interface AIProvider {
  readonly name: string;
  generateJSON<T>(opts: { system: string; user: string; schema?: ZodType<T>; temperature?: number; maxTokens?: number }): Promise<T>;
  generateText(opts: { system: string; messages: ChatMessage[]; temperature?: number; maxTokens?: number }): Promise<string>;
}

/** Error whose message is safe to show to the learner. */
export class AIError extends Error {
  constructor(message: string, public status = 502, public retryAfter?: number) { super(message); }
}

export async function getProvider(): Promise<AIProvider> {
  const which = (process.env.AI_PROVIDER ?? "gemini").toLowerCase();
  if (which === "mock") return new (await import("./mock")).MockProvider();
  if (which === "gemini") return new (await import("./gemini")).GeminiProvider();
  throw new AIError(`Unknown AI_PROVIDER "${which}".`, 503);
}
