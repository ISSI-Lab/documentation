import React, { useEffect, useRef, useState } from 'react';
import { marked } from 'marked';
import {
  ArrowLeft,
  Check,
  Columns,
  Download,
  Edit3,
  Eye,
  FileText,
  FolderInput,
  History,
  ListTree,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Users,
  X,
} from 'lucide-react';
import { Document, DocumentVersionSnapshot, Organization, User } from '../../../types';
import { api } from '../../../api/client';
import { MarkdownToolbar } from '../MarkdownToolbar';

interface MarkdownFileEditorProps {
  document: Document;
  currentUser?: User | null;
  organizations?: Organization[];
  onBack: () => void;
  onDocumentUpdated?: (doc: Document) => void;
  onOpenMoveWorkspace?: (doc: Document) => void;
  showToast?: (message: string, type?: 'success' | 'error') => void;
}

export const MarkdownFileEditor: React.FC<MarkdownFileEditorProps> = ({
  document: initialDocument,
  currentUser,
  organizations = [],
  onBack,
  onDocumentUpdated,
  onOpenMoveWorkspace,
  showToast,
}) => {
  const [docMeta, setDocMeta] = useState<Document>(initialDocument);
  const [title, setTitle] = useState<string>(initialDocument.title);
  const [content, setContent] = useState<string>(initialDocument.compiled_markdown || '');
  const [rev, setRev] = useState<number>(initialDocument.rev || 1);
  const [canEdit, setCanEdit] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<'split' | 'edit' | 'preview'>('split');
  const [showOutline, setShowOutline] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [dirty, setDirty] = useState<boolean>(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);

  const [showVersionsModal, setShowVersionsModal] = useState(false);
  const [versions, setVersions] = useState<DocumentVersionSnapshot[]>([]);
  const [newVersionTag, setNewVersionTag] = useState('');
  const [newVersionComment, setNewVersionComment] = useState('');
  const [committingVer, setCommittingVer] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const loadMarkdownFile = async () => {
    try {
      setLoading(true);
      setConflictError(null);
      const res = await api.getMarkdownFile(initialDocument.id);
      setDocMeta(res.document);
      setTitle(res.document.title);
      setContent(res.content || '');
      setRev(res.rev);
      setCanEdit(res.can_edit);
      if (!res.can_edit) {
        setViewMode('preview');
      }
      setDirty(false);
    } catch (err: any) {
      showToast?.(err.message || 'Failed to load Markdown file', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMarkdownFile();
  }, [initialDocument.id]);

  const handleSave = async () => {
    if (!canEdit) return;
    try {
      setSaving(true);
      setConflictError(null);
      const res = await api.saveMarkdownFile(docMeta.id, {
        title: title.trim() || docMeta.title,
        content,
        expected_rev: rev,
      });
      setDocMeta(res.document);
      setRev(res.rev);
      setDirty(false);
      setLastSavedAt(new Date().toLocaleTimeString());
      onDocumentUpdated?.(res.document);
      showToast?.('Markdown file saved successfully', 'success');
    } catch (err: any) {
      if (err.status === 409) {
        setConflictError(err.message || 'Another collaborator saved a newer revision.');
      }
      showToast?.(err.message || 'Failed to save Markdown file', 'error');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleToolbarInsert = (prefix: string, suffix = '', defaultText = '') => {
    const ta = textareaRef.current;
    if (!ta || !canEdit) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = content.slice(start, end) || defaultText;
    const replacement = `${prefix}${selected}${suffix}`;
    const updated = content.slice(0, start) + replacement + content.slice(end);
    setContent(updated);
    setDirty(true);
    setTimeout(() => {
      ta.focus();
      ta.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    }, 0);
  };

  const loadVersions = async () => {
    try {
      const res = await api.listDocumentVersions(docMeta.id);
      setVersions(res.versions || []);
    } catch {
      setVersions([]);
    }
  };

  const handleCommitVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVersionTag.trim()) return;
    try {
      setCommittingVer(true);
      if (dirty) await handleSave();
      await api.commitDocumentVersion(docMeta.id, {
        version_tag: newVersionTag.trim(),
        comment: newVersionComment.trim() || undefined,
      });
      setNewVersionTag('');
      setNewVersionComment('');
      await loadVersions();
      showToast?.('Version checkpoint saved', 'success');
    } catch (err: any) {
      showToast?.(err.message || 'Failed to commit version', 'error');
    } finally {
      setCommittingVer(false);
    }
  };

  const handleRestoreVersion = async (ver: DocumentVersionSnapshot) => {
    if (!window.confirm(`Restore version "${ver.version_tag}"?`)) return;
    try {
      await api.restoreDocumentVersion(docMeta.id, ver.id);
      setShowVersionsModal(false);
      await loadMarkdownFile();
      showToast?.(`Restored version "${ver.version_tag}"`, 'success');
    } catch (err: any) {
      showToast?.(err.message || 'Failed to restore version', 'error');
    }
  };

  // Extract heading outline from raw markdown lines
  const lines = content.split('\n');
  const outline: Array<{ level: number; text: string; lineIdx: number; charOffset: number }> = [];
  let runningOffset = 0;
  lines.forEach((ln, idx) => {
    const m = ln.match(/^(#{1,4})\s+(.+)$/);
    if (m) {
      outline.push({
        level: m[1].length,
        text: m[2].trim(),
        lineIdx: idx + 1,
        charOffset: runningOffset,
      });
    }
    runningOffset += ln.length + 1;
  });

  const renderedHtml = String(marked.parse(content || '', { async: false }));

  const docOrg = organizations.find((o) => o.id === (docMeta.organization_id || docMeta.team_id));
  const isPersonalWorkspace =
    !docMeta.organization_id ||
    (currentUser?.username && docOrg?.name === `${currentUser.username}_workspace`) ||
    docMeta.document_type === 'personal';

  return (
    <div className="flex flex-col h-screen bg-slate-100 text-slate-900 overflow-hidden">
      {/* Top Header */}
      <header className="bg-white border-b border-slate-300 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            data-testid="mdfile-back-btn"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 border border-slate-300 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Documents</span>
          </button>

          <button
            type="button"
            onClick={() => setShowOutline((v) => !v)}
            className={`p-1.5 border ${
              showOutline
                ? 'bg-slate-800 text-white border-slate-800'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
            } cursor-pointer`}
            title="Toggle Outline"
          >
            <ListTree className="w-3.5 h-3.5" />
          </button>

          <div className="flex items-center gap-2 min-w-0 flex-1 max-w-xl">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-slate-800 text-white uppercase tracking-wider flex-shrink-0">
              <FileText className="w-3 h-3" />
              MD File
            </span>
            <input
              type="text"
              value={title}
              disabled={!canEdit}
              data-testid="mdfile-title-input"
              onChange={(e) => {
                setTitle(e.target.value);
                setDirty(true);
              }}
              className="text-sm font-bold text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-600 focus:bg-white px-2 py-1 outline-none w-full truncate"
            />
          </div>

          <span
            className={`hidden md:inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 border ${
              isPersonalWorkspace
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : 'bg-indigo-50 text-indigo-800 border-indigo-300'
            }`}
          >
            {isPersonalWorkspace ? (
              <>
                <Lock className="w-3 h-3 text-emerald-600" />
                <span>Personal Workspace</span>
              </>
            ) : (
              <>
                <Users className="w-3 h-3 text-indigo-600" />
                <span>Shared: {docOrg?.name || 'Organization'}</span>
              </>
            )}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {lastSavedAt && !dirty && (
            <span className="text-[11px] text-emerald-700 font-medium flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> Saved {lastSavedAt}
            </span>
          )}

          {/* View mode switcher */}
          <div className="inline-flex border border-slate-300 bg-slate-50 divide-x divide-slate-300">
            {canEdit && (
              <button
                type="button"
                onClick={() => setViewMode('edit')}
                className={`px-2.5 py-1 text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                  viewMode === 'edit' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-white'
                }`}
              >
                <Edit3 className="w-3 h-3" /> Edit
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => setViewMode('split')}
                className={`px-2.5 py-1 text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                  viewMode === 'split' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-white'
                }`}
              >
                <Columns className="w-3 h-3" /> Split
              </button>
            )}
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={`px-2.5 py-1 text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                viewMode === 'preview' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-white'
              }`}
            >
              <Eye className="w-3 h-3" /> Preview
            </button>
          </div>

          {onOpenMoveWorkspace && (
            <button
              type="button"
              onClick={() => onOpenMoveWorkspace(docMeta)}
              data-testid="mdfile-share-workspace-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 cursor-pointer"
            >
              <FolderInput className="w-3.5 h-3.5" />
              <span>Share / Workspace</span>
            </button>
          )}

          <button
            type="button"
            onClick={async () => {
              setShowVersionsModal(true);
              await loadVersions();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            <span>Versions</span>
          </button>

          <button
            type="button"
            onClick={() => window.open(api.getMarkdownExportUrl(docMeta.id), '_blank')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.md</span>
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              data-testid="mdfile-save-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 border border-blue-700 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save'}</span>
            </button>
          )}
        </div>
      </header>

      {conflictError && (
        <div className="bg-rose-50 border-b border-rose-300 px-4 py-2 flex items-center justify-between text-xs text-rose-800">
          <span>
            <strong>Revision Conflict:</strong> {conflictError}
          </span>
          <button
            type="button"
            onClick={loadMarkdownFile}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-700 text-white font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" /> Reload Latest
          </button>
        </div>
      )}

      {/* Workspace Body */}
      <div className="flex-1 flex overflow-hidden">
        {showOutline && (
          <aside className="w-56 bg-white border-r border-slate-300 flex flex-col hidden lg:flex">
            <div className="px-3 py-2 border-b border-slate-200 text-xs font-bold text-slate-700 uppercase tracking-wider">
              Headings ({outline.length})
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {outline.length === 0 ? (
                <p className="text-xs text-slate-400 italic p-2">No Markdown headings yet.</p>
              ) : (
                outline.map((item, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      if (textareaRef.current) {
                        textareaRef.current.focus();
                        textareaRef.current.setSelectionRange(item.charOffset, item.charOffset);
                      }
                    }}
                    style={{ paddingLeft: `${(item.level - 1) * 10 + 8}px` }}
                    className="w-full text-left py-1 pr-2 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 truncate block cursor-pointer"
                  >
                    {item.text}
                  </button>
                ))
              )}
            </div>
          </aside>
        )}

        {loading ? (
          <div className="flex-1 p-8 animate-pulse bg-white" />
        ) : (
          <div className="flex-1 flex overflow-hidden divide-x divide-slate-300">
            {/* Raw Markdown Editor Pane */}
            {viewMode !== 'preview' && canEdit && (
              <div className="flex-1 flex flex-col bg-white min-w-0">
                <MarkdownToolbar onInsert={handleToolbarInsert} />
                <textarea
                  ref={textareaRef}
                  value={content}
                  data-testid="mdfile-textarea"
                  onChange={(e) => {
                    setContent(e.target.value);
                    setDirty(true);
                  }}
                  spellCheck={false}
                  placeholder="# Markdown Title&#10;&#10;Write standard GitHub-Flavored Markdown here..."
                  className="flex-1 w-full p-5 font-mono text-xs sm:text-sm text-slate-800 leading-relaxed resize-none outline-none bg-white"
                />
              </div>
            )}

            {/* Live GFM Preview Pane */}
            {viewMode !== 'edit' && (
              <div className="flex-1 overflow-y-auto bg-white p-6 sm:p-10 min-w-0">
                <div
                  className="prose-custom max-w-3xl mx-auto"
                  dangerouslySetInnerHTML={{ __html: renderedHtml }}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Status Bar */}
      <footer className="bg-white border-t border-slate-300 px-4 py-1.5 flex items-center justify-between text-[11px] text-slate-600">
        <div className="flex items-center gap-4">
          <span>{lines.length} lines</span>
          <span>{content.length} chars</span>
        </div>
        <div>Revision r{rev}</div>
      </footer>

      {/* Version Checkpoints Modal */}
      {showVersionsModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-300 shadow-2xl max-w-lg w-full flex flex-col max-h-[85vh]">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <History className="w-4 h-4 text-slate-700" />
                Markdown Version Checkpoints
              </h3>
              <button onClick={() => setShowVersionsModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              {canEdit && (
                <form onSubmit={handleCommitVersion} className="bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-slate-700">Commit New Checkpoint</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={newVersionTag}
                      onChange={(e) => setNewVersionTag(e.target.value)}
                      placeholder="Tag (e.g. v1.0)"
                      className="text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none"
                      required
                    />
                    <input
                      type="text"
                      value={newVersionComment}
                      onChange={(e) => setNewVersionComment(e.target.value)}
                      placeholder="Optional note..."
                      className="sm:col-span-2 text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={committingVer}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{committingVer ? 'Committing...' : 'Commit Version'}</span>
                  </button>
                </form>
              )}
              <div className="space-y-2">
                {versions.map((v) => (
                  <div
                    key={v.id}
                    className="border border-slate-200 p-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <span className="text-xs font-bold text-slate-800 bg-slate-100 border border-slate-300 px-2 py-0.5 mr-2">
                        v{v.version_tag}
                      </span>
                      <span className="text-xs text-slate-600">{v.creator_name}</span>
                      {v.comment && <p className="text-xs text-slate-500 mt-1">{v.comment}</p>}
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleRestoreVersion(v)}
                        className="px-2.5 py-1 text-xs font-semibold border border-slate-300 hover:border-blue-500 cursor-pointer"
                      >
                        Restore
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
