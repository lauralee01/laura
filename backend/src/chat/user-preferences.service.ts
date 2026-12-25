import { chatTurn } from '../common/chat-turn';
import {
  BadRequestException,
  Injectable,
  OnModuleDestroy,
} from '@nestjs/common';
import { threadView, storeThread } from './email-thread';
import { Pool } from 'pg';
import { IANAZone } from 'luxon';
import {
  emptyPendingDocument,
  normalizeContactName,
  parsePendingDocument,
  type AccountabilityNudgeState,
  type ConversationEmailContact,
  type LastEmailDraft,
  type UserPendingDocument,
  type ToolPendingMap,
  type WebSearchMissingLocationPending,
  type WritingDeskAwaitingBodyPending,
} from './user-pending.types';
import {
  DEFAULT_MEETING_MINUTES,
  DEFAULT_USER_TONE,
  isUserTone,
  normalizeMeetingMinutes,
  type UserPrefs,
  type UserPreferencesPatch,
  type UserTone,
} from './user-prefs.types';

/** One-row chat bootstrap from `user_preferences`. */
export type ChatBootstrap = {
  timeZone: string | null;
  location: string | null;
  tone: UserTone;
  defaultMeetingMinutes: number;
  webSearch: WebSearchMissingLocationPending | null;
  writingDesk: WritingDeskAwaitingBodyPending | null;
  tools: ToolPendingMap;
};

@Injectable()
export class UserPreferencesService implements OnModuleDestroy {
  private readonly pool: Pool;

  constructor() {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is missing. Set it in backend/.env');
    }

    this.pool = new Pool({ connectionString: databaseUrl });
  }

  /**
   * Single SELECT for chat replyTo bootstrap (tz + location + pending JSON).
   * Avoids the old 3–4 round-trips on the same row.
   */
  async getChatBootstrap(userId: string): Promise<ChatBootstrap> {
    const uid = (userId ?? '').trim();
    if (!uid) {
      return this.emptyBootstrap();
    }

    const res = await this.pool.query<{
      timezone: string | null;
      location: string | null;
      tone: string | null;
      default_meeting_minutes: number | null;
      pending_action: unknown;
    }>(
      `
      SELECT timezone, location, tone, default_meeting_minutes, pending_action
      FROM user_preferences
      WHERE user_id = $1
      LIMIT 1;
      `,
      [uid],
    );

    const row = res.rows[0];
    if (!row) {
      return this.emptyBootstrap();
    }

    const doc = threadView(parsePendingDocument(row.pending_action ?? null));
    return {
      timeZone: row.timezone ?? null,
      location: row.location ?? null,
      tone: this.coerceTone(row.tone),
      defaultMeetingMinutes: this.coerceMeetingMinutes(
        row.default_meeting_minutes,
      ),
      webSearch: doc.webSearch ?? null,
      writingDesk: doc.writingDesk ?? null,
      tools: { ...(doc.tools ?? {}) },
    };
  }

  async getUserPrefs(userId: string): Promise<UserPrefs> {
    const bootstrap = await this.getChatBootstrap(userId);
    return {
      timeZone: bootstrap.timeZone,
      location: bootstrap.location,
      tone: bootstrap.tone,
      defaultMeetingMinutes: bootstrap.defaultMeetingMinutes,
    };
  }

  private emptyBootstrap(): ChatBootstrap {
    return {
      timeZone: null,
      location: null,
      tone: DEFAULT_USER_TONE,
      defaultMeetingMinutes: DEFAULT_MEETING_MINUTES,
      webSearch: null,
      writingDesk: null,
      tools: {},
    };
  }

  private coerceTone(value: string | null | undefined): UserTone {
    return isUserTone(value) ? value : DEFAULT_USER_TONE;
  }

  private coerceMeetingMinutes(value: number | null | undefined): number {
    const normalized = normalizeMeetingMinutes(value);
    return normalized ?? DEFAULT_MEETING_MINUTES;
  }

  private async readPendingDocument(
    userId: string,
  ): Promise<UserPendingDocument> {
    const uid = userId.trim();
    if (!uid) return emptyPendingDocument();

    const res = await this.pool.query<{ pending_action: unknown }>(
      `
      SELECT pending_action
      FROM user_preferences
      WHERE user_id = $1
      LIMIT 1;
      `,
      [uid],
    );

    return threadView(
      parsePendingDocument(res.rows[0]?.pending_action ?? null),
    );
  }

  private async updatePendingDocument(
    userId: string,
    mutate: (doc: UserPendingDocument) => void,
  ): Promise<void> {
    const uid = userId.trim();
    if (!uid) return;

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // A first-time user has no row for SELECT FOR UPDATE to lock.
      await client.query(
        `INSERT INTO user_preferences (user_id, updated_at)
         VALUES ($1, NOW()) ON CONFLICT (user_id) DO NOTHING`,
        [uid],
      );
      const result = await client.query<{ pending_action: unknown }>(
        'SELECT pending_action FROM user_preferences WHERE user_id = $1 FOR UPDATE',
        [uid],
      );
      const doc = threadView(
        parsePendingDocument(result.rows[0].pending_action),
      );
      mutate(doc);
      storeThread(doc);
      await client.query(
        `UPDATE user_preferences SET pending_action = $2, updated_at = NOW()
         WHERE user_id = $1`,
        [uid, this.serializePendingDocument(doc)],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  private serializePendingDocument(doc: UserPendingDocument): string | null {
    const hasWebSearch = Boolean(doc.webSearch);
    const hasTools = Boolean(doc.tools && Object.keys(doc.tools).length > 0);
    const hasLastEmailDraft = Boolean(doc.lastEmailDraft?.draftId);
    const hasEmailContacts = Boolean(doc.emailContacts?.length);
    const hasAccountabilityNudge = Boolean(doc.accountabilityNudge?.memoryId);
    const hasWritingDesk = Boolean(doc.writingDesk?.type);
    const value =
      Object.keys(doc.emailThreads ?? {}).length ||
      hasWebSearch ||
      hasTools ||
      hasLastEmailDraft ||
      hasEmailContacts ||
      hasAccountabilityNudge ||
      hasWritingDesk
        ? doc
        : null;

    return value ? JSON.stringify(value) : null;
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end().catch(() => undefined);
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

  async getLocation(userId: string): Promise<string | null> {
    const uid = (userId ?? '').trim();
    if (!uid) return null;

    const res = await this.pool.query<{ location: string | null }>(
      `
    SELECT location
    FROM user_preferences
    WHERE user_id = $1
    LIMIT 1;
    `,
      [uid],
    );

    return res.rows[0]?.location ?? null;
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

  async setPendingAction(
    userId: string,
    pendingAction: WebSearchMissingLocationPending,
  ): Promise<void> {
    await this.updatePendingDocument(userId, (doc) => {
      doc.webSearch = pendingAction;
    });
  }

  async getPendingAction(
    userId: string,
  ): Promise<WebSearchMissingLocationPending | null> {
    const doc = await this.readPendingDocument(userId);
    return doc.webSearch ?? null;
  }

  async clearPendingAction(userId: string): Promise<void> {
    await this.updatePendingDocument(userId, (doc) => {
      doc.webSearch = null;
    });
  }

  async getToolPendingMap(userId: string): Promise<ToolPendingMap> {
    const doc = await this.readPendingDocument(userId);
    return { ...(doc.tools ?? {}) };
  }

  async updateToolPendingMap(
    userId: string,
    mutate: (tools: ToolPendingMap) => void,
  ): Promise<void> {
    await this.updatePendingDocument(userId, (doc) => {
      const tools = (doc.tools ??= {});
      const previous = tools.email_send;
      mutate(tools);
      // Publish the remembered copy and the approval in the same transaction.
      if (tools.email_send?.approvalId && previous !== tools.email_send) {
        doc.lastEmailDraft = {
          ...(tools.email_send.payload as LastEmailDraft),
          updatedAt: Date.now(),
        };
      }
    });
  }

  /** Consume under the existing row lock before contacting Gmail. */
  async claimEmailDraft(
    userId: string,
    draftId: string,
    approvalId?: string,
    keepDraft = false,
  ): Promise<boolean> {
    let claimed = false;
    await this.updatePendingDocument(userId, (doc) => {
      const pending = doc.tools?.email_send;
      const turn = chatTurn.getStore();
      if (turn?.signal?.aborted) return;
      const expected = turn?.approvalId;
      if (expected && expected !== approvalId) return;
      if (pending) {
        if (
          !approvalId ||
          pending.approvalId !== approvalId ||
          pending.expiresAt <= Date.now() ||
          (pending.payload as LastEmailDraft).draftId !== draftId
        )
          return;
        delete doc.tools?.email_send;
      } else if (approvalId || doc.lastEmailDraft?.draftId !== draftId) {
        return;
      }
      if (!keepDraft && doc.lastEmailDraft?.draftId === draftId)
        doc.lastEmailDraft = null;
      claimed = true;
    });
    return claimed;
  }

  async getLastEmailDraft(userId: string): Promise<LastEmailDraft | null> {
    const doc = await this.readPendingDocument(userId);
    return doc.lastEmailDraft ?? null;
  }

  async setLastEmailDraft(
    userId: string,
    draft: Omit<LastEmailDraft, 'updatedAt'> & { updatedAt?: number },
  ): Promise<void> {
    const uid = userId.trim();
    const draftId = draft.draftId?.trim();
    if (!uid || !draftId) return;

    await this.updatePendingDocument(uid, (doc) => {
      doc.lastEmailDraft = {
        draftId,
        recipients: draft.recipients ?? [],
        subject: draft.subject ?? '',
        body: draft.body ?? '',
        updatedAt: draft.updatedAt ?? Date.now(),
      };
    });
  }

  async clearLastEmailDraft(userId: string): Promise<void> {
    const uid = userId.trim();
    if (!uid) return;
    await this.updatePendingDocument(uid, (doc) => {
      if (!doc.lastEmailDraft) return;
      doc.lastEmailDraft = null;
    });
  }

  async findEmailContact(
    userId: string,
    conversationId: string | undefined,
    name: string,
  ): Promise<ConversationEmailContact | null> {
    const uid = userId.trim();
    const cid = (conversationId ?? '').trim();
    const key = normalizeContactName(name);
    if (!uid || !cid || !key) return null;

    const doc = await this.readPendingDocument(uid);
    const hit = (doc.emailContacts ?? []).find(
      (c) => c.conversationId === cid && normalizeContactName(c.name) === key,
    );
    return hit ?? null;
  }

  async upsertEmailContact(
    userId: string,
    conversationId: string | undefined,
    name: string,
    email: string,
  ): Promise<void> {
    const uid = userId.trim();
    const cid = (conversationId ?? '').trim();
    const displayName = name.trim();
    const addr = email.trim();
    if (!uid || !cid || !displayName || !addr.includes('@')) return;

    const key = normalizeContactName(displayName);
    await this.updatePendingDocument(uid, (doc) => {
      const contacts = [...(doc.emailContacts ?? [])];
      const idx = contacts.findIndex(
        (c) => c.conversationId === cid && normalizeContactName(c.name) === key,
      );
      const next: ConversationEmailContact = {
        name: displayName,
        email: addr,
        conversationId: cid,
        updatedAt: Date.now(),
      };
      if (idx >= 0) {
        contacts[idx] = next;
      } else {
        contacts.push(next);
      }
      doc.emailContacts = contacts;
    });
  }

  async getAccountabilityNudge(
    userId: string,
  ): Promise<AccountabilityNudgeState | null> {
    const doc = await this.readPendingDocument(userId);
    return doc.accountabilityNudge ?? null;
  }

  async setAccountabilityNudge(
    userId: string,
    state: AccountabilityNudgeState,
  ): Promise<void> {
    const uid = userId.trim();
    if (!uid) return;
    await this.updatePendingDocument(uid, (doc) => {
      doc.accountabilityNudge = state;
    });
  }

  async getWritingDeskPending(
    userId: string,
  ): Promise<WritingDeskAwaitingBodyPending | null> {
    const doc = await this.readPendingDocument(userId);
    return doc.writingDesk ?? null;
  }

  async setWritingDeskPending(
    userId: string,
    pending: WritingDeskAwaitingBodyPending,
  ): Promise<void> {
    const uid = userId.trim();
    if (!uid) return;
    await this.updatePendingDocument(uid, (doc) => {
      doc.writingDesk = pending;
    });
  }

  async clearWritingDeskPending(userId: string): Promise<void> {
    const uid = userId.trim();
    if (!uid) return;
    await this.updatePendingDocument(uid, (doc) => {
      if (!doc.writingDesk) return;
      doc.writingDesk = null;
    });
  }
}
