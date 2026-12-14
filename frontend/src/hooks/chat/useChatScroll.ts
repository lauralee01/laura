'use client';

import { useCallback, useEffect, useRef } from 'react';

type Options = {
  messagesLength: number;
  loading: boolean;
  initializing: boolean;
  streaming: boolean;
};

/**
 * Handles the scroll position of the chat container.
 * @param messagesLength - The number of messages in the chat.
 * @param loading - Whether the chat is loading.
 * @param initializing - Whether the chat is initializing.
 * @param streaming - Whether the chat is streaming.
 * @returns An object containing the bottom reference, scroll container reference, update stick to bottom function, and pin to bottom function.
 */

export function useChatScroll({
  messagesLength,
  loading,
  initializing,
  streaming,
}: Options) {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);

  const updateStickToBottom = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) {
      return;
    }

    const distanceFromBottom =
      el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom <= 120;
  }, []);

  const pinToBottom = useCallback(() => {
    stickToBottomRef.current = true;
  }, []);

  useEffect(() => {
    if (!stickToBottomRef.current && !initializing) {
      return;
    }

    bottomRef.current?.scrollIntoView({
      behavior: initializing || streaming ? 'auto' : 'smooth',
    });
  }, [messagesLength, loading, initializing, streaming]);

  return {
    bottomRef,
    scrollContainerRef,
    updateStickToBottom,
    pinToBottom,
  };
}
