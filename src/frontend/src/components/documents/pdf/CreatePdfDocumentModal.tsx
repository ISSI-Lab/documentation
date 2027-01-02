import React, { useEffect, useState } from 'react';
import {
  FileText,
  FolderKanban,
  Grid,
  AlignJustify,
  Square,
  X,
} from 'lucide-react';
import {
  Document,
  Organization,
  PdfPageBackground,
  PdfPageSizePreset,
  Project,
  User,
} from '../../../types';
import { api } from '../../../api/client';
import { DestinationWorkspaceField } from '../DestinationWorkspaceField';

interface CreatePdfDocumentModalProps {
  isOpen: boolean;
  organizations: Organization[];
  projects: Project[];
  currentUser?: User | null;
  activeOrganizationId?: string | null;
  initialProjectId?: string | null;
  onClose: () => void;
  onCreated: (doc: Document) => void;
  showToast?: (message: string, type?: 'success' | 'error') => void;
}

export const CreatePdfDocumentModal: React.FC<CreatePdfDocumentModalProps> = ({
  isOpen,
  organizations,
  projects,
  currentUser,
  activeOrganizationId,
  initialProjectId,
  onClose,
  onCreated,
  showToast,
}) => {
  const personalOrg = organizations.find(
    (o) => currentUser?.username && o.name === `${currentUser.username}_workspace`
  );

  const [title, setTitle] = useState('');
  const [selectedOrgId, setSelectedOrgId] = useState<string>('');
  const [showDestinationWorkspace, setShowDestinationWorkspace] = useState(false);
  const [projectId, setProjectId] = useState<string>('');
  const [pageSize, setPageSize] = useState<PdfPageSizePreset>('letter');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [pageCount, setPageCount] = useState<number>(1);
  const [background, setBackground] = useState<PdfPageBackground>('blank');
  const [tagsInput, setTagsInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTitle('');
      const defaultOrg = activeOrganizationId || personalOrg?.id || organizations[0]?.id || '';
      setSelectedOrgId(defaultOrg);
      setShowDestinationWorkspace(false);
      setProjectId(initialProjectId || '');
      setPageSize('letter');
      setOrientation('portrait');
      setPageCount(1);
      setBackground('blank');
      setTagsInput('');
      setError(null);
    }
  }, [isOpen, activeOrganizationId, initialProjectId, currentUser]);

  if (!isOpen) return null;

  const availableProjects = projects.filter((p) => {
    const pOrg = p.organization_id || p.team_id || '';
    if (pOrg !== selectedOrgId) return false;
    if (p.document_creation_permission === 'creator_only') {
      const org = organizations.find((o) => o.id === pOrg);
      const isProjCreator = Boolean(
        p.created_by && currentUser?.id && p.created_by === currentUser.id
      );
      const isOrgCreator = Boolean(
        org?.is_creator ||
          (org?.created_by && currentUser?.id && org.created_by === currentUser.id) ||
          org?.user_role === 'owner'
      );
      return isProjCreator || isOrgCreator;
    }
    return true;
  });

  const isSelectedPersonal = Boolean(personalOrg && selectedOrgId === personalOrg.id);
  const selectedProj = availableProjects.find((p) => p.id === projectId) || null;
  const resolvedDocType: 'personal' | 'project_shared' =
    isSelectedPersonal || selectedProj?.association_type === 'individual'
      ? 'personal'
      : 'project_shared';

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Document title is required.');
      return;
    }

    try {
      setCreating(true);
      setError(null);
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim().replace(/^#+/, ''))
        .filter(Boolean);

      const created = await api.createPdfDocument({
        title: title.trim(),
        organization_id: selectedOrgId || null,
        project_id: projectId || null,
        document_type: resolvedDocType,
        author: currentUser?.name || currentUser?.username || undefined,
        tags,
        page_size: pageSize,
        orientation,
        page_count: Math.max(1, Math.min(50, pageCount || 1)),
        background,
      });

      showToast?.(`PDF document "${created.title}" created!`, 'success');
      onCreated(created);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create PDF document.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4">
      <div
        data-testid="create-pdf-modal"
        className="bg-white max-w-xl w-full border border-slate-300 shadow-2xl flex flex-col max-h-[85vh]"
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-rose-50 border border-rose-200 text-rose-700">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">New Blank PDF Document (.pdf)</h2>
              <p className="text-xs text-slate-500">
                Create a PDF from scratch with custom pages, backgrounds, and annotations
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="flex flex-col flex-1 min-h-0">
          <div className="px-5 py-4 overflow-y-auto space-y-3.5 flex-1 min-h-0">
            {error && (
              <div className="p-2.5 text-xs bg-rose-50 text-rose-700 border border-rose-200">
                {error}
              </div>
            )}

            {/* Title */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Document Title <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={title}
                data-testid="pdf-create-title-input"
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Project Architecture Worksheet"
                className="w-full text-xs border border-slate-300 px-3 py-1.5 outline-none focus:border-rose-600 bg-white"
                required
              />
            </div>

            {/* Page Background Style */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Page Background Style
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'blank', label: 'Blank White', desc: 'Clean empty canvas', icon: Square },
                  { id: 'lined', label: 'Lined Paper', desc: 'Notes & margin rule', icon: AlignJustify },
                  { id: 'grid', label: 'Grid Paper', desc: 'Diagrams & layouts', icon: Grid },
                ].map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      data-testid={`pdf-bg-${opt.id}`}
                      onClick={() => setBackground(opt.id as PdfPageBackground)}
                      className={`p-2 border text-left transition-all cursor-pointer ${
                        background === opt.id
                          ? 'border-rose-600 bg-rose-50 text-rose-900'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xs font-bold flex items-center gap-1">
                        <Icon className="w-3.5 h-3.5 text-rose-600 flex-shrink-0" />
                        <span className="truncate">{opt.label}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">{opt.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Page Setup Row */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Page Size</label>
                <select
                  value={pageSize}
                  data-testid="pdf-page-size-select"
                  onChange={(e) => setPageSize(e.target.value as PdfPageSizePreset)}
                  className="w-full text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none focus:border-rose-600"
                >
                  <option value="letter">US Letter (8.5 × 11")</option>
                  <option value="a4">A4 (210 × 297 mm)</option>
                  <option value="legal">US Legal (8.5 × 14")</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Orientation
                </label>
                <select
                  value={orientation}
                  data-testid="pdf-orientation-select"
                  onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
                  className="w-full text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none focus:border-rose-600"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Initial Pages
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={pageCount}
                  data-testid="pdf-page-count-input"
                  onChange={(e) =>
                    setPageCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))
                  }
                  className="w-full text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none focus:border-rose-600"
                />
              </div>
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
              selectTestId="pdf-workspace-select"
              focusClass="focus:border-rose-600"
            />

            {/* Project Container & Tags */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                  <FolderKanban className="w-3.5 h-3.5 text-slate-500" />
                  <span>Project Container (Optional)</span>
                </label>
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none focus:border-rose-600"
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
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="e.g. notes, diagram, draft"
                  className="w-full text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none focus:border-rose-600"
                />
              </div>
            </div>
          </div>

          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 flex-shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              data-testid="pdf-create-submit-btn"
              className="px-4 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 border border-rose-700 cursor-pointer disabled:opacity-60"
            >
              {creating ? 'Creating PDF...' : 'Create PDF'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
