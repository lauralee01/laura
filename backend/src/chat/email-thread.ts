import { chatTurn } from '../common/chat-turn';
import type {
  LastEmailDraft,
  ToolPendingMap,
  UserPendingDocument,
} from './user-pending.types';

export type EmailThread = {
  tools: Pick<ToolPendingMap, 'email_send' | 'email_draft'>;
  lastEmailDraft?: LastEmailDraft | null;
};

// Overlay email state only. Legacy account-wide drafts have no proven owner
// conversation, so never import them into a chat.
export function threadView(doc: UserPendingDocument): UserPendingDocument {
  const id = chatTurn.getStore()?.conversationId;
  if (!id) return doc;
  const thread = doc.emailThreads?.[id];
  const tools = { ...doc.tools };
  delete tools.email_send;
  delete tools.email_draft;
  return {
    ...doc,
    tools: { ...tools, ...thread?.tools },
    lastEmailDraft: thread?.lastEmailDraft ?? null,
  };
}

export function storeThread(view: UserPendingDocument): void {
  const id = chatTurn.getStore()?.conversationId;
  if (!id) return;
  const tools = view.tools ?? {};
  const threads = (view.emailThreads ??= {});
  if (tools.email_send || tools.email_draft || view.lastEmailDraft) {
    threads[id] = {
      tools: { email_send: tools.email_send, email_draft: tools.email_draft },
      lastEmailDraft: view.lastEmailDraft,
    };
  } else {
    delete threads[id];
  }
  delete tools.email_send;
  delete tools.email_draft;
  delete view.lastEmailDraft;
}
