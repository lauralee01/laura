import { AsyncLocalStorage } from 'node:async_hooks';

// One verified chat turn per async call chain, including nested tool and model calls.
// Work outside chat (e.g. settings and direct API calls) has no cancellation signal.
export const chatTurn = new AsyncLocalStorage<{
  conversationId: string;
  approvalId?: string;
  signal?: AbortSignal;
}>();

export function turnSignal(): AbortSignal | undefined {
  return chatTurn.getStore()?.signal;
}
