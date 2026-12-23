'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AuthInputForm } from './AuthInputForm';
import { TypedLines, type TypedLine } from './TypedLines';
import { useAuthFlow, type Step } from './useAuthFlow';

const BIG_LINE =
  'text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-5xl';
const SUB_LINE = 'text-xl leading-snug text-ink-muted sm:text-3xl';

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

export function ConversationalAuth() {
  const {
    checkingSession, step, email, accountExists, value, busy, error,
    changeValue, submit, onCreateAccount, onUseDifferentEmail,
  } = useAuthFlow();
  const [readyStep, setReadyStep] = useState<Step | null>(null);
  const ready = readyStep === step;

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

        {ready && step !== 'create' ? (
          <AuthInputForm
            key={step}
            password={step === 'password'}
            accountExists={accountExists}
            value={value}
            busy={busy}
            error={error}
            changeValue={changeValue}
            submit={submit}
          />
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
