import React from 'react';
import {
  Users,
  FolderKanban,
  FileText,
  FileCode,
  Plus,
  Crown,
  ShieldCheck,
  ArrowRight,
  Globe,
  Layers,
  Building2,
  CheckCircle2,
  User as UserIcon,
  Lock,
  Trash2,
} from 'lucide-react';
import { Document, LatexTemplate, Organization, Project, Team, Template, User } from '../../types';

interface PersonalHomepageProps {
  currentUser: User;
  organizations?: Organization[];
  teams?: Team[]; // compatibility alias
  activeOrganizationId?: string | null;
  allProjects: Project[];
  documents: Document[];
  templates: Template[];
  latexTemplates?: LatexTemplate[];
  onNavigateToOrganizations?: () => void;
  onNavigateToTeams?: () => void; // compatibility alias
  onNavigateToProjects?: () => void;
  onNavigateToDocuments: (organizationId?: string | null, projectId?: string | null) => void;
  onNavigateToTemplates: () => void;
  onOpenCreateOrganization?: () => void;
  onOpenCreateTeam?: () => void; // compatibility alias
  onOpenJoinOrganization?: () => void;
  onOpenJoinTeam?: () => void; // compatibility alias
  onOpenCreateProject: (organizationId: string) => void;
  onOpenNewDocModal: (organizationId?: string | null, projectId?: string | null, templateId?: string | null) => void;
  onOpenNewLatexDocModal?: (templateId?: string | null) => void;
  onOpenNewWordDocModal?: () => void;
  onOpenUploadModal?: () => void;
  onViewDocument: (docId: string) => void;
  onEditDocument?: (docId: string) => void;
  onSelectOrganization?: (organizationId: string) => void;
  onSelectTeam?: (teamId: string) => void; // compatibility alias
  onDeleteProject?: (projectId: string, projectCreatedBy?: string) => void;
  onDeleteOrganization?: (org: Organization) => void;
}

export const PersonalHomepage: React.FC<PersonalHomepageProps> = ({
  currentUser,
  organizations: propOrganizations,
  teams: propTeams,
  activeOrganizationId,
  allProjects,
  documents,
  templates,
  latexTemplates = [],
  onNavigateToTeams,
  onNavigateToProjects,
  onNavigateToDocuments,
  onNavigateToTemplates,
  onOpenCreateProject,
  onOpenNewDocModal,
  onOpenNewLatexDocModal,
  onViewDocument,
  onEditDocument,
  onDeleteProject,
  onDeleteOrganization,
}) => {
  const organizations = propOrganizations || propTeams || [];

  const isPersonalWsOrg = (org?: Organization | null) =>
    Boolean(
      org &&
        ((currentUser?.username && org.name === `${currentUser.username}_workspace`) ||
          org.name.endsWith('_workspace'))
    );

  const personalOrg = organizations.find((o) => isPersonalWsOrg(o)) || null;

  // Resolve currently active workspace (defaults strictly to private Personal Workspace)
  const currentOrg =
    activeOrganizationId && activeOrganizationId !== 'all'
      ? organizations.find((o) => o.id === activeOrganizationId) || personalOrg
      : personalOrg || organizations[0] || null;

  const isPersonalMode = !currentOrg || isPersonalWsOrg(currentOrg);
  const currentOrgId = currentOrg?.id || null;

  const isCurrentOrgCreator = Boolean(
    isPersonalMode ||
      currentOrg?.is_creator ||
      (currentOrg?.created_by && currentUser?.id && currentOrg.created_by === currentUser.id) ||
      currentOrg?.user_role === 'owner'
  );

  // Strictly scope Projects to the active workspace
  const scopedProjects = allProjects.filter((p) => {
    const pOrgId = p.organization_id || p.team_id || null;
    if (isPersonalMode) {
      return (currentOrgId && pOrgId === currentOrgId) || (pOrgId === null && p.created_by === currentUser.id);
    }
    return currentOrgId !== null && pOrgId === currentOrgId;
  });

  // Strictly scope Documents to the active workspace
  const scopedDocuments = documents.filter((d) => {
    const dOrgId = d.organization_id || d.team_id || null;
    if (isPersonalMode) {
      return (currentOrgId && dOrgId === currentOrgId) || (dOrgId === null && d.created_by === currentUser.id);
    }
    return currentOrgId !== null && dOrgId === currentOrgId;
  });

  // Strictly scope Templates to what the active workspace can see or edit
  const scopedMarkdownTemplates = templates
    .filter((t) => {
      const tOrgId = t.organization_id || t.team_id || null;
      if (isPersonalMode) {
        return (
          t.visibility === 'public' ||
          (!tOrgId && t.created_by === currentUser.id) ||
          (currentOrgId !== null && tOrgId === currentOrgId)
        );
      }
      return t.visibility === 'public' || (currentOrgId !== null && tOrgId === currentOrgId);
    })
    .sort((a, b) => {
      const aOwn = (a.organization_id || a.team_id) === currentOrgId || (!a.organization_id && a.visibility === 'private');
      const bOwn = (b.organization_id || b.team_id) === currentOrgId || (!b.organization_id && b.visibility === 'private');
      return Number(bOwn) - Number(aOwn);
    });

  const scopedLatexTemplates = latexTemplates
    .filter((t) => {
      const tOrgId = t.organization_id || t.team_id || null;
      if (isPersonalMode) {
        return (
          t.visibility === 'public' ||
          (!tOrgId && t.created_by === currentUser.id) ||
          (currentOrgId !== null && tOrgId === currentOrgId)
        );
      }
      return t.visibility === 'public' || (currentOrgId !== null && tOrgId === currentOrgId);
    })
    .sort((a, b) => {
      const aOwn = (a.organization_id || a.team_id) === currentOrgId || (!a.organization_id && a.visibility === 'private');
      const bOwn = (b.organization_id || b.team_id) === currentOrgId || (!b.organization_id && b.visibility === 'private');
      return Number(bOwn) - Number(aOwn);
    });

  const totalScopedTemplatesCount = scopedMarkdownTemplates.length + scopedLatexTemplates.length;
  const recentScopedDocuments = scopedDocuments.slice(0, 6);

  const getRoleBadge = (role?: string, isCreator?: boolean, isPersonal?: boolean) => {
    if (isPersonal) {
      return (
        <span className="inline-flex items-center gap-1 text-[12px] font-medium px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
          <Lock className="w-3 h-3 text-emerald-600" />
          Personal Workspace
        </span>
      );
    }
    if (isCreator || role === 'owner') {
      return (
        <span className="inline-flex items-center gap-1 text-[12px] font-medium px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200">
          <Crown className="w-3 h-3 text-purple-600" />
          Organization Creator
        </span>
      );
    }
    if (role === 'manager') {
      return (
        <span className="inline-flex items-center gap-1 text-[12px] font-medium px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200">
          <ShieldCheck className="w-3 h-3 text-indigo-600" />
          Organization Manager
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[12px] font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
        <Users className="w-3 h-3 text-slate-500" />
        Organization Member
      </span>
    );
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'published':
        return 'bg-purple-50 text-purple-700 border-purple-200';
      case 'approved':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'in_review':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      default:
        return 'bg-amber-50 text-amber-700 border-amber-200';
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 w-full space-y-6">
      {/* Slim Scoped Workspace Banner */}
      <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-indigo-900 rounded-2xl px-5 py-3.5 sm:px-6 sm:py-4 text-white shadow-md relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 opacity-10 pointer-events-none flex items-center pr-6">
          <Layers className="w-36 h-36 text-white" />
        </div>

        <div className="relative z-10">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight">
                {isPersonalMode
                  ? `Welcome, ${currentUser.name || currentUser.username}!`
                  : currentOrg?.name}
              </h1>
              <span className="px-2 py-0.5 rounded-full bg-white/20 text-[12px] font-medium backdrop-blur-sm inline-flex items-center gap-1">
                {isPersonalMode ? (
                  <>
                    <Lock className="w-3 h-3 text-emerald-300" />
                    <span>Personal Workspace</span>
                  </>
                ) : (
                  <>
                    <Building2 className="w-3 h-3 text-blue-200" />
                    <span>Organization Workspace</span>
                  </>
                )}
              </span>
              {!isPersonalMode && (
                <span className="text-[12px] text-blue-200 uppercase tracking-wider font-medium">
                  {isCurrentOrgCreator
                    ? 'Creator'
                    : currentOrg?.user_role === 'manager'
                    ? 'Manager'
                    : 'Member'}
                </span>
              )}
            </div>
            <p className="text-blue-100 text-xs mt-0.5 max-w-2xl">
              {isPersonalMode
                ? 'Private personal workspace only for you — manage your personal projects, standalone documents, and private templates.'
                : currentOrg?.description ||
                  `Scoped workspace for ${currentOrg?.name} — view projects, documents, team formations, and templates accessible to this organization.`}
            </p>
          </div>
        </div>

        {/* Thin Single Stats Bar (Strictly Scoped to Active Workspace) */}
        <div
          data-testid="home-stats-bar"
          className={`relative z-10 mt-3 bg-white/10 backdrop-blur-sm rounded-xl border border-white/15 px-3 sm:px-4 py-1.5 grid grid-cols-2 ${
            isPersonalMode ? 'sm:grid-cols-3' : 'sm:grid-cols-4'
          } gap-2 sm:gap-0 sm:divide-x sm:divide-white/15 text-xs`}
        >
          {!isPersonalMode && (
            <button
              type="button"
              onClick={() => onNavigateToTeams && onNavigateToTeams()}
              className="flex items-center justify-between sm:justify-center gap-2 sm:px-3 py-0.5 hover:text-white transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5 text-blue-100 font-medium">
                <Users className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                <span>Members</span>
              </span>
              <span className="text-sm font-bold text-white">{currentOrg?.members_count || 1}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigateToProjects && onNavigateToProjects()}
            className="flex items-center justify-between sm:justify-center gap-2 sm:px-3 py-0.5 hover:text-white transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5 text-blue-100 font-medium">
              <FolderKanban className="w-3.5 h-3.5 text-blue-300 shrink-0" />
              <span>{isPersonalMode ? 'Personal Projects' : 'Projects'}</span>
            </span>
            <span className="text-sm font-bold text-white">{scopedProjects.length}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateToDocuments(currentOrgId)}
            className="flex items-center justify-between sm:justify-center gap-2 sm:px-3 py-0.5 hover:text-white transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5 text-blue-100 font-medium">
              <FileText className="w-3.5 h-3.5 text-blue-300 shrink-0" />
              <span>{isPersonalMode ? 'Personal Documents' : 'Documents'}</span>
            </span>
            <span className="text-sm font-bold text-white">{scopedDocuments.length}</span>
          </button>

          <button
            type="button"
            onClick={onNavigateToTemplates}
            className="flex items-center justify-between sm:justify-center gap-2 sm:px-3 py-0.5 hover:text-white transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5 text-blue-100 font-medium">
              <Globe className="w-3.5 h-3.5 text-blue-300 shrink-0" />
              <span>Templates</span>
            </span>
            <span className="text-sm font-bold text-white">{totalScopedTemplatesCount}</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Active Workspace & Scoped Projects */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Section (8 Cols) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Active Workspace Info Card */}
          {currentOrg && (
            <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`p-2.5 rounded-xl shrink-0 ${
                      isPersonalMode ? 'bg-emerald-50 text-emerald-700' : 'bg-indigo-50 text-indigo-600'
                    }`}
                  >
                    {isPersonalMode ? <Lock className="w-5 h-5" /> : <Building2 className="w-5 h-5" />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-slate-900 truncate">{currentOrg.name}</h2>
                      {getRoleBadge(currentOrg.user_role, isCurrentOrgCreator, isPersonalMode)}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {isPersonalMode
                        ? 'Private personal workspace strictly isolated to your account. Personal workspace is permanent and cannot be removed.'
                        : currentOrg.description || 'Shared organization workspace.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!isPersonalMode && onNavigateToTeams && (
                    <button
                      type="button"
                      onClick={onNavigateToTeams}
                      className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-xl transition-colors cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Team Formations</span>
                    </button>
                  )}

                  {isCurrentOrgCreator && (
                    <button
                      type="button"
                      onClick={() => onOpenCreateProject(currentOrg.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Project</span>
                    </button>
                  )}

                  {!isPersonalMode && isCurrentOrgCreator && onDeleteOrganization && (
                    <button
                      type="button"
                      onClick={() => onDeleteOrganization(currentOrg)}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                      title="Delete organization"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Scoped Projects Section */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                  <FolderKanban className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {isPersonalMode ? 'Personal Projects' : `${currentOrg?.name} Projects`}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isPersonalMode
                      ? 'Private project containers inside your personal workspace.'
                      : 'Projects accessible to this organization.'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {onNavigateToProjects && (
                  <button
                    type="button"
                    onClick={onNavigateToProjects}
                    className="text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <span>Manage Projects</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onNavigateToDocuments(currentOrgId)}
                  className="text-xs font-medium text-slate-600 hover:text-blue-600 flex items-center gap-1 cursor-pointer"
                >
                  <span>View Documents</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {scopedProjects.length === 0 ? (
              <div className="text-center py-8 px-4 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                <FolderKanban className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-700">
                  {isPersonalMode ? 'No personal projects yet' : 'No projects in this organization yet'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {isPersonalMode
                    ? 'Create a private project container or author standalone personal documents directly.'
                    : isCurrentOrgCreator
                    ? 'Create a project inside this organization to begin organizing documents.'
                    : 'Projects created by the organization creator will appear here.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {scopedProjects.map((project) => {
                  const orgId = project.organization_id || project.team_id || currentOrgId;
                  const isProjCreator = Boolean(
                    project.created_by && currentUser?.id && project.created_by === currentUser.id
                  );
                  const canCreateInProj =
                    project.document_creation_permission !== 'creator_only' ||
                    isProjCreator ||
                    isCurrentOrgCreator;
                  const canManageProj = isProjCreator || isCurrentOrgCreator;
                  return (
                    <div
                      key={project.id}
                      className="p-4 rounded-2xl border border-slate-200 hover:border-blue-300 hover:bg-blue-50/20 transition-all flex flex-col justify-between bg-slate-50/50 hover:bg-white"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-[12px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                            {currentOrg?.name || 'Personal Workspace'}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[13px] font-medium text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full flex items-center gap-1">
                              <FileText className="w-3 h-3 text-blue-500" />
                              {project.documents_count || 0} docs
                            </span>
                            {canManageProj && onDeleteProject && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteProject(project.id, project.created_by);
                                }}
                                className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                                title="Delete Project"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                        <h4 className="text-sm font-bold text-slate-900 mt-1">{project.name}</h4>
                        <div className="flex items-center gap-1.5 text-[13px] text-slate-500 mt-1">
                          <Crown className="w-3 h-3 text-amber-500 flex-shrink-0" />
                          <span>
                            Creator:{' '}
                            <strong className="text-slate-700">
                              {project.creator_name || project.creator_username || 'Creator'}
                            </strong>
                          </span>
                        </div>
                        {!isPersonalMode && project.association_type === 'individual' ? (
                          <div className="mt-1">
                            <span className="inline-flex items-center gap-1 text-[12px] font-medium px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md">
                              <UserIcon className="w-3 h-3 text-emerald-600" />
                              Individual Assigned
                            </span>
                          </div>
                        ) : !isPersonalMode && project.team_assignment_set_name ? (
                          <div className="mt-1">
                            <span className="inline-flex items-center gap-1 text-[12px] font-medium px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-md">
                              <CheckCircle2 className="w-3 h-3 text-indigo-600" />
                              Formation: {project.team_assignment_set_name}
                            </span>
                          </div>
                        ) : null}
                        <p className="text-xs text-slate-500 line-clamp-2 mt-1">
                          {project.description || 'No description.'}
                        </p>

                        {!isPersonalMode && project.association_type === 'individual' ? (
                          (project.individual_members || []).length > 0 && (
                            <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap gap-1">
                              {project.individual_members?.map((im) => (
                                <span
                                  key={im.user_id}
                                  className="text-[12px] bg-white text-slate-700 font-medium px-1.5 py-0.5 rounded border border-slate-200 shadow-2xs"
                                >
                                  {im.user_name || im.user_id} ({im.role})
                                </span>
                              ))}
                            </div>
                          )
                        ) : !isPersonalMode ? (
                          (project.assigned_teams || []).length > 0 && (
                            <div className="mt-2.5 pt-2 border-t border-slate-100 flex flex-wrap gap-1">
                              {project.assigned_teams?.map((at) => (
                                <span
                                  key={at.team_id}
                                  className="text-[12px] bg-white text-slate-700 font-medium px-1.5 py-0.5 rounded border border-slate-200 shadow-2xs"
                                >
                                  {at.team_name}
                                </span>
                              ))}
                            </div>
                          )
                        ) : null}
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-100 pt-3 mt-3">
                        <button
                          type="button"
                          onClick={() => onNavigateToDocuments(orgId, project.id)}
                          className="text-xs font-medium text-blue-600 hover:text-blue-800 cursor-pointer"
                        >
                          View Documents &rarr;
                        </button>
                        {canCreateInProj ? (
                          <button
                            type="button"
                            onClick={() => onOpenNewDocModal(orgId, project.id)}
                            className="text-xs font-medium text-slate-700 hover:text-blue-600 bg-slate-100 hover:bg-blue-50 px-2.5 py-1 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3 h-3 text-slate-500" />
                            <span>New Doc</span>
                          </button>
                        ) : (
                          <span
                            className="text-[12px] font-medium text-slate-400 bg-slate-100 px-2 py-1 rounded-lg flex items-center gap-1 cursor-not-allowed"
                            title="Only the Project Creator can author documents in this project"
                          >
                            <Lock className="w-3 h-3 text-slate-400" />
                            <span>Creator Only</span>
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Section: Scoped Documents & Scoped Templates */}
        <div className="lg:col-span-4 space-y-6">
          {/* Scoped Documents Card */}
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center space-x-2">
                <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                  <FileText className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-slate-900">
                  {isPersonalMode ? 'Personal Documents' : 'Organization Documents'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigateToDocuments(currentOrgId)}
                className="text-xs text-blue-600 hover:text-blue-800 font-medium cursor-pointer"
              >
                View All &rarr;
              </button>
            </div>

            {recentScopedDocuments.length === 0 ? (
              <div className="text-center py-6 text-xs text-slate-500">
                {isPersonalMode
                  ? 'No personal documents yet.'
                  : 'No documents in this organization yet.'}
                <button
                  type="button"
                  onClick={() => onOpenNewDocModal(currentOrgId)}
                  className="block mx-auto mt-2 text-blue-600 font-semibold hover:underline cursor-pointer"
                >
                  Create document
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {recentScopedDocuments.map((doc) => (
                  <div
                    key={doc.id}
                    onClick={() => {
                      if (
                        (doc.format === 'docx' ||
                          doc.format === 'pdf' ||
                          doc.format === 'markdown_file' ||
                          doc.format === 'latex') &&
                        onEditDocument
                      ) {
                        onEditDocument(doc.id);
                      } else {
                        onViewDocument(doc.id);
                      }
                    }}
                    className="cursor-pointer p-3 rounded-xl border border-slate-100 hover:border-slate-300 hover:bg-slate-50/80 transition-all"
                  >
                    <div className="flex items-center justify-between mb-1 gap-2">
                      <span className="text-xs font-bold text-slate-800 line-clamp-1 hover:text-blue-600">
                        {doc.title}
                      </span>
                      {doc.format === 'docx' ? (
                        <span className="text-[11.5px] font-medium px-1.5 py-0.5 rounded border bg-blue-50 text-blue-700 border-blue-200">
                          DOCX
                        </span>
                      ) : doc.format === 'pdf' ? (
                        <span className="text-[11.5px] font-medium px-1.5 py-0.5 rounded border bg-rose-50 text-rose-700 border-rose-200">
                          PDF
                        </span>
                      ) : doc.format === 'markdown_file' ? (
                        <span className="text-[11.5px] font-medium px-1.5 py-0.5 rounded border bg-slate-100 text-slate-800 border-slate-300">
                          MD
                        </span>
                      ) : doc.format !== 'latex' ? (
                        <span
                          className={`text-[11.5px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded border ${getStatusBadge(
                            doc.status
                          )}`}
                        >
                          {doc.status.replace('_', ' ')}
                        </span>
                      ) : doc.version_tag ? (
                        <span className="text-[11.5px] font-medium px-1.5 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200">
                          v{doc.version_tag}
                        </span>
                      ) : null}
                    </div>
                    <div className="flex items-center justify-between text-[12px] text-slate-400 mt-1">
                      <span>{doc.template_title}</span>
                      <span>{new Date(doc.updated_at).toLocaleDateString()}</span>
                    </div>
                    <div className="flex items-center gap-1 text-[12px] text-slate-500 mt-1.5 pt-1 border-t border-slate-100">
                      <UserIcon className="w-2.5 h-2.5 text-slate-400 flex-shrink-0" />
                      <span className="truncate">
                        Creator:{' '}
                        <strong className="text-slate-700">
                          {doc.creator_name || doc.creator_username || doc.author}
                        </strong>
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Scoped Templates Spotlight */}
          <div className="bg-gradient-to-br from-indigo-900 to-slate-900 rounded-3xl p-6 text-white shadow-md space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div className="flex items-center space-x-2">
                <div className="p-2 bg-indigo-500/20 text-indigo-300 rounded-xl">
                  <Globe className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">
                    {isPersonalMode ? 'Personal & Public Templates' : 'Accessible Templates'}
                  </h3>
                  <p className="text-[13px] text-slate-400">
                    {isPersonalMode
                      ? 'Your private & public blueprints'
                      : `${currentOrg?.name} & public blueprints`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onNavigateToTemplates}
                className="text-xs text-indigo-300 hover:text-white font-medium flex items-center gap-1 cursor-pointer"
              >
                <span>Browse</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            <div className="space-y-2.5">
              {scopedMarkdownTemplates.slice(0, 3).map((tpl) => (
                <div
                  key={tpl.id}
                  className="bg-white/10 hover:bg-white/15 p-3 rounded-xl border border-white/10 transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11.5px] font-medium uppercase px-1.5 py-0.2 bg-blue-500/30 text-blue-200 border border-blue-400/30 rounded">
                        Markdown
                      </span>
                      <h4 className="text-xs font-bold text-white truncate">{tpl.title}</h4>
                    </div>
                    <p className="text-[12px] text-slate-300 line-clamp-1 mt-0.5">
                      {tpl.visibility === 'public' ? 'Public' : isPersonalMode ? 'Personal' : currentOrg?.name} &bull;{' '}
                      {(tpl.document_elements || []).length} sections
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenNewDocModal(currentOrgId, undefined, tpl.id)}
                    className="shrink-0 px-2.5 py-1 bg-indigo-500 hover:bg-indigo-600 text-white text-[13px] font-medium rounded-lg shadow-xs transition-colors cursor-pointer"
                  >
                    Use
                  </button>
                </div>
              ))}

              {scopedLatexTemplates.slice(0, 3).map((tpl) => (
                <div
                  key={tpl.id}
                  className="bg-white/10 hover:bg-white/15 p-3 rounded-xl border border-white/10 transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11.5px] font-medium uppercase px-1.5 py-0.2 bg-purple-500/30 text-purple-200 border border-purple-400/30 rounded flex items-center gap-0.5">
                        <FileCode className="w-2.5 h-2.5" /> LaTeX
                      </span>
                      <h4 className="text-xs font-bold text-white truncate">{tpl.title}</h4>
                    </div>
                    <p className="text-[12px] text-slate-300 line-clamp-1 mt-0.5">
                      {tpl.visibility === 'public' ? 'Public' : isPersonalMode ? 'Personal' : currentOrg?.name} &bull;{' '}
                      {tpl.compiler || 'pdflatex'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenNewLatexDocModal) {
                        onOpenNewLatexDocModal(tpl.id);
                      } else {
                        onNavigateToTemplates();
                      }
                    }}
                    className="shrink-0 px-2.5 py-1 bg-indigo-500 hover:bg-indigo-600 text-white text-[13px] font-medium rounded-lg shadow-xs transition-colors cursor-pointer"
                  >
                    Use
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={onNavigateToTemplates}
              className="w-full py-2 bg-white/10 hover:bg-white/20 text-indigo-200 hover:text-white text-xs font-medium rounded-xl text-center transition-colors block cursor-pointer"
            >
              Explore {totalScopedTemplatesCount} Accessible Templates &rarr;
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
