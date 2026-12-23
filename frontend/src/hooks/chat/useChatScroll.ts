'use client';

import { useCallback, useEffect, useRef } from 'react';

import type { StreamStatus } from './useChatStream';

type Options = {
  messagesLength: number;
  status: StreamStatus;
  initializing: boolean;
};

export function useChatScroll({
  messagesLength,
  status,
  initializing,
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
      behavior: initializing || status === 'streaming' ? 'auto' : 'smooth',
    });
  }, [messagesLength, status, initializing]);

  return {
    bottomRef,
    scrollContainerRef,
    updateStickToBottom,
    pinToBottom,
  };
}
