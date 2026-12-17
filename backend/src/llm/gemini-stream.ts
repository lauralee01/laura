import {
  extractGeminiText,
  type GeminiGenerateResponse,
} from './gemini-response';

export class GeminiStreamInterrupted extends Error {
  constructor(
    message = 'Reply interrupted. The model did not finish its response.',
  ) {
    super(message);
  }
}

export async function readGeminiStream(
  body: ReadableStream<Uint8Array>,
  onChunk: (chunk: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  let fullReply = '';
  let completed = false;
  const reader = body.getReader();
  // Interrupt an idle reader even when no further token arrives.
  const cancel = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    const decoder = new TextDecoder('utf-8');

    let buffer = '';

    const processDataLine = (line: string): void => {
      const trimmed = line.trim();

      if (!trimmed.startsWith('data:')) {
        return;
      }

      const jsonStr = trimmed.slice(5).trim();

      if (!jsonStr) return;
      if (jsonStr === '[DONE]') {
        completed = true;
        return;
      }

      const json = JSON.parse(jsonStr) as GeminiGenerateResponse;
      const text = extractGeminiText(json);
      if (text) {
        fullReply += text;
        onChunk(text);
      }
      const reason = json.candidates?.[0]?.finishReason;
      if (reason === 'MAX_TOKENS') {
        throw new GeminiStreamInterrupted(
          'Reply reached the length limit. Ask Laura to continue.',
        );
      }
      if (reason && reason !== 'STOP') throw new GeminiStreamInterrupted();
      if (reason === 'STOP') completed = true;
    };

    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => undefined);
        return fullReply;
      }

      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (signal?.aborted) break;
        processDataLine(line);
        if (completed) break;
      }
      if (completed) {
        void reader.cancel().catch(() => undefined);
        break;
      }
    }

    /*
     * Flush any bytes still held by TextDecoder.
     */
    buffer += decoder.decode();

    if (!completed && !signal?.aborted && buffer.trim()) {
      processDataLine(buffer);
    }

    if (!signal?.aborted && (!completed || !fullReply.trim())) {
      throw new GeminiStreamInterrupted();
    }
    return fullReply;
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    if (signal?.aborted) return fullReply;
    if (error instanceof GeminiStreamInterrupted) throw error;
    throw new GeminiStreamInterrupted();
  } finally {
    signal?.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}
