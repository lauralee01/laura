import type { ReactNode } from 'react';

type Props = {
  titleId: string;
  title: string;
  subtitle: string;
  onClose: () => void;
  loading: boolean;
  error: string | null;
  wide?: boolean;
  overlays?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
};

export function SidePanel({
  titleId,
  title,
  subtitle,
  onClose,
  loading,
  error,
  wide,
  overlays,
  footer,
  children,
}: Props) {
  return (
    <div
      className="fixed inset-0 z-[60] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <button
        type="button"
        className="absolute inset-0 bg-black/65 backdrop-blur-[1px]"
        aria-label={`Close ${title.toLowerCase()}`}
        onClick={onClose}
      />

      {overlays}

      <aside className={`relative flex h-full w-full flex-col border-l border-border-subtle bg-surface shadow-soft ${wide ? 'max-w-lg' : 'max-w-[24rem]'}`}>
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border-subtle px-4 py-3.5">
          <div className="min-w-0">
            <h2 id={titleId} className="text-sm font-semibold text-ink">
              {title}
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              {subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-[var(--radius-sm)] px-2 py-1.5 text-xs font-medium text-ink-muted transition hover:bg-canvas-mid hover:text-ink"
          >
            Close
          </button>
        </header>

        <div className={`min-h-0 flex-1 overflow-y-auto px-4 ${footer ? 'py-4' : 'py-3'}`}>
          {error ? (
            <p className="mb-3 rounded-[var(--radius-md)] border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger">
              {error}
            </p>
          ) : null}

          {loading ? (
            <div className="flex items-center justify-center py-16">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-accent" />
            </div>
          ) : (
            children
          )}
        </div>
        {footer}
      </aside>
    </div>
  );
}
