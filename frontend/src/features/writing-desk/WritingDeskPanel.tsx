'use client';

import { SidePanel } from '@/components/ui/SidePanel';
import { SuccessToast } from '@/components/ui/SuccessToast';
import { DraftEditor } from './DraftEditor';
import { DraftList } from './DraftList';
import { DraftDeleteDialog } from './DraftDeleteDialog';
import { useWritingDesk } from './useWritingDesk';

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
