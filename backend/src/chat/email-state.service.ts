import { Injectable } from '@nestjs/common';
import { chatTurn } from '../common/chat-turn';
import { PendingDocumentStore } from './pending-document.store';
import {
  normalizeContactName,
  type ConversationEmailContact,
  type LastEmailDraft,
} from './user-pending.types';

@Injectable()
export class EmailStateService {
  constructor(private readonly documents: PendingDocumentStore) {}

  /** Consume under the existing row lock before contacting Gmail. */
  async claimEmailDraft(
    userId: string,
    draftId: string,
    approvalId?: string,
    keepDraft = false,
  ): Promise<boolean> {
    let claimed = false;
    await this.documents.update(userId, (doc) => {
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
    const doc = await this.documents.read(userId);
    return doc.lastEmailDraft ?? null;
  }

  async setLastEmailDraft(
    userId: string,
    draft: Omit<LastEmailDraft, 'updatedAt'> & { updatedAt?: number },
  ): Promise<void> {
    const uid = userId.trim();
    const draftId = draft.draftId?.trim();
    if (!uid || !draftId) return;

    await this.documents.update(uid, (doc) => {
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
    await this.documents.update(uid, (doc) => {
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

    const doc = await this.documents.read(uid);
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
    await this.documents.update(uid, (doc) => {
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
}
