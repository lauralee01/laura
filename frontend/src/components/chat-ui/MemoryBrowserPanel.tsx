'use client';

import { SidePanel } from './SidePanel';
import { SuccessToast } from './SuccessToast';
import { MemoryDeleteDialog } from './memory-browser/MemoryDeleteDialog';
import { MemoryListItem } from './memory-browser/MemoryListItem';
import { useMemoryBrowser } from './memory-browser/useMemoryBrowser';

type Props = {
  open: boolean;
  onClose: () => void;
  accountReady: boolean;
};

export function MemoryBrowserPanel({ open, onClose, accountReady }: Props) {
  const {
    memories,
    loading,
    error,
    editingId,
    editDraft,
    setEditDraft,
    savingId,
    deleteTarget,
    setDeleteTarget,
    deleting,
    editSavedFlash,
    deleteSavedFlash,
    clearEditFlash,
    clearDeleteFlash,
    startEdit,
    cancelEdit,
    saveEdit,
    confirmDelete,
  } = useMemoryBrowser(open, accountReady);

  if (!open) {
    return null;
  }

  return (
    <SidePanel
      titleId="memory-browser-title"
      title="Memories"
      subtitle="What Laura remembers about you"
      onClose={onClose}
      loading={loading}
      error={error}
      overlays={
        <>
          {editSavedFlash ? (
            <SuccessToast message="Memory updated." onDismiss={clearEditFlash} />
          ) : null}

          {deleteSavedFlash ? (
            <SuccessToast
              message="Memory deleted."
              onDismiss={clearDeleteFlash}
            />
          ) : null}

          {deleteTarget ? (
            <MemoryDeleteDialog
              target={deleteTarget}
              deleting={deleting}
              onCancel={() => setDeleteTarget(null)}
              onConfirm={() => void confirmDelete()}
            />
          ) : null}
        </>
      }
    >
      {memories.length === 0 ? (
        <p className="py-12 text-center text-sm text-ink-muted">
          Nothing remembered yet. Facts you share in chat may show up here.
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {memories.map((item) => (
            <MemoryListItem
              key={item.id}
              item={item}
              isEditing={editingId === item.id}
              editDraft={editDraft}
              saving={savingId === item.id}
              onEditDraftChange={setEditDraft}
              onStartEdit={() => startEdit(item)}
              onCancelEdit={cancelEdit}
              onSaveEdit={() => void saveEdit()}
              onRequestDelete={() => setDeleteTarget(item)}
            />
          ))}
        </ul>
      )}
    </SidePanel>
  );
}
