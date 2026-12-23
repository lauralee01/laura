import { useState } from 'react';
import { useGoogleConnection } from './GoogleConnection';
import { IconClose } from '@/components/ui/ChatIcons';

const STORAGE_KEY = 'laura.googleConnectTipDismissed';

type Props = {
  accountReady: boolean;
};

export function GoogleConnectTip({ accountReady }: Props) {
  const { connected, busy, onConnect } = useGoogleConnection();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  function dismiss() {
    setDismissed(true);
    try {
      window.localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Dismiss for this visit when browser storage is unavailable.
    }
  }

  if (!accountReady || dismissed || connected !== false) {
    return null;
  }

  return (
    <div className="mx-auto mb-2 flex w-full max-w-2xl items-center gap-3 rounded-[var(--radius-md)] border border-border-subtle bg-accent-soft/70 px-3.5 py-2.5 text-sm text-ink">
      <p className="min-w-0 flex-1 leading-snug text-ink-muted">
        Connect Google for Calendar &amp; Gmail.
      </p>
      <button
        type="button"
        onClick={() => void onConnect()}
        disabled={busy}
        className="shrink-0 rounded-[var(--radius-sm)] bg-accent px-2.5 py-1 text-xs font-medium text-surface-elevated transition hover:bg-accent-hover disabled:opacity-40"
      >
        {busy ? 'Redirecting…' : 'Connect'}
      </button>
      <button
        type="button"
        onClick={dismiss}
        className="shrink-0 rounded-[var(--radius-sm)] p-1 text-ink-muted transition hover:bg-canvas-mid hover:text-ink"
        aria-label="Dismiss Google tip"
      >
        <IconClose className="h-4 w-4" />
      </button>
    </div>
  );
}
