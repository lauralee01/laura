import express from 'express';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { ChatController } from './chat.controller';
import type { ChatService } from './chat.service';
import type { ChatHistoryService } from './chat-history.service';
import type { AccountabilityNudgeService } from './accountability-nudge.service';

it('aborts the turn when the HTTP client closes after the first reply token', async () => {
  let stopped!: () => void;
  const closed = new Promise<void>((resolve) => {
    stopped = resolve;
  });
  let active: AbortSignal | undefined;
  const replyTo: ChatService['replyTo'] = async (
    _user,
    _message,
    _history,
    _id,
    emit,
    signal,
  ) => {
    active = signal;
    signal!.addEventListener('abort', stopped, { once: true });
    emit!('first');
    await closed;
    return { reply: 'first' };
  };
  const controller = new ChatController(
    { replyTo } as ChatService,
    {} as ChatHistoryService,
    {} as AccountabilityNudgeService,
  );
  const app = express();
  app.post('/stream', express.json(), (req, res) => {
    Object.assign(req, { authUser: { id: 'test-user' } });
    return controller.chatStream(req, res, req.body as { message: string });
  });
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;
    const client = new AbortController();
    const response = await fetch(`http://127.0.0.1:${port}/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'hello' }),
      signal: client.signal,
    });
    const reader = response
      .body!.pipeThrough(new TextDecoderStream())
      .getReader();
    let received = '';
    while (!received.includes('"chunk":"first"')) {
      const { done, value } = await reader.read();
      if (done) throw new Error('Stream ended before the first token');
      received += value;
    }
    expect(active?.aborted).toBe(false);
    client.abort();
    await closed;
    expect(active?.aborted).toBe(true);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
