import { chatTurn } from '../../../common/chat-turn';
import {
  EMAIL_SEND_CONFIRM_PROMPT,
  toolConfirm,
  type ToolReplyInput,
} from '../../action-receipt.types';
import type {
  PendingRequest,
  PendingRequestService,
} from '../../pending-request.service';
import type { UserPreferencesService } from '../../user-preferences.service';
import type { IntentEnvelope } from '../../intent/intent.types';
import type { PendingEmailSendPayload } from '../tool-orchestrator.types';
import {
  cancelPendingSendKeepDraft,
  deleteRememberedDraft,
  revisePendingEmailDraftNow,
  sendPendingEmailDraftNow,
  type EmailSendActionDeps,
} from './email-send-actions';
import { isEmailDraftDeleteRequest } from './email-utils';

export type EmailSendFlowDeps = EmailSendActionDeps & {
  pendingRequestService: PendingRequestService;
  userPreferences: UserPreferencesService;
};

export async function handlePendingEmailSendTurn(
  deps: EmailSendFlowDeps,
  userId: string,
  message: string,
  envelope?: IntentEnvelope,
): Promise<ToolReplyInput | null> {
  const pendingSend =
    await deps.pendingRequestService.getPending<PendingEmailSendPayload>(
      userId,
      'email_send',
    );

  if (!pendingSend) return null;

  if (
    envelope?.intent === 'pending_cancel' ||
    isEmailDraftDeleteRequest(message, envelope)
  ) {
    if (isEmailDraftDeleteRequest(message, envelope)) {
      return deleteRememberedDraft(deps, userId);
    }
    return cancelPendingSendKeepDraft(deps, userId, pendingSend);
  }

  if (
    envelope?.intent === 'email_send_confirm' &&
    /^(?:yes|(?:yes[, ]+)?(?:please )?send(?: (?:it|this|the email))?(?: now)?)(?: please)?[.!]?$/.test(
      message.trim().toLowerCase(),
    ) &&
    pendingSend.approvalId &&
    chatTurn.getStore()?.approvalId === pendingSend.approvalId
  ) {
    return sendPendingEmailDraftNow(deps, userId, pendingSend);
  }

  if (envelope?.intent === 'email_draft_revise') {
    return revisePendingEmailDraftNow(deps, userId, pendingSend, message);
  }

  return toolConfirm(
    'I still have a draft ready to send:\n' +
      `To: ${pendingSend.payload.recipients.join(', ')}\n` +
      `Subject: ${pendingSend.payload.subject}\n\n` +
      `${pendingSend.payload.body}\n\n` +
      'Reply send or yes to send it now, describe a change, or cancel.',
    { ...EMAIL_SEND_CONFIRM_PROMPT, approvalId: pendingSend.approvalId },
  );
}

/**
 * Delete / revise routes that must never fall through to the chat LLM
 * (which would hallucinate Gmail changes).
 */
export async function handleEmailDraftFollowUp(
  deps: EmailSendFlowDeps,
  userId: string,
  message: string,
  envelope: IntentEnvelope,
): Promise<ToolReplyInput> {
  if (isEmailDraftDeleteRequest(message, envelope)) {
    return deleteRememberedDraft(deps, userId);
  }

  if (envelope.intent === 'email_draft_revise') {
    const pendingSend =
      await deps.pendingRequestService.getPending<PendingEmailSendPayload>(
        userId,
        'email_send',
      );
    if (pendingSend) {
      return revisePendingEmailDraftNow(deps, userId, pendingSend, message);
    }

    const remembered = await deps.userPreferences.getLastEmailDraft(userId);
    if (remembered) {
      const synthetic: PendingRequest<PendingEmailSendPayload> = {
        actionType: 'email_send',
        originalMessage: message,
        payload: {
          draftId: remembered.draftId,
          recipients: remembered.recipients,
          subject: remembered.subject,
          body: remembered.body,
        },
        missingSlots: ['confirmation'],
        collectedSlots: {},
        createdAt: remembered.updatedAt,
        expiresAt: Date.now() + 30 * 60 * 1000,
      };
      return revisePendingEmailDraftNow(deps, userId, synthetic, message);
    }

    return (
      'I don’t have a recent draft in this chat to revise. ' +
      'Tell me who to email and what it should say, and I’ll draft a new one.'
    );
  }

  return deleteRememberedDraft(deps, userId);
}
