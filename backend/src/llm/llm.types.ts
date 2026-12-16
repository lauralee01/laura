/** One turn in the visible chat (matches frontend naming: assistant = model in Gemini). */
export type LlmChatTurn = {
  role: 'user' | 'assistant';
  content: string;
};

export type GenerateInput = {
  systemPrompt: string;
  userMessage: string;
  history?: LlmChatTurn[];
  temperature?: number;
  maxOutputTokens?: number;
  /**
   * Gemini 2.5+ thinking token budget. Tool/synthesis calls should pass `0`
   * so thinking does not eat the visible answer budget (common cutoff cause).
   */
  thinkingBudget?: number;
  /** Instruct model to output JSON directly via constrained decoding. */
  responseMimeType?: 'application/json' | 'text/plain';
  /** Override the default GEMINI_MODEL for fast/light tier execution. */
  model?: string;
  /**
   * `friendly` (default): chat UX gets soft English on 429/5xx.
   * `throw`: tool/extractor callers get a real error so they don't parse
   * soft strings as JSON and invent "couldn't tell which event" replies.
   */
  errorMode?: 'friendly' | 'throw';
};

export class LlmToolError extends Error {
  readonly code = 'LLM_TOOL_ERROR';

  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'LlmToolError';
  }
}
