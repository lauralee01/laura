import { randomUUID } from 'node:crypto';
import type { EmailService } from '../../../integrations/email/email.service';
import {
  EMAIL_SEND_CONFIRM_PROMPT,
  toolOk,
  type ToolReplyInput,
} from '../../action-receipt.types';
import type { PendingRequestService } from '../../pending-request.service';
import type { UserPreferencesService } from '../../user-preferences.service';
import type { PendingEmailSendPayload } from '../tool-orchestrator.types';
import { formatToolFailureMessage } from '../tool-orchestrator.utils';
import type { CreateGmailDraftArgs } from './email-draft.types';

export type EmailDraftCreateDeps = {
  emailService: EmailService;
  pendingRequestService: PendingRequestService;
  userPreferences: UserPreferencesService;
};

export async function publishDraft(
  deps: EmailDraftCreateDeps,
  userId: string,
  originalMessage: string,
  draft: PendingEmailSendPayload,
) {
  const approvalId = randomUUID();
  await deps.pendingRequestService.setPending<PendingEmailSendPayload>(userId, {
    actionType: 'email_send',
    approvalId,
    originalMessage,
    payload: {
      draftId: draft.draftId,
      recipients: draft.recipients,
      subject: draft.subject,
      body: draft.body,
    },
    missingSlots: ['confirmation'],
    collectedSlots: {},
  });
  return { ...EMAIL_SEND_CONFIRM_PROMPT, approvalId };
}

export async function createGmailDraft(
  deps: EmailDraftCreateDeps,
  userId: string,
  originalMessage: string,
  args: CreateGmailDraftArgs,
  conversationId?: string,
): Promise<ToolReplyInput> {
  try {
    if (args.recipientName && args.recipients[0]) {
      await deps.userPreferences.upsertEmailContact(
        userId,
        conversationId,
        args.recipientName,
        args.recipients[0],
      );
    }

    const draft = await deps.emailService.draftEmail({
      userId,
      recipients: args.recipients,
      subject: args.subject,
      tone: args.tone,
      context: args.context,
    });

    const prompt = await publishDraft(deps, userId, originalMessage, draft);

    const text =
      `I drafted this email in Gmail.\n\n` +
      `To: ${draft.recipients.join(', ')}\n` +
      `Subject: ${draft.subject}\n\n` +
      `${draft.body}\n\n` +
      `---\n` +
      `Want me to send it? Reply send or yes, or tell me what you’d like changed.`;

    return toolOk(
      text,
      {
        kind: 'email_draft',
        title: 'Draft saved in Gmail',
        detail: `To: ${draft.recipients.join(', ')} · Subject: ${draft.subject}`,
      },
      prompt,
    );
  } catch (e: unknown) {
    return formatToolFailureMessage('create the Gmail draft', e);
  }
}
