import { BadRequestException, Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { IANAZone } from 'luxon';
import {
  DEFAULT_MEETING_MINUTES,
  DEFAULT_USER_TONE,
  isUserTone,
  normalizeMeetingMinutes,
  type UserPrefs,
  type UserPreferencesPatch,
  preferencesFromRow,
  type PreferenceRow,
} from './user-prefs.types';

@Injectable()
export class UserPreferencesService {
  constructor(private readonly pool: Pool) {}

  async getUserPrefs(userId: string): Promise<UserPrefs> {
    const uid = userId.trim();
    if (!uid) return preferencesFromRow();
    const result = await this.pool.query<PreferenceRow>(
      `SELECT timezone, location, tone, default_meeting_minutes
       FROM user_preferences WHERE user_id = $1`,
      [uid],
    );
    return preferencesFromRow(result.rows[0]);
  }

  async getTimeZone(userId: string): Promise<string | null> {
    const uid = (userId ?? '').trim();
    if (!uid) return null;

    const res = await this.pool.query<{ timezone: string | null }>(
      `
      SELECT timezone
      FROM user_preferences
      WHERE user_id = $1
      LIMIT 1;
      `,
      [uid],
    );

    return res.rows[0]?.timezone ?? null;
  }

  async setTimeZone(userId: string, timeZone: string): Promise<void> {
    const uid = (userId ?? '').trim();
    if (!uid) return;

    await this.patchUserPrefs(uid, { timeZone });
  }

  async setLocation(userId: string, location: string): Promise<void> {
    const uid = userId.trim();
    const loc = location.trim();

    if (!uid || !loc) return;

    await this.patchUserPrefs(uid, { location: loc });
  }

  async patchUserPrefs(
    userId: string,
    patch: UserPreferencesPatch,
  ): Promise<UserPrefs> {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new BadRequestException('Expected a preferences object');
    }
    const { timeZone, location, tone, defaultMeetingMinutes } = patch;
    if (
      timeZone !== undefined &&
      (typeof timeZone !== 'string' || !IANAZone.isValidZone(timeZone.trim()))
    ) {
      throw new BadRequestException(
        'Invalid timezone. Please use an IANA timezone like America/Chicago.',
      );
    }
    if (
      location !== undefined &&
      location !== null &&
      typeof location !== 'string'
    ) {
      throw new BadRequestException('location must be a string or null');
    }
    if (tone !== undefined && !isUserTone(tone)) {
      throw new BadRequestException(
        'tone must be one of: warm, concise, casual',
      );
    }
    const minutes = normalizeMeetingMinutes(defaultMeetingMinutes);
    if (defaultMeetingMinutes !== undefined && minutes === null) {
      throw new BadRequestException(
        'defaultMeetingMinutes must be an integer between 15 and 180',
      );
    }
    if (
      timeZone === undefined &&
      location === undefined &&
      tone === undefined &&
      minutes === null
    ) {
      return this.getUserPrefs(userId);
    }

    // Only location supports explicit clearing. Omitted fields keep the current row's values.
    const result = await this.pool.query<UserPrefs>(
      `INSERT INTO user_preferences (user_id, timezone, location, tone, default_meeting_minutes)
       VALUES ($1, $2, $3, COALESCE($4::text, $7), COALESCE($5::integer, $8))
       ON CONFLICT (user_id) DO UPDATE SET
         timezone = COALESCE(EXCLUDED.timezone, user_preferences.timezone),
         location = CASE WHEN $6 THEN EXCLUDED.location ELSE user_preferences.location END,
         tone = COALESCE($4, user_preferences.tone),
         default_meeting_minutes = COALESCE($5, user_preferences.default_meeting_minutes),
         updated_at = NOW()
       RETURNING timezone AS "timeZone", location, tone,
                 default_meeting_minutes AS "defaultMeetingMinutes"`,
      [
        userId.trim(),
        timeZone?.trim(),
        location?.trim() || null,
        tone,
        minutes,
        location !== undefined,
        DEFAULT_USER_TONE,
        DEFAULT_MEETING_MINUTES,
      ],
    );
    return result.rows[0];
  }
}
