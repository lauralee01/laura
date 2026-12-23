'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { sendChatMessageStream } from '@/lib/chat-api';
import type { StoredChatMessage } from '@/lib/chat-types';
import { ChatStreamInterrupted } from '@/lib/chat/stream-parser';
import {
  appendReplyChunk,
  appendUserTurn,
  finishReply,
  markIncomplete,
} from '@/lib/chat/stream-messages';
import { shouldRefreshGoogleStatus } from './utils';

export type StreamStatus = 'idle' | 'thinking' | 'streaming';

type Options = {
  accountReady: boolean;
  conversationId: string | undefined;
  conversationIdRef: React.MutableRefObject<string | undefined>;
  messages: StoredChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<StoredChatMessage[]>>;
  setConversationId: (value: string | undefined) => void;
  setError: (value: string | null) => void;
  reloadSidebar: () => Promise<unknown>;
  pinToBottom: () => void;
};

/**
 * In-flight send/stream lifecycle: abort, optimistic user turn, token chunks.
 */
export function useChatStream({
  accountReady,
  conversationId,
  conversationIdRef,
  messages,
  setMessages,
  setConversationId,
  setError,
  reloadSidebar,
  pinToBottom,
}: Options) {
  const [input, setInput] = useState('');
  const [status, setStatus] = useState<StreamStatus>('idle');
  const [statusLabel, setStatusLabel] = useState<string | null>(null);

  const streamAbortRef = useRef<AbortController | null>(null);

  const abortActiveStream = useCallback(() => {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setStatus('idle');
    setStatusLabel(null);
  }, []);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
      streamAbortRef.current = null;
    };
  }, []);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const submittedText = rawText.trim();

      // The ref also guards against two submissions before React renders.
      if (!submittedText || streamAbortRef.current || !accountReady) return;

      const controller = new AbortController();
      streamAbortRef.current = controller;
      const { signal } = controller;
      const submitConversationId = conversationId;
      const priorHistory = messages.slice(-40);

      setError(null);
      setInput('');
      setStatus('thinking');
      setStatusLabel(null);
      pinToBottom();
      setMessages((prev) => appendUserTurn(prev, submittedText));

      let accumulatedReply = '';

      try {
        const {
          historyWarning,
          conversationId: returnedConversationId,
          receipt,
          confirmPrompt,
        } = await sendChatMessageStream(
          {
            approvalId: messages.at(-1)?.confirmPrompt?.approvalId,
            conversationId: submitConversationId,
            message: submittedText,
            history: priorHistory,
          },
          (chunk) => {
            if (signal.aborted || !chunk) return;
            if (!accumulatedReply) {
              setStatus('streaming');
              setStatusLabel(null);
            }
            accumulatedReply += chunk;
            setMessages((prev) => appendReplyChunk(prev, chunk));
          },
          signal,
          (label) => {
            if (!signal.aborted && !accumulatedReply) setStatusLabel(label);
          },
        );

        if (signal.aborted) return;
        if (historyWarning) setError(historyWarning);

        if (receipt || confirmPrompt) {
          setMessages((prev) => finishReply(prev, { receipt, confirmPrompt }));
        }

        const activeConversationId =
          returnedConversationId ?? submitConversationId;

        if (activeConversationId) {
          setConversationId(activeConversationId);
        }

        if (shouldRefreshGoogleStatus(accumulatedReply)) {
          window.dispatchEvent(new Event('google-connection-changed'));
        }

        void reloadSidebar();
      } catch (sendError: unknown) {
        if (
          signal.aborted ||
          conversationIdRef.current !== submitConversationId
        ) {
          return;
        }

        const interruption =
          sendError instanceof ChatStreamInterrupted ? sendError : null;
        if (accumulatedReply || interruption) {
          // Keep the visible turn and any completed action. Never put an uncertain
          // request back into the composer where Enter could replay it.
          setMessages((prev) =>
            markIncomplete(prev, 'interrupted', interruption?.receipt),
          );
          setError(
            interruption?.message ??
              'Reply interrupted. Copy any text you need and check chat history before retrying.',
          );
          void reloadSidebar();
          return;
        }

        setError(
          sendError instanceof Error
            ? sendError.message
            : 'Something went wrong.',
        );
        setMessages((prev) => prev.slice(0, -1));
        setInput(submittedText);
      } finally {
        // A stopped request may finish after a new one has started.
        if (streamAbortRef.current === controller) {
          streamAbortRef.current = null;
          setStatus('idle');
          setStatusLabel(null);
        }
      }
    },
    [
      conversationId,
      conversationIdRef,
      messages,
      pinToBottom,
      reloadSidebar,
      accountReady,
      setConversationId,
      setError,
      setMessages,
    ],
  );

  const stopStreaming = useCallback(() => {
    if (!streamAbortRef.current) return;
    abortActiveStream();
    setMessages((prev) => markIncomplete(prev, 'stopped'));
  }, [abortActiveStream, setMessages]);

  const handleSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      await sendMessage(input);
    },
    [input, sendMessage],
  );

  return {
    input,
    setInput,
    status,
    statusLabel,
    abortActiveStream,
    sendMessage,
    handleSubmit,
    stopStreaming,
  };
}
