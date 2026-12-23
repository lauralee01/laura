import { expect, test } from '@playwright/test';
import {
  appendReplyChunk,
  appendUserTurn,
  finishReply,
  markIncomplete,
} from '../src/features/chat/lib/stream-messages';

const receipt = { kind: 'email_sent', title: 'Sent' } as const;

test('chunks build one reply without changing earlier snapshots', () => {
  const pending = appendUserTurn([], 'Send it');
  const partial = appendReplyChunk(pending, 'Email ');
  const full = appendReplyChunk(partial, 'sent');
  const done = finishReply(full, { receipt });
  expect(pending).toHaveLength(1);
  expect(partial[1].content).toBe('Email ');
  expect(full[1]).toEqual({ role: 'assistant', content: 'Email sent' });
  expect(done).toEqual([pending[0], { ...full[1], receipt }]);
});

test('a new turn retires chips but leaves the original approval available', () => {
  const prompt = {
    kind: 'email_send', approvalId: 'revision-1',
    confirmLabel: 'Send', cancelLabel: 'Cancel',
    confirmText: 'Yes', cancelText: 'No',
  } as const;
  const preview = finishReply(
    appendReplyChunk(appendUserTurn([], 'Draft it'), 'Ready'),
    { confirmPrompt: prompt },
  );
  const next = appendUserTurn(preview, 'Yes');
  expect(next[1].confirmPrompt).toBeUndefined();
  expect(preview[1].confirmPrompt).toEqual(prompt);
});

test('incomplete turns mark the visible message and keep receipts on replies only', () => {
  const pending = appendUserTurn([], 'Send');
  expect(markIncomplete(pending, 'stopped')).toEqual([
    { ...pending[0], stopped: true },
  ]);
  expect(markIncomplete(pending, 'interrupted', receipt)).toEqual([
    { ...pending[0], interrupted: true },
  ]);
  const partial = appendReplyChunk(pending, 'Sent');
  expect(markIncomplete(partial, 'interrupted', receipt)).toEqual([
    pending[0], { ...partial[1], interrupted: true, receipt },
  ]);
});
