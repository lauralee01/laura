'use client';

import { useEffect, useRef, useState } from 'react';
import { ConversationItem } from './ConversationItem';
import { ConversationDialog, type DialogTarget } from './ConversationDialog';
import type { ConversationSummary } from './conversations';
import { IconPlus } from '@/components/ui/ChatIcons';

export type ConversationListProps = {
  conversations: ConversationSummary[];
  activeId: string | undefined;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onRename: (id: string, title: string) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  disabled: boolean;
};

export function SidebarConversationList({
  conversations,
  activeId,
  onSelect,
  onNewChat,
  onRename,
  onDelete,
  disabled,
}: ConversationListProps) {
  const [menuId, setMenuId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogTarget | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuId) {
      return;
    }
    const close = (e: MouseEvent) => {
      if (
        menuRef.current &&
        e.target instanceof Node &&
        !menuRef.current.contains(e.target)
      ) {
        setMenuId(null);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      <div className="flex items-center justify-between gap-2 px-3 py-3">
        <span className="text-xs font-medium uppercase tracking-wider text-ink-muted">
          Chats
        </span>
        <button
          type="button"
          onClick={onNewChat}
          disabled={disabled}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] bg-accent px-2.5 py-1.5 text-xs font-medium text-surface-elevated transition hover:bg-accent-hover disabled:opacity-40"
          aria-label="New chat"
        >
          <IconPlus className="h-3.5 w-3.5" />
          New
        </button>
      </div>
      <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {conversations.length === 0 ? (
          <p className="px-3 py-2 text-xs leading-relaxed text-ink-muted">
            No chats yet. Send a message or tap New to start one.
          </p>
        ) : null}
        <ul className="flex flex-col gap-0.5">
          {conversations.map((conversation) => (
            <ConversationItem
              key={conversation.id}
              conversation={conversation}
              active={conversation.id === activeId}
              disabled={disabled}
              menuOpen={menuId === conversation.id}
              menuRef={menuRef}
              onSelect={onSelect}
              onToggle={() => setMenuId(menuId === conversation.id ? null : conversation.id)}
              onAction={(action) => {
                setMenuId(null);
                setDialog({ action, conversation });
              }}
            />
          ))}
        </ul>
      </nav>

      {dialog && (
        <ConversationDialog
          target={dialog}
          onRename={onRename}
          onDelete={onDelete}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
