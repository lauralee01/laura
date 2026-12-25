import { UserPreferencesService } from '../src/preferences/user-preferences.service';
import { chatTurn } from '../src/common/chat-turn';
import { publishDraft } from '../src/chat/tool-orchestrator/email/email-draft-create';
import { handlePendingEmailSendTurn } from '../src/chat/tool-orchestrator/email/email-send-flow';
import type { EmailService } from '../src/integrations/email/email.service';
import type { IntentEnvelope } from '../src/chat/intent/intent.types';
import { ChatHistoryService } from '../src/chat/chat-history.service';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { EmailStateService } from '../src/chat/email-state.service';
import { PendingStateService } from '../src/chat/pending-state.service';
import { PendingDocumentStore } from '../src/chat/pending-document.store';
import { PendingRequestService } from '../src/chat/pending-request.service';

const connectionString = process.env.PENDING_TEST_DATABASE_URL;
const databaseSuite = connectionString ? describe : describe.skip;

databaseSuite('PostgreSQL pending state', () => {
  const schema = 'pending_' + randomUUID().replaceAll('-', '');
  const db = new Pool({ connectionString });
  let scopedPool: Pool;
  let documents: PendingDocumentStore;
  let history: ChatHistoryService;
  let emailState: EmailStateService;
  let pendingState: PendingStateService;
  let requests: PendingRequestService;

  beforeAll(async () => {
    await db.query(`CREATE SCHEMA ${schema}`);
    await db.query(`CREATE TABLE ${schema}.user_preferences (
      user_id text PRIMARY KEY, pending_action jsonb, updated_at timestamptz DEFAULT now(),
      timezone text, location text, tone text DEFAULT 'warm', default_meeting_minutes integer DEFAULT 60
    )`);
    await db.query(`CREATE TABLE ${schema}.conversations (
      id uuid PRIMARY KEY, user_id text, title text, updated_at timestamptz DEFAULT now()
    )`);
    await db.query(`CREATE TABLE ${schema}.messages (
      id bigserial PRIMARY KEY, conversation_id uuid REFERENCES ${schema}.conversations(id) ON DELETE CASCADE,
      role text NOT NULL CHECK (role IN ('user','assistant')), content text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    const url = new URL(connectionString!);
    url.searchParams.set('options', '-c search_path=' + schema);
    scopedPool = new Pool({ connectionString: url.href });
    history = new ChatHistoryService(scopedPool);
    documents = new PendingDocumentStore(scopedPool);
    emailState = new EmailStateService(documents);
    pendingState = new PendingStateService(documents);
    requests = new PendingRequestService(pendingState);
  });

  afterAll(async () => {
    await scopedPool?.end();
    await db.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await db.end();
  });

  it('reads committed turns immediately in order and updates the sidebar', async () => {
    const user = randomUUID();
    const id = (await history.createEmptyConversation(user))!;
    await history.createEmptyConversation(user);
    await history.appendMessage(id, 'user', 'First question');
    await history.appendMessage(id, 'assistant', 'First answer');
    await history.appendMessage(id, 'user', 'Second question');
    await history.appendMessage(id, 'assistant', 'Second answer');
    expect(await history.listTurnsForLlm(id)).toEqual([
      { role: 'user', content: 'First question' },
      { role: 'assistant', content: 'First answer' },
      { role: 'user', content: 'Second question' },
      { role: 'assistant', content: 'Second answer' },
    ]);
    expect((await history.listConversations(user))[0]).toMatchObject({
      id,
      preview: 'First question',
    });
  });

  it('rolls back the sidebar update when a message insert fails', async () => {
    const user = randomUUID();
    const id = (await history.createEmptyConversation(user))!;
    await db.query(
      `UPDATE ${schema}.conversations SET updated_at='2000-01-01T00:00:00Z' WHERE id=$1`,
      [id],
    );
    await expect(
      history.appendMessage(id, 'invalid' as 'user', 'fail'),
    ).rejects.toMatchObject({ code: '23514' });
    expect((await history.listConversations(user))[0].updatedAt).toBe(
      '2000-01-01T00:00:00.000Z',
    );
    expect(await history.listMessages(id, 10)).toEqual([]);
    await history.deleteConversation(user, id);
    await expect(
      history.appendMessage(id, 'assistant', 'late'),
    ).rejects.toThrow('Conversation not found');
  });

  const base = {
    originalMessage: 'test',
    payload: {},
    missingSlots: [],
    collectedSlots: {},
  };

  it('keeps preferences and pending actions independent across concurrent writes', async () => {
    const preferences = new UserPreferencesService(scopedPool);
    const user = randomUUID();
    const settings = {
      timeZone: 'UTC',
      location: 'London',
      tone: 'concise',
      defaultMeetingMinutes: 45,
    };
    const webSearch = {
      type: 'web_search_missing_location',
      message: 'Weather?',
    } as const;
    const writingDesk = {
      type: 'writing_desk_awaiting_body',
      title: 'Notes',
      createdAt: Date.now(),
    } as const;
    await Promise.all([
      preferences.patchUserPrefs(user, settings),
      pendingState.setPendingAction(user, webSearch),
      pendingState.setWritingDeskPending(user, writingDesk),
    ]);
    expect(await preferences.getUserPrefs(user)).toEqual(settings);
    expect(await documents.getChatBootstrap(user)).toMatchObject({
      ...settings,
      webSearch,
      writingDesk,
    });
    await Promise.all([
      pendingState.clearPendingAction(user),
      preferences.patchUserPrefs(user, { location: null }),
    ]);
    expect(await documents.getChatBootstrap(user)).toMatchObject({
      ...settings,
      location: null,
      webSearch: null,
      writingDesk,
    });
  });

  it('uses the same defaults before and after creating pending state', async () => {
    const user = randomUUID();
    const settings = new UserPreferencesService(scopedPool);
    const defaults = await settings.getUserPrefs(user);
    expect(await documents.getChatBootstrap(user)).toMatchObject(defaults);
    await requests.setPending(user, { ...base, actionType: 'calendar_create' });
    expect(await settings.getUserPrefs(user)).toEqual(defaults);
    expect(await documents.getChatBootstrap(user)).toMatchObject({
      ...defaults,
      tools: { calendar_create: { actionType: 'calendar_create' } },
    });
  });

  it('preserves concurrent first writes, including separate tool and contact entries', async () => {
    const id = randomUUID();
    await Promise.all([
      emailState.setLastEmailDraft(id, {
        draftId: 'draft',
        recipients: [],
        subject: 'test',
        body: 'text',
      }),
      requests.setPending(id, { ...base, actionType: 'email_send' }),
      requests.setPending(id, { ...base, actionType: 'calendar_create' }),
      ...['Alice', 'Bob'].map((name) =>
        emailState.upsertEmailContact(id, 'chat', name, name + '@example.com'),
      ),
    ]);
    expect((await emailState.getLastEmailDraft(id))?.draftId).toBe('draft');
    expect(Object.keys(await requests.snapshotTools(id)).sort()).toEqual([
      'calendar_create',
      'email_send',
    ]);
    for (const name of ['Alice', 'Bob']) {
      expect((await emailState.findEmailContact(id, 'chat', name))?.name).toBe(
        name,
      );
    }
    await Promise.all([
      requests.clearPending(id, 'email_send'),
      emailState.clearLastEmailDraft(id),
    ]);
    expect(await emailState.getLastEmailDraft(id)).toBeNull();
    expect(Object.keys(await requests.snapshotTools(id))).toEqual([
      'calendar_create',
    ]);
  });

  it('keeps a renewal when pruning an expired bootstrap snapshot', async () => {
    const id = randomUUID();
    const actionType = 'email_send';
    await requests.setPending(id, { ...base, actionType, ttlMs: -1 });
    const stale = await pendingState.getToolPendingMap(id);
    expect(stale.email_send).toBeDefined();
    await requests.setPending(id, { ...base, actionType });
    await requests.activateToolsSnapshot(id, stale);
    expect(await requests.getPending(id, actionType)).toBeTruthy();
  });

  function scenario() {
    const user = randomUUID();
    const sendDraft = jest.fn().mockResolvedValue({ messageId: 'sent' });
    const draft = (draftId: string) => ({
      draftId,
      body: 'hello',
      recipients: [draftId + '@example.com'],
      subject: draftId,
    });
    const deps = {
      emailState,
      pendingRequestService: requests,
      emailService: {
        sendDraft,
        reviseDraftEmail: jest
          .fn()
          .mockResolvedValue({ ...draft('A'), body: 'changed' }),
      } as unknown as EmailService,
    };
    const publish = (conversationId: string) =>
      chatTurn.run({ conversationId }, () =>
        publishDraft(deps, user, 'draft', draft(conversationId)),
      );
    const respond = (
      conversationId: string,
      approvalId?: string,
      intent: IntentEnvelope['intent'] = 'email_send_confirm',
    ) =>
      chatTurn.run({ conversationId, approvalId }, () =>
        handlePendingEmailSendTurn(deps, user, 'yes', {
          version: 1,
          intent,
          confidence: 1,
          confidenceKnown: true,
          slots: {},
          missingSlots: [],
        }),
      );
    return { user, sendDraft, publish, respond };
  }

  it('isolates tabs and consumes the approved revision once under concurrent requests', async () => {
    const { user, sendDraft, publish, respond } = scenario();
    const [a, b] = await Promise.all([publish('A'), publish('B')]);
    await respond('B', a.approvalId);
    expect(sendDraft).not.toHaveBeenCalled();
    await Promise.all([respond('A', a.approvalId), respond('A', a.approvalId)]);
    expect(sendDraft).toHaveBeenCalledTimes(1);
    expect(sendDraft).toHaveBeenCalledWith(user, 'A');
    await respond('B', b.approvalId);
    expect(sendDraft).toHaveBeenLastCalledWith(user, 'B');
  });

  it('re-prompts after reload and rejects the old revision even with the same Gmail draft ID', async () => {
    const { sendDraft, publish, respond } = scenario();
    const a = await publish('A');
    const revised = await respond('A', a.approvalId, 'email_draft_revise');
    expect(revised).toMatchObject({
      confirmPrompt: { approvalId: expect.any(String) },
    });
    await respond('A', a.approvalId);
    const preview = await respond('A');
    expect(preview).toMatchObject({ text: expect.stringContaining('changed') });
    expect(sendDraft).not.toHaveBeenCalled();
    if (!preview || typeof preview === 'string') throw Error('Missing preview');
    await respond('A', preview.confirmPrompt?.approvalId);
    expect(sendDraft).toHaveBeenCalledTimes(1);
  });

  it('keeps cancelled drafts only in their own thread and rejects replay', async () => {
    const { user, sendDraft, publish, respond } = scenario();
    const a = await publish('A');
    await respond('A', a.approvalId, 'pending_cancel');
    await respond('A', a.approvalId);
    expect(sendDraft).not.toHaveBeenCalled();
    const remembered = (conversationId: string) =>
      chatTurn.run({ conversationId }, () =>
        emailState.getLastEmailDraft(user),
      );
    expect(await remembered('B')).toBeNull();
    expect(await remembered('A')).toMatchObject({ draftId: 'A' });
  });

  it('does not retry an ambiguous Gmail outcome', async () => {
    const { sendDraft, publish, respond } = scenario();
    const a = await publish('A');
    sendDraft.mockRejectedValueOnce(new Error('timeout'));
    expect(await respond('A', a.approvalId)).toMatch(/check gmail/i);
    await respond('A', a.approvalId);
    expect(sendDraft).toHaveBeenCalledTimes(1);
  });

  it('rejects a deleted thread even when a newer thread exists', async () => {
    const { user, publish } = scenario();
    const deleted = await history.ensureConversation(user);
    await publish(deleted!);
    await history.deleteConversation(user, deleted!);
    expect(
      await chatTurn.run({ conversationId: deleted! }, () =>
        emailState.getLastEmailDraft(user),
      ),
    ).toBeNull();
    await history.ensureConversation(user);
    await expect(history.ensureConversation(user, deleted!)).rejects.toThrow(
      'Conversation not found',
    );
  });
});
