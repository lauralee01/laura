import { parseActionReceipt, type ActionReceipt } from '../action-receipt';
import { parseConfirmPrompt, type ConfirmPrompt } from '../confirm-prompt';

export type ChatStreamResult = {
  historyWarning?: string;
  conversationId?: string;
  receipt?: ActionReceipt;
  confirmPrompt?: ConfirmPrompt;
};

export class ChatStreamInterrupted extends Error {
  constructor(
    message = 'Reply interrupted. Check the conversation and any requested actions before resending.',
    readonly receipt?: ActionReceipt,
  ) {
    super(message);
  }
}

function parseStatusLabel(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const label = (value as { label?: unknown }).label;
  if (typeof label !== 'string' || !label.trim()) {
    return undefined;
  }
  return label.trim();
}

export async function readChatStream(
  body: ReadableStream<Uint8Array>,
  onChunk: (chunk: string) => void,
  signal?: AbortSignal,
  onStatus?: (label: string) => void,
): Promise<ChatStreamResult> {
  const reader = body.getReader();
  const cancel = () => {
    void reader.cancel().catch(() => undefined);
  };
  signal?.addEventListener('abort', cancel, { once: true });
  const decoder = new TextDecoder();
  let buffer = '';
  let completed = false;
  let serverError = false;
  const result: ChatStreamResult = {
    conversationId: undefined,
    receipt: undefined,
    confirmPrompt: undefined,
  };

  // Laura sends one JSON object per SSE data line.
  function consumeLine(line: string) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const jsonStr = trimmed.slice(5).trim();
    if (!jsonStr) return;
    let parsed: {
      chunk?: string;
      done?: boolean;
      interrupted?: boolean;
      started?: boolean;
      conversationId?: string;
      historyWarning?: unknown;
      error?: string;
      receipt?: unknown;
      confirmPrompt?: unknown;
      status?: unknown;
    };

    try {
      parsed = JSON.parse(jsonStr) as typeof parsed;
    } catch {
      throw new ChatStreamInterrupted(
        'Chat stream returned a malformed event.',
        result.receipt,
      );
    }

    if (parsed.error) {
      if (parsed.interrupted || result.receipt)
        throw new ChatStreamInterrupted(parsed.error, result.receipt);
      serverError = true;
      throw new Error(parsed.error);
    }

    if (parsed.started) {
      return;
    }

    const statusLabel = parseStatusLabel(parsed.status);
    if (statusLabel) {
      onStatus?.(statusLabel);
    }

    if (parsed.chunk !== undefined && typeof parsed.chunk !== 'string') {
      throw new ChatStreamInterrupted(undefined, result.receipt);
    }
    if (parsed.chunk) {
      onChunk(parsed.chunk);
    }

    const receipt = parseActionReceipt(parsed.receipt);
    if (receipt) result.receipt = receipt;
    const prompt = parseConfirmPrompt(parsed.confirmPrompt);
    if (prompt) result.confirmPrompt = prompt;
    completed = parsed.done === true;
    if (completed && typeof parsed.historyWarning === 'string') {
      result.historyWarning = parsed.historyWarning;
    }
    if (completed && typeof parsed.conversationId === 'string') {
      result.conversationId = parsed.conversationId;
    }
  }

  try {
    while (true) {
      if (signal?.aborted) {
        throw new DOMException('The operation was aborted.', 'AbortError');
      }
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (signal?.aborted)
          throw new DOMException('The operation was aborted.', 'AbortError');
        consumeLine(line);
        if (completed) {
          // A terminal event is authoritative even if the connection stays open.
          void reader.cancel().catch(() => undefined);
          return result;
        }
      }
    }
    if (signal?.aborted)
      throw new DOMException('The operation was aborted.', 'AbortError');
    consumeLine(buffer + decoder.decode());
    if (!completed) throw new ChatStreamInterrupted(undefined, result.receipt);
    return result;
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    if (
      signal?.aborted ||
      serverError ||
      error instanceof ChatStreamInterrupted
    )
      throw error;
    throw new ChatStreamInterrupted(undefined, result.receipt);
  } finally {
    signal?.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}
