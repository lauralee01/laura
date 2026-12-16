import { expect, test } from '@playwright/test';
import { readChatStream } from '../src/lib/chat/stream-parser';

function stream(text: string) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      // Split even a single UTF-8 character across network reads.
      for (const byte of new TextEncoder().encode(text)) {
        controller.enqueue(Uint8Array.of(byte));
      }
      controller.close();
    },
  });
}

test('decodes split events and metadata without a trailing newline', async () => {
  const receipt = {
    kind: 'email_draft',
    title: 'Draft ready',
    detail: 'Subject',
  };
  const confirmPrompt = {
    kind: 'email_send',
    approvalId: 'draft-revision-1',
    confirmLabel: 'Send',
    cancelLabel: 'Cancel',
    confirmText: 'yes',
    cancelText: 'no',
  };
  const events = [
    { started: true },
    { status: { label: '  Drafting  ' } },
    { chunk: 'Café ' },
    { chunk: '🌿' },
    { receipt },
    { done: true, conversationId: 'abc', confirmPrompt },
  ];
  const body = stream(
    ': keepalive\r\n' +
      events.map((event) => 'data: ' + JSON.stringify(event)).join('\r\n\r\n'),
  );
  const received: string[] = [];
  const result = await readChatStream(
    body,
    (text) => received.push(text),
    undefined,
    (status) => received.push(status),
  );
  expect(received).toEqual(['Drafting', 'Café ', '🌿']);
  expect(result).toEqual({ conversationId: 'abc', receipt, confirmPrompt });
  expect(body.locked).toBe(false);
});

test('preserves partial text without inventing a completion ID', async () => {
  const chunks: string[] = [];
  const result = await readChatStream(
    stream('data: {"chunk":"partial","conversationId":"abc"}'),
    (text) => chunks.push(text),
  );
  expect(chunks).toEqual(['partial']);
  expect(result.conversationId).toBeUndefined();
});

for (const [event, message] of [
  ['{"chunk":', 'Chat stream returned a malformed event.'],
  ['{"error":"Service unavailable"}', 'Service unavailable'],
]) {
  test('reports ' + message, async () => {
    await expect(
      readChatStream(stream('data: ' + event), () => {}),
    ).rejects.toThrow(message);
  });
}

test('aborting cancels the reader before another chunk is delivered', async () => {
  const controller = new AbortController();
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(reader) {
      reader.enqueue(new TextEncoder().encode('data: {"chunk":"first"}\n'));
    },
    cancel() {
      cancelled = true;
    },
  });
  await expect(
    readChatStream(body, () => controller.abort(), controller.signal),
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(cancelled).toBe(true);
  expect(body.locked).toBe(false);
});
