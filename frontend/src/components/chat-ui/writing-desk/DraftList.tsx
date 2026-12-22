import type { WritingDraftSummary } from '@/lib/writing-desk-api';

type Props = {
  drafts: WritingDraftSummary[];
  startCreate: () => void;
  openDraft: (id: number) => void;
};

function formatUpdated(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return 'recently';
  }
}

export function DraftList({ drafts, startCreate, openDraft }: Props) {
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={startCreate}
        className="w-full rounded-[var(--radius-md)] border border-accent/30 bg-accent-soft/50 px-3 py-2.5 text-left text-sm font-medium text-ink transition hover:border-accent hover:bg-accent-soft"
      >
        + New draft
      </button>

      {drafts.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink-muted">
          Nothing here yet. Start a draft, or ask Laura to write
          something and say “save this to my writing desk.”
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {drafts.map((draft) => (
            <li key={draft.id}>
              <button
                type="button"
                onClick={() => void openDraft(draft.id)}
                className="w-full rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated px-3 py-2.5 text-left transition hover:border-accent/40 hover:bg-accent-soft/30"
              >
                <span className="block text-sm font-medium text-ink">
                  {draft.title}
                </span>
                <span className="mt-0.5 block text-xs text-ink-muted">
                  {draft.tone ? `${draft.tone} · ` : ''}
                  {formatUpdated(draft.updatedAt)}
                </span>
                <span className="mt-1 block line-clamp-2 text-xs leading-snug text-ink-muted">
                  {draft.preview}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
