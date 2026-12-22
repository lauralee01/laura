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
  if (!open || !accountReady) return null;
  return <WritingDeskContent onClose={onClose} />;
}

function WritingDeskContent({ onClose }: Pick<Props, 'onClose'>) {
  const desk = useWritingDesk();
  const {
    loading,
    error,
    editor,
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

  return (
    <SidePanel
      titleId="writing-desk-title"
      title="Writing desk"
      subtitle="Drafts you can reopen and polish"
      onClose={onClose}
      loading={!editor && loading}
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
      {editor ? (
        <DraftEditor {...desk} editor={editor} />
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
