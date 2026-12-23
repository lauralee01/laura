import { authedFetch } from '@/lib/api-client';
import { getApiBaseUrl } from '@/lib/api-base';

export type ConversationSummary = {
  id: string;
  updatedAt: string;
  preview: string;
};

export async function fetchConversations(): Promise<ConversationSummary[]> {
  const url = `${getApiBaseUrl()}/chat/conversations`;
  const res = await authedFetch(url, { method: 'GET' });
  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(
      `Conversations request failed (${res.status}). ${rawText ? rawText.slice(0, 200) : ''}`,
    );
  }

  let data: unknown;
  try {
    data = JSON.parse(rawText) as unknown;
  } catch {
    throw new Error('Conversations response was not valid JSON.');
  }

  if (typeof data !== 'object' || data === null) {
    throw new Error('Conversations response was not an object.');
  }

  const list = (data as { conversations?: unknown }).conversations;
  const out: ConversationSummary[] = [];
  if (!Array.isArray(list)) {
    return [];
  }

  for (const item of list) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const id = (item as { id?: unknown }).id;
    const updatedAt = (item as { updatedAt?: unknown }).updatedAt;
    const preview = (item as { preview?: unknown }).preview;
    if (
      typeof id === 'string' &&
      typeof updatedAt === 'string' &&
      typeof preview === 'string'
    ) {
      out.push({ id, updatedAt, preview });
    }
  }

  return out;
}

export async function createConversation(): Promise<string> {
  const url = `${getApiBaseUrl()}/chat/conversations`;
  const res = await authedFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });

  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(
      `Create conversation failed (${res.status}). ${rawText ? rawText.slice(0, 200) : ''}`,
    );
  }

  let data: unknown;
  try {
    data = JSON.parse(rawText) as unknown;
  } catch {
    throw new Error('Create conversation response was not valid JSON.');
  }

  if (typeof data !== 'object' || data === null) {
    throw new Error('Create conversation response was not an object.');
  }

  const cid = (data as { conversationId?: unknown }).conversationId;
  if (typeof cid !== 'string' || !cid.trim()) {
    throw new Error('Missing conversationId in response.');
  }

  return cid.trim();
}

export async function renameConversation(
  conversationId: string,
  title: string,
): Promise<void> {
  const cid = conversationId.trim();
  if (!cid) {
    throw new Error('conversationId is required');
  }

  const url = `${getApiBaseUrl()}/chat/conversations/${encodeURIComponent(cid)}`;
  const res = await authedFetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });

  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(
      `Rename failed (${res.status}). ${rawText ? rawText.slice(0, 200) : ''}`,
    );
  }
}

export async function deleteConversation(
  conversationId: string,
): Promise<void> {
  const cid = conversationId.trim();
  if (!cid) {
    throw new Error('conversationId is required');
  }

  const url = `${getApiBaseUrl()}/chat/conversations/${encodeURIComponent(cid)}`;
  const res = await authedFetch(url, { method: 'DELETE' });
  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(
      `Delete failed (${res.status}). ${rawText ? rawText.slice(0, 200) : ''}`,
    );
  }
}
