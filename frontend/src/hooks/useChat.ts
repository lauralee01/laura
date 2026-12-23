'use client';

import { useEffect, useRef, useState } from 'react';
import { useConversations } from './chat/useConversations';
import type { StoredChatMessage } from '@/lib/chat-types';
import { useChatBootstrap } from './chat/useChatBootstrap';
import { useChatScroll } from './chat/useChatScroll';
import { useChatStream } from './chat/useChatStream';
import { useChatThreads } from './chat/useChatThreads';

/**
 * Chat shell composer: shared transcript state + focused sub-hooks
 * for bootstrap, streaming, threads, and scroll.
 */
export function useChat() {
  const [conversationId, setConversationId] = useState<string>();
  const {
    conversations,
    refreshConversations,
    reloadSidebar,
    removeConversation,
  } = useConversations();
  const [messages, setMessages] = useState<StoredChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);

  const conversationIdRef = useRef<string | undefined>(undefined);
  const pinToBottomRef = useRef<() => void>(() => {});
  useEffect(() => {
    conversationIdRef.current = conversationId;
  }, [conversationId]);

  const { accountReady, initializing, setInitializing } = useChatBootstrap({
    refreshConversations,
    setMessages,
    setConversationId,
    setError,
  });

  const stream = useChatStream({
    accountReady,
    conversationId,
    conversationIdRef,
    messages,
    setMessages,
    setConversationId,
    setError,
    reloadSidebar,
    pinToBottom: () => pinToBottomRef.current(),
  });

  const isGenerating = stream.status !== 'idle';
  const scroll = useChatScroll({
    messagesLength: messages.length,
    status: stream.status,
    initializing,
  });

  const { pinToBottom } = scroll;
  useEffect(() => {
    pinToBottomRef.current = pinToBottom;
  }, [pinToBottom]);

  const threads = useChatThreads({
    accountReady,
    conversationIdRef,
    isGenerating,
    setConversationId,
    setMessages,
    conversations,
    removeConversation,
    reloadSidebar,
    setError,
    setInitializing,
    abortActiveStream: stream.abortActiveStream,
    pinToBottom: scroll.pinToBottom,
  });

  const isBusy =
    isGenerating ||
    threads.creatingConversation ||
    threads.deletingConversation ||
    initializing;

  return {
    accountReady,
    conversationId,
    conversations,
    messages,
    input: stream.input,
    setInput: stream.setInput,
    streaming: stream.status === 'streaming',
    initializing,
    creatingConversation: threads.creatingConversation,
    isBusy,
    /** True while a reply is in flight (thinking or streaming tokens). */
    isGenerating,
    error,
    setError,
    sidebarOpen: threads.sidebarOpen,
    setSidebarOpen: threads.setSidebarOpen,
    bottomRef: scroll.bottomRef,
    scrollContainerRef: scroll.scrollContainerRef,
    updateStickToBottom: scroll.updateStickToBottom,
    showThinking: stream.status === 'thinking',
    statusLabel: stream.statusLabel,
    handleSubmit: stream.handleSubmit,
    sendMessage: stream.sendMessage,
    stopStreaming: stream.stopStreaming,
    handleNewChat: threads.handleNewChat,
    selectConversation: threads.selectConversation,
    renameConversation: threads.renameConversation,
    deleteConversation: threads.deleteConversation,
  };
}
