import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AuthApiError,
  checkEmail,
  fetchMe,
  login,
  signup,
} from '@/lib/auth-api';

export type Step = 'email' | 'emailRetry' | 'password' | 'create';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_NEW_PASSWORD = 8;
const MAX_PASSWORD = 128;

function errorMessage(err: unknown): string {
  if (err instanceof AuthApiError && err.status !== 401) {
    return err.message;
  }
  return 'Something went wrong. Check your connection and try again.';
}

export function useAuthFlow() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('email');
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

  const isEmailStep = step === 'email' || step === 'emailRetry';

  const onEmailSubmit = async () => {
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

  const onPasswordSubmit = async () => {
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

  function changeValue(next: string) {
    setValue(next);
    setError(null);
  }

  return {
    checkingSession,
    step,
    email,
    accountExists,
    value,
    busy,
    error,
    changeValue,
    submit: isEmailStep ? onEmailSubmit : onPasswordSubmit,
    onCreateAccount,
    onUseDifferentEmail,
  };
}
