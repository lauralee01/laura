import { Injectable, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Pool } from 'pg';
import { LlmChatTurn } from '../llm/llm.service';

type StoredMessage = {
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
};

type ConversationHistory = {
  conversationId: string;
  messages: StoredMessage[];
};

export type ConversationSummary = {
  id: string;
  updatedAt: string;
  preview: string;
};

@Injectable()
export class ChatHistoryService implements OnModuleDestroy {
  private readonly pool: Pool;

  constructor() {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is missing. Set it in backend/.env');
    }
    this.pool = new Pool({ connectionString: databaseUrl });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end().catch(() => undefined);
  }

  async getLatestConversation(
    userId: string,
  ): Promise<ConversationHistory | null> {
    return this.getConversationHistory(userId, undefined);
  }

  /**
   * Load messages for a user. If `conversationId` is set, that thread must belong to the user.
   * Otherwise returns the most recently updated conversation for the user.
   */
  async getConversationHistory(
    userId: string,
    conversationId?: string,
  ): Promise<ConversationHistory | null> {
    const uid = userId.trim();
    if (!uid) {
      return null;
    }

    let resolvedId: string | undefined;

    const requested = (conversationId ?? '').trim();
    if (requested) {
      const check = await this.pool.query<{ id: string }>(
        `
        SELECT id
        FROM conversations
        WHERE id = $1 AND user_id = $2
        LIMIT 1;
        `,
        [requested, uid],
      );
      resolvedId = check.rows[0]?.id;
    } else {
      const conversationRes = await this.pool.query<{ id: string }>(
        `
        SELECT id
        FROM conversations
        WHERE user_id = $1
        ORDER BY updated_at DESC
        LIMIT 1;
        `,
        [uid],
      );
      resolvedId = conversationRes.rows[0]?.id;
    }

    if (!resolvedId) {
      return null;
    }

    const messages = await this.listMessages(resolvedId, 100);
    return { conversationId: resolvedId, messages };
  }

  async listConversations(userId: string): Promise<ConversationSummary[]> {
    const uid = userId.trim();
    if (!uid) {
      return [];
    }

    const res = await this.pool.query<{
      id: string;
      updated_at: Date;
      preview: string | null;
    }>(
      `
      SELECT
        c.id,
        c.updated_at,
        COALESCE(
          NULLIF(TRIM(c.title), ''),
          (
            SELECT LEFT(m.content, 72)
            FROM messages m
            WHERE m.conversation_id = c.id AND m.role = 'user'
            ORDER BY m.created_at ASC, m.id ASC
            LIMIT 1
          ),
          'New chat'
        ) AS preview
      FROM conversations c
      WHERE c.user_id = $1
      ORDER BY c.updated_at DESC
      LIMIT 50;
      `,
      [uid],
    );

    return res.rows.map((row) => ({
      id: row.id,
      updatedAt: row.updated_at.toISOString(),
      preview: row.preview ?? 'New chat',
    }));
  }

  /** Creates an empty conversation row so the client can send the first message into a fresh thread. */
  async createEmptyConversation(userId: string): Promise<string | null> {
    const uid = userId.trim();
    if (!uid) {
      return null;
    }
    const newId = randomUUID();
    await this.pool.query(
      `
      INSERT INTO conversations (id, user_id)
      VALUES ($1, $2);
      `,
      [newId, uid],
    );
    return newId;
  }

  async ensureConversation(
    userId: string,
    conversationId?: string,
  ): Promise<string | null> {
    const uid = userId.trim();
    if (!uid) {
      return null;
    }

    // If the client already supplied a conversation ID,
    // verify that it belongs to this user.
    const incomingId = (conversationId ?? '').trim();
    if (incomingId) {
      const existing = await this.pool.query<{ id: string }>(
        `
      SELECT id
      FROM conversations
      WHERE id = $1
        AND user_id = $2
      LIMIT 1;
      `,
        [incomingId, uid],
      );

      if (existing.rows[0]?.id) {
        return incomingId;
      }
      throw new NotFoundException('Conversation not found');
    }

    // Fetch ONLY the latest conversation ID.
    // No need to load all the messages.
    const latestRes = await this.pool.query<{ id: string }>(
      `
    SELECT id
    FROM conversations
    WHERE user_id = $1
    ORDER BY updated_at DESC
    LIMIT 1;
    `,
      [uid],
    );

    const latestId = latestRes.rows[0]?.id;
    if (latestId) {
      return latestId;
    }

    // No conversation exists yet, so create one.
    const newId = randomUUID();

    await this.pool.query(
      `
    INSERT INTO conversations (id, user_id)
    VALUES ($1, $2);
    `,
      [newId, uid],
    );

    return newId;
  }

  async appendMessage(
    conversationId: string,
    role: 'user' | 'assistant',
    content: string,
  ): Promise<void> {
    const cid = conversationId.trim();
    const trimmed = content.trim();
    if (!cid || !trimmed) {
      return;
    }

    // Serialize appends on the conversation row. Both changes commit together.
    const result = await this.pool.query(
      `
      WITH touched AS (
        UPDATE conversations
        SET updated_at = GREATEST(updated_at, clock_timestamp())
        WHERE id = $1
        RETURNING id
      )
      INSERT INTO messages (conversation_id, role, content, created_at)
      SELECT id, $2, $3, clock_timestamp() FROM touched;
      `,
      [cid, role, trimmed],
    );
    if (result.rowCount !== 1) {
      throw new NotFoundException('Conversation not found');
    }
  }

  async listMessages(
    conversationId: string,
    limit: number,
  ): Promise<StoredMessage[]> {
    const capped = Math.max(1, Math.min(limit, 200));

    const res = await this.pool.query<{
      role: 'user' | 'assistant';
      content: string;
      created_at: Date;
    }>(
      `
    SELECT role, content, created_at
    FROM (
      SELECT id, role, content, created_at
      FROM messages
      WHERE conversation_id = $1
      ORDER BY created_at DESC, id DESC
      LIMIT $2
    ) AS recent_messages
    ORDER BY created_at ASC, id ASC;
    `,
      [conversationId, capped],
    );

    return res.rows.map((row) => ({
      role: row.role,
      content: row.content,
      createdAt: row.created_at.toISOString(),
    }));
  }

  async listTurnsForLlm(conversationId: string): Promise<LlmChatTurn[]> {
    const messages = await this.listMessages(conversationId, 100);
    return messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));
  }

  /** Deletes the conversation and all messages (CASCADE). Returns true if a row was removed. */
  async deleteConversation(
    userId: string,
    conversationId: string,
  ): Promise<boolean> {
    const uid = userId.trim();
    const cid = conversationId.trim();
    if (!uid || !cid) {
      return false;
    }
    const res = await this.pool.query(
      `
      WITH removed AS (
        DELETE FROM conversations
        WHERE id = $1 AND user_id = $2
        RETURNING id, user_id
      ), cleanup AS (
        UPDATE user_preferences AS prefs
        SET pending_action = prefs.pending_action #- ARRAY['emailThreads', removed.id::text]
        FROM removed
        WHERE prefs.user_id = removed.user_id
          AND prefs.pending_action->'emailThreads' ? removed.id::text
      )
      SELECT id FROM removed;
      `,
      [cid, uid],
    );
    return res.rowCount !== null && res.rowCount > 0;
  }

  /**
   * Sets optional sidebar title. Empty string clears the title (preview falls back to first user message).
   * Does not change `updated_at` so rename alone does not reorder the sidebar (order stays by last message).
   */
  async updateConversationTitle(
    userId: string,
    conversationId: string,
    title: string,
  ): Promise<boolean> {
    const uid = userId.trim();
    const cid = conversationId.trim();
    if (!uid || !cid) {
      return false;
    }
    const trimmed = title.trim();
    const stored =
      trimmed.length === 0
        ? null
        : trimmed.length > 200
          ? trimmed.slice(0, 200)
          : trimmed;
    const res = await this.pool.query(
      `
      UPDATE conversations
      SET title = $3
      WHERE id = $1 AND user_id = $2
      RETURNING id;
      `,
      [cid, uid, stored],
    );
    return res.rowCount !== null && res.rowCount > 0;
  }
}
