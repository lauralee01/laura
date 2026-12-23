import { authedFetch } from '@/lib/api-client';
import { getApiBaseUrl } from '@/lib/api-base';

import type { ChatMessageInput } from './messages';
import {
  ChatStreamInterrupted,
  readChatStream,
  type ChatStreamResult,
} from './stream-parser';

export async function sendChatMessageStream(
  input: ChatMessageInput,
  onChunk: (chunk: string) => void,
  signal?: AbortSignal,
  onStatus?: (label: string) => void,
): Promise<ChatStreamResult> {
  const url = `${getApiBaseUrl()}/chat/stream`;
  const res = await authedFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      approvalId: input.approvalId,
      conversationId: input.conversationId,
      message: input.message,
      history: input.history,
    }),
  }).catch((error: unknown) => {
    if (signal?.aborted) throw error;
    // A lost response cannot tell us whether the request reached the server.
    throw new ChatStreamInterrupted();
  });

  if (!res.ok) {
    const rawText = await res.text().catch(() => '');
    throw new Error(
      `Chat stream request failed (${res.status}). ${rawText ? rawText.slice(0, 200) : ''}`,
    );
  }

  if (!res.body) {
    throw new ChatStreamInterrupted();
  }

  return readChatStream(res.body, onChunk, signal, onStatus);
}
