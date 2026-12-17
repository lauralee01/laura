import { turnSignal } from '../common/chat-turn';
import { Injectable } from '@nestjs/common';
import { createGeminiRequest, GeminiApiError } from './gemini-client';
import { parseGeminiReply } from './gemini-response';
import { getFriendlyGeminiError, withGeminiRetry } from './gemini-retry';
import { readGeminiStream } from './gemini-stream';
import { type GenerateInput, LlmToolError } from './llm.types';

export {
  type GenerateInput,
  type LlmChatTurn,
  LlmToolError,
} from './llm.types';

@Injectable()
export class LlmService {
  async generate(input: GenerateInput): Promise<string> {
    const signal = turnSignal();
    signal?.throwIfAborted();
    const request = createGeminiRequest(input);
    try {
      const { response, model } = await withGeminiRetry(
        request.model,
        process.env.GEMINI_FALLBACK_MODEL?.trim(),
        (target) => request.send(target, false, signal),
        signal,
      );
      const json: unknown = await response.json();
      return parseGeminiReply(json, model, request.maxOutputTokens);
    } catch (error) {
      if (!(error instanceof GeminiApiError)) throw error;
      console.error(error.message, error.detail);
      const message = getFriendlyGeminiError(error.status);
      if (input.errorMode === 'throw')
        throw new LlmToolError(message, error.status);
      return message;
    }
  }

  async generateStream(
    input: GenerateInput,
    onChunk: (chunk: string) => void,
    signal: AbortSignal | undefined = turnSignal(),
  ): Promise<string> {
    const request = createGeminiRequest(input);
    if (signal?.aborted) return '';
    let response: Response;
    try {
      response = await request.send(request.model, true, signal);
    } catch (error) {
      if (signal?.aborted) return '';
      throw error;
    }
    if (!response.body) throw new Error('No response body from Gemini stream');
    return readGeminiStream(response.body, onChunk, signal);
  }
}
