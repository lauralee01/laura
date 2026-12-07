'use client';

import { useEffect, useState } from 'react';
import {
  fetchChatHistory,
  fetchConversations,
  type ConversationSummary,
} from '@/lib/chat-api';
import { redirectToLogin } from '@/lib/api-client';
import { fetchMe } from '@/lib/auth-api';
import type { StoredChatMessage } from '@/lib/chat-types';
import { syncBrowserTimeZone } from '@/lib/user-prefs';

type Options = {
  setConversations: (value: ConversationSummary[]) => void;
  setMessages: (value: StoredChatMessage[]) => void;
  setConversationId: (value: string | undefined) => void;
  setError: (value: string | null) => void;
  onUnmountAbort?: () => void;
};

/**
 * Checks the signed-in user, then loads conversations and history.
 * Signed-out visitors are sent to `/login`.
 * 
 * @param setConversations - A function to set the conversations.
 * @param setMessages - A function to set the messages.
 * @param setConversationId - A function to set the conversation ID.
 * @param setError - A function to set the error.
 * @param onUnmountAbort - A function to abort the chat on unmount.
 */

/**
 * Checks the signed-in user, then loads conversations and history.
 * Signed-out visitors are sent to `/login`.
 */
export function useChatBootstrap({
  setConversations,
  setMessages,
  setConversationId,
  setError,
  onUnmountAbort,
}: Options) {
  const [accountReady, setSessionReady] = useState(false);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function initializeChat(): Promise<void> {
      setMessages([]);
      setInitializing(true);
      setError(null);
      setSessionReady(false);

      try {
        const user = await fetchMe();

        if (cancelled) {
          return;
        }

        if (!user) {
          redirectToLogin();
          return;
        }

        const [, conversationsResult, historyResult] =
          await Promise.allSettled([
            syncBrowserTimeZone(),
            fetchConversations(),
            fetchChatHistory(),
          ]);

        if (cancelled) {
          return;
        }

        setSessionReady(true);

        if (conversationsResult.status === 'fulfilled') {
          setConversations(conversationsResult.value);
        }

        if (historyResult.status === 'fulfilled') {
          setMessages(historyResult.value.messages);
          setConversationId(historyResult.value.conversationId);
        }

        if (
          conversationsResult.status === 'rejected' ||
          historyResult.status === 'rejected'
        ) {
          setError('Some chat data could not be loaded.');
        }
      } catch (initializationError: unknown) {
        if (cancelled) {
          return;
        }

        console.error(
          '[chat-initialization] Failed:',
          initializationError,
        );

        setMessages([]);
        setError('Could not load data. Is the API running?');
      } finally {
        if (!cancelled) {
          setInitializing(false);
        }
      }
    }

    void initializeChat();

    return () => {
      cancelled = true;
      onUnmountAbort?.();
    };
    // Mount-only bootstrap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    accountReady,
    initializing,
    setInitializing,
  };
}
