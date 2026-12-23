import type { StoredChatMessage } from '../chat-types';

type Transcript = StoredChatMessage[];
type ReplyMetadata = Pick<StoredChatMessage, 'receipt' | 'confirmPrompt'>;

export function appendUserTurn(messages: Transcript, content: string): Transcript {
  // A new answer retires the previous confirmation chips.
  return [
    ...messages.map((message) =>
      message.confirmPrompt ? { ...message, confirmPrompt: undefined } : message,
    ),
    { role: 'user', content },
  ];
}

export function appendReplyChunk(messages: Transcript, chunk: string): Transcript {
  const last = messages.at(-1);
  if (!last) return messages;
  if (last.role === 'user') {
    return [...messages, { role: 'assistant', content: chunk }];
  }
  return [...messages.slice(0, -1), { ...last, content: last.content + chunk }];
}

export function finishReply(messages: Transcript, metadata: ReplyMetadata): Transcript {
  const last = messages.at(-1);
  if (last?.role !== 'assistant') return messages;
  return [...messages.slice(0, -1), { ...last, ...metadata }];
}

export function markIncomplete(
  messages: Transcript,
  reason: 'stopped' | 'interrupted',
  receipt?: StoredChatMessage['receipt'],
): Transcript {
  const last = messages.at(-1);
  if (!last) return messages;
  return [
    ...messages.slice(0, -1),
    {
      ...last,
      [reason]: true,
      ...(receipt && last.role === 'assistant' ? { receipt } : {}),
    },
  ];
}
