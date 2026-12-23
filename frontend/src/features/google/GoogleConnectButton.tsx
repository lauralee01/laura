import { useGoogleConnection } from './GoogleConnection';

type Variant = 'sidebar' | 'default';

type Props = {
  accountReady: boolean;
  variant?: Variant;
};

export function GoogleConnectButton({
  accountReady,
  variant = 'default',
}: Props) {
  const { connected, busy, onConnect } = useGoogleConnection();

  if (!accountReady) {
    return null;
  }

  const isSidebar = variant === 'sidebar';

  if (connected === true) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-muted ${
          isSidebar ? 'w-full justify-center' : ''
        }`}
        title="Gmail & Calendar for your account"
      >
        <span
          className="h-1.5 w-1.5 rounded-full bg-success"
          aria-hidden
        />
        Google connected
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void onConnect()}
      disabled={busy || connected === null}
      className={
        isSidebar
          ? 'w-full rounded-[var(--radius-md)] border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-accent hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-40'
          : 'rounded-[var(--radius-md)] border border-border bg-surface-elevated px-2.5 py-1.5 text-xs font-medium text-ink transition hover:border-accent hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-40'
      }
      title="Connect Gmail & Google Calendar"
    >
      {connected === null ? '…' : busy ? 'Redirecting…' : 'Connect Google'}
    </button>
  );
}
