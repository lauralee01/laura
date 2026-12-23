import type { Ref } from 'react';
import { IconDotsHorizontal } from '@/components/ui/ChatIcons';
import { formatChatDate } from './format-chat-date';
import type { ConversationSummary } from './conversations';

type Props = {
  conversation: ConversationSummary;
  active: boolean;
  disabled: boolean;
  menuOpen: boolean;
  menuRef: Ref<HTMLDivElement>;
  onSelect: (id: string) => void;
  onToggle: () => void;
  onAction: (action: 'rename' | 'delete') => void;
};

export function ConversationItem({
  conversation: c,
  active,
  disabled,
  menuOpen,
  menuRef,
  onSelect,
  onToggle,
  onAction,
}: Props) {
  return (
    <li className="relative">
      <div
        className={`flex items-stretch gap-0.5 rounded-[var(--radius-md)] transition ${
          active
            ? 'bg-accent-soft'
            : 'hover:bg-canvas-mid/80'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelect(c.id)}
          disabled={disabled}
          className={`min-w-0 flex-1 flex-col gap-0.5 rounded-l-[var(--radius-md)] px-3 py-2.5 text-left text-sm disabled:opacity-40 ${
            active ? 'text-ink' : 'text-ink-muted'
          }`}
        >
          <span className="line-clamp-2 font-medium leading-snug text-ink">
            {c.preview}
          </span>
          <span className="text-[11px] text-ink-muted">
            {formatChatDate(c.updatedAt)}
          </span>
        </button>
        <div
          className="relative shrink-0"
          ref={menuOpen ? menuRef : undefined}
        >
          <button
            type="button"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
            className="flex h-full cursor-pointer items-center rounded-r-[var(--radius-md)] px-2 text-ink-muted transition hover:bg-canvas-deep/50 hover:text-ink disabled:opacity-40"
            aria-label={`Chat options: ${c.preview}`}
            aria-expanded={menuOpen}
          >
            <IconDotsHorizontal className="h-4 w-4" />
          </button>
          {menuOpen && (
            <ul
              className="absolute right-0 top-full z-[60] mt-0.5 min-w-[10rem] rounded-[var(--radius-md)] border border-border bg-surface-elevated py-1 text-sm shadow-soft"
              role="menu"
            >
              <li>
                <button
                  type="button"
                  role="menuitem"
                  className="w-full cursor-pointer px-3 py-2 text-left text-ink transition hover:bg-canvas-mid"
                  onClick={() => onAction('rename')}
                >
                  Rename
                </button>
              </li>
              <li>
                <button
                  type="button"
                  role="menuitem"
                  className="w-full cursor-pointer px-3 py-2 text-left text-danger transition hover:bg-danger-soft"
                  onClick={() => onAction('delete')}
                >
                  Delete
                </button>
              </li>
            </ul>
          )}
        </div>
      </div>
    </li>
  );
}
