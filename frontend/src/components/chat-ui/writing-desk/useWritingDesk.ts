'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAutoClearFlash } from '@/hooks/useAutoClearFlash';
import {
  createWritingDraft,
  deleteWritingDraft,
  getWritingDraft,
  listWritingDrafts,
  updateWritingDraft,
  type WritingDraft,
  type WritingDraftSummary,
} from '@/lib/writing-desk-api';

type Fields = { title: string; body: string; tone: string };
export type Editor = Fields & {
  id: number | null;
  versionCount: number;
  dirty: boolean;
};

function toEditor(draft: WritingDraft): Editor {
  return {
    id: draft.id,
    title: draft.title,
    body: draft.body,
    tone: draft.tone ?? '',
    versionCount: draft.versions.length,
    dirty: false,
  };
}

// Match the list endpoint without requiring another request after a save.
function toSummary({ id, title, tone, body, updatedAt }: WritingDraft): WritingDraftSummary {
  const text = body.replace(/\s+/g, ' ').trim();
  const preview = text.length <= 96 ? text : `${text.slice(0, 95).trimEnd()}…`;
  return { id, title, tone, preview, updatedAt };
}

export function useWritingDesk() {
  const [drafts, setDrafts] = useState<WritingDraftSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const selection = useRef(0);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] =
    useState<Pick<WritingDraftSummary, 'id' | 'title'> | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);
  const [deletedFlash, setDeletedFlash] = useState(false);
  const [copiedFlash, setCopiedFlash] = useState(false);

  const clearSavedFlash = useCallback(() => setSavedFlash(false), []);
  const clearDeletedFlash = useCallback(() => setDeletedFlash(false), []);
  const clearCopiedFlash = useCallback(() => setCopiedFlash(false), []);
  useAutoClearFlash(savedFlash, clearSavedFlash);
  useAutoClearFlash(deletedFlash, clearDeletedFlash);
  useAutoClearFlash(copiedFlash, clearCopiedFlash);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const list = await listWritingDrafts();
        if (!cancelled) setDrafts(list);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load writing desk.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  function select(next: Editor | null) {
    selection.current++;
    setError(null);
    setSavedFlash(false);
    setCopiedFlash(false);
    setEditor(next);
  }

  function startCreate() {
    select({ id: null, title: '', body: '', tone: '', versionCount: 0, dirty: false });
  }

  async function openDraft(id: number) {
    const request = ++selection.current;
    setError(null);
    try {
      const draft = await getWritingDraft(id);
      if (selection.current === request) select(toEditor(draft));
    } catch (err) {
      if (selection.current === request) {
        setError(err instanceof Error ? err.message : 'Could not open draft.');
      }
    }
  }

  function updateEditor(changes: Partial<Fields>) {
    setEditor((current) => current && { ...current, ...changes, dirty: true });
    setSavedFlash(false);
  }

  async function saveDraft() {
    if (!editor || saving || deleting) return;
    const input = {
      title: editor.title.trim() || 'Untitled draft',
      body: editor.body.trim(),
      tone: editor.tone.trim() || null,
    };
    if (!input.body) {
      setError('Draft text cannot be empty.');
      return;
    }

    setSaving(true);
    setError(null);
    setSavedFlash(false);
    try {
      const saved = editor.id === null
        ? await createWritingDraft(input)
        : await updateWritingDraft(editor.id, input);
      const summary = toSummary(saved);
      setDrafts((list) => [summary, ...list.filter((d) => d.id !== saved.id)]);
      // Keep edits made during the request, including on the first save.
      setEditor((current) => {
        if (!current || current === editor) return toEditor(saved);
        return { ...current, id: saved.id, versionCount: saved.versions.length };
      });
      setSavedFlash(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save draft.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deleting || saving) return;
    setDeleting(true);
    setError(null);
    try {
      await deleteWritingDraft(deleteTarget.id);
      setDrafts((list) => list.filter((d) => d.id !== deleteTarget.id));
      select(null);
      setDeleteTarget(null);
      setDeletedFlash(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete draft.');
    } finally {
      setDeleting(false);
    }
  }

  async function copyBody() {
    const text = editor?.body.trim();
    if (!text) {
      setError('Nothing to copy yet.');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFlash(true);
    } catch {
      setError('Could not copy to clipboard.');
    }
  }

  return {
    drafts,
    loading,
    error,
    editor,
    updateEditor,
    saving,
    deleting,
    deleteTarget,
    setDeleteTarget,
    savedFlash: savedFlash && !editor?.dirty,
    deletedFlash,
    copiedFlash,
    clearSavedFlash,
    clearDeletedFlash,
    clearCopiedFlash,
    startCreate,
    openDraft,
    backToList: () => select(null),
    saveDraft,
    confirmDelete,
    copyBody,
  };
}
