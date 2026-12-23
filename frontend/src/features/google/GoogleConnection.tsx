'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { fetchGoogleConnectionStatus, fetchGoogleOAuthStartUrl } from './google-oauth-api';

type Connection = {
  connected: boolean | null;
  busy: boolean;
  onConnect: () => Promise<void>;
};

const GoogleConnection = createContext<Connection | null>(null);

export function useGoogleConnection() {
  const connection = useContext(GoogleConnection);
  if (!connection) throw new Error('Missing GoogleConnectionProvider');
  return connection;
}

export function GoogleConnectionProvider({
  accountReady,
  children,
}: {
  accountReady: boolean;
  children: ReactNode;
}) {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!accountReady) return;
    let current = 0;
    async function refresh() {
      const request = ++current;
      const status = await fetchGoogleConnectionStatus().catch(() => false);
      if (request === current) setConnected(status);
    }
    function onVisibility() {
      if (document.visibilityState === 'visible') void refresh();
    }
    void refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('google-connection-changed', refresh);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      current++;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('google-connection-changed', refresh);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [accountReady]);

  const onConnect = useCallback(async () => {
    if (!accountReady || busy) return;
    setBusy(true);
    try {
      window.location.assign(await fetchGoogleOAuthStartUrl());
    } catch {
      setBusy(false);
    }
  }, [accountReady, busy]);

  const value = useMemo(
    () => ({ connected, busy, onConnect }),
    [connected, busy, onConnect],
  );
  return <GoogleConnection value={value}>{children}</GoogleConnection>;
}
