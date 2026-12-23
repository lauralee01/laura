import { authedFetch } from '@/lib/api-client';
import { getApiBaseUrl } from '@/lib/api-base';

export const USER_TONE_PRESETS = ['warm', 'concise', 'casual'] as const;

export type UserTone = (typeof USER_TONE_PRESETS)[number];

export type UserPrefs = {
  timeZone: string | null;
  location: string | null;
  tone: UserTone;
  defaultMeetingMinutes: number;
};

export type UserPrefsPatch = {
  timeZone?: string;
  location?: string | null;
  tone?: UserTone;
  defaultMeetingMinutes?: number;
};

function isUserTone(value: unknown): value is UserTone {
  return (
    typeof value === 'string' &&
    (USER_TONE_PRESETS as readonly string[]).includes(value)
  );
}

function parsePrefs(data: unknown): UserPrefs {
  if (typeof data !== 'object' || data === null) {
    throw new Error('Preferences response was not an object.');
  }

  const raw = data as Record<string, unknown>;
  const timeZone =
    typeof raw.timeZone === 'string' && raw.timeZone.trim()
      ? raw.timeZone.trim()
      : null;
  const location =
    typeof raw.location === 'string' && raw.location.trim()
      ? raw.location.trim()
      : null;
  const tone = isUserTone(raw.tone) ? raw.tone : 'warm';
  const minutesRaw = raw.defaultMeetingMinutes;
  const minutes =
    typeof minutesRaw === 'number'
      ? minutesRaw
      : typeof minutesRaw === 'string'
        ? Number(minutesRaw)
        : 60;

  return {
    timeZone,
    location,
    tone,
    defaultMeetingMinutes:
      Number.isFinite(minutes) && minutes >= 15 && minutes <= 180
        ? Math.round(minutes)
        : 60,
  };
}

export async function fetchUserPrefs(): Promise<UserPrefs> {
  const url = `${getApiBaseUrl()}/me/preferences`;
  const res = await authedFetch(url, { method: 'GET' });
  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(
      `Preferences request failed (${res.status}). ${rawText ? rawText.slice(0, 200) : ''}`,
    );
  }
  let data: unknown;
  try {
    data = JSON.parse(rawText) as unknown;
  } catch {
    throw new Error('Preferences response was not valid JSON.');
  }
  return parsePrefs(data);
}

export async function patchUserPrefs(
  patch: UserPrefsPatch,
): Promise<UserPrefs> {
  const url = `${getApiBaseUrl()}/me/preferences`;
  const res = await authedFetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(
      `Preferences update failed (${res.status}). ${rawText ? rawText.slice(0, 200) : ''}`,
    );
  }
  let data: unknown;
  try {
    data = JSON.parse(rawText) as unknown;
  } catch {
    throw new Error('Preferences update response was not valid JSON.');
  }
  return parsePrefs(data);
}

/** Sends the browser's time zone so replies use local times. Safe to call on every load. */
export async function syncBrowserTimeZone(): Promise<void> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  if (!timeZone) return;

  await authedFetch(`${getApiBaseUrl()}/me/preferences`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ timeZone }),
  });
}
