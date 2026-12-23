import { memo } from 'react';
import { BrandLockup } from '@/components/BrandLockup';
import { GoogleConnectButton } from '@/features/google/GoogleConnectButton';
import { LogOutButton } from '@/features/auth/LogOutButton';
import { SidebarConversationList } from '@/features/conversations/SidebarConversationList';
import type { ConversationSummary } from '@/features/conversations/conversations';

type Props = {
  accountReady: boolean;
  conversations: ConversationSummary[];
  activeId: string | undefined;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onRename: (id: string, title: string) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  disabled: boolean;
  onOpenMemories?: () => void;
  onOpenWritingDesk?: () => void;
  onOpenSettings?: () => void;
};

export const ChatDesktopSidebar = memo(function ChatDesktopSidebar({
  accountReady,
  onOpenMemories,
  onOpenWritingDesk,
  onOpenSettings,
  ...props
}: Props) {
  return (
    <aside className="hidden h-full min-h-0 w-[min(100%,17.5rem)] shrink-0 flex-col border-r border-border-subtle bg-surface/90 backdrop-blur-sm md:flex">
      <div className="flex flex-col gap-3 border-b border-border-subtle px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <BrandLockup size="md" />
        </div>
      </div>
      <SidebarConversationList {...props} />
      <footer className="shrink-0 space-y-2.5 border-t border-border-subtle px-4 py-3">
        <GoogleConnectButton accountReady={accountReady} variant="sidebar" />
        <div className="flex flex-col gap-2">
          {onOpenSettings ? (
            <button
              type="button"
              onClick={onOpenSettings}
              disabled={!accountReady}
              className="w-full cursor-pointer rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated px-3 py-2 text-left text-xs font-medium text-ink transition hover:border-accent/30 hover:bg-accent-soft/40 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Settings
            </button>
          ) : null}
          {onOpenWritingDesk ? (
            <button
              type="button"
              onClick={onOpenWritingDesk}
              disabled={!accountReady}
              className="w-full cursor-pointer rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated px-3 py-2 text-left text-xs font-medium text-ink transition hover:border-accent/30 hover:bg-accent-soft/40 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Writing desk
            </button>
          ) : null}
          {onOpenMemories ? (
            <button
              type="button"
              onClick={onOpenMemories}
              disabled={!accountReady}
              className="w-full cursor-pointer rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated px-3 py-2 text-left text-xs font-medium text-ink transition hover:border-accent/30 hover:bg-accent-soft/40 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Memories
            </button>
          ) : null}
          <LogOutButton />
        </div>
        <p className="text-center text-[11px] text-ink-muted">
          <span>© {new Date().getFullYear()} Laura</span>
          <span className="mx-1.5">·</span>
          <a href="/privacy" className="transition hover:text-ink">
            Privacy
          </a>
          <span className="mx-1.5">·</span>
          <a href="/terms" className="transition hover:text-ink">
            Terms
          </a>
        </p>
      </footer>
    </aside>
  );
});
