import { Injectable } from '@nestjs/common';
import { PendingDocumentStore } from './pending-document.store';
import type {
  AccountabilityNudgeState,
  LastEmailDraft,
  ToolPendingMap,
  WebSearchMissingLocationPending,
  WritingDeskAwaitingBodyPending,
} from './user-pending.types';

@Injectable()
export class PendingStateService {
  constructor(private readonly documents: PendingDocumentStore) {}

  async setPendingAction(
    userId: string,
    pendingAction: WebSearchMissingLocationPending,
  ): Promise<void> {
    await this.documents.update(userId, (doc) => {
      doc.webSearch = pendingAction;
    });
  }

  async getPendingAction(
    userId: string,
  ): Promise<WebSearchMissingLocationPending | null> {
    const doc = await this.documents.read(userId);
    return doc.webSearch ?? null;
  }

  async clearPendingAction(userId: string): Promise<void> {
    await this.documents.update(userId, (doc) => {
      doc.webSearch = null;
    });
  }

  async getToolPendingMap(userId: string): Promise<ToolPendingMap> {
    const doc = await this.documents.read(userId);
    return { ...(doc.tools ?? {}) };
  }

  async updateToolPendingMap(
    userId: string,
    mutate: (tools: ToolPendingMap) => void,
  ): Promise<void> {
    await this.documents.update(userId, (doc) => {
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

  async getAccountabilityNudge(
    userId: string,
  ): Promise<AccountabilityNudgeState | null> {
    const doc = await this.documents.read(userId);
    return doc.accountabilityNudge ?? null;
  }

  async setAccountabilityNudge(
    userId: string,
    state: AccountabilityNudgeState,
  ): Promise<void> {
    const uid = userId.trim();
    if (!uid) return;
    await this.documents.update(uid, (doc) => {
      doc.accountabilityNudge = state;
    });
  }

  async getWritingDeskPending(
    userId: string,
  ): Promise<WritingDeskAwaitingBodyPending | null> {
    const doc = await this.documents.read(userId);
    return doc.writingDesk ?? null;
  }

  async setWritingDeskPending(
    userId: string,
    pending: WritingDeskAwaitingBodyPending,
  ): Promise<void> {
    const uid = userId.trim();
    if (!uid) return;
    await this.documents.update(uid, (doc) => {
      doc.writingDesk = pending;
    });
  }

  async clearWritingDeskPending(userId: string): Promise<void> {
    const uid = userId.trim();
    if (!uid) return;
    await this.documents.update(uid, (doc) => {
      if (!doc.writingDesk) return;
      doc.writingDesk = null;
    });
  }
}
