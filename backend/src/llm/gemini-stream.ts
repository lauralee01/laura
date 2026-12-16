import {
  extractGeminiText,
  type GeminiGenerateResponse,
} from './gemini-response';

export async function readGeminiStream(
  body: ReadableStream<Uint8Array>,
  onChunk: (chunk: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  let fullReply = '';
  const reader = body.getReader();
  try {
    const decoder = new TextDecoder('utf-8');

    let buffer = '';

    const processDataLine = (line: string): void => {
      const trimmed = line.trim();

      if (!trimmed.startsWith('data:')) {
        return;
      }

      const jsonStr = trimmed.slice(5).trim();

      if (!jsonStr || jsonStr === '[DONE]') {
        return;
      }

      try {
        const json = JSON.parse(jsonStr) as GeminiGenerateResponse;
        const text = extractGeminiText(json);

        if (!text) {
          return;
        }

        fullReply += text;
        onChunk(text);
      } catch (error: unknown) {
        if (process.env.NODE_ENV !== 'production') {
          console.warn('[gemini-stream] Failed to parse SSE data', {
            error,
            chunk: jsonStr.slice(0, 300),
          });
        }
      }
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
      }
    }

    /*
     * Flush any bytes still held by TextDecoder.
     */
    buffer += decoder.decode();

    if (buffer.trim()) {
      processDataLine(buffer);
    }

    return fullReply;
  } catch (error) {
    if (
      signal?.aborted ||
      (error instanceof Error && error.name === 'AbortError')
    )
      return fullReply;
    throw error;
  } finally {
    reader.releaseLock();
  }
}
