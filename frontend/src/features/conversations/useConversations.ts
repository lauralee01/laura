'use client';

import { useCallback, useRef, useState } from 'react';
import { fetchConversations, type ConversationSummary } from './conversations';

export function useConversations() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const latestRequest = useRef(0);

  const refreshConversations = useCallback(async () => {
    const request = ++latestRequest.current;
    const list = await fetchConversations();
    if (request !== latestRequest.current) return;
    setConversations(list);
    return list;
  }, []);

  const reloadSidebar = useCallback(async () => {
    try {
      return await refreshConversations();
    } catch (error) {
      console.warn('[chat-sidebar] Failed to refresh conversations:', error);
    }
  }, [refreshConversations]);

  const removeConversation = useCallback((id: string) => {
    // A response started before the delete could put the row back.
    latestRequest.current += 1;
    setConversations((list) => list.filter((item) => item.id !== id));
  }, []);

  return {
    conversations,
    refreshConversations,
    reloadSidebar,
    removeConversation,
  };
}
