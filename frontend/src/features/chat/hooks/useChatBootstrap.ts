'use client';

import { useEffect, useState } from 'react';
import { fetchChatHistory } from '../lib/chat-api';
import { redirectToLogin } from '@/lib/api-client';
import { fetchMe } from '@/features/auth/auth-api';
import type { StoredChatMessage } from '../lib/chat-types';
import { syncBrowserTimeZone } from '@/features/settings/user-prefs';

type Options = {
  refreshConversations: () => Promise<unknown>;
  setMessages: (value: StoredChatMessage[]) => void;
  setConversationId: (value: string | undefined) => void;
  setError: (value: string | null) => void;
};

/**
 * Checks the signed-in user, then loads conversations and history.
 * Signed-out visitors are sent to `/login`.
 */
export function useChatBootstrap({
  refreshConversations,
  setMessages,
  setConversationId,
  setError,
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
            refreshConversations(),
            fetchChatHistory(),
          ]);

        if (cancelled) {
          return;
        }

        setSessionReady(true);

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
    };
  }, [refreshConversations, setMessages, setConversationId, setError]);

  return {
    accountReady,
    initializing,
    setInitializing,
  };
}
