import { useState, type FormEvent } from 'react';
import type { ConversationSummary } from './conversations';
import type { ConversationListProps } from './SidebarConversationList';

export type DialogTarget = {
  action: 'rename' | 'delete';
  conversation: ConversationSummary;
};

type Props = Pick<ConversationListProps, 'onRename' | 'onDelete'> & {
  target: DialogTarget;
  onClose: () => void;
};

export function ConversationDialog({
  target: { action, conversation },
  onRename,
  onDelete,
  onClose,
}: Props) {
  const [title, setTitle] = useState(conversation.preview);
  const [pending, setPending] = useState(false);
  const deleting = action === 'delete';
  const titleId = `${action}-chat-title`;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    try {
      if (deleting) await onDelete(conversation.id);
      else await onRename(conversation.id, title.trim());
      onClose();
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4 backdrop-blur-[1px]"
      role={deleting ? 'alertdialog' : 'dialog'}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={deleting ? 'delete-chat-desc' : undefined}
      onClick={() => !pending && onClose()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          if (!pending) onClose();
        }
      }}
    >
      <form
        className="w-full max-w-sm rounded-[var(--radius-lg)] border border-border bg-surface-elevated p-5 shadow-soft"
        onClick={(event) => event.stopPropagation()}
        onSubmit={submit}
      >
        <h2 id={titleId} className="text-base font-semibold text-ink">
          {deleting ? 'Delete chat?' : 'Rename chat'}
        </h2>
        {deleting ? (
          <p id="delete-chat-desc" className="mt-2 text-sm leading-relaxed text-ink-muted">
            This removes{' '}
            <span className="font-medium text-ink">“{conversation.preview}”</span>{' '}
            and all messages in it. This cannot be undone.
          </p>
        ) : (
          <input
            type="text"
            aria-label="Chat title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            disabled={pending}
            className="mt-3 w-full rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent"
            maxLength={200}
            autoFocus
          />
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus={deleting}
            disabled={pending}
            className="rounded-[var(--radius-md)] px-3 py-2 text-sm text-ink-muted transition hover:bg-canvas-mid disabled:opacity-50"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={pending || (!deleting && !title.trim())}
            className={`rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium text-surface-elevated transition disabled:opacity-50 ${
              deleting ? 'bg-danger hover:opacity-90' : 'bg-accent hover:bg-accent-hover'
            }`}
          >
            {deleting ? (pending ? 'Deleting…' : 'Delete') : (pending ? 'Saving…' : 'Save')}
          </button>
        </div>
      </form>
    </div>
  );
}
