import { chatTurn } from '../common/chat-turn';
import { LlmService, LlmToolError, type GenerateInput } from './llm.service';

const input: GenerateInput = {
  systemPrompt: 'System',
  userMessage: 'Next',
  history: [{ role: 'assistant', content: 'Earlier' }],
  temperature: 0,
  thinkingBudget: 0,
  responseMimeType: 'application/json',
};
const candidate = (text: string) => ({
  candidates: [{ content: { parts: [{ text }] } }],
});
const event = (text: string, finishReason?: string) =>
  'data: ' +
  JSON.stringify({
    candidates: [{ ...candidate(text).candidates[0], finishReason }],
  });

describe('LlmService', () => {
  const service = new LlmService();
  let http: jest.SpiedFunction<typeof fetch>;
  beforeEach(() => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      GEMINI_API_KEY: 'fake',
      GEMINI_MODEL: 'primary',
      GEMINI_FALLBACK_MODEL: 'backup',
    });
    http = jest
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('Unexpected request'));
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('uses identical contents and generation settings for both endpoints', async () => {
    http
      .mockResolvedValueOnce(Response.json(candidate(' ok ')))
      .mockResolvedValueOnce(new Response(event('ok', 'STOP')));
    await expect(service.generate(input)).resolves.toBe('ok');
    await expect(service.generateStream(input, jest.fn())).resolves.toBe('ok');
    const [plain, stream] = http.mock.calls;
    expect(stream[1]?.body).toEqual(plain[1]?.body);
    expect(JSON.parse(plain[1]?.body as string)).toEqual({
      systemInstruction: { parts: [{ text: 'System' }] },
      contents: [
        { role: 'model', parts: [{ text: 'Earlier' }] },
        { role: 'user', parts: [{ text: 'Next' }] },
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 2000,
        responseMimeType: 'application/json',
        thinkingConfig: { thinkingBudget: 0 },
      },
    });
  });
  it('retries once per model before returning a fallback reply', async () => {
    jest.useFakeTimers();
    for (const status of [429, 503, 502])
      http.mockResolvedValueOnce(new Response('', { status }));
    http.mockResolvedValueOnce(Response.json(candidate('Recovered')));
    const result = service.generate(input);
    await jest.advanceTimersByTimeAsync(600);
    await expect(result).resolves.toBe('Recovered');
    expect(
      http.mock.calls.map(([url]) =>
        new URL(url as string).pathname.split('/').pop(),
      ),
    ).toEqual([
      'primary:generateContent',
      'primary:generateContent',
      'backup:generateContent',
      'backup:generateContent',
    ]);
  });
  it('returns a friendly error after exhausting retries without repeating the primary as fallback', async () => {
    jest.useFakeTimers();
    process.env.GEMINI_FALLBACK_MODEL = 'primary';
    http.mockImplementation(async () => new Response('', { status: 429 }));
    const result = service.generate(input);
    await jest.advanceTimersByTimeAsync(300);
    await expect(result).resolves.toContain('too many requests');
    expect(http).toHaveBeenCalledTimes(2);
  });
  it('throws a typed tool error immediately on invalid requests', async () => {
    http.mockResolvedValueOnce(new Response('', { status: 400 }));
    const result = service.generate({ ...input, errorMode: 'throw' });
    await expect(result).rejects.toBeInstanceOf(LlmToolError);
    await expect(result).rejects.toMatchObject({ status: 400 });
    expect(http).toHaveBeenCalledTimes(1);
  });
  it('never replays a failed stream', async () => {
    http.mockResolvedValueOnce(new Response('', { status: 503 }));
    await expect(
      service.generateStream(input, jest.fn()),
    ).rejects.toMatchObject({ status: 503 });
    expect(http).toHaveBeenCalledTimes(1);
  });
  it('cancels an idle nested stream without waiting for another token', async () => {
    const abort = new AbortController();
    const cancel = jest.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(event('partial') + '\n'));
      },
      cancel,
    });
    http.mockResolvedValueOnce(new Response(body));
    const result = chatTurn.run(
      { conversationId: 'thread', signal: abort.signal },
      () =>
        service.generateStream(input, () => setImmediate(() => abort.abort())),
    );
    await expect(result).resolves.toBe('partial');
    expect(http.mock.calls[0][1]?.signal).toBe(abort.signal);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(body.locked).toBe(false);
  });

  it('does not start a retry or fallback after Stop', async () => {
    const abort = new AbortController();
    http.mockResolvedValueOnce(new Response('', { status: 503 }));
    const result = chatTurn.run(
      { conversationId: 'thread', signal: abort.signal },
      () => service.generate(input),
    );
    abort.abort();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(http.mock.calls[0][1]?.signal).toBe(abort.signal);
    expect(http).toHaveBeenCalledTimes(1);
  });

  it('stops between events in a single network read', async () => {
    const abort = new AbortController();
    const emit = jest.fn(() => abort.abort());
    http.mockResolvedValueOnce(
      new Response([event('first'), event('hidden'), ''].join('\n')),
    );
    await expect(
      service.generateStream(input, emit, abort.signal),
    ).resolves.toBe('first');
    expect(emit).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['missing final event', event('partial')],
    ['broken JSON', event('partial') + '\ndata: {\n' + event('rest', 'STOP')],
    ['output limit', event('partial', 'MAX_TOKENS')],
    ['empty body', ''],
  ])(
    'rejects incomplete generation (%s) without replaying it',
    async (_, raw) => {
      http.mockResolvedValueOnce(new Response(raw));
      const emit = jest.fn();
      await expect(service.generateStream(input, emit)).rejects.toThrow(
        /interrupted|length limit/,
      );
      if (raw) expect(emit.mock.calls).toEqual([['partial']]);
      expect(http).toHaveBeenCalledTimes(1);
    },
  );

  it('accepts a finish-only frame and ignores trailing data', async () => {
    http.mockResolvedValueOnce(
      new Response([event('ok'), event('', 'STOP'), event('extra')].join('\n')),
    );
    await expect(service.generateStream(input, jest.fn())).resolves.toBe('ok');
  });

  it('handles split Unicode and an unterminated last event', async () => {
    const raw = [event('café'), event(' 🌿', 'STOP')].join('\r\n');
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const byte of new TextEncoder().encode(raw))
          controller.enqueue(Uint8Array.of(byte));
        controller.close();
      },
    });
    http.mockResolvedValueOnce(new Response(body));
    await expect(service.generateStream(input, jest.fn())).resolves.toBe(
      'café 🌿',
    );
    expect(body.locked).toBe(false);
  });
});
