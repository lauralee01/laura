export type ConfirmPromptKind =
  | 'email_send'
  | 'calendar_delete'
  | 'email_recipient';

export type ConfirmPrompt = {
  approvalId?: string;
  kind: ConfirmPromptKind;
  confirmLabel: string;
  cancelLabel: string;
  confirmText: string;
  cancelText: string;
};

const CONFIRM_KINDS = new Set<string>([
  'email_send',
  'calendar_delete',
  'email_recipient',
]);

export function parseConfirmPrompt(
  value: unknown,
): ConfirmPrompt | undefined {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }

  const raw = value as {
    approvalId?: unknown;
    kind?: unknown;
    confirmLabel?: unknown;
    cancelLabel?: unknown;
    confirmText?: unknown;
    cancelText?: unknown;
  };

  if (typeof raw.kind !== 'string' || !CONFIRM_KINDS.has(raw.kind)) {
    return undefined;
  }
  if (typeof raw.confirmLabel !== 'string' || !raw.confirmLabel.trim()) {
    return undefined;
  }
  if (typeof raw.cancelLabel !== 'string' || !raw.cancelLabel.trim()) {
    return undefined;
  }
  if (typeof raw.confirmText !== 'string' || !raw.confirmText.trim()) {
    return undefined;
  }
  if (typeof raw.cancelText !== 'string' || !raw.cancelText.trim()) {
    return undefined;
  }

  return {
    approvalId: typeof raw.approvalId === 'string' ? raw.approvalId : undefined,
    kind: raw.kind as ConfirmPromptKind,
    confirmLabel: raw.confirmLabel.trim(),
    cancelLabel: raw.cancelLabel.trim(),
    confirmText: raw.confirmText.trim(),
    cancelText: raw.cancelText.trim(),
  };
}
