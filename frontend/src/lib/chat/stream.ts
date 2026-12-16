import { authedFetch } from '../api-client';
import { getApiBaseUrl } from '../api-base';

import type { ChatMessageInput } from './messages';
import { readChatStream, type ChatStreamResult } from './stream-parser';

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
  });

  if (!res.ok) {
    const rawText = await res.text().catch(() => '');
    throw new Error(
      `Chat stream request failed (${res.status}). ${rawText ? rawText.slice(0, 200) : ''}`,
    );
  }

  if (!res.body) {
    throw new Error('Chat response stream missing body.');
  }

  return readChatStream(res.body, onChunk, signal, onStatus);
}
