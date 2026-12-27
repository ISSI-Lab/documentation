import React, { useEffect, useState } from 'react';
import {
  FileText,
  FolderKanban,
  Sparkles,
  X,
} from 'lucide-react';
import { Document, Organization, Project, User, WordPageSetup } from '../../../types';
import { api } from '../../../api/client';
import { DestinationWorkspaceField } from '../DestinationWorkspaceField';

interface CreateWordDocumentModalProps {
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

export const CreateWordDocumentModal: React.FC<CreateWordDocumentModalProps> = ({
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
  const [preset, setPreset] = useState<'blank' | 'memo' | 'report'>('blank');
  const [selectedOrgId, setSelectedOrgId] = useState<string>('');
  const [showDestinationWorkspace, setShowDestinationWorkspace] = useState(false);
  const [projectId, setProjectId] = useState<string>('');
  const [pageSize, setPageSize] = useState<'letter' | 'a4'>('letter');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [tagsInput, setTagsInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTitle('');
      setPreset('blank');
      const defaultOrg = activeOrganizationId || personalOrg?.id || organizations[0]?.id || '';
      setSelectedOrgId(defaultOrg);
      setShowDestinationWorkspace(false);
      setProjectId(initialProjectId || '');
      setPageSize('letter');
      setOrientation('portrait');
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
      const pageSetup: WordPageSetup = {
        pageSize,
        orientation,
        margins: 'normal',
      };
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim().replace(/^#+/, ''))
        .filter(Boolean);

      const created = await api.createWordDocument({
        title: title.trim(),
        organization_id: selectedOrgId || null,
        project_id: projectId || null,
        document_type: resolvedDocType,
        author: currentUser?.name || currentUser?.username || undefined,
        tags,
        preset,
        page_setup: pageSetup,
      });

      showToast?.(`MS Word document "${created.title}" created!`, 'success');
      onCreated(created);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create MS Word document.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4">
      <div
        data-testid="create-word-modal"
        className="bg-white max-w-xl w-full border border-slate-300 shadow-2xl flex flex-col max-h-[85vh]"
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 bg-blue-50 border border-blue-200 text-blue-700">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">New MS Word Document (.docx)</h2>
              <p className="text-xs text-slate-500">
                Author rich formatted Word documents with native .docx export
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="flex flex-col flex-1 min-h-0">
          <div className="px-5 py-4 overflow-y-auto space-y-3 flex-1 min-h-0">
            {error && (
              <div className="p-2.5 text-xs bg-rose-50 text-rose-700 border border-rose-200">{error}</div>
            )}

            {/* Starter Layout Preset */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Document Layout Preset
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'blank', label: 'Blank Document', desc: 'Clean empty page' },
                  { id: 'memo', label: 'Executive Memo', desc: 'Header & sections' },
                  { id: 'report', label: 'Technical Report', desc: 'Title & findings' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPreset(opt.id as 'blank' | 'memo' | 'report')}
                    className={`p-2 border text-left transition-all cursor-pointer ${
                      preset === opt.id
                        ? 'border-blue-600 bg-blue-50 text-blue-900'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-xs font-bold flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-blue-600 flex-shrink-0" />
                      <span className="truncate">{opt.label}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">{opt.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Title */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Document Title <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={title}
                data-testid="word-create-title-input"
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Q4 Engineering Architecture Proposal"
                className="w-full text-xs border border-slate-300 px-3 py-1.5 outline-none focus:border-blue-600 bg-white"
                required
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
              selectTestId="word-workspace-select"
              focusClass="focus:border-blue-600"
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
                  className="w-full text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none focus:border-blue-600"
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
                  placeholder="word, proposal, specification"
                  className="w-full text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none"
                />
              </div>
            </div>

            {/* Page Setup */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Paper Size</label>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(e.target.value as 'letter' | 'a4')}
                  className="w-full text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none"
                >
                  <option value="letter">US Letter</option>
                  <option value="a4">A4</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Orientation</label>
                <select
                  value={orientation}
                  onChange={(e) => setOrientation(e.target.value as 'portrait' | 'landscape')}
                  className="w-full text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                </select>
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
              disabled={creating}
              data-testid="confirm-create-word-btn"
              className="px-4 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 border border-blue-700 cursor-pointer disabled:opacity-60"
            >
              {creating ? 'Creating...' : 'Create & Open in Word Editor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
