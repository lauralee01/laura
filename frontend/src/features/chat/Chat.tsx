'use client';

import { useCallback, useState } from 'react';
import { useChat } from './hooks/useChat';
import { ChatComposer } from './components/ChatComposer';
import { ChatDesktopSidebar } from './components/ChatDesktopSidebar';
import { ChatErrorBanner } from './components/ChatErrorBanner';
import { ChatMessageList } from './components/ChatMessageList';
import { ChatMobileDrawer } from './components/ChatMobileDrawer';
import { GoogleConnectTip } from '@/features/google/GoogleConnectTip';
import { MemoryBrowserPanel } from '@/features/memory/MemoryBrowserPanel';
import { WritingDeskPanel } from '@/features/writing-desk/WritingDeskPanel';
import { SettingsPanel } from '@/features/settings/SettingsPanel';
import { MobileChatHeader } from './components/MobileChatHeader';

type Panel = 'memories' | 'writing' | 'settings';

export function Chat() {
  const {
    accountReady,
    conversationId,
    conversations,
    messages,
    input,
    setInput,
    streaming,
    error,
    setError,
    sidebarOpen,
    setSidebarOpen,
    bottomRef,
    scrollContainerRef,
    updateStickToBottom,
    showThinking,
    statusLabel,
    handleSubmit,
    sendMessage,
    stopStreaming,
    handleNewChat,
    selectConversation,
    renameConversation,
    deleteConversation,
    initializing,
    isBusy,
    isGenerating,
  } = useChat();

  const [activePanel, setActivePanel] = useState<Panel | null>(null);

  /*
   * Keep composer + sidebar locked for the full stream lifecycle, not just
   * until the first token (loading used to flip false on first chunk).
   */
  const sidebarDisabled = isBusy || !accountReady;
  const composerDisabled = isBusy || !accountReady;

  const onNewChat = useCallback(() => {
    void handleNewChat();
  }, [handleNewChat]);

  const onRename = useCallback(
    (id: string, title: string) => {
      void renameConversation(id, title);
    },
    [renameConversation],
  );

  const onDelete = useCallback(
    (id: string) => {
      void deleteConversation(id);
    },
    [deleteConversation],
  );

  const onCloseSidebar = useCallback(() => {
    setSidebarOpen(false);
  }, [setSidebarOpen]);

  const onOpenSidebar = useCallback(() => {
    setSidebarOpen(true);
  }, [setSidebarOpen]);

  const onSuggestion = useCallback(
    (prompt: string) => {
      setInput(prompt);
    },
    [setInput],
  );

  function openPanel(panel: Panel) {
    setSidebarOpen(false);
    setActivePanel(panel);
  }

  const closePanel = useCallback(() => setActivePanel(null), []);

  const sidebarProps = {
    conversations,
    activeId: conversationId,
    onSelect: selectConversation,
    onNewChat,
    onRename,
    onDelete,
    disabled: sidebarDisabled,
    onOpenMemories: () => openPanel('memories'),
    onOpenWritingDesk: () => openPanel('writing'),
    onOpenSettings: () => openPanel('settings'),
  };

  /**
   * This is the main component that renders the chat interface.
   * It renders the desktop sidebar, mobile drawer, message list, error banner,
   * google connect tip, and composer.
   * @returns {JSX.Element} The chat interface.
   */

  return (
    <div className="flex h-[100dvh] min-h-0 bg-transparent text-ink">
      <ChatDesktopSidebar accountReady={accountReady} {...sidebarProps} />

      <ChatMobileDrawer
        accountReady={accountReady}
        open={sidebarOpen}
        onClose={onCloseSidebar}
        {...sidebarProps}
      />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <MobileChatHeader
          accountReady={accountReady}
          onOpenSidebar={onOpenSidebar}
        />

        <ChatMessageList
          messages={messages}
          showThinking={showThinking}
          statusLabel={statusLabel}
          streaming={streaming}
          bottomRef={bottomRef}
          scrollContainerRef={scrollContainerRef}
          onScroll={updateStickToBottom}
          initializing={initializing}
          onSuggestion={onSuggestion}
          onSendSuggestion={sendMessage}
          suggestionsDisabled={composerDisabled}
          chipsDisabled={composerDisabled}
          onConfirmChip={sendMessage}
        />

        {error && (
          <div className="shrink-0 px-3 md:px-6">
            <ChatErrorBanner
              message={error}
              onDismiss={() => setError(null)}
            />
          </div>
        )}

        <div className="shrink-0 px-3 md:px-6">
          <GoogleConnectTip accountReady={accountReady} />
        </div>

        <ChatComposer
          input={input}
          onChange={setInput}
          onSubmit={handleSubmit}
          onStop={stopStreaming}
          isGenerating={isGenerating}
          disabled={composerDisabled}
        />
      </div>

      <MemoryBrowserPanel
        open={activePanel === 'memories'}
        onClose={closePanel}
        accountReady={accountReady}
      />

      <WritingDeskPanel
        open={activePanel === 'writing'}
        onClose={closePanel}
        accountReady={accountReady}
      />

      <SettingsPanel
        open={activePanel === 'settings'}
        onClose={closePanel}
        accountReady={accountReady}
      />
    </div>
  );
}
