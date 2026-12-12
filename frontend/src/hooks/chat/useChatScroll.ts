'use client';

import { useCallback, useEffect, useRef } from 'react';

type Options = {
  messagesLength: number;
  loading: boolean;
  initializing: boolean;
  streaming: boolean;
};

/**
 * This hook is used to scroll the chat container to the bottom when a new message is added.
 * It also handles the case where the user is scrolling up and the chat container is not at the bottom.
 * It also handles the case where the user is scrolling down and the chat container is at the bottom.
 * It also handles the case where the user is scrolling up and the chat container is at the bottom.
 * It also handles the case where the user is scrolling down and the chat container is not at the bottom.
 * It also handles the case where the user is scrolling up and the chat container is at the bottom.    */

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
