'use client';

import { useState } from 'react';
import { signOut } from '@/lib/auth-api';

const defaultClass =
  'w-full cursor-pointer rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated px-3 py-2 text-left text-xs font-medium text-ink transition hover:border-accent/30 hover:bg-accent-soft/40 disabled:cursor-not-allowed disabled:opacity-50';

type Props = {
  className?: string;
};

/** Signs this device out and returns to `/login`. */
export function LogOutButton({ className = defaultClass }: Props) {
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void signOut();
      }}
      className={className}
    >
      {busy ? 'Logging out…' : 'Log out'}
    </button>
  );
}
