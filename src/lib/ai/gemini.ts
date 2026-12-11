import type { ZodType } from "zod";
import { AIError, type AIProvider, type ChatMessage } from "./provider";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export class GeminiProvider implements AIProvider {
  readonly name = "gemini";
  private key = process.env.GEMINI_API_KEY;
  private model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

    /** 2.5 Flash "thinks" before answering and thinking tokens count against maxOutputTokens, which truncates JSON. Turn it off for Flash. */
  private thinking(): { thinkingConfig?: { thinkingBudget: number } } {
    return /flash/i.test(this.model) && /2\.5/.test(this.model) ? { thinkingConfig: { thinkingBudget: 0 } } : {};
  }

  private async call(body: unknown, attempt = 0): Promise<string> {
    if (!this.key) throw new AIError("The AI tutor isn't set up yet. Ask the platform admin to add the AI key.", 503);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 30000);
    try {
      const res = await fetch(`${BASE}/${this.model}:generateContent`, {
        method: "POST", signal: ctl.signal,
        headers: { "content-type": "application/json", "x-goog-api-key": this.key },
        body: JSON.stringify(body),
      });
      if ((res.status === 429 || res.status >= 500) && attempt < 1) {
        await new Promise((r) => setTimeout(r, 900));
        return this.call(body, attempt + 1);
      }
      if (res.status === 429) throw new AIError("The AI is busy right now. Try again in a minute.", 429, 60);
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        console.error(`[gemini] HTTP ${res.status} for model ${this.model}: ${detail.slice(0, 500)}`);
        throw new AIError("The AI couldn't answer this time. Please try again.", 502);
      }
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
      if (!text) throw new AIError("The AI returned an empty answer. Please try again.", 502);
      return text;
    } catch (e) {
      if (e instanceof AIError) throw e;
      if ((e as Error).name === "AbortError") throw new AIError("The AI took too long to answer. Please try again.", 504);
      throw new AIError("Couldn't reach the AI service.", 502);
    } finally { clearTimeout(timer); }
  }

  async generateJSON<T>(o: { system: string; user: string; schema?: ZodType<T>; temperature?: number; maxTokens?: number }): Promise<T> {
    const text = await this.call({
      systemInstruction: { parts: [{ text: o.system }] },
      contents: [{ role: "user", parts: [{ text: o.user }] }],
      generationConfig: { temperature: o.temperature ?? 0.3, maxOutputTokens: o.maxTokens ?? 4096, responseMimeType: "application/json", ...this.thinking() },    });
    let parsed: unknown;
    try { parsed = JSON.parse(text.replace(/^```(?:json)?|```$/g, "").trim()); } catch { throw new AIError("The AI returned something unreadable. Please try again.", 502); }
    if (o.schema) { const r = o.schema.safeParse(parsed); if (!r.success) throw new AIError("The AI's answer didn't match the expected format.", 502); return r.data; }
    return parsed as T;
  }

  async generateText(o: { system: string; messages: ChatMessage[]; temperature?: number; maxTokens?: number }): Promise<string> {
    return this.call({
      systemInstruction: { parts: [{ text: o.system }] },
      contents: o.messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.text }] })),
      generationConfig: { temperature: o.temperature ?? 0.5, maxOutputTokens: o.maxTokens ?? 700, ...this.thinking() },    });
  }
}
