export const USER_TONE_PRESETS = ['warm', 'concise', 'casual'] as const;

export type UserTone = (typeof USER_TONE_PRESETS)[number];

export const DEFAULT_USER_TONE: UserTone = 'warm';
export const DEFAULT_MEETING_MINUTES = 60;
export const MIN_MEETING_MINUTES = 15;
export const MAX_MEETING_MINUTES = 180;

export type UserPrefs = {
  timeZone: string | null;
  location: string | null;
  tone: UserTone;
  defaultMeetingMinutes: number;
};

export type UserPreferencesPatch = {
  timeZone?: string;
  location?: string | null;
  tone?: string;
  defaultMeetingMinutes?: number;
};

export function isUserTone(value: unknown): value is UserTone {
  return (
    typeof value === 'string' &&
    (USER_TONE_PRESETS as readonly string[]).includes(value)
  );
}

export function normalizeMeetingMinutes(value: unknown): number | null {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim()
        ? Number(value)
        : NaN;
  if (!Number.isFinite(n)) {
    return null;
  }
  const rounded = Math.round(n);
  if (rounded < MIN_MEETING_MINUTES || rounded > MAX_MEETING_MINUTES) {
    return null;
  }
  return rounded;
}
