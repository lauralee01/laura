'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createConversation,
  deleteConversation as deleteConversationApi,
  fetchChatHistory,
  renameConversation as renameConversationApi,
  type ConversationSummary,
} from '@/lib/chat-api';
import type { StoredChatMessage } from '@/lib/chat-types';

type Options = {
  accountReady: boolean;
  conversationIdRef: React.MutableRefObject<string | undefined>;
  loading: boolean;
  streaming: boolean;
  setConversationId: (value: string | undefined) => void;
  setMessages: React.Dispatch<React.SetStateAction<StoredChatMessage[]>>;
  conversations: ConversationSummary[];
  removeConversation: (id: string) => void;
  reloadSidebar: () => Promise<ConversationSummary[] | undefined>;
  setError: (value: string | null) => void;
  setInitializing: (value: boolean) => void;
  abortActiveStream: () => void;
  pinToBottom: () => void;
};

/**
 * Sidebar actions: open / new / rename / delete + drawer open state.
 * Conversation list state stays in the parent composer.
 */
export function useChatThreads({
  accountReady,
  conversationIdRef,
  loading,
  streaming,
  setConversationId,
  setMessages,
  conversations,
  removeConversation,
  reloadSidebar,
  setError,
  setInitializing,
  abortActiveStream,
  pinToBottom,
}: Options) {
  const [creatingConversation, setCreatingConversation] = useState(false);
  const [deletingConversation, setDeletingConversation] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const openThreadRequestIdRef = useRef(0);

  useEffect(() => {
    function handleEscapeKey(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        setSidebarOpen(false);
      }
    }

    window.addEventListener('keydown', handleEscapeKey);
    return () => {
      window.removeEventListener('keydown', handleEscapeKey);
    };
  }, []);

  const openThread = useCallback(
    async (id: string) => {
      if (!accountReady || loading || streaming) {
        return;
      }

      const requestId = ++openThreadRequestIdRef.current;

      setInitializing(true);
      setError(null);
      pinToBottom();

      try {
        const history = await fetchChatHistory(id);

        if (requestId !== openThreadRequestIdRef.current) {
          return;
        }

        setMessages(history.messages);
        setConversationId(history.conversationId ?? id);
      } catch (threadError: unknown) {
        if (requestId !== openThreadRequestIdRef.current) {
          return;
        }

        console.error(
          '[chat-thread] Failed to load conversation:',
          threadError,
        );

        setError('Could not load this chat.');
      } finally {
        if (requestId === openThreadRequestIdRef.current) {
          setInitializing(false);
        }
      }
    },
    [
      loading,
      pinToBottom,
      accountReady,
      setConversationId,
      setError,
      setInitializing,
      setMessages,
      streaming,
    ],
  );

  const handleNewChat = useCallback(async () => {
    if (!accountReady || loading || streaming || creatingConversation) {
      return;
    }

    abortActiveStream();
    setCreatingConversation(true);
    setError(null);
    setSidebarOpen(false);
    pinToBottom();

    try {
      const newConversationId = await createConversation();

      /*
       * Invalidate any still-running thread request so it cannot
       * overwrite this newly created conversation.
       */
      openThreadRequestIdRef.current += 1;

      setConversationId(newConversationId);
      setMessages([]);

      void reloadSidebar();
    } catch (createError: unknown) {
      setError(
        createError instanceof Error
          ? createError.message
          : 'Could not start a new chat.',
      );
    } finally {
      setCreatingConversation(false);
    }
  }, [
    abortActiveStream,
    creatingConversation,
    loading,
    pinToBottom,
    reloadSidebar,
    accountReady,
    setConversationId,
    setError,
    setMessages,
    streaming,
  ]);

  const selectConversation = useCallback(
    (id: string) => {
      if (loading || streaming) {
        return;
      }
      setSidebarOpen(false);
      void openThread(id);
    },
    [loading, openThread, streaming],
  );

  const renameConversation = useCallback(
    async (id: string, title: string) => {
      if (!accountReady) {
        return;
      }

      const normalizedTitle = title.trim();

      if (!normalizedTitle) {
        setError('The conversation title cannot be empty.');
        return;
      }

      setError(null);

      try {
        await renameConversationApi(id, normalizedTitle);
        void reloadSidebar();
      } catch (renameError: unknown) {
        setError(
          renameError instanceof Error
            ? renameError.message
            : 'Could not rename chat.',
        );
      }
    },
    [reloadSidebar, accountReady, setError],
  );

  const deleteConversation = useCallback(
    async (id: string) => {
      if (!accountReady || loading || streaming) {
        return;
      }

      setError(null);
      setDeletingConversation(true);
      try {
        await deleteConversationApi(id);
        removeConversation(id);
        const refreshed = reloadSidebar();
        if (conversationIdRef.current !== id) return;

        // Never restore a deleted transcript if loading the next chat fails.
        openThreadRequestIdRef.current += 1;
        setConversationId(undefined);
        setMessages([]);
        const list = (await refreshed) ?? conversations;
        if (
          conversationIdRef.current !== undefined &&
          conversationIdRef.current !== id
        )
          return;
        const next = list.find((item) => item.id !== id);
        if (next) await openThread(next.id);
      } catch (deleteError: unknown) {
        setError(
          deleteError instanceof Error
            ? deleteError.message
            : 'Could not delete chat.',
        );
      } finally {
        setDeletingConversation(false);
      }
    },
    [
      conversations,
      conversationIdRef,
      removeConversation,
      reloadSidebar,
      loading,
      openThread,
      accountReady,
      setConversationId,
      setError,
      setMessages,
      streaming,
    ],
  );

  return {
    creatingConversation,
    deletingConversation,
    sidebarOpen,
    setSidebarOpen,
    handleNewChat,
    selectConversation,
    renameConversation,
    deleteConversation,
  };
}
