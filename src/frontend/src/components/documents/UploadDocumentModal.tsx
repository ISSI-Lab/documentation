import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  FileCode,
  FileText,
  FileUp,
  FolderKanban,
  Lock,
  Upload,
  X,
} from 'lucide-react';
import { Document, Organization, Project, User } from '../../types';
import { api } from '../../api/client';

interface UploadDocumentModalProps {
  isOpen: boolean;
  organizations: Organization[];
  projects: Project[];
  currentUser?: User | null;
  onClose: () => void;
  onUploaded: (doc: Document) => void;
  showToast?: (message: string, type?: 'success' | 'error') => void;
}

function detectFileLabel(filename: string): { label: string; badgeClass: string; desc: string } | null {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.docx')) {
    return {
      label: 'MS Word (.docx)',
      badgeClass: 'bg-blue-50 text-blue-800 border-blue-300',
      desc: 'Opens in the paginated MS Word WYSIWYG editor with round-trip .docx export.',
    };
  }
  if (lower.endsWith('.pdf')) {
    return {
      label: 'PDF Document (.pdf)',
      badgeClass: 'bg-rose-50 text-rose-800 border-rose-300',
      desc: 'Opens in PDF Studio for text, highlights, freehand drawing, sticky notes, and page rotation/reordering.',
    };
  }
  if (lower.endsWith('.tex') || lower.endsWith('.zip')) {
    return {
      label: lower.endsWith('.zip') ? 'LaTeX Multi-File Bundle (.zip)' : 'LaTeX Source (.tex)',
      badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-300',
      desc: 'Opens in the multi-file LaTeX IDE with live TeX Live PDF compilation and SyncTeX.',
    };
  }
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
    return {
      label: 'Markdown Document (.md)',
      badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
      desc: 'Opens in the split-pane Freeform Markdown editor with live GitHub-Flavored preview.',
    };
  }
  return null;
}

export const UploadDocumentModal: React.FC<UploadDocumentModalProps> = ({
  isOpen,
  organizations,
  projects,
  currentUser,
  onClose,
  onUploaded,
  showToast,
}) => {
  const personalOrg = organizations.find(
    (o) => currentUser?.username && o.name === `${currentUser.username}_workspace`
  );

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [selectedOrgId, setSelectedOrgId] = useState<string>('');
  const [projectId, setProjectId] = useState<string>('');
  const [tagsInput, setTagsInput] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedFile(null);
      setTitle('');
      // Strictly default uploads to Personal Workspace ({username}_workspace)
      setSelectedOrgId(personalOrg?.id || organizations[0]?.id || '');
      setProjectId('');
      setTagsInput('');
      setDragActive(false);
      setError(null);
    }
  }, [isOpen, personalOrg?.id]);

  if (!isOpen) return null;

  const handleChooseFile = (file: File | undefined | null) => {
    if (!file) return;
    const detected = detectFileLabel(file.name);
    if (!detected) {
      setError(
        'Unsupported file type. Please choose a PDF (.pdf), MS Word (.docx), LaTeX (.tex or .zip), or Markdown (.md) file.'
      );
      return;
    }
    setError(null);
    setSelectedFile(file);
    const baseTitle = file.name.replace(/\.[^.]+$/, '');
    setTitle((prev) => (prev.trim() ? prev : baseTitle));
  };

  const availableProjects = projects.filter((p) => {
    const pOrg = p.organization_id || p.team_id || '';
    if (pOrg !== selectedOrgId) return false;
    if (p.document_creation_permission === 'creator_only') {
      const org = organizations.find((o) => o.id === pOrg);
      const isProjCreator = Boolean(p.created_by && currentUser?.id && p.created_by === currentUser.id);
      const isOrgCreator = Boolean(
        org?.is_creator ||
          (org?.created_by && currentUser?.id && org.created_by === currentUser.id) ||
          org?.user_role === 'owner'
      );
      return isProjCreator || isOrgCreator;
    }
    return true;
  });

  const isSelectedPersonal = Boolean(!selectedOrgId || (personalOrg && selectedOrgId === personalOrg.id));
  const detectedInfo = selectedFile ? detectFileLabel(selectedFile.name) : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please select a file to upload.');
      return;
    }

    try {
      setUploading(true);
      setError(null);
      const formData = new FormData();
      formData.append('file', selectedFile);
      if (title.trim()) formData.append('title', title.trim());
      if (selectedOrgId) formData.append('organization_id', selectedOrgId);
      if (projectId) formData.append('project_id', projectId);
      formData.append('document_type', isSelectedPersonal ? 'personal' : 'project_shared');
      if (tagsInput.trim()) formData.append('tags', tagsInput.trim());

      const created = await api.uploadDocument(formData);
      showToast?.(`Uploaded "${created.title}" successfully!`, 'success');
      onUploaded(created);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to upload document.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto">
      <div
        data-testid="upload-document-modal"
        className="bg-white max-w-xl w-full border border-slate-300 shadow-2xl flex flex-col my-8"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-50 border border-emerald-200 text-emerald-700">
              <FileUp className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Upload Document to Workspace</h2>
              <p className="text-xs text-slate-500">
                Upload PDF, MS Word (.docx), LaTeX (.tex / .zip), or Markdown (.md) for in-app editing
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 text-xs bg-rose-50 text-rose-700 border border-rose-200">{error}</div>
          )}

          {/* Personal Workspace Info Banner */}
          <div className="p-3 bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-emerald-700 flex-shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Personal Workspace Default:</span> Uploaded documents start privately in{' '}
              <code>{personalOrg?.name || 'your personal workspace'}</code> and can be moved or copied to any Shared Workspace whenever you are ready to collaborate.
            </div>
          </div>

          {/* Drag-and-Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handleChooseFile(e.dataTransfer.files?.[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
              dragActive
                ? 'border-emerald-600 bg-emerald-50'
                : selectedFile
                ? 'border-blue-500 bg-blue-50/40'
                : 'border-slate-300 hover:border-slate-400 bg-slate-50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              data-testid="upload-file-input"
              accept=".pdf,.docx,.tex,.zip,.md,.markdown"
              className="hidden"
              onChange={(e) => handleChooseFile(e.target.files?.[0])}
            />

            {selectedFile && detectedInfo ? (
              <div className="space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                <div className="text-sm font-bold text-slate-900">{selectedFile.name}</div>
                <div className="flex items-center justify-center gap-2">
                  <span className={`text-[13px] font-bold px-2.5 py-0.5 border ${detectedInfo.badgeClass}`}>
                    {detectedInfo.label}
                  </span>
                  <span className="text-xs text-slate-500">
                    {(selectedFile.size / 1024).toFixed(1)} KB
                  </span>
                </div>
                <p className="text-xs text-slate-600 max-w-md mx-auto">{detectedInfo.desc}</p>
              </div>
            ) : (
              <div className="space-y-2">
                <Upload className="w-8 h-8 text-slate-400 mx-auto" />
                <div className="text-xs font-bold text-slate-800">
                  Drag &amp; drop a document here, or click to browse
                </div>
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1 text-[13px]">
                  <span className="px-2 py-0.5 bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
                    MS Word (.docx)
                  </span>
                  <span className="px-2 py-0.5 bg-rose-50 text-rose-800 border border-rose-200 font-semibold">
                    PDF (.pdf)
                  </span>
                  <span className="px-2 py-0.5 bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold">
                    LaTeX (.tex / .zip)
                  </span>
                  <span className="px-2 py-0.5 bg-slate-100 text-slate-800 border border-slate-300 font-semibold">
                    Markdown (.md)
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Document Title */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Document Title
            </label>
            <input
              type="text"
              value={title}
              data-testid="upload-title-input"
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Defaults to uploaded filename"
              className="w-full text-xs border border-slate-300 px-3 py-2 bg-white outline-none focus:border-blue-600"
            />
          </div>

          {/* Destination Workspace & Optional Project */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                {isSelectedPersonal ? (
                  <Lock className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                )}
                <span>Destination Workspace</span>
              </label>
              <select
                value={selectedOrgId}
                data-testid="upload-workspace-select"
                onChange={(e) => {
                  setSelectedOrgId(e.target.value);
                  setProjectId('');
                }}
                className="w-full text-xs border border-slate-300 px-3 py-2 bg-white outline-none"
              >
                {organizations.map((org) => {
                  const isPers = personalOrg?.id === org.id;
                  return (
                    <option key={org.id} value={org.id}>
                      {isPers ? `${org.name} (Personal Workspace)` : `${org.name} (Shared Workspace)`}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <FolderKanban className="w-3.5 h-3.5 text-slate-500" />
                <span>Project Folder (Optional)</span>
              </label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full text-xs border border-slate-300 px-3 py-2 bg-white outline-none"
              >
                <option value="">Standalone in Workspace</option>
                {availableProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Tags */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tags (optional, comma-separated)
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="uploaded, draft, reference"
              className="w-full text-xs border border-slate-300 px-3 py-2 bg-white outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selectedFile || uploading}
              data-testid="confirm-upload-btn"
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 border border-emerald-700 cursor-pointer disabled:opacity-50"
            >
              {selectedFile?.name.toLowerCase().endsWith('.tex') ||
              selectedFile?.name.toLowerCase().endsWith('.zip') ? (
                <FileCode className="w-3.5 h-3.5" />
              ) : (
                <FileText className="w-3.5 h-3.5" />
              )}
              <span>{uploading ? 'Uploading...' : 'Upload & Open Editor'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
