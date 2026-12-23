import { authedFetch } from '@/lib/api-client';
import { getApiBaseUrl } from '@/lib/api-base';

import type { StoredChatMessage } from './chat-types';

export type ChatMessageInput = {
  approvalId?: string;
  message: string;
  conversationId?: string;
  history?: StoredChatMessage[];
};

type ChatHistoryResponse = {
  conversationId?: string;
  messages: StoredChatMessage[];
};

export async function fetchChatHistory(
  conversationId?: string,
): Promise<ChatHistoryResponse> {
  const cid = conversationId?.trim();
  const params = new URLSearchParams();
  if (cid) {
    params.set('conversationId', cid);
  }
  const url = `${getApiBaseUrl()}/chat/history${params.toString() ? `?${params.toString()}` : ''}`;
  const res = await authedFetch(url, { method: 'GET' });
  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(
      `History request failed (${res.status}). ${rawText ? rawText.slice(0, 200) : ''}`,
    );
  }

  let data: unknown;
  try {
    data = JSON.parse(rawText) as unknown;
  } catch {
    throw new Error('History response was not valid JSON.');
  }

  if (typeof data !== 'object' || data === null) {
    throw new Error('History response was not an object.');
  }

  const messagesRaw = (data as { messages?: unknown }).messages;
  const out: StoredChatMessage[] = [];
  if (Array.isArray(messagesRaw)) {
    for (const item of messagesRaw) {
      if (typeof item !== 'object' || item === null) {
        continue;
      }
      const role = (item as { role?: unknown }).role;
      const content = (item as { content?: unknown }).content;
      if (
        (role === 'user' || role === 'assistant') &&
        typeof content === 'string'
      ) {
        out.push({ role, content });
      }
    }
  }

  const conversationIdRaw = (data as { conversationId?: unknown })
    .conversationId;
  const conversationIdFromResponse =
    typeof conversationIdRaw === 'string' && conversationIdRaw.trim()
      ? conversationIdRaw
      : undefined;

  return { conversationId: conversationIdFromResponse, messages: out };
}
