import { chatTurn } from '../../../common/chat-turn';
import type { EmailService } from '../../../integrations/email/email.service';
import {
  toolConfirm,
  toolOk,
  type ToolReplyInput,
} from '../../action-receipt.types';
import type {
  PendingRequest,
  PendingRequestService,
} from '../../pending-request.service';
import type { UserPreferencesService } from '../../user-preferences.service';
import type { PendingEmailSendPayload } from '../tool-orchestrator.types';
import { formatToolFailureMessage } from '../tool-orchestrator.utils';
import { publishDraft } from './email-draft-create';

const stale =
  'That draft has changed or was already handled. Check Gmail before trying again.';

export type EmailSendActionDeps = {
  emailService: EmailService;
  pendingRequestService: PendingRequestService;
  userPreferences: UserPreferencesService;
};

export async function cancelPendingSendKeepDraft(
  deps: EmailSendActionDeps,
  userId: string,
  pendingSend: PendingRequest<PendingEmailSendPayload>,
): Promise<ToolReplyInput> {
  if (
    !(await deps.userPreferences.claimEmailDraft(
      userId,
      pendingSend.payload.draftId,
      pendingSend.approvalId,
      true,
    ))
  )
    return stale;
  return (
    'No problem — I won’t send it. The draft is still saved in Gmail if you want to review it later. ' +
    'Say “delete the draft” if you want me to remove it from Gmail.'
  );
}

export async function deleteRememberedDraft(
  deps: EmailSendActionDeps,
  userId: string,
): Promise<ToolReplyInput> {
  const pendingSend =
    await deps.pendingRequestService.getPending<PendingEmailSendPayload>(
      userId,
      'email_send',
    );
  const remembered =
    pendingSend?.payload ??
    (await deps.userPreferences.getLastEmailDraft(userId));

  if (!remembered?.draftId) {
    return (
      'I don’t have a recent Gmail draft from this chat to delete. ' +
      'You can still remove drafts directly in Gmail.'
    );
  }

  try {
    if (
      !(await deps.userPreferences.claimEmailDraft(
        userId,
        remembered.draftId,
        pendingSend?.approvalId,
      ))
    )
      return stale;
    await deps.emailService.deleteDraft(userId, remembered.draftId);

    const to = remembered.recipients.join(', ');
    const subject = remembered.subject;
    const detailParts = [
      to ? `To: ${to}` : null,
      subject ? `Subject: ${subject}` : null,
    ].filter(Boolean);
    const text =
      `Done — I deleted that draft from Gmail` +
      (detailParts.length ? ` (${detailParts.join(' · ')})` : '') +
      '.';

    return toolOk(text, {
      kind: 'email_draft_deleted',
      title: 'Draft deleted from Gmail',
      detail: detailParts.join(' · ') || undefined,
    });
  } catch (e: unknown) {
    return formatToolFailureMessage('delete the Gmail draft', e);
  }
}

export async function sendPendingEmailDraftNow(
  deps: EmailSendActionDeps,
  userId: string,
  pendingSend: PendingRequest<PendingEmailSendPayload>,
): Promise<ToolReplyInput> {
  try {
    if (
      !pendingSend.approvalId ||
      chatTurn.getStore()?.approvalId !== pendingSend.approvalId ||
      !(await deps.userPreferences.claimEmailDraft(
        userId,
        pendingSend.payload.draftId,
        pendingSend.approvalId,
      ))
    )
      return stale;
    await deps.emailService.sendDraft(userId, pendingSend.payload.draftId);

    const to = pendingSend.payload.recipients.join(', ');
    const subject = pendingSend.payload.subject;
    const text =
      `Done — your email has been sent.\n\n` +
      `To: ${to}\n` +
      `Subject: ${subject}`;

    return toolOk(text, {
      kind: 'email_sent',
      title: 'Email sent',
      detail: `To: ${to} · Subject: ${subject}`,
    });
  } catch {
    return 'I couldn’t confirm delivery. Check Gmail’s Sent and Drafts folders before trying again.';
  }
}

export async function revisePendingEmailDraftNow(
  deps: EmailSendActionDeps,
  userId: string,
  pendingSend: PendingRequest<PendingEmailSendPayload>,
  message: string,
): Promise<ToolReplyInput> {
  try {
    if (
      !(await deps.userPreferences.claimEmailDraft(
        userId,
        pendingSend.payload.draftId,
        pendingSend.approvalId,
      ))
    )
      return stale;
    const revised = await deps.emailService.reviseDraftEmail({
      userId,
      draftId: pendingSend.payload.draftId,
      recipients: pendingSend.payload.recipients,
      currentSubject: pendingSend.payload.subject,
      currentBody: pendingSend.payload.body,
      revisionInstruction: message,
    });

    const prompt = await publishDraft(
      deps,
      userId,
      pendingSend.originalMessage,
      revised,
    );

    return toolConfirm(
      `I updated the draft for you.\n\n` +
        `To: ${revised.recipients.join(', ')}\n` +
        `Subject: ${revised.subject}\n\n` +
        `${revised.body}\n\n` +
        `---\n` +
        `Want me to send this version? Reply send or yes, or ask for another change.`,
      prompt,
    );
  } catch (e: unknown) {
    return formatToolFailureMessage('update the Gmail draft', e);
  }
}
