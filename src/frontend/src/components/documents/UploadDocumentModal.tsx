import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileCode,
  FileText,
  FileUp,
  FolderKanban,
  Upload,
  X,
} from 'lucide-react';
import { Document, Organization, Project, User } from '../../types';
import { api } from '../../api/client';
import { DestinationWorkspaceField } from './DestinationWorkspaceField';

interface UploadDocumentModalProps {
  isOpen: boolean;
  organizations: Organization[];
  projects: Project[];
  currentUser?: User | null;
  activeOrganizationId?: string | null;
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
  activeOrganizationId,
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
  const [showDestinationWorkspace, setShowDestinationWorkspace] = useState(false);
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
      setSelectedOrgId(activeOrganizationId || personalOrg?.id || organizations[0]?.id || '');
      setShowDestinationWorkspace(false);
      setProjectId('');
      setTagsInput('');
      setDragActive(false);
      setError(null);
    }
  }, [isOpen, activeOrganizationId, personalOrg?.id]);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4">
      <div
        data-testid="upload-document-modal"
        className="bg-white max-w-xl w-full border border-slate-300 shadow-2xl flex flex-col max-h-[85vh]"
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700">
              <FileUp className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Upload Document to Workspace</h2>
              <p className="text-xs text-slate-500">
                PDF, MS Word (.docx), LaTeX (.tex / .zip), or Markdown (.md)
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="px-5 py-4 overflow-y-auto space-y-3 flex-1 min-h-0">
            {error && (
              <div className="p-2.5 text-xs bg-rose-50 text-rose-700 border border-rose-200">{error}</div>
            )}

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
              className={`border-2 border-dashed p-4 text-center cursor-pointer transition-colors ${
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
                <div className="space-y-1.5">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto" />
                  <div className="text-xs font-bold text-slate-900">{selectedFile.name}</div>
                  <div className="flex items-center justify-center gap-2">
                    <span className={`text-xs font-bold px-2 py-0.5 border ${detectedInfo.badgeClass}`}>
                      {detectedInfo.label}
                    </span>
                    <span className="text-xs text-slate-500">
                      {(selectedFile.size / 1024).toFixed(1)} KB
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 max-w-md mx-auto">{detectedInfo.desc}</p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Upload className="w-6 h-6 text-slate-400 mx-auto" />
                  <div className="text-xs font-bold text-slate-800">
                    Drag &amp; drop a document here, or click to browse
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5 text-xs">
                    <span className="px-2 py-0.5 bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
                      .docx
                    </span>
                    <span className="px-2 py-0.5 bg-rose-50 text-rose-800 border border-rose-200 font-semibold">
                      .pdf
                    </span>
                    <span className="px-2 py-0.5 bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold">
                      .tex / .zip
                    </span>
                    <span className="px-2 py-0.5 bg-slate-100 text-slate-800 border border-slate-300 font-semibold">
                      .md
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
                className="w-full text-xs border border-slate-300 px-3 py-1.5 bg-white outline-none focus:border-blue-600"
              />
            </div>

            {/* Collapsible Destination Workspace */}
            <DestinationWorkspaceField
              organizations={organizations}
              selectedOrgId={selectedOrgId}
              personalOrgId={personalOrg?.id || null}
              isExpanded={showDestinationWorkspace}
              onToggle={() => setShowDestinationWorkspace((prev) => !prev)}
              onChange={(orgId) => {
                setSelectedOrgId(orgId);
                setProjectId('');
              }}
              selectTestId="upload-workspace-select"
              focusClass="focus:border-emerald-600"
            />

            {/* Project Folder & Tags */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                  <FolderKanban className="w-3.5 h-3.5 text-slate-500" />
                  <span>Project Folder (Optional)</span>
                </label>
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none"
                >
                  <option value="">Standalone in Workspace</option>
                  {availableProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tags (optional, comma-separated)
                </label>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="uploaded, draft, reference"
                  className="w-full text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-200 bg-slate-50 flex-shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selectedFile || uploading}
              data-testid="confirm-upload-btn"
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 border border-emerald-700 cursor-pointer disabled:opacity-50"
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
