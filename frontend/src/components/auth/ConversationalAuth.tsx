'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useEffect,
  useEffectEvent,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { IconSend } from '@/components/chat-ui/ChatIcons';
import { GoogleMark } from '@/components/auth/GoogleMark';
import {
  AuthApiError,
  checkEmail,
  fetchMe,
  login,
  signup,
} from '@/lib/auth-api';

/**
 * Conversational sign-in at `/login`.
 *
 * Flow: email → (existing account) password → chat
 *       email → (no account) password → "create one?" → chat
 * Emailed codes and "Forgot your password?" come later (step 4 of docs/AUTH_MIGRATION_PLAN.md).
 */

type Step = 'email' | 'emailRetry' | 'password' | 'create';
type TypedLine = { text: string; className: string };

const BIG_LINE =
  'text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-5xl';
const SUB_LINE = 'text-xl leading-snug text-ink-muted sm:text-3xl';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_NEW_PASSWORD = 8;
const MAX_PASSWORD = 128;

const TYPE_MS = 55;
const FIRST_LINE_START_MS = 900;
const NEXT_LINE_START_MS = 500;
const LINE_PAUSE_MS = 800;
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

const primaryPillClass =
  'cursor-pointer rounded-[var(--radius-md)] bg-accent px-4 py-2.5 text-sm font-medium text-surface-elevated transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50';
const secondaryPillClass =
  'cursor-pointer rounded-[var(--radius-md)] border border-border bg-surface-elevated/60 px-4 py-2.5 text-sm font-medium text-ink transition hover:border-accent/40';

function linesFor(step: Step, email: string): TypedLine[] {
  switch (step) {
    case 'email':
      return [
        { text: "Hi, I'm laura, your personal assistant.", className: BIG_LINE },
        {
          text: 'Kindly give me your email to help you get started.',
          className: `mt-4 ${SUB_LINE}`,
        },
      ];
    case 'emailRetry':
      return [
        {
          text: "No problem. What's the email you'd like to use?",
          className: BIG_LINE,
        },
      ];
    case 'password':
      return [
        { text: 'Thank you.', className: BIG_LINE },
        {
          text: 'Please give me your password to help you get started.',
          className: `mt-4 ${SUB_LINE}`,
        },
      ];
    case 'create':
      return [
        { text: `I couldn't find an account for ${email}.`, className: BIG_LINE },
        {
          text: 'Would you like me to create one with this password?',
          className: `mt-4 ${SUB_LINE}`,
        },
      ];
  }
}

function errorMessage(err: unknown): string {
  if (err instanceof AuthApiError && err.status !== 401) {
    return err.message;
  }
  return 'Something went wrong. Check your connection and try again.';
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const mq = window.matchMedia(REDUCED_MOTION_QUERY);
      mq.addEventListener('change', notify);
      return () => mq.removeEventListener('change', notify);
    },
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
}

/**
 * Types out Laura's lines one after another as big text on the page.
 * The full text is exposed to screen readers immediately; the typing is
 * visual only. Calls onComplete once everything is on screen.
 */
function TypedLines({
  lines,
  onComplete,
}: {
  lines: TypedLine[];
  onComplete: () => void;
}) {
  const reduceMotion = usePrefersReducedMotion();
  const [lineIndex, setLineIndex] = useState(0);
  const [count, setCount] = useState(0);
  const handleComplete = useEffectEvent(() => onComplete());

  const allDone = reduceMotion || lineIndex >= lines.length;
  const current = allDone ? null : lines[lineIndex];
  const lineDone = current !== null && count >= current.text.length;

  useEffect(() => {
    if (allDone) {
      const timer = window.setTimeout(handleComplete, reduceMotion ? 0 : 150);
      return () => window.clearTimeout(timer);
    }

    const delay = lineDone
      ? LINE_PAUSE_MS
      : count === 0
        ? lineIndex === 0
          ? FIRST_LINE_START_MS
          : NEXT_LINE_START_MS
        : TYPE_MS;

    const timer = window.setTimeout(() => {
      if (lineDone) {
        setLineIndex((i) => i + 1);
        setCount(0);
      } else {
        setCount((c) => c + 1);
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [allDone, lineDone, count, lineIndex, reduceMotion]);

  const skip = () => {
    setLineIndex(lines.length);
    setCount(0);
  };

  const finishedLines = allDone ? lines : lines.slice(0, lineIndex);

  return (
    <div>
      <h1 className="sr-only">{lines.map((l) => l.text).join(' ')}</h1>

      <div aria-hidden="true">
        {finishedLines.map((line) => (
          <p key={line.text} className={line.className}>
            {line.text}
          </p>
        ))}
        {current ? (
          <p className={current.className}>
            {current.text.slice(0, count)}
            <span className="ml-1 inline-block h-[0.85em] w-[0.12em] translate-y-[0.08em] rounded-sm bg-accent animate-pulse" />
          </p>
        ) : null}
      </div>

      {!allDone && (lineIndex > 0 || count > 0) ? (
        <button
          type="button"
          onClick={skip}
          className="mt-4 cursor-pointer text-xs text-ink-muted transition hover:text-ink"
        >
          Skip
        </button>
      ) : null}
    </div>
  );
}

function enterSubmits(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
    e.preventDefault();
    e.currentTarget.form?.requestSubmit();
  }
}

/** Google sign-in arrives in step 8. Shown now so the layout is final. */
function GoogleButton() {
  return (
    <button
      type="button"
      disabled
      title="Google sign-in is coming soon"
      className="inline-flex cursor-not-allowed items-center gap-2 rounded-[var(--radius-md)] border border-border bg-surface-elevated/60 px-3 py-2 text-sm font-medium text-ink opacity-50"
    >
      <GoogleMark />
      Or continue with Google
    </button>
  );
}

export function ConversationalAuth() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('email');
  const [readyStep, setReadyStep] = useState<Step | null>(null);
  const [value, setValue] = useState('');
  const [email, setEmail] = useState('');
  // Held in memory only until the account is created. Never stored or logged.
  const [password, setPassword] = useState('');
  const [accountExists, setAccountExists] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Already signed in? Go straight to the chat instead of showing the sign-in screen.
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void fetchMe()
      .then((user) => {
        if (cancelled) {
          return;
        }
        if (user) {
          router.replace('/');
          return;
        }
        setCheckingSession(false);
      })
      .catch(() => {
        if (!cancelled) {
          setCheckingSession(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  const ready = readyStep === step;
  const isEmailStep = step === 'email' || step === 'emailRetry';
  const showGoogle = isEmailStep || step === 'password';

  const onEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!EMAIL_RE.test(trimmed)) {
      setError("That doesn't look like an email yet. Could you check it?");
      return;
    }
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const exists = await checkEmail(trimmed);
      setEmail(trimmed);
      setAccountExists(exists);
      setValue('');
      setStep('password');
    } catch (err: unknown) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onPasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!value || busy) {
      return;
    }

    if (!accountExists) {
      if (value.length < MIN_NEW_PASSWORD) {
        setError(
          `Use at least ${MIN_NEW_PASSWORD} characters so your account is secure.`,
        );
        return;
      }
      if (value.length > MAX_PASSWORD) {
        setError(`Use no more than ${MAX_PASSWORD} characters.`);
        return;
      }
      setPassword(value);
      setValue('');
      setError(null);
      setStep('create');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await login(email, value);
      router.replace('/');
    } catch (err: unknown) {
      setValue('');
      setError(
        err instanceof AuthApiError && err.status === 401
          ? "That password didn't match. Try again?"
          : errorMessage(err),
      );
    } finally {
      setBusy(false);
    }
  };

  const onCreateAccount = async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signup(email, password);
      setPassword('');
      router.replace('/');
    } catch (err: unknown) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const onUseDifferentEmail = () => {
    setError(null);
    setValue('');
    setEmail('');
    setPassword('');
    setAccountExists(false);
    setStep('emailRetry');
  };

  if (checkingSession) {
    return <main className="min-h-[100dvh]" aria-busy="true" />;
  }

  return (
    <main className="flex min-h-[100dvh] flex-col items-center px-6 pb-8 pt-[18vh] text-ink sm:pt-[22vh]">
      <div className="w-full max-w-2xl">
        <TypedLines
          key={step}
          lines={linesFor(step, email)}
          onComplete={() => setReadyStep(step)}
        />

        {ready && isEmailStep ? (
          <div className="laura-empty-enter mt-10">
            <form onSubmit={onEmailSubmit} noValidate>
              <div className="laura-composer-shell flex items-center gap-2 rounded-[var(--radius-lg)] border border-border bg-surface-elevated px-4 py-2 shadow-soft">
                <input
                  key={step}
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder="you@example.com"
                  aria-label="Email"
                  aria-invalid={error ? true : undefined}
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value);
                    setError(null);
                  }}
                  onKeyDown={enterSubmits}
                  autoFocus
                  disabled={busy}
                  className="min-h-[2.75rem] min-w-0 flex-1 bg-transparent text-lg text-ink outline-none placeholder:text-ink-muted"
                />
                <button
                  type="submit"
                  disabled={!value || busy}
                  aria-label="Continue"
                  className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] bg-accent text-surface-elevated transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <IconSend />
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {ready && step === 'password' ? (
          <div className="laura-empty-enter mt-10">
            <form onSubmit={onPasswordSubmit} noValidate>
              <div className="laura-composer-shell flex items-center gap-2 rounded-[var(--radius-lg)] border border-border bg-surface-elevated px-4 py-2 shadow-soft">
                <input
                  key={step}
                  type="password"
                  autoComplete={accountExists ? 'current-password' : 'new-password'}
                  placeholder="Your password"
                  aria-label="Password"
                  aria-invalid={error ? true : undefined}
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value);
                    setError(null);
                  }}
                  onKeyDown={enterSubmits}
                  autoFocus
                  disabled={busy}
                  className="min-h-[2.75rem] min-w-0 flex-1 bg-transparent text-lg text-ink outline-none placeholder:text-ink-muted"
                />
                <button
                  type="submit"
                  disabled={!value || busy}
                  aria-label={accountExists ? 'Sign in' : 'Continue'}
                  className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-md)] bg-accent text-surface-elevated transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <IconSend />
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {ready && step === 'create' ? (
          <div className="laura-empty-enter mt-10 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void onCreateAccount()}
              disabled={busy}
              className={primaryPillClass}
            >
              {busy ? 'Creating…' : 'Create my account'}
            </button>
            <button
              type="button"
              onClick={onUseDifferentEmail}
              disabled={busy}
              className={secondaryPillClass}
            >
              Use a different email
            </button>
          </div>
        ) : null}

        {ready ? (
          <div className="mt-3">
            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}

            {showGoogle ? (
              <div className="mt-5">
                <GoogleButton />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <p className="mt-auto pt-12 text-center text-[11px] leading-relaxed text-ink-muted">
        By continuing, you agree to Laura&apos;s{' '}
        <Link
          href="/terms"
          className="underline underline-offset-2 transition hover:text-ink"
        >
          Terms
        </Link>{' '}
        and{' '}
        <Link
          href="/privacy"
          className="underline underline-offset-2 transition hover:text-ink"
        >
          Privacy Policy
        </Link>
        .
      </p>
    </main>
  );
}
