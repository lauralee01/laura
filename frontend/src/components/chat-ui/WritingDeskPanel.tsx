'use client';

import { SidePanel } from './SidePanel';
import { SuccessToast } from './SuccessToast';
import { DraftEditor } from './writing-desk/DraftEditor';
import { DraftList } from './writing-desk/DraftList';
import { DraftDeleteDialog } from './writing-desk/DraftDeleteDialog';
import { useWritingDesk } from './writing-desk/useWritingDesk';

type Props = {
  open: boolean;
  onClose: () => void;
  accountReady: boolean;
};

export function WritingDeskPanel({ open, onClose, accountReady }: Props) {
  const desk = useWritingDesk(open, accountReady);
  const {
    loading,
    error,
    editing,
    deleting,
    deleteTarget,
    setDeleteTarget,
    savedFlash,
    deletedFlash,
    copiedFlash,
    clearSavedFlash,
    clearDeletedFlash,
    clearCopiedFlash,
    confirmDelete,
  } = desk;

  if (!open) {
    return null;
  }

  return (
    <SidePanel
      titleId="writing-desk-title"
      title="Writing desk"
      subtitle="Drafts you can reopen and polish"
      onClose={onClose}
      loading={!editing && loading}
      error={error}
      wide
      overlays={
        <>
          {savedFlash ? (
            <SuccessToast message="Draft saved." onDismiss={clearSavedFlash} />
          ) : null}
          {deletedFlash ? (
            <SuccessToast
              message="Draft deleted."
              onDismiss={clearDeletedFlash}
            />
          ) : null}
          {copiedFlash ? (
            <SuccessToast message="Copied." onDismiss={clearCopiedFlash} />
          ) : null}

          {deleteTarget ? (
            <DraftDeleteDialog
              title={deleteTarget.title}
              deleting={deleting}
              onCancel={() => setDeleteTarget(null)}
              onConfirm={() => void confirmDelete()}
            />
          ) : null}
        </>
      }
    >
      {editing ? (
        <DraftEditor {...desk} />
      ) : (
        <DraftList
          drafts={desk.drafts}
          startCreate={desk.startCreate}
          openDraft={desk.openDraft}
        />
      )}
    </SidePanel>
  );
}
