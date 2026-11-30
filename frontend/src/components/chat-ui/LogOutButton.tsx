'use client';

import { useState } from 'react';
import { signOut } from '@/lib/auth-api';

const defaultClass =
  'w-full cursor-pointer rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated px-3 py-2 text-left text-xs font-medium text-ink transition hover:border-accent/30 hover:bg-accent-soft/40 disabled:cursor-not-allowed disabled:opacity-50';

type Props = {
  className?: string;
};

/**
 * Signs this device out and returns to `/login`. If the server cannot end the session,
 * the button says so and the user stays on the page, still signed in.
 */
export function LogOutButton({ className = defaultClass }: Props) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleClick() {
    setBusy(true);
    setFailed(false);
    try {
      // On success the page is replaced, so `busy` stays on until then.
      await signOut();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void handleClick()}
      className={className}
    >
      {busy ? 'Logging out…' : failed ? "Couldn't log out. Try again" : 'Log out'}
    </button>
  );
}
