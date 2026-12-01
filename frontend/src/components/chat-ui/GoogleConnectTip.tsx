'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  fetchGoogleConnectionStatus,
  fetchGoogleOAuthStartUrl,
} from '@/lib/google-oauth-api';
import { IconClose } from '@/components/chat-ui/ChatIcons';

const STORAGE_KEY = 'laura.googleConnectTipDismissed';

type Props = {
  accountReady: boolean;
};

export function GoogleConnectTip({ accountReady }: Props) {
  // null = not checked yet (or the check failed): the tip stays hidden.
  const [connected, setConnected] = useState<boolean | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);

  const visible = accountReady && !dismissed && connected === false;

  const refreshStatus = useCallback(() => {
    if (!accountReady) {
      return;
    }

    if (window.localStorage.getItem(STORAGE_KEY) === '1') {
      return;
    }

    void fetchGoogleConnectionStatus()
      .then((isConnected) => {
        setConnected(isConnected);
      })
      .catch(() => {
        setConnected(null);
      });
  }, [accountReady]);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const onChanged = () => refreshStatus();
    window.addEventListener('google-connection-changed', onChanged);
    window.addEventListener('focus', onChanged);
    return () => {
      window.removeEventListener('google-connection-changed', onChanged);
      window.removeEventListener('focus', onChanged);
    };
  }, [refreshStatus]);

  const dismiss = useCallback(() => {
    window.localStorage.setItem(STORAGE_KEY, '1');
    setDismissed(true);
  }, []);

  const onConnect = useCallback(async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      const url = await fetchGoogleOAuthStartUrl();
      window.location.assign(url);
    } catch {
      setBusy(false);
    }
  }, [busy]);

  if (!visible) {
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
