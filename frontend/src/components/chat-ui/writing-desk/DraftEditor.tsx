import type { Editor, useWritingDesk } from './useWritingDesk';

type Props = Pick<
  ReturnType<typeof useWritingDesk>,
  | 'updateEditor'
  | 'saving'
  | 'backToList'
  | 'saveDraft'
  | 'copyBody'
  | 'setDeleteTarget'
> & { editor: Editor };

export function DraftEditor({
  editor,
  updateEditor,
  saving,
  backToList,
  saveDraft,
  copyBody,
  setDeleteTarget,
}: Props) {
  const { id, title, tone, body, versionCount, dirty } = editor;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={backToList}
          disabled={saving}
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
          value={title}
          onChange={(e) => updateEditor({ title: e.target.value })}
          placeholder={
            id === null ? 'Cover letter, LinkedIn post…' : 'Title'
          }
          className="w-full rounded-[var(--radius-md)] border border-border bg-surface-elevated px-3 py-2 text-sm text-ink outline-none transition focus:border-accent"
        />
      </label>

      <label className="block">
        <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-ink-muted">
          Tone (optional)
        </span>
        <input
          value={tone}
          onChange={(e) => updateEditor({ tone: e.target.value })}
          placeholder="warm, concise, formal…"
          className="w-full rounded-[var(--radius-md)] border border-border bg-surface-elevated px-3 py-2 text-sm text-ink outline-none transition focus:border-accent"
        />
      </label>

      <label className="block">
        <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-ink-muted">
          Draft
        </span>
        <textarea
          value={body}
          onChange={(e) => updateEditor({ body: e.target.value })}
          rows={16}
          placeholder="Write here…"
          className="w-full resize-y rounded-[var(--radius-md)] border border-border bg-surface-elevated px-3 py-2 text-sm leading-relaxed text-ink outline-none transition focus:border-accent"
        />
      </label>

      {dirty && !saving && (
        <p className="text-xs text-ink-muted">Unsaved changes</p>
      )}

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
        {id !== null ? (
          <button
            type="button"
            disabled={saving}
            onClick={() =>
              setDeleteTarget({
                id,
                title: title.trim() || 'Untitled draft',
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
