import React, { useEffect, useState } from 'react';
import {
  FileText,
  FolderKanban,
  Lock,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { Document, Organization, Project, User } from '../../../types';
import { api } from '../../../api/client';
import { DestinationWorkspaceField } from '../DestinationWorkspaceField';

interface CreateMarkdownFileModalProps {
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

export const CreateMarkdownFileModal: React.FC<CreateMarkdownFileModalProps> = ({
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
  const [tagsInput, setTagsInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTitle('');
      const defaultOrg = activeOrganizationId || personalOrg?.id || organizations[0]?.id || '';
      let targetOrgId = defaultOrg;
      let targetProjectId = initialProjectId || '';

      if (targetProjectId) {
        const p = projects.find((proj) => proj.id === targetProjectId);
        if (p?.organization_id || p?.team_id) {
          targetOrgId = (p.organization_id || p.team_id)!;
        }
        const isCreatorOnly = p?.document_creation_permission === 'creator_only';
        const isProjCreator = Boolean(p?.created_by && currentUser?.id && p.created_by === currentUser.id);
        const pOrg = organizations.find((o) => o.id === targetOrgId);
        const isOrgCreator = Boolean(
          pOrg?.is_creator ||
            (pOrg?.created_by && currentUser?.id && pOrg.created_by === currentUser.id) ||
            pOrg?.user_role === 'owner'
        );
        if (isCreatorOnly && !isProjCreator && !isOrgCreator) {
          targetProjectId = '';
        }
      }

      setSelectedOrgId(targetOrgId);
      setShowDestinationWorkspace(false);
      setProjectId(targetProjectId);
      setTagsInput('');
      setError(null);
    }
  }, [isOpen, activeOrganizationId, initialProjectId, currentUser, organizations, projects, personalOrg?.id]);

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

  const isSelectedPersonal = Boolean(!selectedOrgId || (personalOrg && selectedOrgId === personalOrg.id));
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
      const cleanTitle = title.trim();
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim().replace(/^#+/, ''))
        .filter(Boolean);

      const created = await api.createMarkdownFile({
        title: cleanTitle,
        organization_id: selectedOrgId || null,
        project_id: projectId || null,
        document_type: resolvedDocType,
        author: currentUser?.name || currentUser?.username || undefined,
        tags,
        content: `# ${cleanTitle}\n\n`,
      });

      showToast?.(`Markdown document "${created.title}" created!`, 'success');
      onCreated(created);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create Markdown document.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-4">
      <div
        data-testid="create-markdown-file-modal"
        className="relative bg-white border border-slate-300 max-w-lg w-full shadow-2xl flex flex-col max-h-[85vh]"
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 flex-shrink-0">
          <div className="flex items-center space-x-2.5">
            <div className="p-1.5 bg-blue-50 text-blue-600 border border-blue-200">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">New Markdown Document</h2>
              <p className="text-xs text-slate-500">
                Create a freeform Markdown file without a template
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="flex flex-col flex-1 min-h-0">
          <div className="px-5 py-4 overflow-y-auto space-y-3 flex-1 min-h-0">
            {error && (
              <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 text-xs">
                {error}
              </div>
            )}

            {/* Document Title */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Document Title *
              </label>
              <input
                type="text"
                required
                data-testid="markdown-file-title-input"
                placeholder="e.g. Meeting Notes or Architecture Draft"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 text-xs text-slate-900 focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Starts pre-filled with <code className="bg-slate-100 px-1 py-0.5 border border-slate-200"># {title.trim() || 'Title'}</code> in the split-pane Markdown editor.
              </p>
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
              selectTestId="create-mdfile-workspace-select"
              focusClass="focus:border-blue-600"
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
                  Tags (optional, comma-separated)
                </label>
                <input
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="notes, draft, spec"
                  className="w-full text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none focus:border-blue-600"
                />
              </div>
            </div>

            {/* Resolved Workspace Scope Badge */}
            <div
              className={`px-3 py-2 border text-xs flex items-center gap-2 ${
                resolvedDocType === 'personal'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-indigo-50 border-indigo-200 text-indigo-900'
              }`}
            >
              {resolvedDocType === 'personal' ? (
                <>
                  <Lock className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                  <span>
                    Created as a <strong>Personal</strong> Markdown document (private to you).
                  </span>
                </>
              ) : (
                <>
                  <Users className="w-3.5 h-3.5 text-indigo-600 flex-shrink-0" />
                  <span>
                    Created as a <strong>Shared</strong> Markdown document in this workspace.
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-200 bg-slate-50 flex-shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              data-testid="confirm-create-mdfile-btn"
              className="inline-flex items-center px-4 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-sm disabled:opacity-50 transition-colors cursor-pointer border border-blue-700"
            >
              <Sparkles className="w-3.5 h-3.5 mr-1.5" />
              {creating ? 'Creating...' : 'Create & Open Editor'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
