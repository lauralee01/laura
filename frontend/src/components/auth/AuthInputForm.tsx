import type { KeyboardEvent } from 'react';
import { IconSend } from '@/components/chat-ui/ChatIcons';

type Props = {
  password: boolean;
  accountExists: boolean;
  value: string;
  busy: boolean;
  error: string | null;
  changeValue: (value: string) => void;
  submit: () => Promise<void>;
};

function enterSubmits(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
    e.preventDefault();
    e.currentTarget.form?.requestSubmit();
  }
}

export function AuthInputForm({
  password,
  accountExists,
  value,
  busy,
  error,
  changeValue,
  submit,
}: Props) {
  const autoComplete = !password
    ? 'email'
    : accountExists ? 'current-password' : 'new-password';

  return (
    <div className="laura-empty-enter mt-10">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="laura-composer-shell flex items-center gap-2 rounded-[var(--radius-lg)] border border-border bg-surface-elevated px-4 py-2 shadow-soft">
          <input
            type={password ? 'password' : 'email'}
            autoComplete={autoComplete}
            inputMode={password ? undefined : 'email'}
            placeholder={password ? 'Your password' : 'you@example.com'}
            aria-label={password ? 'Password' : 'Email'}
            aria-invalid={error ? true : undefined}
            value={value}
            onChange={(e) => changeValue(e.target.value)}
            onKeyDown={enterSubmits}
            autoFocus
            disabled={busy}
            className="min-h-[2.75rem] min-w-0 flex-1 bg-transparent text-lg text-ink outline-none placeholder:text-ink-muted"
          />
          <button
            type="submit"
            disabled={!value || busy}
            aria-label={password && accountExists ? 'Sign in' : 'Continue'}
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] bg-accent text-surface-elevated transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-30"
          >
            <IconSend />
          </button>
        </div>
      </form>
    </div>
  );
}
