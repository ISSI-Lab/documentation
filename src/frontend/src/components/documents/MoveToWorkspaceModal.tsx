import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Copy,
  FolderInput,
  FolderKanban,
  Lock,
  Users,
  X,
} from 'lucide-react';
import { Document, Organization, Project, User } from '../../types';
import { api } from '../../api/client';

interface MoveToWorkspaceModalProps {
  isOpen: boolean;
  document: Document | null;
  organizations: Organization[];
  projects: Project[];
  currentUser?: User | null;
  onClose: () => void;
  onSuccess: (doc: Document, mode: 'move' | 'copy', targetOrgId: string) => void;
}

export const MoveToWorkspaceModal: React.FC<MoveToWorkspaceModalProps> = ({
  isOpen,
  document,
  organizations,
  projects,
  currentUser,
  onClose,
  onSuccess,
}) => {
  const personalOrg = organizations.find(
    (o) => currentUser?.username && o.name === `${currentUser.username}_workspace`
  );
  const sharedOrgs = organizations.filter((o) => o.id !== personalOrg?.id);

  const [mode, setMode] = useState<'move' | 'copy'>('move');
  const [targetOrgId, setTargetOrgId] = useState<string>('');
  const [targetProjectId, setTargetProjectId] = useState<string>('');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && document) {
      const isCreator = !document.created_by || document.created_by === currentUser?.id;
      setMode(isCreator ? 'move' : 'copy');
      const currentDocOrgId = document.organization_id || document.team_id || '';
      const defaultTarget =
        sharedOrgs.find((o) => o.id !== currentDocOrgId)?.id ||
        sharedOrgs[0]?.id ||
        organizations.find((o) => o.id !== currentDocOrgId)?.id ||
        organizations[0]?.id ||
        '';
      setTargetOrgId(defaultTarget);
      setTargetProjectId('');
      setCustomTitle(document.title);
      setError(null);
    }
  }, [isOpen, document?.id]);

  if (!isOpen || !document) return null;

  const isDocCreator = !document.created_by || document.created_by === currentUser?.id;

  const eligibleProjects = projects.filter((p) => {
    const pOrg = p.organization_id || p.team_id || '';
    if (pOrg !== targetOrgId) return false;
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

  const targetOrg = organizations.find((o) => o.id === targetOrgId) || null;
  const targetProj = eligibleProjects.find((p) => p.id === targetProjectId) || null;
  const isTargetPersonal = Boolean(personalOrg && targetOrgId === personalOrg.id);
  const willBeShared =
    !isTargetPersonal && targetProj?.association_type !== 'individual';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetOrgId) {
      setError('Please select a target workspace.');
      return;
    }

    try {
      setSubmitting(true);
      setError(null);
      const res = await api.moveOrCopyDocumentWorkspace(document.id, {
        mode,
        target_organization_id: targetOrgId,
        target_project_id: targetProjectId || null,
        document_type: willBeShared ? 'project_shared' : 'personal',
        title: customTitle.trim() || document.title,
      });
      onSuccess(res.document, res.mode, targetOrgId);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to transfer document to workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto">
      <div
        data-testid="move-workspace-modal"
        className="bg-white max-w-lg w-full border border-slate-300 shadow-2xl flex flex-col my-8"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-50 border border-indigo-200 text-indigo-700">
              <FolderInput className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Share or Move to Workspace</h2>
              <p className="text-xs text-slate-500">
                Promote personal documents into shared organization workspaces for team editing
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

          {/* Mode Toggle: Move vs Copy */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Transfer Action
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={!isDocCreator}
                onClick={() => setMode('move')}
                data-testid="workspace-mode-move"
                className={`p-3 border text-left cursor-pointer disabled:opacity-40 ${
                  mode === 'move'
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-950'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <ArrowRight className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Move Document</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Moves this live document and version history into the target workspace.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMode('copy')}
                data-testid="workspace-mode-copy"
                className={`p-3 border text-left cursor-pointer ${
                  mode === 'copy'
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-950'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <Copy className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Copy to Workspace</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Clones a shared editable copy while keeping your personal original private.
                </p>
              </button>
            </div>
          </div>

          {/* Target Organization */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
              <Building2 className="w-3.5 h-3.5 text-indigo-600" />
              <span>Destination Workspace</span>
            </label>
            <select
              value={targetOrgId}
              data-testid="move-target-org-select"
              onChange={(e) => {
                setTargetOrgId(e.target.value);
                setTargetProjectId('');
              }}
              className="w-full text-xs border border-slate-300 px-3 py-2 bg-white outline-none focus:border-indigo-600"
            >
              {organizations.map((org) => {
                const isPers = personalOrg?.id === org.id;
                return (
                  <option key={org.id} value={org.id}>
                    {isPers ? `${org.name} (Personal Private Workspace)` : `${org.name} (Shared Organization)`}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Target Project */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1">
              <FolderKanban className="w-3.5 h-3.5 text-slate-500" />
              <span>Destination Project (Optional)</span>
            </label>
            <select
              value={targetProjectId}
              data-testid="move-target-project-select"
              onChange={(e) => setTargetProjectId(e.target.value)}
              className="w-full text-xs border border-slate-300 px-3 py-2 bg-white outline-none focus:border-indigo-600"
            >
              <option value="">Workspace Root (No Project Container)</option>
              {eligibleProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.association_type === 'individual' ? 'Individual' : 'Team Shared'})
                </option>
              ))}
            </select>
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Document Title in Destination
            </label>
            <input
              type="text"
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              className="w-full text-xs border border-slate-300 px-3 py-2 bg-white outline-none"
            />
          </div>

          {/* Collaboration Summary Preview */}
          <div
            className={`p-3 border text-xs flex items-center gap-2.5 ${
              willBeShared
                ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            {willBeShared ? (
              <>
                <Users className="w-4 h-4 text-indigo-600 flex-shrink-0" />
                <span>
                  <strong>Shared Collaborative Editing Enabled:</strong> Members of{' '}
                  <strong>{targetOrg?.name}</strong>
                  {targetProj ? ` (${targetProj.name})` : ''} will be able to open and edit this{' '}
                  <code>{(document.format || 'markdown').toUpperCase()}</code> document in the tool.
                </span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                <span>
                  <strong>Personal Access:</strong> This document will be private to its author in{' '}
                  <strong>{targetOrg?.name}</strong>.
                </span>
              </>
            )}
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
              disabled={submitting || !targetOrgId}
              data-testid="confirm-move-workspace-btn"
              className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 border border-indigo-700 cursor-pointer disabled:opacity-50"
            >
              {submitting
                ? 'Processing...'
                : mode === 'move'
                ? 'Move to Workspace'
                : 'Copy to Workspace'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
