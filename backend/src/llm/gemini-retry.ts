import { setTimeout as delay } from 'node:timers/promises';
import { GeminiApiError } from './gemini-client';

const retryableStatuses = new Set([429, 500, 502, 503, 504]);

export function getFriendlyGeminiError(status: number): string {
  if (status === 429) {
    return 'Laura is receiving too many requests right now. Please wait a moment and try again.';
  }

  if (retryableStatuses.has(status)) {
    return 'Laura is having trouble reaching the AI model right now. Please try again in a moment.';
  }

  return 'Laura could not complete the request right now. Please try again or rephrase your message.';
}

// Only non-streaming calls can safely replay a request.
export async function withGeminiRetry(
  primary: string,
  fallback: string | undefined,
  send: (model: string) => Promise<Response>,
  signal?: AbortSignal,
) {
  let model = primary;
  let retried = false;
  while (true) {
    signal?.throwIfAborted();
    try {
      return { model, response: await send(model) };
    } catch (error) {
      if (
        !(error instanceof GeminiApiError) ||
        !retryableStatuses.has(error.status)
      )
        throw error;
      if (!retried) {
        retried = true;
        if (signal) await delay(300, undefined, { signal });
        else await new Promise<void>((resolve) => setTimeout(resolve, 300));
        continue;
      }
      if (!fallback || model === fallback) throw error;
      console.warn(
        `Gemini primary model failed (${error.status}) on ${primary}. Trying fallback model ${fallback}.`,
      );
      model = fallback;
      retried = false;
    }
  }
}
