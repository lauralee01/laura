'use client';

import { useEffect, useRef, useState } from 'react';
import type { ConversationSummary } from '@/lib/chat-api';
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
  const [conversations, setConversations] = useState<ConversationSummary[]>(
    [],
  );
  const [messages, setMessages] = useState<StoredChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);

  const conversationIdRef = useRef<string | undefined>(undefined);
  const messagesRef = useRef<StoredChatMessage[]>([]);
  const reloadSidebarRef = useRef<() => Promise<void>>(async () => {});
  const pinToBottomRef = useRef<() => void>(() => {});
  const abortOnUnmountRef = useRef<() => void>(() => {});

  useEffect(() => {
    conversationIdRef.current = conversationId;
  }, [conversationId]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const { accountReady, initializing, setInitializing } = useChatBootstrap({
    setConversations,
    setMessages,
    setConversationId,
    setError,
    onUnmountAbort: () => abortOnUnmountRef.current(),
  });

  const stream = useChatStream({
    accountReady,
    conversationId,
    conversationIdRef,
    messages,
    setMessages,
    setConversationId,
    setError,
    reloadSidebar: () => reloadSidebarRef.current(),
    pinToBottom: () => pinToBottomRef.current(),
  });

  const { abortOnUnmount } = stream;
  useEffect(() => {
    abortOnUnmountRef.current = abortOnUnmount;
  }, [abortOnUnmount]);

  const scroll = useChatScroll({
    messagesLength: messages.length,
    loading: stream.loading,
    initializing,
    streaming: stream.streaming,
  });

  const { pinToBottom } = scroll;
  useEffect(() => {
    pinToBottomRef.current = pinToBottom;
  }, [pinToBottom]);

  const threads = useChatThreads({
    accountReady,
    conversationId,
    conversationIdRef,
    messagesRef,
    loading: stream.loading,
    streaming: stream.streaming,
    setConversationId,
    setMessages,
    setConversations,
    setError,
    setInitializing,
    abortActiveStream: stream.abortActiveStream,
    pinToBottom: scroll.pinToBottom,
  });

  const { reloadSidebar } = threads;
  useEffect(() => {
    reloadSidebarRef.current = reloadSidebar;
  }, [reloadSidebar]);

  const isBusy =
    stream.loading ||
    stream.streaming ||
    threads.creatingConversation ||
    initializing;

  return {
    accountReady,
    conversationId,
    conversations,
    messages,
    input: stream.input,
    setInput: stream.setInput,
    loading: stream.loading,
    streaming: stream.streaming,
    initializing,
    creatingConversation: threads.creatingConversation,
    isBusy,
    /** True while a reply is in flight (thinking or streaming tokens). */
    isGenerating: stream.loading || stream.streaming,
    error,
    setError,
    sidebarOpen: threads.sidebarOpen,
    setSidebarOpen: threads.setSidebarOpen,
    bottomRef: scroll.bottomRef,
    scrollContainerRef: scroll.scrollContainerRef,
    updateStickToBottom: scroll.updateStickToBottom,
    showThinking: stream.loading && !stream.streaming,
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
