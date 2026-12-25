import { Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { withTransaction } from '../database/transaction';
import {
  preferencesFromRow,
  type PreferenceRow,
  type UserPrefs,
} from '../preferences/user-prefs.types';
import { threadView, storeThread } from './email-thread';
import {
  emptyPendingDocument,
  parsePendingDocument,
  type UserPendingDocument,
  type ToolPendingMap,
  type WebSearchMissingLocationPending,
  type WritingDeskAwaitingBodyPending,
} from './user-pending.types';

type ChatBootstrap = UserPrefs & {
  webSearch: WebSearchMissingLocationPending | null;
  writingDesk: WritingDeskAwaitingBodyPending | null;
  tools: ToolPendingMap;
};

@Injectable()
export class PendingDocumentStore {
  constructor(private readonly pool: Pool) {}

  // Load preferences and the active conversation's pending state in one read.
  async getChatBootstrap(userId: string): Promise<ChatBootstrap> {
    const uid = userId.trim();
    if (!uid) {
      return {
        ...preferencesFromRow(),
        webSearch: null,
        writingDesk: null,
        tools: {},
      };
    }
    const result = await this.pool.query<
      PreferenceRow & { pending_action: unknown }
    >(
      `SELECT timezone, location, tone, default_meeting_minutes, pending_action
       FROM user_preferences WHERE user_id = $1`,
      [uid],
    );
    const row = result.rows[0];
    const doc = threadView(parsePendingDocument(row?.pending_action ?? null));
    return {
      ...preferencesFromRow(row),
      webSearch: doc.webSearch ?? null,
      writingDesk: doc.writingDesk ?? null,
      tools: { ...doc.tools },
    };
  }

  async read(userId: string): Promise<UserPendingDocument> {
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

  async update(
    userId: string,
    mutate: (doc: UserPendingDocument) => void,
  ): Promise<void> {
    const uid = userId.trim();
    if (!uid) return;

    return withTransaction(this.pool, async (client) => {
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
    });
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
}
