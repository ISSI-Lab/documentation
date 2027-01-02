import React, { useState, useEffect, useRef } from 'react';
import {
  FileText,
  FileCode,
  Search,
  PlusCircle,
  Eye,
  Edit3,
  Download,
  Trash2,
  Filter,
  Clock,
  User as UserIcon,
  Layers,
  FolderKanban,
  Users,
  Lock,
  Globe,
  Building2,
  Send,
  Copy,
  Check,
  Info,
  X,
  Tag,
  Plus,
  CheckCircle2,
  FileUp,
  FolderInput,
  ChevronDown,
} from 'lucide-react';
import { Document, DocumentStatus, Organization, Project, Team, Template, User } from '../../types';
import { api } from '../../api/client';

interface DocumentListProps {
  documents: Document[];
  templates: Template[];
  organizations?: Organization[];
  teams?: Team[]; // compatibility alias
  projects: Project[];
  currentUser?: User | null;
  activeOrganizationId?: string | null;
  activeTeamId?: string | null; // compatibility alias
  activeProjectId: string | null;
  loading: boolean;
  onOpenCreateModal: (projectId?: string | null) => void;
  onOpenCreateMarkdownFileModal?: (projectId?: string | null) => void;
  onOpenCreateLatexModal?: () => void;
  onOpenCreateWordModal?: () => void;
  onOpenCreatePdfModal?: () => void;
  onOpenUploadModal?: () => void;
  onOpenMoveWorkspace?: (doc: Document) => void;
  onEditDocument: (docId: string) => void;
  onViewDocument: (docId: string) => void;
  onDeleteDocument: (doc: Document) => void;
  onUpdateDocument?: (docId: string, patch: Partial<Document>) => Promise<void>;
  onExportMarkdown: (docId: string) => void;
  onOpenSubmissions?: (docId?: string) => void;
  onViewDocumentWithTab?: (docId: string, tab: 'overview' | 'submissions' | 'my_submission') => void;
  onOpenLatexVersions?: (docId: string) => void;
  onRefreshDocuments?: () => Promise<void>;
  showToast?: (message: string, type?: 'success' | 'error') => void;
}

export const DocumentList: React.FC<DocumentListProps> = ({
  documents,
  templates,
  organizations: propOrganizations,
  teams: propTeams,
  projects,
  currentUser,
  activeOrganizationId,
  activeTeamId,
  activeProjectId,
  loading,
  onOpenCreateModal,
  onOpenCreateMarkdownFileModal,
  onOpenCreateLatexModal,
  onOpenCreateWordModal,
  onOpenCreatePdfModal,
  onOpenUploadModal,
  onOpenMoveWorkspace,
  onEditDocument,
  onViewDocument,
  onDeleteDocument,
  onUpdateDocument,
  onExportMarkdown,
  onOpenSubmissions,
  onViewDocumentWithTab,
  onOpenLatexVersions,
  onRefreshDocuments,
  showToast,
}) => {
  const organizations = propOrganizations || propTeams || [];
  const initialOrgId = activeOrganizationId || activeTeamId || null;

  const [selectedCategory, setSelectedCategory] = useState<'recent' | 'personal' | 'organizations'>('recent');
  const [selectedOrgId, setSelectedOrgId] = useState<string>(initialOrgId || 'all');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(activeProjectId || 'all');
  const [search, setSearch] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [selectedFormat, setSelectedFormat] = useState<string>('all');
  const [isCreateMenuOpen, setIsCreateMenuOpen] = useState(false);
  const createMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isCreateMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) {
        setIsCreateMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsCreateMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isCreateMenuOpen]);

  // LaTeX Document Info Modal state (for changing title and managing tags)
  const [infoDoc, setInfoDoc] = useState<Document | null>(null);
  const [infoTitle, setInfoTitle] = useState('');
  const [infoTags, setInfoTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState('');
  const [savingInfo, setSavingInfo] = useState(false);
  const [infoError, setInfoError] = useState<string | null>(null);

  // LaTeX Commit Version Modal state
  const [commitDoc, setCommitDoc] = useState<Document | null>(null);
  const [commitVersionInput, setCommitVersionInput] = useState('');
  const [commitCommentInput, setCommitCommentInput] = useState('');
  const [committingVersion, setCommittingVersion] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [localVersionTags, setLocalVersionTags] = useState<Record<string, string>>({});

  const handleOpenCommitModal = (doc: Document) => {
    setCommitDoc(doc);
    setCommitVersionInput('');
    setCommitCommentInput('');
    setCommitError(null);
  };

  const handleCommitVersion = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!commitDoc) return;
    const cleanVersion = commitVersionInput.trim();
    if (!cleanVersion) {
      setCommitError('Please enter a version (e.g., v1.0).');
      return;
    }

    try {
      setCommittingVersion(true);
      setCommitError(null);
      const res = await api.commitLatexVersion(commitDoc.id, {
        version_tag: cleanVersion,
        comment: commitCommentInput.trim() || undefined,
      });
      setLocalVersionTags((prev) => ({
        ...prev,
        [commitDoc.id]: res.version_tag || cleanVersion,
      }));
      if (onRefreshDocuments) {
        await onRefreshDocuments();
      }
      if (showToast) {
        showToast(`Committed version "${res.version_tag || cleanVersion}" for "${commitDoc.title}"!`);
      }
      setCommitDoc(null);
    } catch (err: any) {
      setCommitError(err.message || 'Failed to commit version.');
    } finally {
      setCommittingVersion(false);
    }
  };

  const handleOpenInfoModal = (doc: Document) => {
    setInfoDoc(doc);
    setInfoTitle(doc.title);
    setInfoTags(doc.tags ? [...doc.tags] : []);
    setNewTagInput('');
    setInfoError(null);
  };

  const handleAddTag = () => {
    if (!newTagInput.trim()) return;
    const rawTags = newTagInput
      .split(',')
      .map((t) => t.trim().replace(/^#+/, ''))
      .filter(Boolean);
    if (rawTags.length === 0) return;
    setInfoTags((prev) => {
      const next = [...prev];
      for (const rt of rawTags) {
        if (!next.some((existing) => existing.toLowerCase() === rt.toLowerCase())) {
          next.push(rt);
        }
      }
      return next;
    });
    setNewTagInput('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setInfoTags((prev) => prev.filter((t) => t !== tagToRemove));
  };

  const handleSaveInfo = async () => {
    if (!infoDoc) return;
    if (!infoTitle.trim()) {
      setInfoError('Document title is required.');
      return;
    }

    // Merge any pending un-added tag text from input
    const pendingTags = newTagInput
      .split(',')
      .map((t) => t.trim().replace(/^#+/, ''))
      .filter(Boolean);
    const finalTags = [...infoTags];
    for (const pt of pendingTags) {
      if (!finalTags.some((existing) => existing.toLowerCase() === pt.toLowerCase())) {
        finalTags.push(pt);
      }
    }

    try {
      setSavingInfo(true);
      setInfoError(null);
      if (onUpdateDocument) {
        await onUpdateDocument(infoDoc.id, {
          title: infoTitle.trim(),
          tags: finalTags,
        });
      } else {
        await api.updateDocument(infoDoc.id, {
          title: infoTitle.trim(),
          tags: finalTags,
        });
      }
      setInfoDoc(null);
    } catch (err: any) {
      setInfoError(err.message || 'Failed to update document info.');
    } finally {
      setSavingInfo(false);
    }
  };

  useEffect(() => {
    const currentPropOrgId = activeOrganizationId || activeTeamId || null;
    if (currentPropOrgId === 'all') {
      setSelectedOrgId('all');
      setSelectedCategory('recent');
      setSelectedProjectId('all');
    } else if (currentPropOrgId) {
      setSelectedOrgId(currentPropOrgId);
      setSelectedCategory('organizations');
      setSelectedProjectId('all');
    }
  }, [activeOrganizationId, activeTeamId]);

  useEffect(() => {
    if (activeProjectId) {
      setSelectedProjectId(activeProjectId);
    }
  }, [activeProjectId]);

  const personalOrgId =
    organizations.find(
      (o) =>
        (currentUser?.username && o.name === `${currentUser.username}_workspace`) ||
        o.name.endsWith('_workspace')
    )?.id || null;

  const currentWorkspaceOrgId = activeOrganizationId || activeTeamId || personalOrgId || null;
  const isAllOrgsMode = currentWorkspaceOrgId === 'all';
  const scopedSingleOrg =
    !isAllOrgsMode && currentWorkspaceOrgId
      ? organizations.find((o) => o.id === currentWorkspaceOrgId) || null
      : null;
  const isPersonalScopedMode = Boolean(
    scopedSingleOrg &&
      ((currentUser?.username && scopedSingleOrg.name === `${currentUser.username}_workspace`) ||
        scopedSingleOrg.name.endsWith('_workspace'))
  );

  const isPersonalDoc = (doc: Document) => {
    const docOrg = doc.organization_id || doc.team_id || null;
    return (
      docOrg === null ||
      (personalOrgId !== null && docOrg === personalOrgId) ||
      (doc.document_type === 'personal' && doc.created_by === currentUser?.id && !docOrg)
    );
  };

  // Base document set allowed under active workspace selection
  const workspaceDocuments = documents.filter((doc) => {
    if (isAllOrgsMode || !scopedSingleOrg) return true;
    const docOrgId = doc.organization_id || doc.team_id || null;
    if (isPersonalScopedMode) {
      return docOrgId === scopedSingleOrg.id || (docOrgId === null && doc.created_by === currentUser?.id);
    }
    return docOrgId === scopedSingleOrg.id;
  });

  const personalCount = workspaceDocuments.filter(isPersonalDoc).length;
  const orgCount = workspaceDocuments.filter((d) => Boolean(d.organization_id || d.team_id)).length;

  const getOrganizationName = (orgId: string | null) => {
    if (!orgId) return null;
    const org = organizations.find((item) => item.id === orgId);
    return org ? org.name : 'Organization Document';
  };

  const getProjectName = (projId: string | null) => {
    if (!projId) return null;
    const p = projects.find((item) => item.id === projId);
    return p ? p.name : null;
  };

  // Projects available based on current scope & organization
  const filteredProjectOptions = projects.filter((p) => {
    const pOrgId = p.organization_id || p.team_id || null;
    if (!isAllOrgsMode && scopedSingleOrg) {
      if (isPersonalScopedMode) {
        return pOrgId === scopedSingleOrg.id || (pOrgId === null && p.created_by === currentUser?.id);
      }
      return pOrgId === scopedSingleOrg.id;
    }
    if (selectedCategory === 'personal') {
      return !pOrgId || (personalOrgId && pOrgId === personalOrgId);
    }
    if (selectedCategory === 'organizations') {
      if (selectedOrgId !== 'all') return pOrgId === selectedOrgId;
      return Boolean(pOrgId);
    }
    if (selectedCategory === 'recent') {
      if (selectedOrgId !== 'all') return pOrgId === selectedOrgId;
    }
    return true;
  });

  // Selected project for current view context
  const currentSelectedProject = selectedProjectId !== 'all'
    ? projects.find((p) => p.id === selectedProjectId) || null
    : null;

  const isSelectedProjectCreatorOnly = currentSelectedProject?.document_creation_permission === 'creator_only';

  const isCurrentProjectCreator = Boolean(
    currentSelectedProject?.created_by &&
    currentUser?.id &&
    currentSelectedProject.created_by === currentUser.id
  );

  const currentProjectOrgId = currentSelectedProject?.organization_id || currentSelectedProject?.team_id || null;
  const currentProjectOrg = organizations.find((o) => o.id === currentProjectOrgId);

  const isCurrentProjectOrgCreator = Boolean(
    currentProjectOrg?.is_creator ||
    (currentProjectOrg?.created_by && currentUser?.id && currentProjectOrg.created_by === currentUser.id) ||
    currentProjectOrg?.user_role === 'owner'
  );

  const isCreatorInCurrentProject = isCurrentProjectCreator || isCurrentProjectOrgCreator;

  // Can the current user create a document in the currently selected project context?
  const canCreateInCurrentContext = !currentSelectedProject || !isSelectedProjectCreatorOnly || isCreatorInCurrentProject;

  const currentProjectCreatorDisplayName =
    currentSelectedProject?.creator_name ||
    currentSelectedProject?.creator_username ||
    currentProjectOrg?.creator_name ||
    currentProjectOrg?.creator_username ||
    'the Project Creator';

  const handleOpenCreateModal = () => {
    if (!canCreateInCurrentContext) {
      return;
    }
    onOpenCreateModal(currentSelectedProject?.id || null);
  };

  // Filter documents
  const filtered = workspaceDocuments
    .filter((doc) => {
      const docOrgId = doc.organization_id || doc.team_id || null;

      // Format filter
      if (selectedFormat !== 'all') {
        const docFormat = doc.format || 'markdown';
        if (docFormat !== selectedFormat) return false;
      }

      // 0. Once a submittable master document is copied, hide original from participant/team
      if (
        doc.is_submittable &&
        !doc.copied_from_id &&
        currentUser?.id &&
        doc.created_by !== currentUser.id
      ) {
        if (doc.document_type === 'personal') {
          const hasUserCopy = documents.some(
            (d) => d.copied_from_id === doc.id && d.created_by === currentUser.id
          );
          if (hasUserCopy) return false;
        } else {
          const hasTeamCopy = documents.some(
            (d) => d.copied_from_id === doc.id && Boolean(d.assigned_team_id)
          );
          if (hasTeamCopy) return false;
        }
      }

      // 1. Scope category filter (Only active when viewing All Organizations)
      if (isAllOrgsMode) {
        if (selectedCategory === 'personal') {
          if (!isPersonalDoc(doc)) return false;
        } else if (selectedCategory === 'organizations') {
          if (selectedOrgId !== 'all') {
            if (docOrgId !== selectedOrgId) {
              if (personalOrgId && selectedOrgId === personalOrgId && docOrgId === null && doc.created_by === currentUser?.id) {
                // allowed
              } else {
                return false;
              }
            }
          } else if (!docOrgId) {
            return false;
          }
        } else if (selectedCategory === 'recent') {
          if (selectedOrgId !== 'all') {
            if (docOrgId !== selectedOrgId) {
              if (personalOrgId && selectedOrgId === personalOrgId && docOrgId === null && doc.created_by === currentUser?.id) {
                // allowed
              } else {
                return false;
              }
            }
          }
        }
      }

      // 2. Project filter
      if (selectedProjectId !== 'all' && doc.project_id !== selectedProjectId) {
        return false;
      }

      // 3. Template filter
      if (selectedTemplateId !== 'all' && doc.template_id !== selectedTemplateId) {
        return false;
      }

      // 4. Status filter
      if (selectedStatus !== 'all' && doc.status !== selectedStatus) {
        return false;
      }

      // 5. Search query
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchTitle = doc.title.toLowerCase().includes(q);
        const matchAuthor = (doc.author || '').toLowerCase().includes(q);
        const matchTpl = (doc.template_title || '').toLowerCase().includes(q);
        const matchTag = (doc.tags || []).some((t) => t.toLowerCase().includes(q));
        if (!matchTitle && !matchAuthor && !matchTag && !matchTpl) return false;
      }

      return true;
    })
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());

  const getStatusBadge = (status: DocumentStatus) => {
    switch (status) {
      case 'published':
        return 'bg-purple-50 text-purple-700 border-purple-300';
      case 'approved':
        return 'bg-emerald-50 text-emerald-700 border-emerald-300';
      case 'in_review':
        return 'bg-blue-50 text-blue-700 border-blue-300';
      default:
        return 'bg-amber-50 text-amber-700 border-amber-300';
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full">
      {/* Header */}
      <div className="sm:flex sm:items-center sm:justify-between pb-6 border-b border-slate-300 mb-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <FileText className="w-7 h-7 text-blue-600" />
              Documents
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Collaborative template-driven documentation across your personal and organization workspaces.
          </p>
        </div>
        <div className="mt-4 sm:mt-0 flex flex-wrap items-center gap-2">
          {onOpenUploadModal && (
            <button
              type="button"
              data-testid="open-upload-doc-btn"
              onClick={onOpenUploadModal}
              className="inline-flex items-center px-3.5 py-2 border border-emerald-700 text-xs font-semibold shadow-sm text-white bg-emerald-600 hover:bg-emerald-700 transition-colors cursor-pointer"
            >
              <FileUp className="w-4 h-4 mr-1.5" />
              Upload
            </button>
          )}
          {canCreateInCurrentContext ? (
            <div className="relative" ref={createMenuRef}>
              <button
                type="button"
                data-testid="open-create-menu-btn"
                aria-haspopup="menu"
                aria-expanded={isCreateMenuOpen}
                onClick={() => setIsCreateMenuOpen((prev) => !prev)}
                className="inline-flex items-center px-3.5 py-2 border border-blue-700 text-xs font-semibold shadow-sm text-white bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer"
              >
                <PlusCircle className="w-4 h-4 mr-1.5" />
                Create
                <ChevronDown
                  className={`w-3.5 h-3.5 ml-1.5 transition-transform ${
                    isCreateMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isCreateMenuOpen && (
                <div
                  role="menu"
                  data-testid="create-document-menu"
                  className="absolute right-0 mt-1 w-64 bg-white border border-slate-300 shadow-lg z-30 py-1"
                >
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="create-option-markdown-template"
                    onClick={() => {
                      setIsCreateMenuOpen(false);
                      handleOpenCreateModal();
                    }}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50 transition-colors cursor-pointer flex items-start gap-2.5"
                  >
                    <Layers className="w-4 h-4 text-blue-600 mt-0.5 flex-shrink-0" />
                    <div>
                      <div className="text-xs font-bold text-slate-900">Markdown (From Template)</div>
                      <div className="text-[11px] text-slate-500 leading-tight mt-0.5">
                        Structured template with sharing &amp; submissions
                      </div>
                    </div>
                  </button>
                  {onOpenCreateMarkdownFileModal && (
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="create-option-markdown-file"
                      onClick={() => {
                        setIsCreateMenuOpen(false);
                        onOpenCreateMarkdownFileModal(currentSelectedProject?.id || null);
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50 transition-colors cursor-pointer flex items-start gap-2.5 border-t border-slate-100"
                    >
                      <FileText className="w-4 h-4 text-slate-700 mt-0.5 flex-shrink-0" />
                      <div>
                        <div className="text-xs font-bold text-slate-900">Markdown (.md)</div>
                        <div className="text-[11px] text-slate-500 leading-tight mt-0.5">
                          Freeform blank .md file without a template
                        </div>
                      </div>
                    </button>
                  )}
                  {onOpenCreateWordModal && (
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="create-option-word"
                      onClick={() => {
                        setIsCreateMenuOpen(false);
                        onOpenCreateWordModal();
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-sky-50 transition-colors cursor-pointer flex items-start gap-2.5 border-t border-slate-100"
                    >
                      <FileText className="w-4 h-4 text-sky-600 mt-0.5 flex-shrink-0" />
                      <div>
                        <div className="text-xs font-bold text-slate-900">Word (.docx)</div>
                        <div className="text-[11px] text-slate-500 leading-tight mt-0.5">
                          Paginated rich-text Word document
                        </div>
                      </div>
                    </button>
                  )}
                  {onOpenCreatePdfModal && (
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="create-option-pdf"
                      onClick={() => {
                        setIsCreateMenuOpen(false);
                        onOpenCreatePdfModal();
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-rose-50 transition-colors cursor-pointer flex items-start gap-2.5 border-t border-slate-100"
                    >
                      <FileText className="w-4 h-4 text-rose-600 mt-0.5 flex-shrink-0" />
                      <div>
                        <div className="text-xs font-bold text-slate-900">PDF (.pdf)</div>
                        <div className="text-[11px] text-slate-500 leading-tight mt-0.5">
                          PDF document with annotations &amp; signing
                        </div>
                      </div>
                    </button>
                  )}
                  {onOpenCreateLatexModal && (
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="create-option-latex"
                      onClick={() => {
                        setIsCreateMenuOpen(false);
                        onOpenCreateLatexModal();
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-indigo-50 transition-colors cursor-pointer flex items-start gap-2.5 border-t border-slate-100"
                    >
                      <FileCode className="w-4 h-4 text-indigo-600 mt-0.5 flex-shrink-0" />
                      <div>
                        <div className="text-xs font-bold text-slate-900">LaTeX (.tex)</div>
                        <div className="text-[11px] text-slate-500 leading-tight mt-0.5">
                          Multi-file LaTeX project with live PDF
                        </div>
                      </div>
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              disabled
              title={`This project is restricted to Creator Only documents. Only the project creator (${currentProjectCreatorDisplayName}) can create documents.`}
              className="inline-flex items-center px-4 py-2 border border-slate-300 text-xs font-semibold text-slate-400 bg-slate-100 cursor-not-allowed opacity-80 shadow-none"
            >
              <Lock className="w-4 h-4 mr-1.5 text-slate-400" />
              Creator Only (Locked)
            </button>
          )}
        </div>
      </div>

      {/* Scope Category Bar */}
      <div className="space-y-4 mb-6 w-full">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 w-full">
          {isAllOrgsMode ? (
            <div className="inline-flex rounded-md border border-slate-300 bg-white divide-x divide-slate-200 shadow-sm overflow-hidden w-full sm:w-auto">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('recent');
                  setSelectedOrgId('all');
                  setSelectedProjectId('all');
                }}
                className={`px-4 py-2 text-xs font-medium flex items-center justify-center gap-1.5 transition-all duration-150 cursor-pointer text-center sm:min-w-[170px] ${
                  selectedCategory === 'recent'
                    ? 'bg-blue-50 text-blue-900 font-bold shadow-inner'
                    : 'bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>All Documents ({workspaceDocuments.length})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('personal');
                  setSelectedOrgId('all');
                  setSelectedProjectId('all');
                }}
                className={`px-4 py-2 text-xs font-medium flex items-center justify-center gap-1.5 transition-all duration-150 cursor-pointer text-center sm:min-w-[170px] ${
                  selectedCategory === 'personal'
                    ? 'bg-emerald-50 text-emerald-900 font-bold shadow-inner'
                    : 'bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Personal Documents ({personalCount})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('organizations');
                  setSelectedProjectId('all');
                }}
                className={`px-4 py-2 text-xs font-medium flex items-center justify-center gap-1.5 transition-all duration-150 cursor-pointer text-center sm:min-w-[170px] ${
                  selectedCategory === 'organizations'
                    ? 'bg-indigo-50 text-indigo-900 font-bold shadow-inner'
                    : 'bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>Organization Documents ({orgCount})</span>
              </button>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-300 shadow-2xs text-xs font-medium text-slate-700">
              {isPersonalScopedMode ? (
                <>
                  <Lock className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Personal Workspace:</span>
                  <strong className="text-slate-900">{scopedSingleOrg?.name}</strong>
                  <span className="text-slate-400">({workspaceDocuments.length} docs)</span>
                </>
              ) : (
                <>
                  <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Organization Workspace:</span>
                  <strong className="text-slate-900">{scopedSingleOrg?.name}</strong>
                  <span className="text-slate-400">({workspaceDocuments.length} docs)</span>
                </>
              )}
            </div>
          )}

          {/* Search */}
          <div className="relative flex-1 max-w-md w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by title, author, template, or tags..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-slate-300 text-xs text-slate-900 placeholder-slate-400 focus:ring-2 focus:ring-blue-500 outline-none bg-white"
            />
          </div>
        </div>
      </div>

      {/* Filter Options Bar */}
      <div className="w-full bg-white p-3.5 border border-slate-300 shadow-sm mb-6 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600 mr-1">
          <Filter className="w-4 h-4 text-slate-400" />
          <span>Filters:</span>
        </div>

        {/* Organization Dropdown Filter (Shown only in All Organizations mode) */}
        {isAllOrgsMode && selectedCategory === 'organizations' && organizations.length > 0 && (
          <div className="flex items-center space-x-1.5">
            <Building2 className="w-3.5 h-3.5 text-indigo-600" />
            <select
              value={selectedOrgId}
              onChange={(e) => {
                setSelectedOrgId(e.target.value);
                setSelectedProjectId('all');
              }}
              className="px-2.5 py-1.5 border border-slate-300 text-xs text-slate-700 bg-white focus:ring-2 focus:ring-indigo-500 outline-none font-medium"
            >
              <option value="all">All My Organizations ({orgCount})</option>
              {organizations.map((t) => {
                const orgDocs = documents.filter((d) => (d.organization_id || d.team_id) === t.id).length;
                return (
                  <option key={t.id} value={t.id}>
                    {t.name} ({orgDocs})
                  </option>
                );
              })}
            </select>
          </div>
        )}

        {/* Project Filter */}
        {filteredProjectOptions.length > 0 && (
          <div className="flex items-center space-x-1.5">
            <FolderKanban className="w-3.5 h-3.5 text-blue-600" />
            <select
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="px-2.5 py-1.5 border border-slate-300 text-xs text-slate-700 bg-white focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="all">All Projects</option>
              {filteredProjectOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Template Filter */}
        <div className="flex items-center space-x-1.5">
          <Layers className="w-3.5 h-3.5 text-slate-500" />
          <select
            value={selectedTemplateId}
            onChange={(e) => setSelectedTemplateId(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 text-xs text-slate-700 bg-white focus:ring-2 focus:ring-blue-500 outline-none"
          >
            <option value="all">All Templates</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </select>
        </div>

        {/* Status Filter */}
        <div className="flex items-center space-x-1.5">
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 text-xs text-slate-700 bg-white focus:ring-2 focus:ring-blue-500 outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="in_review">In Review</option>
            <option value="approved">Approved</option>
            <option value="published">Published</option>
          </select>
        </div>

        {/* Format Filter */}
        <div className="flex items-center space-x-1.5">
          <FileCode className="w-3.5 h-3.5 text-indigo-500" />
          <select
            value={selectedFormat}
            data-testid="format-filter-select"
            onChange={(e) => setSelectedFormat(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 text-xs text-slate-700 bg-white focus:ring-2 focus:ring-indigo-500 outline-none font-medium"
          >
            <option value="all">All Formats</option>
            <option value="markdown">Template Markdown</option>
            <option value="markdown_file">Markdown Files (.md)</option>
            <option value="docx">MS Word (.docx)</option>
            <option value="pdf">PDF Documents (.pdf)</option>
            <option value="latex">LaTeX Projects</option>
          </select>
        </div>

        {/* Reset Filters */}
        {(selectedTemplateId !== 'all' ||
          selectedStatus !== 'all' ||
          selectedProjectId !== 'all' ||
          selectedFormat !== 'all' ||
          (selectedCategory === 'organizations' && selectedOrgId !== 'all') ||
          search) && (
          <button
            onClick={() => {
              setSelectedTemplateId('all');
              setSelectedStatus('all');
              setSelectedProjectId('all');
              setSelectedOrgId('all');
              setSelectedFormat('all');
              setSearch('');
            }}
            className="text-xs text-blue-600 hover:text-blue-800 font-semibold underline cursor-pointer ml-auto"
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* Creator Only Warning Banner if non-creator is viewing creator_only project */}
      {currentSelectedProject && !canCreateInCurrentContext && (
        <div className="mb-6 p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-3">
          <Lock className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900">
            <span className="font-bold block text-sm mb-0.5">Creator Only Project</span>
            Document creation in <strong>{currentSelectedProject.name}</strong> is restricted to the project creator ({currentProjectCreatorDisplayName}). As a member, you have view-only access to this project's documents.
          </div>
        </div>
      )}

      {/* Document Grid / Cards */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="animate-pulse bg-white p-6 border border-slate-300 h-24 shadow-sm" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 bg-white border border-dashed border-slate-300 p-12">
          <FileText className="mx-auto h-12 w-12 text-slate-300" />
          <h3 className="mt-3 text-lg font-bold text-slate-900">No documents found</h3>
          <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
            {!canCreateInCurrentContext
              ? `This project is restricted to Creator Only document creation. Only the project creator (${currentProjectCreatorDisplayName}) can create documents in this project.`
              : search || selectedTemplateId !== 'all' || selectedStatus !== 'all' || selectedProjectId !== 'all'
              ? 'Try changing your search keywords or filter criteria.'
              : selectedCategory === 'personal'
              ? 'You have not created any personal documents yet.'
              : selectedCategory === 'organizations' && organizations.length === 0
              ? 'You are not part of any organization yet. Create or join an organization to collaborate.'
              : 'Create your first document to get started.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filtered.map((doc) => {
            const dateStr = new Date(doc.updated_at).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            });
            const projName = getProjectName(doc.project_id);
            const docOrgId = doc.organization_id || doc.team_id || null;
            const orgName = getOrganizationName(docOrgId);
            const isPersonal = docOrgId === null;

            const isPersonalSubmittableMaster = Boolean(
              doc.document_type === 'personal' &&
              doc.is_submittable &&
              !doc.copied_from_id &&
              doc.created_by &&
              currentUser?.id &&
              doc.created_by !== currentUser.id
            );
            const userCopyDoc = isPersonalSubmittableMaster
              ? documents.find((d) => d.copied_from_id === doc.id && d.created_by === currentUser?.id)
              : null;

            const isTeamSubmittableMaster = Boolean(
              doc.document_type === 'project_shared' &&
              doc.is_submittable &&
              !doc.copied_from_id &&
              doc.created_by &&
              currentUser?.id &&
              doc.created_by !== currentUser.id
            );
            const teamCopyDoc = isTeamSubmittableMaster
              ? documents.find((d) => d.copied_from_id === doc.id && Boolean(d.assigned_team_id))
              : null;

            const isSubmittableMaster = isPersonalSubmittableMaster || isTeamSubmittableMaster;
            const activeCopyDoc = userCopyDoc || teamCopyDoc;

            return (
              <div
                key={doc.id}
                className="bg-white border border-slate-300 p-5 shadow-sm hover:shadow-md hover:border-slate-400 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                {/* Left info */}
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Status badge (Template Markdown documents only) */}
                    {(!doc.format || doc.format === 'markdown') && (
                      <span
                        className={`text-[12px] font-bold uppercase tracking-wider px-2 py-0.5 border rounded ${getStatusBadge(
                          doc.status
                        )}`}
                      >
                        {doc.status.replace('_', ' ')}
                      </span>
                    )}

                    {/* Format badge */}
                    {doc.format === 'latex' ? (
                      <>
                        <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 border rounded bg-indigo-50 text-indigo-700 border-indigo-300">
                          <FileCode className="w-2.5 h-2.5 text-indigo-600" /> LaTeX
                        </span>
                        {/* Version Tag Badge for LaTeX Documents */}
                        <span
                          data-testid={`latex-doc-version-tag-${doc.id}`}
                          className="inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 border rounded bg-emerald-50 text-emerald-800 border-emerald-300"
                          title={`Current working version: v${localVersionTags[doc.id] || doc.version_tag || '0'}`}
                        >
                          <Tag className="w-2.5 h-2.5 text-emerald-600" />
                          <span>v{localVersionTags[doc.id] || doc.version_tag || '0'}</span>
                        </span>
                      </>
                    ) : doc.format === 'docx' ? (
                      <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 border rounded bg-blue-50 text-blue-800 border-blue-300">
                        <FileText className="w-2.5 h-2.5 text-blue-600" /> MS Word (.docx)
                      </span>
                    ) : doc.format === 'pdf' ? (
                      <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 border rounded bg-rose-50 text-rose-800 border-rose-300">
                        <FileText className="w-2.5 h-2.5 text-rose-600" /> PDF (.pdf)
                      </span>
                    ) : doc.format === 'markdown_file' ? (
                      <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 border rounded bg-slate-800 text-white border-slate-900">
                        <FileText className="w-2.5 h-2.5 text-slate-200" /> Markdown (.md)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 border rounded bg-slate-50 text-slate-700 border-slate-300">
                        <FileText className="w-2.5 h-2.5 text-slate-500" /> Markdown
                      </span>
                    )}

                    {/* Scope badge: Personal vs Organization */}
                    <span
                      className={`inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 border rounded ${
                        isPersonal
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : 'bg-indigo-50 text-indigo-800 border-indigo-300'
                      }`}
                    >
                      {isPersonal ? (
                        <>
                          <Lock className="w-2.5 h-2.5 text-emerald-600" /> Personal
                        </>
                      ) : (
                        <>
                          <Building2 className="w-2.5 h-2.5 text-indigo-600" /> {orgName || 'Organization'}
                        </>
                      )}
                    </span>

                    {/* Collaboration Type: Personal vs Shared Doc */}
                    <span
                      className={`inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 border rounded ${
                        doc.document_type === 'personal'
                          ? 'bg-purple-50 text-purple-800 border-purple-200'
                          : 'bg-blue-50 text-blue-800 border-blue-200'
                      }`}
                    >
                      {doc.document_type === 'personal' ? (
                        <>
                          <UserIcon className="w-2.5 h-2.5 text-purple-600" /> Personal Doc
                        </>
                      ) : (
                        <>
                          <Users className="w-2.5 h-2.5 text-blue-600" /> Shared Doc
                        </>
                      )}
                    </span>

                    {/* Copy badge */}
                    {doc.copied_from_id && (
                      <span
                        className={`inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 border rounded ${
                          doc.assigned_team_id
                            ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                            : 'bg-violet-50 text-violet-800 border-violet-200'
                        }`}
                      >
                        {doc.assigned_team_id ? (
                          <>
                            <Users className="w-2.5 h-2.5 text-indigo-600" /> Team Copy{doc.assigned_team_name ? `: ${doc.assigned_team_name}` : ''}
                          </>
                        ) : (
                          <>
                            <Copy className="w-2.5 h-2.5 text-violet-600" /> Personal Copy
                          </>
                        )}
                      </span>
                    )}

                    {/* Active Copy badge for master deliverable */}
                    {isPersonalSubmittableMaster && userCopyDoc && (
                      <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 border rounded bg-emerald-50 text-emerald-800 border-emerald-300">
                        <Check className="w-2.5 h-2.5 text-emerald-600" /> Copy Active
                      </span>
                    )}
                    {isTeamSubmittableMaster && teamCopyDoc && (
                      <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 border rounded bg-emerald-50 text-emerald-800 border-emerald-300">
                        <Check className="w-2.5 h-2.5 text-emerald-600" /> Team Copy Active{teamCopyDoc.assigned_team_name ? ` (${teamCopyDoc.assigned_team_name})` : ''}
                      </span>
                    )}

                    {/* Submittable badge if active */}
                    {doc.is_submittable && (
                      <span className="inline-flex items-center gap-1 text-[12px] font-bold px-2 py-0.5 border rounded bg-emerald-50 text-emerald-800 border-emerald-300">
                        <Send className="w-2.5 h-2.5 text-emerald-600" /> Submittable
                        {doc.submissions_count !== undefined && doc.submissions_count > 0
                          ? ` (${doc.submissions_count})`
                          : ''}
                      </span>
                    )}

                    {/* Template title */}
                    <span className="text-xs px-2.5 py-0.5 bg-slate-100 text-slate-700 font-medium flex items-center gap-1 border border-slate-200 rounded">
                      <Layers className="w-3 h-3 text-slate-500" />
                      {doc.template_title || 'Document'}
                    </span>

                    {/* Project name if applicable */}
                    {projName && (
                      <span className="text-xs px-2.5 py-0.5 bg-blue-50 text-blue-700 font-medium flex items-center gap-1 border border-blue-200 rounded">
                        <FolderKanban className="w-3 h-3 text-blue-500" />
                        {projName}
                      </span>
                    )}

                    {/* Tags */}
                    {doc.tags && doc.tags.length > 0 && (
                      <div className="flex items-center gap-1 flex-wrap">
                        {doc.tags.map((tag, idx) => (
                          <span
                            key={idx}
                            className="text-[12px] bg-slate-100 text-slate-600 px-1.5 py-0.5 font-medium border border-slate-200 rounded"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <h3
                    onClick={() => {
                      if (
                        doc.format === 'latex' ||
                        doc.format === 'docx' ||
                        doc.format === 'pdf' ||
                        doc.format === 'markdown_file'
                      ) {
                        onEditDocument(doc.id);
                      } else if (activeCopyDoc) {
                        onViewDocument(activeCopyDoc.id);
                      } else {
                        onViewDocument(doc.id);
                      }
                    }}
                    className="text-base font-bold text-slate-900 hover:text-blue-600 cursor-pointer transition-colors"
                  >
                    {doc.title}
                  </h3>

                  <div className="flex items-center space-x-4 text-xs text-slate-500 flex-wrap gap-y-1">
                    <span className="flex items-center space-x-1.5 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                      <UserIcon className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Creator: <strong className="text-slate-800">{doc.creator_name || doc.creator_username || doc.author || 'Unknown'}</strong></span>
                    </span>
                    {doc.author && doc.author !== (doc.creator_name || doc.creator_username) && (
                      <span className="flex items-center space-x-1">
                        <span className="text-slate-400">Author label:</span>
                        <span className="text-slate-600">{doc.author}</span>
                      </span>
                    )}
                    <span className="flex items-center space-x-1">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>Updated {dateStr}</span>
                    </span>
                  </div>
                </div>

                {/* Right actions */}
                <div className="flex flex-wrap items-center gap-2 self-end md:self-center border-t md:border-t-0 pt-3 md:pt-0 border-slate-200 w-full md:w-auto justify-end">
                  <button
                    onClick={() => {
                      if (doc.format === 'latex') {
                        window.open(api.getLatexZipDownloadUrl(doc.id), '_blank');
                      } else if (doc.format === 'docx') {
                        window.open(api.getWordDownloadUrl(doc.id), '_blank');
                      } else if (doc.format === 'pdf') {
                        window.open(
                          api.getPdfRawUrl(doc.id, {
                            source: 'current',
                            download: true,
                            cacheBust: doc.rev || doc.updated_at,
                          }),
                          '_blank'
                        );
                      } else {
                        onExportMarkdown(doc.id);
                      }
                    }}
                    title={
                      doc.format === 'latex'
                        ? 'Download Project Source ZIP'
                        : doc.format === 'docx'
                        ? 'Download MS Word (.docx)'
                        : doc.format === 'pdf'
                        ? 'Download PDF (.pdf)'
                        : 'Export / Download Markdown (.md)'
                    }
                    className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer border border-transparent hover:border-slate-300"
                  >
                    <Download className="w-4 h-4" />
                  </button>

                  {onOpenMoveWorkspace && (
                    <button
                      type="button"
                      data-testid={`doc-share-workspace-btn-${doc.id}`}
                      onClick={() => onOpenMoveWorkspace(doc)}
                      title="Move or copy document to a Shared Workspace"
                      className="inline-flex items-center px-2.5 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-colors cursor-pointer border border-indigo-200"
                    >
                      <FolderInput className="w-3.5 h-3.5 mr-1 text-indigo-600" />
                      Share
                    </button>
                  )}

                  {doc.format === 'latex' ? (
                    <>
                      <button
                        type="button"
                        data-testid={`latex-doc-commit-btn-${doc.id}`}
                        onClick={() => handleOpenCommitModal(doc)}
                        title="Commit current working state with a version tag"
                        className="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 transition-colors cursor-pointer border border-emerald-300"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                        Commit
                      </button>
                      <button
                        type="button"
                        data-testid={`latex-doc-version-btn-${doc.id}`}
                        onClick={() => {
                          if (onOpenLatexVersions) {
                            onOpenLatexVersions(doc.id);
                          }
                        }}
                        title="Open Version Page — Check versions or restore a previous version"
                        className="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-violet-800 bg-violet-50 hover:bg-violet-100 transition-colors cursor-pointer border border-violet-300"
                      >
                        <Clock className="w-3.5 h-3.5 mr-1 text-violet-600" />
                        Version
                      </button>
                      <button
                        type="button"
                        data-testid={`latex-doc-view-btn-${doc.id}`}
                        onClick={() => onViewDocument(doc.id)}
                        title="View LaTeX Document in Editor (Read-Only)"
                        className="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer border border-slate-300"
                      >
                        <Eye className="w-3.5 h-3.5 mr-1" />
                        View
                      </button>
                      <button
                        type="button"
                        data-testid={`latex-doc-info-btn-${doc.id}`}
                        onClick={() => handleOpenInfoModal(doc)}
                        title="Document Info — Change Title & Manage Tags"
                        className="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer border border-slate-300"
                      >
                        <Info className="w-3.5 h-3.5 mr-1 text-indigo-600" />
                        Info
                      </button>
                    </>
                  ) : doc.format === 'docx' || doc.format === 'pdf' || doc.format === 'markdown_file' ? (
                    <button
                      type="button"
                      onClick={() => handleOpenInfoModal(doc)}
                      title="Document Info — Change Title & Manage Tags"
                      className="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer border border-slate-300"
                    >
                      <Info className="w-3.5 h-3.5 mr-1 text-slate-600" />
                      Info
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        onViewDocument(doc.id);
                      }}
                      className="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer border border-slate-300"
                    >
                      <Eye className="w-3.5 h-3.5 mr-1" />
                      Preview
                    </button>
                  )}

                  {/* Participant Submission Button for writers and working copies */}
                  {Boolean(
                    doc.is_submittable &&
                    (
                      doc.copied_from_id ||
                      (doc.document_type === 'personal' && doc.created_by && currentUser?.id && doc.created_by === currentUser.id && doc.project_association_type === 'individual')
                    )
                  ) && (
                    <button
                      onClick={() => {
                        if (onViewDocumentWithTab) {
                          onViewDocumentWithTab(doc.id, 'my_submission');
                        } else {
                          onViewDocument(doc.id);
                        }
                      }}
                      className="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer"
                      title="View Submission & Reviewer Feedback"
                    >
                      <Send className="w-3.5 h-3.5 mr-1 text-blue-600" />
                      {doc.assigned_team_id ? 'Team Submission' : 'Submission'}
                    </button>
                  )}

                  {/* Creator Review Submissions Button for master documents */}
                  {Boolean(
                    !doc.copied_from_id &&
                    doc.is_submittable &&
                    ((doc.created_by && currentUser?.id && doc.created_by === currentUser.id) || !doc.created_by)
                  ) && (
                    <button
                      onClick={() => {
                        if (onOpenSubmissions) {
                          onOpenSubmissions(doc.id);
                        } else if (onViewDocumentWithTab) {
                          onViewDocumentWithTab(doc.id, 'submissions');
                        } else {
                          onViewDocument(doc.id);
                        }
                      }}
                      className="inline-flex items-center px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors cursor-pointer"
                      title="Review Submissions Roster"
                    >
                      <Send className="w-3.5 h-3.5 mr-1 text-indigo-600" />
                      Review Submissions
                      {doc.submissions_count !== undefined && doc.submissions_count > 0 ? (
                        <span className="ml-1.5 px-1.5 py-0.2 rounded-full text-[12px] font-bold bg-indigo-200 text-indigo-800">
                          {doc.submissions_count}
                        </span>
                      ) : null}
                    </button>
                  )}

                  <button
                    onClick={() => {
                      if (activeCopyDoc) {
                        onEditDocument(activeCopyDoc.id);
                      } else {
                        onEditDocument(doc.id);
                      }
                    }}
                    className={`inline-flex items-center px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors cursor-pointer border ${
                      doc.format === 'latex'
                        ? 'bg-indigo-600 hover:bg-indigo-700 border-indigo-700'
                        : 'bg-blue-600 hover:bg-blue-700 border-blue-700'
                    }`}
                  >
                    <Edit3 className="w-3.5 h-3.5 mr-1" />
                    {doc.format === 'latex'
                      ? 'Edit'
                      : isPersonalSubmittableMaster
                      ? (userCopyDoc ? 'Edit My Copy' : 'Copy & Edit')
                      : (isTeamSubmittableMaster
                        ? (teamCopyDoc ? 'Edit Team Copy' : 'Start Team Copy')
                        : 'Edit')}
                  </button>
                  {Boolean((doc.created_by && currentUser?.id && doc.created_by === currentUser.id) || (!doc.created_by && currentUser?.id)) && (
                    <button
                      onClick={() => onDeleteDocument(doc)}
                      title="Delete document"
                      className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer border border-transparent hover:border-red-200"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* LaTeX Document Info Modal (Change Document Title & Add/Manage Tags) */}
      {infoDoc && (
        <div
          data-testid="latex-doc-info-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto"
        >
          <div className="bg-white max-w-lg w-full border border-slate-300 shadow-2xl mui-paper flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div className="flex items-center space-x-2.5">
                <div className="p-1.5 bg-indigo-50 border border-indigo-200 text-indigo-700">
                  <Info className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {infoDoc.format === 'docx'
                      ? 'MS Word Document Info'
                      : infoDoc.format === 'pdf'
                      ? 'PDF Document Info'
                      : infoDoc.format === 'markdown_file'
                      ? 'Markdown Document Info'
                      : 'LaTeX Document Info'}
                  </h2>
                  <p className="text-xs text-slate-500">Update document title and manage tags</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInfoDoc(null)}
                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5">
              {infoError && (
                <div className="p-3 text-xs bg-rose-50 text-rose-700 border border-rose-200">
                  {infoError}
                </div>
              )}

              {/* Document Title */}
              <div>
                <label
                  htmlFor="latex-info-title-input"
                  className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
                >
                  Document Title *
                </label>
                <input
                  id="latex-info-title-input"
                  data-testid="latex-info-title-input"
                  type="text"
                  value={infoTitle}
                  onChange={(e) => setInfoTitle(e.target.value)}
                  placeholder="Enter document title..."
                  className="w-full text-sm border border-slate-300 px-3 py-2 outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 text-slate-900"
                />
              </div>

              {/* Document Tags */}
              <div>
                <label
                  htmlFor="latex-info-tag-input"
                  className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1.5"
                >
                  <Tag className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Tags</span>
                </label>

                {/* Existing Tags List */}
                <div className="flex flex-wrap gap-1.5 mb-2.5 min-h-[28px] p-2 bg-slate-50 border border-slate-200">
                  {infoTags.length === 0 ? (
                    <span className="text-xs text-slate-400 italic">No tags added yet. Add tags below.</span>
                  ) : (
                    infoTags.map((tag, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 text-xs bg-indigo-50 text-indigo-800 px-2 py-0.5 font-semibold border border-indigo-200 rounded"
                      >
                        <span>#{tag}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveTag(tag)}
                          title={`Remove #${tag}`}
                          className="text-indigo-500 hover:text-rose-600 cursor-pointer ml-0.5"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))
                  )}
                </div>

                {/* Add Tag Input */}
                <div className="flex items-center gap-2">
                  <input
                    id="latex-info-tag-input"
                    data-testid="latex-info-tag-input"
                    type="text"
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTag();
                      }
                    }}
                    placeholder="Type a tag (or comma-separated tags) and press Enter..."
                    className="flex-1 text-xs border border-slate-300 px-3 py-2 outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 text-slate-900"
                  />
                  <button
                    type="button"
                    data-testid="latex-info-add-tag-btn"
                    onClick={handleAddTag}
                    className="inline-flex items-center px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Add Tag
                  </button>
                </div>
              </div>

              {/* Read-Only Metadata Summary */}
              <div className="p-3 bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">Template:</span>
                  <span className="font-semibold text-slate-800">{infoDoc.template_title || 'LaTeX Document'}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">Creator:</span>
                  <span className="font-semibold text-slate-800">
                    {infoDoc.creator_name || infoDoc.creator_username || infoDoc.author || 'Unknown'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">Last Updated:</span>
                  <span className="text-slate-700">
                    {new Date(infoDoc.updated_at).toLocaleString()}
                  </span>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setInfoDoc(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="latex-info-save-btn"
                onClick={handleSaveInfo}
                disabled={savingInfo}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 border border-indigo-700 shadow-xs disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                {savingInfo ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LaTeX Document Commit Version Modal (Popup Version Input) */}
      {commitDoc && (
        <div
          data-testid="latex-doc-commit-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleCommitVersion}
            className="bg-white max-w-md w-full border border-slate-300 shadow-2xl mui-paper flex flex-col"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div className="flex items-center space-x-2.5">
                <div className="p-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Commit LaTeX Version</h2>
                  <p className="text-xs text-slate-500">
                    Enter a version tag for <strong className="text-slate-700">{commitDoc.title}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCommitDoc(null)}
                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4">
              {commitError && (
                <div className="p-3 text-xs bg-rose-50 text-rose-700 border border-rose-200">
                  {commitError}
                </div>
              )}

              {(localVersionTags[commitDoc.id] || commitDoc.version_tag) && (
                <div className="p-2.5 bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center justify-between">
                  <span>Current Version Tag:</span>
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 border border-emerald-200 rounded">
                    <Tag className="w-3 h-3 text-emerald-600" />
                    {localVersionTags[commitDoc.id] || commitDoc.version_tag}
                  </span>
                </div>
              )}

              <div>
                <label
                  htmlFor="latex-commit-version-input"
                  className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
                >
                  Version *
                </label>
                <input
                  id="latex-commit-version-input"
                  data-testid="latex-commit-version-input"
                  type="text"
                  autoFocus
                  value={commitVersionInput}
                  onChange={(e) => setCommitVersionInput(e.target.value)}
                  placeholder="Enter a version (e.g., v1.0, v1.1, camera-ready)..."
                  className="w-full text-sm border border-slate-300 px-3 py-2 outline-none focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="latex-commit-comment-input"
                  className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5"
                >
                  Commit Note (Optional)
                </label>
                <textarea
                  id="latex-commit-comment-input"
                  data-testid="latex-commit-comment-input"
                  rows={2}
                  value={commitCommentInput}
                  onChange={(e) => setCommitCommentInput(e.target.value)}
                  placeholder="Optional summary of changes in this version..."
                  className="w-full text-xs border border-slate-300 px-3 py-2 outline-none focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 text-slate-900"
                />
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setCommitDoc(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="latex-commit-submit-btn"
                disabled={committingVersion}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 border border-emerald-700 shadow-xs disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                {committingVersion ? 'Committing...' : 'Commit Version'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
