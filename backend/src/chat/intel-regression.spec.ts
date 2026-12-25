import { PendingDocumentStore } from './pending-document.store';
import { PendingStateService } from './pending-state.service';
import { EmailStateService } from './email-state.service';
import { ChatContextService } from './chat-context.service';
import { ChatPendingService } from './chat-pending.service';
import { Test, TestingModule } from '@nestjs/testing';
import { ChatService } from './chat.service';
import { LlmService } from '../llm/llm.service';
import { MemoryService } from '../memory/memory.service';
import { ToolOrchestratorService } from './tool-orchestrator';
import { MemoryPersistenceService } from './memory-persistence.service';
import { ChatHistoryService } from './chat-history.service';
import { PendingRequestService } from './pending-request.service';
import { UserPreferencesService } from '../preferences/user-preferences.service';
import { IntentShadowService, IntentRouterService } from './intent';
import { GoogleOAuthService } from '../integrations/google/google-oauth.service';
import { AuthService } from '../auth/auth.service';
import { EmailToolHandler } from './tool-orchestrator/email/email-tool.handler';
import { EmailService } from '../integrations/email/email.service';
import { ToolRoutingService } from './tool-routing.service';
import type { IntentEnvelope } from './intent/intent.types';
import type { ToolPendingMap } from './user-pending.types';

function envelope(
  intent: IntentEnvelope['intent'],
  slots: Record<string, unknown> = {},
  confidence = 0.9,
): IntentEnvelope {
  return {
    version: 1,
    intent,
    confidence,
    confidenceKnown: true,
    missingSlots: [],
    slots,
  };
}

describe('chat pipeline intelligence regressions', () => {
  let chat: ChatService;
  let module: TestingModule;
  let classify: jest.Mock;
  let searchMemories: jest.Mock;
  let clearMany: jest.Mock;
  let snapshotTools: jest.Mock;
  let handleWebSearchIntent: jest.Mock;
  let handleCalendarCreateIntent: jest.Mock;
  let isConnected: jest.Mock;
  let llmGenerate: jest.Mock;
  let writeExtracted: jest.Mock;
  let toolPending: ToolPendingMap;

  beforeEach(async () => {
    classify = jest.fn();
    searchMemories = jest.fn().mockResolvedValue([]);
    clearMany = jest.fn().mockResolvedValue(undefined);
    toolPending = {};
    snapshotTools = jest.fn(async () => ({ ...toolPending }));
    handleWebSearchIntent = jest.fn().mockResolvedValue({
      kind: 'reply',
      text: 'Here is the weather outlook.',
    });
    handleCalendarCreateIntent = jest.fn().mockResolvedValue({
      kind: 'reply',
      text: 'Done — I added it to your Google Calendar.',
      receipt: {
        kind: 'calendar_created',
        title: 'Event added to Calendar',
        detail: 'Send invoice · 2026-11-21T17:00:00 – 2026-11-21T17:30:00',
      },
    });
    isConnected = jest.fn().mockResolvedValue(true);
    llmGenerate = jest
      .fn()
      .mockResolvedValue('Could you tell me which calendar event you mean?');
    writeExtracted = jest.fn().mockResolvedValue(undefined);

    module = await Test.createTestingModule({
      providers: [
        ChatService,
        ChatContextService,
        ChatPendingService,
        ToolRoutingService,
        {
          provide: LlmService,
          useValue: {
            generate: llmGenerate,
            generateStream: jest.fn(),
          },
        },
        {
          provide: MemoryService,
          useValue: { searchMemories },
        },
        {
          provide: AuthService,
          useValue: {
            getUser: jest.fn().mockResolvedValue({
              id: 'test-user',
              email: 'laura@example.com',
            }),
          },
        },
        {
          provide: ToolOrchestratorService,
          useValue: {
            handleWebSearchIntent,
            handleCalendarListIntent: jest.fn(),
            handleCalendarCreateIntent,
            handleCalendarMutationIntent: jest.fn(),
            handleEmailDraftIntent: jest.fn(),
            handleEmailDraftFollowUp: jest.fn(),
            handleMorningBriefingIntent: jest.fn(),
            handlePendingEmailSendTurn: jest.fn().mockResolvedValue(null),
            tryLlmRoutedEmail: jest.fn().mockResolvedValue(null),
            tryHandle: jest.fn().mockResolvedValue(null),
          },
        },
        {
          provide: MemoryPersistenceService,
          useValue: { writeExtractedMemoriesIfAny: writeExtracted },
        },
        {
          provide: ChatHistoryService,
          useValue: {
            ensureConversation: jest.fn().mockResolvedValue('conv-1'),
            listTurnsForLlm: jest.fn().mockResolvedValue([]),
            appendMessage: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: PendingRequestService,
          useValue: {
            snapshotTools,
            activateToolsSnapshot: jest.fn(
              async (_sid: string, tools: typeof toolPending) => tools,
            ),
            clearMany,
            clearPending: jest.fn(),
            getPending: jest.fn().mockResolvedValue(null),
            setPending: jest.fn(),
          },
        },
        {
          provide: PendingDocumentStore,
          useValue: {
            getChatBootstrap: jest.fn(async () => ({
              timeZone: 'America/Chicago',
              location: null,
              tone: 'warm',
              defaultMeetingMinutes: 60,
              webSearch: null,
              writingDesk: null,
              tools: { ...toolPending },
            })),
          },
        },
        {
          provide: UserPreferencesService,
          useValue: {
            getTimeZone: jest.fn().mockResolvedValue('America/Chicago'),
            setLocation: jest.fn(),
          },
        },
        {
          provide: PendingStateService,
          useValue: {
            clearWritingDeskPending: jest.fn(),
            clearPendingAction: jest.fn(),
            setPendingAction: jest.fn(),
          },
        },
        {
          provide: IntentShadowService,
          useValue: {
            maybeLogLlmIntent: jest.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: IntentRouterService,
          useValue: {
            classify,
            getToolRoutingMinConfidence: () => 0.6,
          },
        },
        {
          provide: GoogleOAuthService,
          useValue: { isConnected },
        },
      ],
    }).compile();

    chat = module.get(ChatService);
  });

  it('waits for the user insert before routing and the reply insert before completion', async () => {
    classify.mockResolvedValue(envelope('calendar_create'));
    const append = jest.mocked(module.get(ChatHistoryService).appendMessage);
    let saveUser!: () => void;
    let saveReply!: () => void;
    append
      .mockReturnValueOnce(
        new Promise<void>((resolve) => {
          saveUser = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise<void>((resolve) => {
          saveReply = resolve;
        }),
      );
    const finished = jest.fn();
    const turn = chat
      .replyTo('u', 'Schedule lunch', [], 'conv-1', jest.fn())
      .then(finished);
    await new Promise((resolve) => setImmediate(resolve));
    expect(classify).toHaveBeenCalled();
    expect(append).toHaveBeenCalledWith('conv-1', 'user', 'Schedule lunch');
    expect(handleCalendarCreateIntent).not.toHaveBeenCalled();
    saveUser();
    await new Promise((resolve) => setImmediate(resolve));
    expect(handleCalendarCreateIntent).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenLastCalledWith(
      'conv-1',
      'assistant',
      expect.any(String),
    );
    expect(finished).not.toHaveBeenCalled();
    saveReply();
    await turn;
    expect(finished).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledTimes(2);
  });

  it('never executes an action if the user insert fails', async () => {
    classify.mockResolvedValue(envelope('calendar_create'));
    jest
      .mocked(module.get(ChatHistoryService).appendMessage)
      .mockRejectedValueOnce(new Error('database offline'));
    await expect(chat.replyTo('u', 'Schedule lunch', [])).rejects.toThrow(
      'No action was taken',
    );
    expect(handleCalendarCreateIntent).not.toHaveBeenCalled();
    expect(llmGenerate).not.toHaveBeenCalled();
  });

  it('keeps a completed action receipt if the assistant insert fails', async () => {
    classify.mockResolvedValue(envelope('calendar_create'));
    jest
      .mocked(module.get(ChatHistoryService).appendMessage)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('database offline'));
    const result = await chat.replyTo('u', 'Schedule lunch', []);
    expect(handleCalendarCreateIntent).toHaveBeenCalledTimes(1);
    expect(result.receipt?.kind).toBe('calendar_created');
    expect(result.historyWarning).toMatch(/chat history/);
    expect(result.reply).toMatch(/Google Calendar/);
  });

  it('does not dispatch an action when stopped during classification', async () => {
    const abort = new AbortController();
    classify.mockImplementation(async () => {
      abort.abort();
      return envelope('calendar_create');
    });
    const result = await chat.replyTo(
      'u',
      'Schedule lunch',
      [],
      undefined,
      jest.fn(),
      abort.signal,
    );
    expect(result.reply).toBe('');
    expect(handleCalendarCreateIntent).not.toHaveBeenCalled();
    expect(module.get(ChatHistoryService).appendMessage).toHaveBeenCalledTimes(
      1,
    );
    expect(writeExtracted).not.toHaveBeenCalled();
  });

  it('keeps a completed action when stopped after dispatch', async () => {
    const abort = new AbortController();
    classify.mockResolvedValue(envelope('calendar_create'));
    handleCalendarCreateIntent.mockImplementation(async () => {
      abort.abort();
      return {
        kind: 'reply',
        text: 'Scheduled',
        receipt: { kind: 'calendar_created', title: 'Scheduled' },
      };
    });
    const chunk = jest.fn();
    const result = await chat.replyTo(
      'u',
      'Schedule lunch',
      [],
      undefined,
      chunk,
      abort.signal,
    );
    expect(result.receipt?.kind).toBe('calendar_created');
    expect(chunk).not.toHaveBeenCalled();
    expect(
      module.get(ChatHistoryService).appendMessage,
    ).toHaveBeenLastCalledWith('conv-1', 'assistant', 'Scheduled');
    expect(writeExtracted).not.toHaveBeenCalled();
  });

  it('persists only the visible part of a stopped reply', async () => {
    classify.mockResolvedValue(envelope('general_chat'));
    const abort = new AbortController();
    const chunk = jest.fn();
    jest
      .mocked(module.get(LlmService).generateStream)
      .mockImplementation(async (_, emit) => {
        emit('visible');
        abort.abort();
        emit('hidden');
        return 'visiblehidden';
      });
    const result = await chat.replyTo(
      'u',
      'Tell me a story',
      undefined,
      undefined,
      chunk,
      abort.signal,
    );
    expect(result.reply).toBe('visible');
    expect(chunk).toHaveBeenCalledTimes(1);
    expect(
      module.get(ChatHistoryService).appendMessage,
    ).toHaveBeenLastCalledWith('conv-1', 'assistant', 'visible');
  });

  it('resumes a location search without repeating streamed text', async () => {
    classify.mockResolvedValue(envelope('general_chat'));
    const documents = module.get(PendingDocumentStore);
    jest.mocked(documents.getChatBootstrap).mockResolvedValueOnce({
      ...(await documents.getChatBootstrap('u')),
      webSearch: { type: 'web_search_missing_location', message: 'Weather?' },
    });
    handleWebSearchIntent.mockImplementation(
      async (
        _id: string,
        _message: string,
        _intent: IntentEnvelope,
        emit: (text: string) => void,
      ) => {
        emit('Sunny');
        return { kind: 'reply', text: 'Sunny', streamed: true };
      },
    );
    const chunk = jest.fn();
    const result = await chat.replyTo(
      'u',
      ' London ',
      undefined,
      undefined,
      chunk,
    );
    expect(module.get(UserPreferencesService).setLocation).toHaveBeenCalledWith(
      'u',
      'London',
    );
    expect(chunk).toHaveBeenCalledTimes(1);
    expect(result.reply).toBe('Sunny');
    expect(
      module.get(ChatHistoryService).appendMessage,
    ).toHaveBeenLastCalledWith('conv-1', 'assistant', 'Sunny');
    expect(writeExtracted).not.toHaveBeenCalled();
  });

  it('resumes a writing desk draft and returns its receipt', async () => {
    classify.mockResolvedValue(envelope('general_chat'));
    const documents = module.get(PendingDocumentStore);
    jest.mocked(documents.getChatBootstrap).mockResolvedValueOnce({
      ...(await documents.getChatBootstrap('u')),
      writingDesk: {
        type: 'writing_desk_awaiting_body',
        title: 'Notes',
        createdAt: 1,
      },
    });
    const receipt = { kind: 'writing_draft_saved', title: 'Notes' };
    const save = jest.fn().mockResolvedValue({ text: 'Saved', receipt });
    module.get(ToolOrchestratorService).handleWritingDeskSaveIntent = save;
    const chunk = jest.fn();
    const result = await chat.replyTo(
      'u',
      'My draft',
      undefined,
      undefined,
      chunk,
    );
    expect(save).toHaveBeenCalledWith(
      'u',
      'My draft',
      expect.objectContaining({
        slots: expect.objectContaining({ title: 'Notes', body: 'My draft' }),
      }),
    );
    expect(result.receipt).toEqual(receipt);
    expect(chunk).toHaveBeenCalledWith('Saved');
    expect(llmGenerate).not.toHaveBeenCalled();
  });

  it('routes calendar_create reminders through the create handler with a receipt', async () => {
    classify.mockResolvedValue(
      envelope('calendar_create', { titleHint: 'Send invoice' }),
    );

    const result = await chat.replyTo(
      'sess-1',
      'Remind me Friday to send the invoice',
      [],
    );

    expect(handleCalendarCreateIntent).toHaveBeenCalled();
    expect(result.reply).toContain('Google Calendar');
    expect(result.receipt?.kind).toBe('calendar_created');
    expect(llmGenerate).not.toHaveBeenCalled();
  });

  it('honestly declines calendar_create reminders when Google is disconnected', async () => {
    isConnected.mockResolvedValue(false);
    classify.mockResolvedValue(
      envelope('calendar_create', { titleHint: 'Outlier screenings' }),
    );

    const result = await chat.replyTo(
      'sess-1',
      'Add a todo for The Outlier screenings Tuesday evening',
      [],
    );

    expect(handleCalendarCreateIntent).not.toHaveBeenCalled();
    expect(result.reply).toMatch(/not connected/i);
    expect(result.reply).toMatch(/separate to-do list/i);
    expect(result.reply).toMatch(/Connect Google/i);
    expect(result.receipt).toBeUndefined();
    expect(llmGenerate).not.toHaveBeenCalled();
  });

  it('keeps general_chat anti-hallucination guidance for fake todos', async () => {
    classify.mockResolvedValue(envelope('general_chat', {}));
    llmGenerate.mockResolvedValue(
      "I don't keep a separate to-do list — want this on your calendar?",
    );

    await chat.replyTo(
      'sess-1',
      'A to-do list and a reminder would be great',
      [],
    );

    expect(llmGenerate).toHaveBeenCalled();
    const systemPrompt = llmGenerate.mock.calls[0][0].systemPrompt as string;
    expect(systemPrompt).toMatch(/separate to-do list/i);
    expect(systemPrompt).toMatch(/Do not invent that you already completed/i);
  });

  it('clears calendar pending when Stage-1 switches to web_search', async () => {
    toolPending = {
      calendar_delete: {
        actionType: 'calendar_delete',
        originalMessage: 'delete dentist',
        payload: { phase: 'confirm' },
        missingSlots: ['confirmation'],
        collectedSlots: {},
        createdAt: 1,
        expiresAt: Date.now() + 60_000,
      },
    };

    classify.mockResolvedValue(
      envelope('web_search', { query: 'weather in Chicago' }),
    );

    const result = await chat.replyTo('sess-1', "what's the weather?", []);

    expect(clearMany).toHaveBeenCalledWith('sess-1', ['calendar_delete']);
    expect(handleWebSearchIntent).toHaveBeenCalled();
    expect(result.reply).toContain('weather');
    expect(llmGenerate).not.toHaveBeenCalled();
  });

  it('routes clarify to the chat LLM, not the canned rephrase', async () => {
    classify.mockResolvedValue(envelope('clarify', {}, 0.2));

    const result = await chat.replyTo('sess-1', 'do the thing', []);

    expect(llmGenerate).toHaveBeenCalled();
    expect(result.reply).toBe(
      'Could you tell me which calendar event you mean?',
    );
    expect(result.reply).not.toMatch(/did not fully catch that/i);
  });

  it('retrieves memory only when slots.needsMemory is true', async () => {
    classify.mockResolvedValue(envelope('general_chat', { needsMemory: true }));
    searchMemories.mockResolvedValue([
      {
        id: 1,
        content: 'Prefers short answers',
        createdAt: new Date().toISOString(),
        distance: 0.1,
      },
    ]);

    await chat.replyTo(
      'sess-1',
      'Remind me what I said about interview prep',
      [],
    );

    expect(searchMemories).toHaveBeenCalledWith({
      userId: 'sess-1',
      query: 'Remind me what I said about interview prep',
      topK: 3,
    });
    expect(llmGenerate).toHaveBeenCalled();
    const generateArg = llmGenerate.mock.calls[0][0];
    expect(generateArg.thinkingBudget).toBe(0);
    const systemPrompt = generateArg.systemPrompt as string;
    expect(systemPrompt).toContain('Prefers short answers');
    expect(systemPrompt).toContain('look up live information');
    expect(systemPrompt).not.toMatch(/cannot verify live information/i);
  });

  it('skips memory retrieve when needsMemory is absent', async () => {
    classify.mockResolvedValue(envelope('general_chat', {}));

    await chat.replyTo('sess-1', 'Explain recursion simply', []);

    expect(searchMemories).not.toHaveBeenCalled();
  });
});

describe('email draft without @ gate', () => {
  let handler: EmailToolHandler;
  let setPending: jest.Mock;
  let generate: jest.Mock;
  let findEmailContact: jest.Mock;

  beforeEach(async () => {
    setPending = jest.fn().mockResolvedValue(undefined);
    findEmailContact = jest.fn().mockResolvedValue(null);
    generate = jest.fn().mockResolvedValue(
      JSON.stringify({
        recipients: [],
        recipientName: 'Jane',
        subject: null,
        tone: null,
        context: 'about the offer',
      }),
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmailToolHandler,
        {
          provide: LlmService,
          useValue: { generate },
        },
        {
          provide: EmailService,
          useValue: { draftEmail: jest.fn() },
        },
        {
          provide: PendingRequestService,
          useValue: {
            getPending: jest.fn().mockResolvedValue(null),
            setPending,
            clearPending: jest.fn(),
          },
        },
        {
          provide: EmailStateService,
          useValue: {
            getLastEmailDraft: jest.fn().mockResolvedValue(null),
            setLastEmailDraft: jest.fn(),
            clearLastEmailDraft: jest.fn(),
            findEmailContact,
            upsertEmailContact: jest.fn(),
          },
        },
      ],
    }).compile();

    handler = module.get(EmailToolHandler);
  });

  it('keeps name + body and asks for address when message has no @', async () => {
    const reply = await handler.handleEmailDraftIntent(
      'sess-1',
      'Email Jane about the offer',
      envelope('email_draft', {
        recipient: 'Jane',
        body: 'about the offer',
      }),
      'conv-1',
    );

    expect(reply).toMatch(/Jane/i);
    expect(reply).toMatch(/email address/i);
    expect(setPending).toHaveBeenCalled();
    const pendingArg = setPending.mock.calls[0][1];
    expect(pendingArg.payload.recipientName).toBe('Jane');
    expect(pendingArg.payload.context).toBe('about the offer');
    expect(pendingArg.missingSlots).toEqual(['recipientEmail']);
    /*
     * Slots already filled body + name, so extract LLM is not required.
     */
    expect(generate).not.toHaveBeenCalled();
  });

  it('still extracts name + context when Stage-1 slots are empty', async () => {
    const reply = await handler.handleEmailDraftIntent(
      'sess-1',
      'Email Jane about the offer',
      envelope('email_draft', {}),
      'conv-1',
    );

    expect(generate).toHaveBeenCalled();
    expect(reply).toMatch(/Jane/i);
    const pendingArg = setPending.mock.calls[0][1];
    expect(pendingArg.payload.recipientName).toBe('Jane');
    expect(pendingArg.payload.context).toBe('about the offer');
  });
});

describe('same-conversation email contact reuse', () => {
  let handler: EmailToolHandler;
  let setPending: jest.Mock;
  let clearPending: jest.Mock;
  let getPending: jest.Mock;
  let findEmailContact: jest.Mock;
  let upsertEmailContact: jest.Mock;
  let draftEmail: jest.Mock;

  beforeEach(async () => {
    setPending = jest.fn().mockResolvedValue(undefined);
    clearPending = jest.fn().mockResolvedValue(undefined);
    getPending = jest.fn().mockResolvedValue(null);
    findEmailContact = jest.fn().mockResolvedValue(null);
    upsertEmailContact = jest.fn().mockResolvedValue(undefined);
    draftEmail = jest.fn().mockResolvedValue({
      draftId: 'draft-1',
      recipients: ['jane@example.com'],
      subject: 'Offer',
      body: 'Hello Jane',
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EmailToolHandler,
        {
          provide: LlmService,
          useValue: { generate: jest.fn() },
        },
        {
          provide: EmailService,
          useValue: { draftEmail },
        },
        {
          provide: PendingRequestService,
          useValue: {
            getPending,
            setPending,
            clearPending,
          },
        },
        {
          provide: EmailStateService,
          useValue: {
            getLastEmailDraft: jest.fn().mockResolvedValue(null),
            setLastEmailDraft: jest.fn(),
            clearLastEmailDraft: jest.fn(),
            findEmailContact,
            upsertEmailContact,
          },
        },
      ],
    }).compile();

    handler = module.get(EmailToolHandler);
  });

  it('offers confirm chips when this conversation already knows the name', async () => {
    findEmailContact.mockResolvedValue({
      name: 'Jane',
      email: 'jane@example.com',
      conversationId: 'conv-1',
      updatedAt: Date.now(),
    });

    const reply = await handler.handleEmailDraftIntent(
      'sess-1',
      'Email Jane about the offer',
      envelope('email_draft', {
        recipient: 'Jane',
        body: 'about the offer',
      }),
      'conv-1',
    );

    expect(draftEmail).not.toHaveBeenCalled();
    expect(reply).toEqual(
      expect.objectContaining({
        text: expect.stringMatching(/jane@example\.com/i),
        confirmPrompt: expect.objectContaining({
          kind: 'email_recipient',
          confirmLabel: 'Use',
        }),
      }),
    );
    const pendingArg = setPending.mock.calls[0][1];
    expect(pendingArg.missingSlots).toEqual(['confirmation']);
    expect(pendingArg.payload.recipients).toEqual(['jane@example.com']);
  });

  it('creates the draft after the user confirms the remembered address', async () => {
    getPending.mockResolvedValue({
      actionType: 'email_draft',
      originalMessage: 'Email Jane about the offer',
      payload: {
        recipients: ['jane@example.com'],
        recipientName: 'Jane',
        context: 'about the offer',
        subject: undefined,
        tone: undefined,
      },
      missingSlots: ['confirmation'],
      collectedSlots: {},
      createdAt: 1,
      expiresAt: 2,
    });

    const reply = await handler.handleEmailDraftIntent(
      'sess-1',
      'yes',
      envelope('pending_confirm', {}),
      'conv-1',
    );

    expect(draftEmail).toHaveBeenCalled();
    expect(upsertEmailContact).toHaveBeenCalledWith(
      'sess-1',
      'conv-1',
      'Jane',
      'jane@example.com',
    );
    expect(reply).toEqual(
      expect.objectContaining({
        receipt: expect.objectContaining({ kind: 'email_draft' }),
      }),
    );
  });

  it('overrides the remembered address when the user pastes a new @', async () => {
    getPending.mockResolvedValue({
      actionType: 'email_draft',
      originalMessage: 'Email Jane about the offer',
      payload: {
        recipients: ['jane@example.com'],
        recipientName: 'Jane',
        context: 'about the offer',
      },
      missingSlots: ['confirmation'],
      collectedSlots: {},
      createdAt: 1,
      expiresAt: 2,
    });

    draftEmail.mockResolvedValue({
      draftId: 'draft-2',
      recipients: ['other@example.com'],
      subject: 'Offer',
      body: 'Hello',
    });

    await handler.handleEmailDraftIntent(
      'sess-1',
      'use other@example.com instead',
      envelope('email_draft', {}),
      'conv-1',
    );

    expect(draftEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        recipients: ['other@example.com'],
      }),
    );
    expect(upsertEmailContact).toHaveBeenCalledWith(
      'sess-1',
      'conv-1',
      'Jane',
      'other@example.com',
    );
  });
});
