import type { ZodType } from "zod";
import type { AIProvider, ChatMessage } from "./provider";

/** MOCK provider for local testing without a key (AI_PROVIDER=mock). It returns canned output and teaches nothing. */
export class MockProvider implements AIProvider {
  readonly name = "mock";
  static queue: unknown[] = [];
  async generateJSON<T>(o: { schema?: ZodType<T> }): Promise<T> {
    const next = MockProvider.queue.shift();
    if (next !== undefined) return o.schema ? o.schema.parse(next) : (next as T);
    throw new Error("Mock provider has no canned JSON queued.");
  }
  async generateText(o: { messages: ChatMessage[] }): Promise<string> {
    return `[mock tutor] You said: "${o.messages[o.messages.length - 1]?.text.slice(0, 80)}". Set AI_PROVIDER=gemini and add a key for real answers.`;
  }
}
