import { turnSignal } from '../common/chat-turn';
import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import {
  MAX_WRITING_DRAFT_VERSIONS,
  type WritingDraft,
  type WritingDraftSummary,
  type WritingDraftVersion,
} from './writing-desk.types';

type DraftRow = {
  id: number;
  title: string;
  body: string;
  tone: string | null;
  versions: unknown;
  created_at: Date;
  updated_at: Date;
};

@Injectable()
export class WritingDeskService implements OnModuleDestroy {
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

  async listDrafts(userId: string): Promise<WritingDraftSummary[]> {
    const uid = userId.trim();
    if (!uid) {
      return [];
    }

    const res = await this.pool.query<{
      id: number;
      title: string;
      body: string;
      tone: string | null;
      updated_at: Date;
    }>(
      `
      SELECT id, title, body, tone, updated_at
      FROM writing_drafts
      WHERE user_id = $1
      ORDER BY updated_at DESC, id DESC;
      `,
      [uid],
    );

    return res.rows.map((row) => ({
      id: Number(row.id),
      title: row.title,
      tone: row.tone,
      preview: truncate(row.body.replace(/\s+/g, ' ').trim(), 96),
      updatedAt: row.updated_at.toISOString(),
    }));
  }

  async getDraft(userId: string, id: number): Promise<WritingDraft | null> {
    const uid = userId.trim();
    if (!uid || !Number.isFinite(id) || id <= 0) {
      return null;
    }

    const res = await this.pool.query<DraftRow>(
      `
      SELECT id, title, body, tone, versions, created_at, updated_at
      FROM writing_drafts
      WHERE id = $1 AND user_id = $2
      LIMIT 1;
      `,
      [id, uid],
    );

    const row = res.rows[0];
    return row ? mapDraft(row) : null;
  }

  async createDraft(
    userId: string,
    input: { title: string; body: string; tone?: string | null },
  ): Promise<WritingDraft> {
    const uid = userId.trim();
    const title = input.title.trim() || 'Untitled draft';
    const body = input.body.trim();
    if (!uid) {
      throw new Error('userId is required');
    }
    if (!body) {
      throw new Error('body must not be empty');
    }

    const tone = normalizeTone(input.tone);

    turnSignal()?.throwIfAborted();
    const res = await this.pool.query<DraftRow>(
      `
      INSERT INTO writing_drafts (user_id, title, body, tone)
      VALUES ($1, $2, $3, $4)
      RETURNING id, title, body, tone, versions, created_at, updated_at;
      `,
      [uid, title, body, tone],
    );

    return mapDraft(res.rows[0]);
  }

  async updateDraft(
    userId: string,
    id: number,
    input: { title?: string; body?: string; tone?: string | null },
  ): Promise<WritingDraft | null> {
    const uid = userId.trim();
    if (!uid || !Number.isFinite(id) || id <= 0) return null;

    // Read the latest committed fields and versions under the same lock as the write.
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const locked = await client.query<DraftRow>(
        `SELECT id, title, body, tone, versions, created_at, updated_at
         FROM writing_drafts WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [id, uid],
      );
      if (!locked.rows[0]) {
        await client.query('ROLLBACK');
        return null;
      }
      const existing = mapDraft(locked.rows[0]);

      const nextTitle =
        typeof input.title === 'string' && input.title.trim()
          ? input.title.trim()
          : existing.title;
      const nextBody =
        typeof input.body === 'string' ? input.body.trim() : existing.body;
      if (!nextBody) {
        throw new Error('body must not be empty');
      }

      const nextTone =
        input.tone === undefined ? existing.tone : normalizeTone(input.tone);

      const bodyChanged = nextBody !== existing.body;
      const toneChanged = nextTone !== existing.tone;
      const versions =
        bodyChanged || toneChanged
          ? pushVersion(existing.versions, {
              body: existing.body,
              tone: existing.tone,
              savedAt: new Date().toISOString(),
            })
          : existing.versions;

      turnSignal()?.throwIfAborted();
      const res = await client.query<DraftRow>(
        `
        UPDATE writing_drafts
        SET title = $3,
            body = $4,
            tone = $5,
            versions = $6::jsonb,
            updated_at = clock_timestamp()
        WHERE id = $1 AND user_id = $2
        RETURNING id, title, body, tone, versions, created_at, updated_at;
        `,
        [id, uid, nextTitle, nextBody, nextTone, JSON.stringify(versions)],
      );

      const updated = mapDraft(res.rows[0]);
      await client.query('COMMIT');
      return updated;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async deleteDraft(userId: string, id: number): Promise<boolean> {
    const uid = userId.trim();
    if (!uid || !Number.isFinite(id) || id <= 0) {
      return false;
    }

    turnSignal()?.throwIfAborted();
    const res = await this.pool.query(
      `
      DELETE FROM writing_drafts
      WHERE id = $1 AND user_id = $2;
      `,
      [id, uid],
    );

    return (res.rowCount ?? 0) > 0;
  }
}

function normalizeTone(tone: string | null | undefined): string | null {
  if (typeof tone !== 'string') {
    return null;
  }
  const trimmed = tone.trim();
  return trimmed || null;
}

function pushVersion(
  current: WritingDraftVersion[],
  next: WritingDraftVersion,
): WritingDraftVersion[] {
  return [next, ...current].slice(0, MAX_WRITING_DRAFT_VERSIONS);
}

function parseVersions(raw: unknown): WritingDraftVersion[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: WritingDraftVersion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }
    const obj = item as Record<string, unknown>;
    if (typeof obj.body !== 'string') {
      continue;
    }
    const tone =
      typeof obj.tone === 'string' ? obj.tone : obj.tone === null ? null : null;
    const savedAt =
      typeof obj.savedAt === 'string' && obj.savedAt.trim()
        ? obj.savedAt
        : new Date().toISOString();
    out.push({ body: obj.body, tone, savedAt });
  }
  return out;
}

function mapDraft(row: DraftRow): WritingDraft {
  return {
    id: Number(row.id),
    title: row.title,
    body: row.body,
    tone: row.tone,
    versions: parseVersions(row.versions),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}
