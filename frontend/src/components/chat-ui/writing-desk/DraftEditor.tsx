import type { useWritingDesk } from './useWritingDesk';

type Props = Pick<
  ReturnType<typeof useWritingDesk>,
  | 'isCreating'
  | 'editorTitle'
  | 'setEditorTitle'
  | 'editorBody'
  | 'setEditorBody'
  | 'editorTone'
  | 'setEditorTone'
  | 'selectedId'
  | 'versionCount'
  | 'saving'
  | 'backToList'
  | 'saveDraft'
  | 'copyBody'
  | 'setDeleteTarget'
>;

export function DraftEditor({
  isCreating,
  editorTitle,
  setEditorTitle,
  editorBody,
  setEditorBody,
  editorTone,
  setEditorTone,
  selectedId,
  versionCount,
  saving,
  backToList,
  saveDraft,
  copyBody,
  setDeleteTarget,
}: Props) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={backToList}
          className="text-xs font-medium text-ink-muted transition hover:text-ink"
        >
          ← All drafts
        </button>
        {versionCount > 0 ? (
          <p className="text-[11px] text-ink-muted">
            {versionCount} prior version
            {versionCount === 1 ? '' : 's'} kept
          </p>
        ) : null}
      </div>

      <label className="block">
        <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-ink-muted">
          Title
        </span>
        <input
          value={editorTitle}
          onChange={(e) => setEditorTitle(e.target.value)}
          placeholder={
            isCreating ? 'Cover letter, LinkedIn post…' : 'Title'
          }
          className="w-full rounded-[var(--radius-md)] border border-border bg-surface-elevated px-3 py-2 text-sm text-ink outline-none transition focus:border-accent"
        />
      </label>

      <label className="block">
        <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-ink-muted">
          Tone (optional)
        </span>
        <input
          value={editorTone}
          onChange={(e) => setEditorTone(e.target.value)}
          placeholder="warm, concise, formal…"
          className="w-full rounded-[var(--radius-md)] border border-border bg-surface-elevated px-3 py-2 text-sm text-ink outline-none transition focus:border-accent"
        />
      </label>

      <label className="block">
        <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-ink-muted">
          Draft
        </span>
        <textarea
          value={editorBody}
          onChange={(e) => setEditorBody(e.target.value)}
          rows={16}
          placeholder="Write here…"
          className="w-full resize-y rounded-[var(--radius-md)] border border-border bg-surface-elevated px-3 py-2 text-sm leading-relaxed text-ink outline-none transition focus:border-accent"
        />
      </label>

      <div className="flex flex-wrap gap-2 pb-2">
        <button
          type="button"
          onClick={() => void saveDraft()}
          disabled={saving}
          className="rounded-[var(--radius-md)] bg-accent px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-accent-hover disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button
          type="button"
          onClick={() => void copyBody()}
          className="rounded-[var(--radius-md)] border border-border bg-surface-elevated px-3.5 py-2 text-xs font-medium text-ink transition hover:border-accent/40"
        >
          Copy
        </button>
        {!isCreating && selectedId !== null ? (
          <button
            type="button"
            onClick={() =>
              setDeleteTarget({
                id: selectedId,
                title: editorTitle.trim() || 'Untitled draft',
                tone: editorTone.trim() || null,
                preview: '',
                updatedAt: new Date().toISOString(),
              })
            }
            className="rounded-[var(--radius-md)] border border-danger/30 px-3.5 py-2 text-xs font-medium text-danger transition hover:bg-danger-soft"
          >
            Delete
          </button>
        ) : null}
      </div>
    </div>
  );
}
