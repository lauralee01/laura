import type { GenerateInput } from './llm.types';

export class GeminiApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly detail: string,
    public readonly model: string,
  ) {
    super(`Gemini API failed for ${model} with status ${status}`);
  }
}

export function createGeminiRequest(input: GenerateInput) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error('No LLM API key found');
  const model = input.model?.trim() || process.env.GEMINI_MODEL?.trim();
  if (!model) throw new Error('GEMINI_MODEL is missing (set backend/.env)');
  const key = encodeURIComponent(apiKey);
  const maxOutputTokens = input.maxOutputTokens ?? 2000;
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: input.systemPrompt }] },
    contents: [
      ...(input.history ?? []).map((turn) => ({
        role: turn.role === 'user' ? 'user' : 'model',
        parts: [{ text: turn.content }],
      })),
      { role: 'user', parts: [{ text: input.userMessage }] },
    ],
    generationConfig: {
      temperature: input.temperature ?? 0.4,
      maxOutputTokens,
      responseMimeType: input.responseMimeType || undefined,
      thinkingConfig:
        input.thinkingBudget === undefined
          ? undefined
          : { thinkingBudget: input.thinkingBudget },
    },
  });
  async function send(target: string, stream: boolean, signal?: AbortSignal) {
    const method = stream
      ? 'streamGenerateContent?alt=sse&'
      : 'generateContent?';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(target)}:${method}key=${key}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new GeminiApiError(response.status, detail, target);
    }
    return response;
  }
  return { model, maxOutputTokens, send };
}
