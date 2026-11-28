import { Injectable } from '@nestjs/common';
import { SessionPreferencesService } from './session-preferences.service';
import type {
  PendingActionType,
  PendingRequest,
  ToolPendingMap,
} from './session-pending.types';

export type {
  PendingActionType,
  PendingRequest,
  PendingSlotName,
} from './session-pending.types';

/**
 * Durable pending-intent store keyed by user + action type.
 * Persisted in `session_preferences.pending_action.tools` so multi-turn
 * calendar/email flows survive process restarts.
 */
@Injectable()
export class PendingRequestService {
  constructor(
    private readonly sessionPreferences: SessionPreferencesService,
  ) { }

  async setPending<TPayload>(
    userId: string,
    pending: Omit<PendingRequest<TPayload>, 'createdAt' | 'expiresAt'> & {
      ttlMs?: number;
    },
  ): Promise<void> {
    const uid = userId.trim();
    if (!uid) return;

    const now = Date.now();
    const ttlMs = pending.ttlMs ?? 30 * 60 * 1000;
    const next: PendingRequest<TPayload> = {
      actionType: pending.actionType,
      originalMessage: pending.originalMessage,
      payload: pending.payload,
      missingSlots: pending.missingSlots,
      collectedSlots: pending.collectedSlots,
      createdAt: now,
      expiresAt: now + ttlMs,
    };

    const tools = await this.loadActiveTools(uid);
    tools[next.actionType] = next as PendingRequest<unknown>;
    await this.sessionPreferences.saveToolPendingMap(uid, tools);
  }

  async getPending<TPayload>(
    userId: string,
    actionType: PendingActionType,
  ): Promise<PendingRequest<TPayload> | null> {
    const uid = userId.trim();
    if (!uid) return null;

    const tools = await this.loadActiveTools(uid);
    const value = tools[actionType];
    if (!value) return null;
    return value as PendingRequest<TPayload>;
  }

  async clearPending(
    userId: string,
    actionType: PendingActionType,
  ): Promise<void> {
    const uid = userId.trim();
    if (!uid) return;

    const tools = await this.loadActiveTools(uid);
    if (!(actionType in tools)) return;
    delete tools[actionType];
    await this.sessionPreferences.saveToolPendingMap(uid, tools);
  }

  async hasAny(
    userId: string,
    actionTypes: PendingActionType[],
  ): Promise<boolean> {
    const tools = await this.loadActiveTools(userId);
    return actionTypes.some((actionType) => Boolean(tools[actionType]));
  }

  /** One DB read of all active tool pending actions for this session. */
  async snapshotTools(userId: string): Promise<ToolPendingMap> {
    return this.loadActiveTools(userId.trim());
  }

  /**
   * Drop expired entries from a tools map already loaded via getChatBootstrap
   * (no extra pending_action read). Persists if anything expired.
   */
  async activateToolsSnapshot(
    userId: string,
    tools: ToolPendingMap,
  ): Promise<ToolPendingMap> {
    const uid = userId.trim();
    if (!uid) {
      return {};
    }
    return this.pruneExpiredTools(uid, { ...tools });
  }

  async clearMany(
    userId: string,
    actionTypes: PendingActionType[],
  ): Promise<void> {
    if (actionTypes.length === 0) return;
    const uid = userId.trim();
    if (!uid) return;

    const tools = await this.loadActiveTools(uid);
    let changed = false;
    for (const actionType of actionTypes) {
      if (actionType in tools) {
        delete tools[actionType];
        changed = true;
      }
    }
    if (changed) {
      await this.sessionPreferences.saveToolPendingMap(uid, tools);
    }
  }

  private async loadActiveTools(userId: string): Promise<ToolPendingMap> {
    const tools = await this.sessionPreferences.getToolPendingMap(userId);
    return this.pruneExpiredTools(userId, tools);
  }

  private async pruneExpiredTools(
    userId: string,
    tools: ToolPendingMap,
  ): Promise<ToolPendingMap> {
    const now = Date.now();
    let changed = false;

    for (const actionType of Object.keys(tools) as PendingActionType[]) {
      const pending = tools[actionType];
      if (!pending || pending.expiresAt <= now) {
        delete tools[actionType];
        changed = true;
      }
    }

    if (changed) {
      await this.sessionPreferences.saveToolPendingMap(userId, tools);
    }

    return tools;
  }
}
