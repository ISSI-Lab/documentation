import React, { useEffect, useState } from 'react';
import {
  Building2,
  FileText,
  FolderKanban,
  Lock,
  Sparkles,
  User as UserIcon,
  X,
} from 'lucide-react';
import { Document, Organization, Project, User, WordPageSetup } from '../../../types';
import { api } from '../../../api/client';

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
  const [projectId, setProjectId] = useState<string>('');
  const [pageSize, setPageSize] = useState<'letter' | 'a4'>('letter');
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [author, setAuthor] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTitle('');
      setPreset('blank');
      const defaultOrg = activeOrganizationId || personalOrg?.id || organizations[0]?.id || '';
      setSelectedOrgId(defaultOrg);
      setProjectId(initialProjectId || '');
      setPageSize('letter');
      setOrientation('portrait');
      setAuthor(currentUser?.name || currentUser?.username || '');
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
        author: author.trim() || undefined,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto">
      <div
        data-testid="create-word-modal"
        className="bg-white max-w-xl w-full border border-slate-300 shadow-2xl flex flex-col my-8"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-50 border border-blue-200 text-blue-700">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">New MS Word Document (.docx)</h2>
              <p className="text-xs text-slate-500">
                Author rich formatted Word documents with native .docx export
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="p-6 space-y-4">
          {error && (
            <div className="p-3 text-xs bg-rose-50 text-rose-700 border border-rose-200">{error}</div>
          )}

          {/* Starter Layout Preset */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Document Layout Preset
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'blank', label: 'Blank Document', desc: 'Clean empty page' },
                { id: 'memo', label: 'Executive Memo', desc: 'Header table & sections' },
                { id: 'report', label: 'Technical Report', desc: 'Title, table & findings' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPreset(opt.id as 'blank' | 'memo' | 'report')}
                  className={`p-2.5 border text-left transition-all cursor-pointer ${
                    preset === opt.id
                      ? 'border-blue-600 bg-blue-50 text-blue-900'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-bold flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-blue-600" />
                    <span>{opt.label}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">{opt.desc}</div>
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
              className="w-full text-xs border border-slate-300 px-3 py-2 outline-none focus:border-blue-600 bg-white"
              required
            />
          </div>

          {/* Workspace & Project */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                {isSelectedPersonal ? (
                  <Lock className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                )}
                <span>Target Workspace</span>
              </label>
              <select
                value={selectedOrgId}
                onChange={(e) => {
                  setSelectedOrgId(e.target.value);
                  setProjectId('');
                }}
                className="w-full text-xs border border-slate-300 px-3 py-2 bg-white outline-none focus:border-blue-600"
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
                <span>Project Container (Optional)</span>
              </label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full text-xs border border-slate-300 px-3 py-2 bg-white outline-none focus:border-blue-600"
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

          {/* Page Setup & Author */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Paper Size</label>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(e.target.value as 'letter' | 'a4')}
                className="w-full text-xs border border-slate-300 px-2.5 py-2 bg-white outline-none"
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
                className="w-full text-xs border border-slate-300 px-2.5 py-2 bg-white outline-none"
              >
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
                <UserIcon className="w-3.5 h-3.5 text-slate-500" />
                <span>Author Label</span>
              </label>
              <input
                type="text"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                className="w-full text-xs border border-slate-300 px-2.5 py-2 bg-white outline-none"
              />
            </div>
          </div>

          {/* Tags */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tags (comma-separated)
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="word, proposal, specification"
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
              disabled={creating}
              data-testid="confirm-create-word-btn"
              className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 border border-blue-700 cursor-pointer disabled:opacity-60"
            >
              {creating ? 'Creating...' : 'Create & Open in Word Editor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
