import type { EmailThread } from './email-thread';

export type PendingActionType =
  | 'calendar_create'
  | 'calendar_list'
  | 'calendar_delete'
  | 'calendar_update'
  | 'calendar_mutate_tz'
  | 'email_draft'
  | 'email_send';

export type PendingSlotName =
  | 'timeZone'
  | 'title'
  | 'timeRange'
  | 'confirmation'
  | 'calendarId'
  | 'recipient'
  | 'recipientEmail'
  | 'subject'
  | 'body'
  | 'targetEvent'
  | 'updateDetails';

export type PendingRequest<TPayload> = {
  approvalId?: string;
  actionType: PendingActionType;
  originalMessage: string;
  payload: TPayload;
  missingSlots: PendingSlotName[];
  collectedSlots: Partial<Record<PendingSlotName, string>>;
  createdAt: number;
  expiresAt: number;
};

export type WebSearchMissingLocationPending = {
  type: 'web_search_missing_location';
  message: string;
  envelope?: {
    intent?: string;
    slots?: Record<string, unknown>;
    [key: string]: unknown;
  };
};

/** Waiting for the user to paste draft text after writing_desk_save asked for it. */
export type WritingDeskAwaitingBodyPending = {
  type: 'writing_desk_awaiting_body';
  title?: string;
  tone?: string | null;
  draftId?: number | null;
  createdAt: number;
};

export type ToolPendingMap = Partial<
  Record<PendingActionType, PendingRequest<unknown>>
>;

/**
 * Most recent Gmail draft Laura created in this session.
 * Survives send-cancel so a later "delete the draft" can still call Gmail.
 */
export type LastEmailDraft = {
  draftId: string;
  recipients: string[];
  subject: string;
  body: string;
  updatedAt: number;
};

/**
 * Name→email learned from drafts in a single conversation (feature #9b).
 * Not a cross-chat contacts book.
 */
export type ConversationEmailContact = {
  name: string;
  email: string;
  conversationId: string;
  updatedAt: number;
};

/**
 * Soft accountability nudge anti-nag state (feature #22).
 * User-scoped; not a tool pending confirm flow.
 */
export type AccountabilityNudgeState = {
  memoryId: number;
  shownAt: number;
};

/**
 * Unified `user_preferences.pending_action` document.
 * Replaces the old single web-search-only JSON blob and the in-memory tool map.
 */
export type UserPendingDocument = {
  version: 1;
  webSearch?: WebSearchMissingLocationPending | null;
  emailThreads?: Record<string, EmailThread>;
  tools?: ToolPendingMap;
  lastEmailDraft?: LastEmailDraft | null;
  emailContacts?: ConversationEmailContact[];
  accountabilityNudge?: AccountabilityNudgeState | null;
  writingDesk?: WritingDeskAwaitingBodyPending | null;
};

export function emptyPendingDocument(): UserPendingDocument {
  return {
    version: 1,
    webSearch: null,
    tools: {},
    lastEmailDraft: null,
    emailContacts: [],
    accountabilityNudge: null,
    writingDesk: null,
  };
}

export function normalizeContactName(name: string): string {
  return name.trim().toLowerCase();
}

export function parsePendingDocument(raw: unknown): UserPendingDocument {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return emptyPendingDocument();
  }

  const obj = raw as Record<string, unknown>;

  /*
   * Legacy shape from before tool pending moved into this document.
   */
  if (obj['type'] === 'web_search_missing_location') {
    return {
      version: 1,
      webSearch: obj as unknown as WebSearchMissingLocationPending,
      tools: {},
    };
  }

  if (obj['version'] === 1) {
    const tools =
      obj['tools'] &&
      typeof obj['tools'] === 'object' &&
      !Array.isArray(obj['tools'])
        ? (obj['tools'] as ToolPendingMap)
        : {};

    const webSearch =
      obj['webSearch'] && typeof obj['webSearch'] === 'object'
        ? (obj['webSearch'] as WebSearchMissingLocationPending)
        : null;

    const lastEmailDraft = parseLastEmailDraft(obj['lastEmailDraft']);
    const emailContacts = parseEmailContacts(obj['emailContacts']);
    const accountabilityNudge = parseAccountabilityNudge(
      obj['accountabilityNudge'],
    );
    const writingDesk = parseWritingDeskPending(obj['writingDesk']);

    return {
      version: 1,
      webSearch,
      emailThreads:
        obj.emailThreads &&
        typeof obj.emailThreads === 'object' &&
        !Array.isArray(obj.emailThreads)
          ? (obj.emailThreads as Record<string, EmailThread>)
          : {},
      tools,
      lastEmailDraft,
      emailContacts,
      accountabilityNudge,
      writingDesk,
    };
  }

  return emptyPendingDocument();
}

function parseWritingDeskPending(
  raw: unknown,
): WritingDeskAwaitingBodyPending | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (obj.type !== 'writing_desk_awaiting_body') {
    return null;
  }
  const title = typeof obj.title === 'string' ? obj.title.trim() : undefined;
  const tone =
    typeof obj.tone === 'string'
      ? obj.tone
      : obj.tone === null
        ? null
        : undefined;
  const draftIdRaw =
    typeof obj.draftId === 'number' ? obj.draftId : Number(obj.draftId);
  const draftId =
    Number.isFinite(draftIdRaw) && draftIdRaw > 0
      ? Math.floor(draftIdRaw)
      : null;
  const createdAt =
    typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
      ? obj.createdAt
      : Date.now();
  return {
    type: 'writing_desk_awaiting_body',
    title: title || undefined,
    tone: tone === undefined ? undefined : tone,
    draftId,
    createdAt,
  };
}

function parseAccountabilityNudge(
  raw: unknown,
): AccountabilityNudgeState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const memoryId =
    typeof obj.memoryId === 'number' ? obj.memoryId : Number(obj.memoryId);
  const shownAt =
    typeof obj.shownAt === 'number' ? obj.shownAt : Number(obj.shownAt);
  if (!Number.isFinite(memoryId) || memoryId <= 0) {
    return null;
  }
  if (!Number.isFinite(shownAt) || shownAt <= 0) {
    return null;
  }
  return { memoryId, shownAt };
}

function parseLastEmailDraft(raw: unknown): LastEmailDraft | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  const draftId = typeof obj.draftId === 'string' ? obj.draftId.trim() : '';
  if (!draftId) return null;

  const recipients = Array.isArray(obj.recipients)
    ? obj.recipients.filter(
        (v): v is string => typeof v === 'string' && v.trim().length > 0,
      )
    : [];
  const subject = typeof obj.subject === 'string' ? obj.subject : '';
  const body = typeof obj.body === 'string' ? obj.body : '';
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
      ? obj.updatedAt
      : Date.now();

  return { draftId, recipients, subject, body, updatedAt };
}

function parseEmailContacts(raw: unknown): ConversationEmailContact[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const out: ConversationEmailContact[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    const email = typeof obj.email === 'string' ? obj.email.trim() : '';
    const conversationId =
      typeof obj.conversationId === 'string' ? obj.conversationId.trim() : '';
    if (!name || !email.includes('@') || !conversationId) {
      continue;
    }
    const updatedAt =
      typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt)
        ? obj.updatedAt
        : Date.now();
    out.push({ name, email, conversationId, updatedAt });
  }
  return out;
}
