import {
  DemoUser,
  Document,
  DocumentCreatePayload,
  DocumentUpdatePayload,
  DocumentSubmission,
  SubmissionComment,
  Project,
  Organization,
  OrganizationTeam,
  OrganizationTeamMember,
  Team,
  TeamAssignmentSet,
  TeamAssignmentSetItem,
  ProjectTeamAssignment,
  ProjectIndividualMember,
  ProjectAssociationType,
  ProjectDocumentCreationPermission,
  Template,
  TemplateCreatePayload,
  User,
  UserType,
  CompilerType,
  LatexCompilationError,
  LatexDoc,
  LatexFile,
  LatexFolder,
  LatexTemplate,
  LatexTemplateCreatePayload,
  LatexUploadResponse,
  LatexVersionListResponse,
  LatexVersionRecord,
  LatexWorkspaceData,
  SynctexPdfLocation,
  SynctexSourceLocation,
  WordPageSetup,
  WordWorkspaceResponse,
  PdfAnnotationsState,
  PdfWorkspaceResponse,
  DocumentVersionSnapshot,
  WorkspaceMoveCopyPayload,
  TemplateImportParseResult,
  DocumentImportPreviewResult,
} from '../types';

const API_BASE = '/api/v1';
const TOKEN_STORAGE_KEY = 'docforge_auth_token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const url = `${API_BASE}${path}`;
  const token = getStoredToken();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options?.headers as Record<string, string>),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorDetail = `HTTP ${response.status} ${response.statusText}`;
    let errData: any = {};
    try {
      errData = await response.json();
      if (errData.error) {
        errorDetail = errData.error;
      } else if (errData.detail) {
        errorDetail = typeof errData.detail === 'string' ? errData.detail : JSON.stringify(errData.detail);
      }
    } catch {
      // ignore
    }
    const err: any = new Error(errorDetail);
    err.status = response.status;
    err.data = errData;
    err.requires_verification = errData.requires_verification;
    err.user_id = errData.user_id;
    err.email = errData.email;
    err.verification_token = errData.verification_token;
    err.expires_in_seconds = errData.expires_in_seconds;
    err.expired = errData.expired;
    throw err;
  }

  if (response.status === 204) {
    return {} as T;
  }

  return response.json();
}

export const api = {
  // Auth
  async register(payload: {
    username: string;
    email: string;
    password: string;
    name?: string;
    user_type?: UserType;
  }): Promise<{
    message: string;
    requires_verification: boolean;
    user_id: string;
    email: string;
    username: string;
    verification_token: string;
    expires_in_seconds: number;
    user?: User;
  }> {
    return request('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async verifyAccount(payload: {
    userId?: string;
    usernameOrEmail?: string;
    token: string;
  }): Promise<{ user: User; token: string; message: string }> {
    const res = await request<{ user: User; token: string; message: string }>('/auth/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.token) {
      setStoredToken(res.token);
    }
    return res;
  },

  async resendVerification(payload: {
    userId?: string;
    usernameOrEmail?: string;
  }): Promise<{
    message: string;
    user_id: string;
    email: string;
    verification_token: string;
    expires_in_seconds: number;
  }> {
    return request('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async login(payload: {
    usernameOrEmail: string;
    password: string;
  }): Promise<{ user: User; token: string }> {
    const res = await request<{ user: User; token: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setStoredToken(res.token);
    return res;
  },

  async getMe(): Promise<{ user: User; organizations: Organization[]; teams: Organization[] }> {
    const res = await request<any>('/auth/me');
    const orgs = res.organizations || res.teams || [];
    return {
      user: res.user,
      organizations: orgs,
      teams: orgs,
    };
  },

  async updateProfile(payload: {
    name?: string;
    email?: string;
    user_type?: UserType;
  }): Promise<{ user: User; token: string }> {
    const res = await request<{ user: User; token: string }>('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    if (res.token) {
      setStoredToken(res.token);
    }
    return res;
  },

  async searchUsers(query: string): Promise<User[]> {
    return request<User[]>(`/auth/users?q=${encodeURIComponent(query)}`);
  },

  async getDemoUsers(): Promise<DemoUser[]> {
    return request<DemoUser[]>('/auth/demo-users');
  },

  logout(): void {
    setStoredToken(null);
  },

  // Organizations
  async listOrganizations(): Promise<Organization[]> {
    return request<Organization[]>('/organizations');
  },

  async createOrganization(payload: { name: string; description?: string }): Promise<Organization> {
    return request<Organization>('/organizations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async joinOrganization(payload: { join_code: string }): Promise<{ message: string; organization: Organization; team: Organization }> {
    const res = await request<any>('/organizations/join', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const org = res.organization || res.team;
    return {
      message: res.message,
      organization: org,
      team: org,
    };
  },

  async getOrganization(id: string): Promise<{ organization: Organization; team: Organization }> {
    const res = await request<any>(`/organizations/${encodeURIComponent(id)}`);
    const org = res.organization || res.team;
    return {
      organization: org,
      team: org,
    };
  },

  async updateOrganization(id: string, payload: { name?: string; description?: string }): Promise<Organization> {
    return request<Organization>(`/organizations/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async regenerateOrganizationJoinToken(id: string): Promise<{ join_code: string }> {
    return request<{ join_code: string }>(`/organizations/${encodeURIComponent(id)}/regenerate-token`, {
      method: 'POST',
    });
  },

  async addOrganizationMember(
    orgId: string,
    payload: { userId?: string; usernameOrEmail?: string; role?: 'manager' | 'member' }
  ): Promise<{ message: string }> {
    return request<{ message: string }>(`/organizations/${encodeURIComponent(orgId)}/members`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateOrganizationMemberRole(
    orgId: string,
    targetUserId: string,
    role: 'manager' | 'member'
  ): Promise<{ message: string }> {
    return request<{ message: string }>(
      `/organizations/${encodeURIComponent(orgId)}/members/${encodeURIComponent(targetUserId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ role }),
      }
    );
  },

  async removeOrganizationMember(orgId: string, targetUserId: string): Promise<{ message: string }> {
    return request<{ message: string }>(
      `/organizations/${encodeURIComponent(orgId)}/members/${encodeURIComponent(targetUserId)}`,
      {
        method: 'DELETE',
      }
    );
  },

  async deleteOrganization(id: string): Promise<void> {
    await request<void>(`/organizations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  // Backwards compatibility aliases for Team
  listTeams(): Promise<Team[]> {
    return this.listOrganizations();
  },

  deleteTeam(id: string): Promise<void> {
    return this.deleteOrganization(id);
  },

  createTeam(payload: { name: string; description?: string }): Promise<Team> {
    return this.createOrganization(payload);
  },

  joinTeam(payload: { join_code: string }): Promise<{ message: string; team: Team }> {
    return this.joinOrganization(payload);
  },

  getTeam(id: string): Promise<{ team: Team }> {
    return this.getOrganization(id);
  },

  updateTeam(id: string, payload: { name?: string; description?: string }): Promise<Team> {
    return this.updateOrganization(id, payload);
  },

  regenerateTeamJoinToken(id: string): Promise<{ join_code: string }> {
    return this.regenerateOrganizationJoinToken(id);
  },

  addTeamMember(
    teamId: string,
    payload: { userId?: string; usernameOrEmail?: string; role?: 'manager' | 'member' }
  ): Promise<{ message: string }> {
    return this.addOrganizationMember(teamId, payload);
  },

  updateMemberRole(teamId: string, targetUserId: string, role: 'manager' | 'member'): Promise<{ message: string }> {
    return this.updateOrganizationMemberRole(teamId, targetUserId, role);
  },

  removeTeamMember(teamId: string, targetUserId: string): Promise<{ message: string }> {
    return this.removeOrganizationMember(teamId, targetUserId);
  },

  // Projects
  async listProjects(orgOrTeamId?: string): Promise<Project[]> {
    const query = orgOrTeamId ? `?organization_id=${encodeURIComponent(orgOrTeamId)}` : '';
    return request<Project[]>(`/projects${query}`);
  },

  async getProject(id: string): Promise<Project> {
    return request<Project>(`/projects/${encodeURIComponent(id)}`);
  },

  async createProject(payload: {
    organization_id?: string | null;
    team_id?: string | null;
    name: string;
    description?: string;
    association_type?: ProjectAssociationType;
    document_creation_permission?: ProjectDocumentCreationPermission;
  }): Promise<Project> {
    return request<Project>('/projects', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        organization_id: payload.organization_id || payload.team_id || null,
      }),
    });
  },

  async updateProject(
    id: string,
    payload: {
      name?: string;
      description?: string;
      document_creation_permission?: ProjectDocumentCreationPermission;
    }
  ): Promise<Project> {
    return request<Project>(`/projects/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async deleteProject(id: string): Promise<void> {
    return request<void>(`/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  // Templates
  async listTemplates(params?: {
    organization_id?: string;
    team_id?: string;
    visibility?: 'public' | 'private';
    tag?: string;
    search?: string;
  }): Promise<Template[]> {
    const sp = new URLSearchParams();
    const orgId = params?.organization_id || params?.team_id;
    if (orgId) sp.append('organization_id', orgId);
    if (params?.visibility) sp.append('visibility', params.visibility);
    if (params?.tag) sp.append('tag', params.tag);
    if (params?.search) sp.append('search', params.search);
    const qs = sp.toString() ? `?${sp.toString()}` : '';
    return request<Template[]>(`/templates${qs}`);
  },

  async getTemplate(id: string): Promise<Template> {
    return request<Template>(`/templates/${encodeURIComponent(id)}`);
  },

  async createTemplate(payload: TemplateCreatePayload): Promise<Template> {
    return request<Template>('/templates', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        organization_id: payload.organization_id || payload.team_id || null,
      }),
    });
  },

  async updateTemplate(id: string, payload: Partial<TemplateCreatePayload>): Promise<Template> {
    return request<Template>(`/templates/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({
        ...payload,
        organization_id: payload.organization_id !== undefined ? payload.organization_id : payload.team_id,
      }),
    });
  },

  async deleteTemplate(id: string): Promise<void> {
    return request<void>(`/templates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  async copyTemplate(
    id: string,
    payload: { target_organization_id?: string; target_team_id?: string; title?: string }
  ): Promise<Template> {
    return request<Template>(`/templates/${encodeURIComponent(id)}/copy`, {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        target_organization_id: payload.target_organization_id || payload.target_team_id,
      }),
    });
  },

  async resetSeedTemplates(): Promise<Template[]> {
    return request<Template[]>('/templates/actions/reset-seeds', {
      method: 'POST',
    });
  },

  // Documents
  async listDocuments(params?: {
    organization_id?: string;
    team_id?: string;
    project_id?: string;
    template_id?: string;
    search?: string;
    tag?: string;
    scope?: string;
  }): Promise<Document[]> {
    const sp = new URLSearchParams();
    const orgId = params?.organization_id || params?.team_id;
    if (orgId) sp.append('organization_id', orgId);
    if (params?.project_id) sp.append('project_id', params.project_id);
    if (params?.template_id) sp.append('template_id', params.template_id);
    if (params?.search) sp.append('search', params.search);
    if (params?.tag) sp.append('tag', params.tag);
    if (params?.scope) sp.append('scope', params.scope);
    const query = sp.toString() ? `?${sp.toString()}` : '';
    return request<Document[]>(`/documents${query}`);
  },

  async getDocument(id: string): Promise<Document> {
    return request<Document>(`/documents/${encodeURIComponent(id)}`);
  },

  async createDocument(payload: DocumentCreatePayload): Promise<Document> {
    return request<Document>('/documents', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        organization_id: payload.organization_id || payload.team_id || null,
      }),
    });
  },

  async updateDocument(id: string, payload: DocumentUpdatePayload): Promise<Document> {
    return request<Document>(`/documents/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({
        ...payload,
        organization_id: payload.organization_id !== undefined ? payload.organization_id : payload.team_id,
      }),
    });
  },

  async deleteDocument(id: string): Promise<void> {
    return request<void>(`/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  async copyDocument(id: string): Promise<Document> {
    return request<Document>(`/documents/${encodeURIComponent(id)}/copy`, {
      method: 'POST',
    });
  },

  getMarkdownExportUrl(id: string): string {
    const token = getStoredToken();
    const qs = token ? `?token=${encodeURIComponent(token)}` : '';
    return `${API_BASE}/documents/${encodeURIComponent(id)}/export/markdown${qs}`;
  },

  // Document Submissions & Creator Review
  async listDocumentSubmissions(documentId: string): Promise<DocumentSubmission[]> {
    return request<DocumentSubmission[]>(`/documents/${encodeURIComponent(documentId)}/submissions`);
  },

  async getMySubmission(documentId: string): Promise<DocumentSubmission> {
    return request<DocumentSubmission>(`/documents/${encodeURIComponent(documentId)}/my-submission`);
  },

  async getSubmission(documentId: string, submissionId: string): Promise<DocumentSubmission> {
    return request<DocumentSubmission>(
      `/documents/${encodeURIComponent(documentId)}/submissions/${encodeURIComponent(submissionId)}`
    );
  },

  async updateSubmission(
    documentId: string,
    submissionId: string,
    payload: { elements_data?: Record<string, any> }
  ): Promise<DocumentSubmission> {
    return request<DocumentSubmission>(
      `/documents/${encodeURIComponent(documentId)}/submissions/${encodeURIComponent(submissionId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
  },

  async submitDocument(
    documentId: string,
    submissionId: string,
    payload?: { elements_data?: Record<string, any> }
  ): Promise<{ message: string; submission: DocumentSubmission }> {
    return request<any>(
      `/documents/${encodeURIComponent(documentId)}/submissions/${encodeURIComponent(submissionId)}/submit`,
      {
        method: 'POST',
        body: payload ? JSON.stringify(payload) : undefined,
      }
    );
  },

  async unsubmitDocument(
    documentId: string,
    submissionId: string
  ): Promise<{ message: string; submission: DocumentSubmission }> {
    return request<any>(
      `/documents/${encodeURIComponent(documentId)}/submissions/${encodeURIComponent(submissionId)}/unsubmit`,
      {
        method: 'POST',
      }
    );
  },

  async updateSubmissionStatus(
    documentId: string,
    submissionId: string,
    status: 'draft' | 'submitted' | 'reviewed'
  ): Promise<DocumentSubmission> {
    return request<DocumentSubmission>(
      `/documents/${encodeURIComponent(documentId)}/submissions/${encodeURIComponent(submissionId)}/status`,
      {
        method: 'PUT',
        body: JSON.stringify({ status }),
      }
    );
  },

  async listSubmissionComments(documentId: string, submissionId: string): Promise<SubmissionComment[]> {
    return request<SubmissionComment[]>(
      `/documents/${encodeURIComponent(documentId)}/submissions/${encodeURIComponent(submissionId)}/comments`
    );
  },

  async addSubmissionComment(
    documentId: string,
    submissionId: string,
    payload: { content: string }
  ): Promise<SubmissionComment> {
    return request<SubmissionComment>(
      `/documents/${encodeURIComponent(documentId)}/submissions/${encodeURIComponent(submissionId)}/comments`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  // Global Submissions Hub API
  async listAllSubmissions(params?: {
    role?: 'creator' | 'participant' | 'all';
    project_id?: string;
    document_id?: string;
    status?: string;
    organization_id?: string;
    search?: string;
  }): Promise<DocumentSubmission[]> {
    const query = new URLSearchParams();
    if (params?.role) query.set('role', params.role);
    if (params?.project_id) query.set('project_id', params.project_id);
    if (params?.document_id) query.set('document_id', params.document_id);
    if (params?.status) query.set('status', params.status);
    if (params?.organization_id) query.set('organization_id', params.organization_id);
    if (params?.search) query.set('search', params.search);
    const qs = query.toString();
    return request<DocumentSubmission[]>(`/submissions${qs ? `?${qs}` : ''}`);
  },

  async getGlobalSubmission(submissionId: string): Promise<DocumentSubmission> {
    return request<DocumentSubmission>(`/submissions/${encodeURIComponent(submissionId)}`);
  },

  async updateGlobalSubmissionStatus(
    submissionId: string,
    status: 'draft' | 'submitted' | 'reviewed'
  ): Promise<DocumentSubmission> {
    return request<DocumentSubmission>(`/submissions/${encodeURIComponent(submissionId)}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
  },

  async addGlobalSubmissionComment(
    submissionId: string,
    payload: { content: string }
  ): Promise<SubmissionComment> {
    return request<SubmissionComment>(`/submissions/${encodeURIComponent(submissionId)}/comments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Organization Teams
  async listOrganizationTeams(orgId: string): Promise<OrganizationTeam[]> {
    return request<OrganizationTeam[]>(`/organizations/${encodeURIComponent(orgId)}/teams`);
  },

  async createOrganizationTeam(
    orgId: string,
    payload: { name: string; description?: string; set_id?: string; initial_members?: { userId: string; role?: string }[] }
  ): Promise<OrganizationTeam> {
    return request<OrganizationTeam>(`/organizations/${encodeURIComponent(orgId)}/teams`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async createTeamInSet(
    orgId: string,
    setId: string,
    payload: { name: string; description?: string; initial_members?: { userId: string; role?: string }[] }
  ): Promise<OrganizationTeam> {
    return request<OrganizationTeam>(
      `/organizations/${encodeURIComponent(orgId)}/team-assignment-sets/${encodeURIComponent(setId)}/teams`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async getOrganizationTeam(orgId: string, teamId: string): Promise<OrganizationTeam> {
    return request<OrganizationTeam>(`/organizations/${encodeURIComponent(orgId)}/teams/${encodeURIComponent(teamId)}`);
  },

  async updateOrganizationTeam(
    orgId: string,
    teamId: string,
    payload: { name?: string; description?: string }
  ): Promise<OrganizationTeam> {
    return request<OrganizationTeam>(
      `/organizations/${encodeURIComponent(orgId)}/teams/${encodeURIComponent(teamId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
  },

  async deleteOrganizationTeam(orgId: string, teamId: string): Promise<void> {
    return request<void>(`/organizations/${encodeURIComponent(orgId)}/teams/${encodeURIComponent(teamId)}`, {
      method: 'DELETE',
    });
  },

  async addOrganizationTeamMember(
    orgId: string,
    teamId: string,
    payload: { userId: string; role?: 'lead' | 'member' }
  ): Promise<{ message: string }> {
    return request<{ message: string }>(
      `/organizations/${encodeURIComponent(orgId)}/teams/${encodeURIComponent(teamId)}/members`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async updateOrganizationTeamMemberRole(
    orgId: string,
    teamId: string,
    userId: string,
    role: 'lead' | 'member'
  ): Promise<{ message: string }> {
    return request<{ message: string }>(
      `/organizations/${encodeURIComponent(orgId)}/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(userId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ role }),
      }
    );
  },

  async removeOrganizationTeamMember(orgId: string, teamId: string, userId: string): Promise<{ message: string }> {
    return request<{ message: string }>(
      `/organizations/${encodeURIComponent(orgId)}/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(userId)}`,
      {
        method: 'DELETE',
      }
    );
  },

  // Team Assignment Sets
  async listTeamAssignmentSets(orgId: string): Promise<TeamAssignmentSet[]> {
    return request<TeamAssignmentSet[]>(`/organizations/${encodeURIComponent(orgId)}/team-assignment-sets`);
  },

  async createTeamAssignmentSet(
    orgId: string,
    payload: {
      name: string;
      description?: string;
      team_ids?: string[];
      items?: { team_id: string; assigned_role?: string }[];
    }
  ): Promise<TeamAssignmentSet> {
    return request<TeamAssignmentSet>(`/organizations/${encodeURIComponent(orgId)}/team-assignment-sets`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getTeamAssignmentSet(orgId: string, setId: string): Promise<TeamAssignmentSet> {
    return request<TeamAssignmentSet>(
      `/organizations/${encodeURIComponent(orgId)}/team-assignment-sets/${encodeURIComponent(setId)}`
    );
  },

  async updateTeamAssignmentSet(
    orgId: string,
    setId: string,
    payload: {
      name?: string;
      description?: string;
      team_ids?: string[];
      items?: { team_id: string; assigned_role?: string }[];
    }
  ): Promise<TeamAssignmentSet> {
    return request<TeamAssignmentSet>(
      `/organizations/${encodeURIComponent(orgId)}/team-assignment-sets/${encodeURIComponent(setId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
  },

  async deleteTeamAssignmentSet(orgId: string, setId: string): Promise<void> {
    return request<void>(`/organizations/${encodeURIComponent(orgId)}/team-assignment-sets/${encodeURIComponent(setId)}`, {
      method: 'DELETE',
    });
  },

  async cloneTeamAssignmentSet(
    orgId: string,
    setId: string,
    payload?: { name?: string; description?: string }
  ): Promise<TeamAssignmentSet> {
    return request<TeamAssignmentSet>(
      `/organizations/${encodeURIComponent(orgId)}/team-assignment-sets/${encodeURIComponent(setId)}/clone`,
      {
        method: 'POST',
        body: JSON.stringify(payload || {}),
      }
    );
  },

  // Project Team Assignments
  async getProjectTeams(projectId: string): Promise<{
    project_id: string;
    organization_id: string | null;
    association_type?: ProjectAssociationType;
    team_assignment_set_id: string | null;
    team_assignment_set_name: string | null;
    assigned_teams: ProjectTeamAssignment[];
  }> {
    return request<any>(`/projects/${encodeURIComponent(projectId)}/teams`);
  },

  async assignProjectTeam(
    projectId: string,
    payload: { team_id: string; assigned_role?: string }
  ): Promise<{ message: string; assigned_teams: ProjectTeamAssignment[] }> {
    return request<any>(`/projects/${encodeURIComponent(projectId)}/teams`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async removeProjectTeam(projectId: string, teamId: string): Promise<{ message: string }> {
    return request<{ message: string }>(
      `/projects/${encodeURIComponent(projectId)}/teams/${encodeURIComponent(teamId)}`,
      {
        method: 'DELETE',
      }
    );
  },

  async associateProjectTeamAssignmentSet(
    projectId: string,
    payload: { team_assignment_set_id: string | null; apply_teams?: boolean }
  ): Promise<Project> {
    return request<Project>(`/projects/${encodeURIComponent(projectId)}/team-assignment-set`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async saveProjectAsTeamAssignmentSet(
    projectId: string,
    payload: { name: string; description?: string }
  ): Promise<{ message: string; set: TeamAssignmentSet }> {
    return request<any>(`/projects/${encodeURIComponent(projectId)}/save-as-team-assignment-set`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async cloneProjectTeamAssignmentSet(
    projectId: string,
    payload?: { name?: string; description?: string; source_set_id?: string }
  ): Promise<Project> {
    return request<Project>(`/projects/${encodeURIComponent(projectId)}/clone-set`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    });
  },

  // Project Association Mode & Individual Members
  async updateProjectAssignmentMode(
    projectId: string,
    payload: {
      association_type: ProjectAssociationType;
      team_assignment_set_id?: string | null;
      members?: Array<{ user_id: string; role?: string }>;
    }
  ): Promise<Project> {
    return request<Project>(`/projects/${encodeURIComponent(projectId)}/assignment-mode`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async getProjectIndividualMembers(projectId: string): Promise<{
    project_id: string;
    association_type: ProjectAssociationType;
    individual_members: ProjectIndividualMember[];
  }> {
    return request<any>(`/projects/${encodeURIComponent(projectId)}/individual-members`);
  },

  async addProjectIndividualMember(
    projectId: string,
    payload: { user_id: string; role?: string }
  ): Promise<{ message: string; individual_members: ProjectIndividualMember[] }> {
    return request<any>(`/projects/${encodeURIComponent(projectId)}/individual-members`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateProjectIndividualMemberRole(
    projectId: string,
    memberUserId: string,
    role: string
  ): Promise<{ message: string; individual_members: ProjectIndividualMember[] }> {
    return request<any>(
      `/projects/${encodeURIComponent(projectId)}/individual-members/${encodeURIComponent(memberUserId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ role }),
      }
    );
  },

  async removeProjectIndividualMember(
    projectId: string,
    memberUserId: string
  ): Promise<{ message: string; individual_members: ProjectIndividualMember[] }> {
    return request<any>(
      `/projects/${encodeURIComponent(projectId)}/individual-members/${encodeURIComponent(memberUserId)}`,
      {
        method: 'DELETE',
      }
    );
  },

  // ==============================================================================
  // LaTeX Tooling & Workspace APIs
  // ==============================================================================

  async listLatexTemplates(params?: {
    category?: string;
    search?: string;
    visibility?: string;
    organization_id?: string;
    scope?: string;
    tag?: string;
  }): Promise<LatexTemplate[]> {
    const query = new URLSearchParams();
    if (params?.category) query.append('category', params.category);
    if (params?.search) query.append('search', params.search);
    if (params?.visibility) query.append('visibility', params.visibility);
    if (params?.organization_id) query.append('organization_id', params.organization_id);
    if (params?.scope) query.append('scope', params.scope);
    if (params?.tag) query.append('tag', params.tag);
    const qs = query.toString();
    return request<LatexTemplate[]>(`/latex/templates${qs ? `?${qs}` : ''}`);
  },

  async getLatexTemplate(id: string): Promise<LatexTemplate> {
    return request<LatexTemplate>(`/latex/templates/${encodeURIComponent(id)}`);
  },

  async createLatexTemplate(payload: LatexTemplateCreatePayload | Partial<LatexTemplate>): Promise<LatexTemplate> {
    return request<LatexTemplate>('/latex/templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateLatexTemplate(
    id: string,
    payload: Partial<LatexTemplateCreatePayload> | Partial<LatexTemplate>
  ): Promise<LatexTemplate> {
    return request<LatexTemplate>(`/latex/templates/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async deleteLatexTemplate(id: string): Promise<void> {
    await request<void>(`/latex/templates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  async copyLatexTemplate(
    id: string,
    payload: { target_organization_id: string; title?: string }
  ): Promise<LatexTemplate> {
    return request<LatexTemplate>(`/latex/templates/${encodeURIComponent(id)}/copy`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async resetLatexSeedTemplates(): Promise<LatexTemplate[]> {
    return request<LatexTemplate[]>('/latex/templates/actions/reset-seeds', {
      method: 'POST',
    });
  },

  async getLatexWorkspace(documentId: string, versionId?: string): Promise<LatexWorkspaceData> {
    const qs = versionId && versionId !== 'working' ? `?version_id=${encodeURIComponent(versionId)}` : '';
    return request<LatexWorkspaceData>(`/documents/${encodeURIComponent(documentId)}/latex${qs}`);
  },

  async createLatexDoc(
    documentId: string,
    payload: { name: string; folder_id?: string | null; content?: string }
  ): Promise<LatexDoc> {
    return request<LatexDoc>(`/documents/${encodeURIComponent(documentId)}/latex/doc`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateLatexDoc(
    documentId: string,
    docId: string,
    payload: { content?: string; name?: string }
  ): Promise<LatexDoc> {
    return request<LatexDoc>(`/documents/${encodeURIComponent(documentId)}/latex/doc/${encodeURIComponent(docId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async deleteLatexDoc(documentId: string, docId: string): Promise<void> {
    await request<void>(`/documents/${encodeURIComponent(documentId)}/latex/doc/${encodeURIComponent(docId)}`, {
      method: 'DELETE',
    });
  },

  async createLatexFolder(
    documentId: string,
    payload: { name: string; parent_folder_id?: string | null }
  ): Promise<LatexFolder> {
    return request<LatexFolder>(`/documents/${encodeURIComponent(documentId)}/latex/folder`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async deleteLatexFolder(documentId: string, folderId: string): Promise<void> {
    await request<void>(`/documents/${encodeURIComponent(documentId)}/latex/folder/${encodeURIComponent(folderId)}`, {
      method: 'DELETE',
    });
  },

  async uploadLatexFile(
    documentId: string,
    payload: { name: string; folder_id?: string | null; data_base64: string; mime_type?: string }
  ): Promise<LatexFile> {
    return request<LatexFile>(`/documents/${encodeURIComponent(documentId)}/latex/upload`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async uploadLatexFileMultipart(
    documentId: string,
    file: File,
    folderId?: string | null
  ): Promise<LatexUploadResponse> {
    const token = getStoredToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const formData = new FormData();
    formData.append('file', file);
    if (folderId) {
      formData.append('folder_id', folderId);
    }
    const response = await fetch(`${API_BASE}/documents/${encodeURIComponent(documentId)}/latex/upload`, {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!response.ok) {
      let msg = `HTTP ${response.status}`;
      try {
        const errData = await response.json();
        if (errData.error) msg = errData.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return response.json();
  },

  async deleteLatexFile(documentId: string, fileId: string): Promise<void> {
    await request<void>(`/documents/${encodeURIComponent(documentId)}/latex/file/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
    });
  },

  async renameLatexEntity(
    documentId: string,
    payload: { entity_id: string; entity_type: 'doc' | 'file' | 'folder'; new_name: string }
  ): Promise<{ success: boolean; name: string }> {
    return request<{ success: boolean; name: string }>(`/documents/${encodeURIComponent(documentId)}/latex/rename`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async moveLatexEntity(
    documentId: string,
    payload: { entity_id: string; entity_type: 'doc' | 'file'; target_folder_id: string | null }
  ): Promise<{ success: boolean; entity_id: string; entity_type: 'doc' | 'file'; folder_id: string | null; path: string }> {
    return request<{ success: boolean; entity_id: string; entity_type: 'doc' | 'file'; folder_id: string | null; path: string }>(
      `/documents/${encodeURIComponent(documentId)}/latex/move`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async setLatexRootDoc(documentId: string, docId: string): Promise<void> {
    await request<void>(`/documents/${encodeURIComponent(documentId)}/latex/root-doc`, {
      method: 'POST',
      body: JSON.stringify({ doc_id: docId }),
    });
  },

  async updateLatexCompiler(documentId: string, compiler: CompilerType): Promise<void> {
    await request<void>(`/documents/${encodeURIComponent(documentId)}/latex/compiler`, {
      method: 'POST',
      body: JSON.stringify({ compiler }),
    });
  },

  async compileLatexProject(
    documentId: string,
    payload?: { compiler?: CompilerType; main_file?: string; version_id?: string }
  ): Promise<{
    success: boolean;
    compilation_id: string;
    status: string;
    logs: string;
    errors: LatexCompilationError[];
    has_pdf: boolean;
    pdf_url?: string | null;
    pdf_size?: number;
  }> {
    return request<any>(`/documents/${encodeURIComponent(documentId)}/latex/compile`, {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    });
  },

  async getLatexLogs(
    documentId: string
  ): Promise<{ status: string; compiler: string; logs: string; errors: LatexCompilationError[]; created_at: string }> {
    return request<any>(`/documents/${encodeURIComponent(documentId)}/latex/logs`);
  },

  getLatexPdfUrl(documentId: string, options?: { versionId?: string; compilationId?: string }): string {
    const params = new URLSearchParams();
    if (options?.versionId && options.versionId !== 'working') {
      params.set('version_id', options.versionId);
    }
    if (options?.compilationId) {
      params.set('compilation_id', options.compilationId);
    }
    const token = getStoredToken();
    if (token) {
      params.set('token', token);
    }
    const qs = params.toString();
    return `${API_BASE}/documents/${encodeURIComponent(documentId)}/latex/pdf${qs ? `?${qs}` : ''}`;
  },

  getLatexZipDownloadUrl(documentId: string, versionId?: string): string {
    const params = new URLSearchParams();
    if (versionId && versionId !== 'working') {
      params.set('version_id', versionId);
    }
    const token = getStoredToken();
    if (token) {
      params.set('token', token);
    }
    const qs = params.toString();
    return `${API_BASE}/documents/${encodeURIComponent(documentId)}/latex/export/zip${qs ? `?${qs}` : ''}`;
  },

  // LaTeX Version Control APIs
  async listLatexVersions(documentId: string): Promise<LatexVersionListResponse> {
    return request<LatexVersionListResponse>(`/documents/${encodeURIComponent(documentId)}/latex/versions`);
  },

  async getLatexVersion(documentId: string, versionId: string): Promise<LatexVersionRecord> {
    return request<LatexVersionRecord>(
      `/documents/${encodeURIComponent(documentId)}/latex/versions/${encodeURIComponent(versionId)}`
    );
  },

  async commitLatexVersion(
    documentId: string,
    payload: { version_tag: string; comment?: string }
  ): Promise<{ version: LatexVersionRecord; version_tag: string; current_version_id: string }> {
    return request<{ version: LatexVersionRecord; version_tag: string; current_version_id: string }>(
      `/documents/${encodeURIComponent(documentId)}/latex/versions`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async restoreLatexVersion(
    documentId: string,
    versionId: string
  ): Promise<{
    success: boolean;
    message: string;
    version_tag: string;
    current_version_id: string;
    version: LatexVersionRecord;
  }> {
    return request<any>(
      `/documents/${encodeURIComponent(documentId)}/latex/versions/${encodeURIComponent(versionId)}/restore`,
      {
        method: 'POST',
      }
    );
  },

  // SyncTeX Mapping APIs (Left <-> Right)
  async syncSourceToPdf(
    documentId: string,
    payload: { file: string; line: number; column?: number; compilation_id?: string }
  ): Promise<{ success: boolean; location: SynctexPdfLocation }> {
    return request<{ success: boolean; location: SynctexPdfLocation }>(
      `/documents/${encodeURIComponent(documentId)}/latex/sync/source-to-pdf`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async syncPdfToSource(
    documentId: string,
    payload: { page: number; x: number; y: number; compilation_id?: string }
  ): Promise<{ success: boolean; location: SynctexSourceLocation }> {
    return request<{ success: boolean; location: SynctexSourceLocation }>(
      `/documents/${encodeURIComponent(documentId)}/latex/sync/source-to-pdf`.replace('source-to-pdf', 'pdf-to-source'),
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  // ===========================================================================
  // Multi-Format Document Upload, MS Word (.docx), PDF Studio, Markdown File & Workspace Sharing
  // ===========================================================================

  async uploadDocument(formData: FormData): Promise<Document> {
    const token = getStoredToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    const response = await fetch(`${API_BASE}/documents/upload`, {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!response.ok) {
      let msg = `HTTP ${response.status}`;
      try {
        const errData = await response.json();
        if (errData.error) msg = errData.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    return response.json();
  },

  async createWordDocument(payload: {
    title: string;
    organization_id?: string | null;
    project_id?: string | null;
    document_type?: 'personal' | 'project_shared';
    author?: string;
    tags?: string[];
    preset?: 'blank' | 'memo' | 'report';
    page_setup?: WordPageSetup;
  }): Promise<Document> {
    return request<Document>('/documents/word', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getWordDocument(documentId: string): Promise<WordWorkspaceResponse> {
    return request<WordWorkspaceResponse>(`/documents/${encodeURIComponent(documentId)}/word`);
  },

  async saveWordDocument(
    documentId: string,
    payload: {
      title?: string;
      tags?: string[];
      content_html: string;
      content_json?: Record<string, any> | null;
      page_setup?: WordPageSetup;
      expected_rev?: number;
    }
  ): Promise<{ document: Document; rev: number; file_size: number; updated_at: string }> {
    return request<{ document: Document; rev: number; file_size: number; updated_at: string }>(
      `/documents/${encodeURIComponent(documentId)}/word`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    );
  },

  getWordDownloadUrl(documentId: string): string {
    const token = getStoredToken();
    const qs = token ? `?token=${encodeURIComponent(token)}` : '';
    return `${API_BASE}/documents/${encodeURIComponent(documentId)}/word/download${qs}`;
  },

  async createPdfDocument(payload: {
    title: string;
    organization_id?: string | null;
    project_id?: string | null;
    document_type?: 'personal' | 'project_shared';
    author?: string;
    tags?: string[];
    page_size?: 'letter' | 'a4' | 'legal';
    orientation?: 'portrait' | 'landscape';
    page_count?: number;
    background?: 'blank' | 'lined' | 'grid';
  }): Promise<Document> {
    return request<Document>('/documents/pdf', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getPdfDocument(documentId: string): Promise<PdfWorkspaceResponse> {
    return request<PdfWorkspaceResponse>(`/documents/${encodeURIComponent(documentId)}/pdf`);
  },

  async savePdfDocument(
    documentId: string,
    payload: {
      title?: string;
      tags?: string[];
      annotations: PdfAnnotationsState;
      expected_rev?: number;
    }
  ): Promise<{
    document: Document;
    annotations: PdfAnnotationsState;
    page_count: number;
    file_size: number;
    rev: number;
    updated_at: string;
  }> {
    return request<any>(`/documents/${encodeURIComponent(documentId)}/pdf`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  getPdfRawUrl(
    documentId: string,
    options?: { source?: 'current' | 'original'; download?: boolean; cacheBust?: string | number }
  ): string {
    const params = new URLSearchParams();
    if (options?.source) params.set('source', options.source);
    if (options?.download) params.set('download', '1');
    if (options?.cacheBust !== undefined) params.set('v', String(options.cacheBust));
    const token = getStoredToken();
    if (token) params.set('token', token);
    const qs = params.toString();
    return `${API_BASE}/documents/${encodeURIComponent(documentId)}/pdf/raw${qs ? `?${qs}` : ''}`;
  },

  async mergePdfDocument(
    documentId: string,
    file: File
  ): Promise<{
    added_pages: number;
    original_page_count: number;
    page_count: number;
    annotations: PdfAnnotationsState;
    rev: number;
  }> {
    const token = getStoredToken();
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(`${API_BASE}/documents/${encodeURIComponent(documentId)}/pdf/merge`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || 'Failed to merge PDF');
    }
    return data;
  },

  getPdfExtractUrl(documentId: string, pages: string): string {
    const params = new URLSearchParams({ pages });
    const token = getStoredToken();
    if (token) params.set('token', token);
    return `${API_BASE}/documents/${encodeURIComponent(documentId)}/pdf/extract?${params.toString()}`;
  },

  async downloadProtectedPdf(documentId: string, password: string): Promise<Blob> {
    const token = getStoredToken();
    const res = await fetch(`${API_BASE}/documents/${encodeURIComponent(documentId)}/pdf/protect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data?.error || 'Failed to password-protect PDF');
    }
    return res.blob();
  },

  async createMarkdownFile(payload: {
    title: string;
    organization_id?: string | null;
    project_id?: string | null;
    document_type?: 'personal' | 'project_shared';
    author?: string;
    tags?: string[];
    content?: string;
  }): Promise<Document> {
    return request<Document>('/documents/markdown-file', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getMarkdownFile(documentId: string): Promise<{
    document: Document;
    can_edit: boolean;
    content: string;
    rev: number;
  }> {
    return request<any>(`/documents/${encodeURIComponent(documentId)}/markdown-file`);
  },

  async saveMarkdownFile(
    documentId: string,
    payload: {
      title?: string;
      tags?: string[];
      content: string;
      expected_rev?: number;
    }
  ): Promise<{ document: Document; rev: number; updated_at: string }> {
    return request<any>(`/documents/${encodeURIComponent(documentId)}/markdown-file`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async moveOrCopyDocumentWorkspace(
    documentId: string,
    payload: WorkspaceMoveCopyPayload
  ): Promise<{ mode: 'move' | 'copy'; document: Document }> {
    return request<{ mode: 'move' | 'copy'; document: Document }>(
      `/documents/${encodeURIComponent(documentId)}/workspace`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  async listDocumentVersions(documentId: string): Promise<{
    document_id: string;
    current_version_tag: string;
    current_version_id: string | null;
    versions: DocumentVersionSnapshot[];
  }> {
    return request<any>(`/documents/${encodeURIComponent(documentId)}/versions`);
  },

  async commitDocumentVersion(
    documentId: string,
    payload: { version_tag: string; comment?: string }
  ): Promise<DocumentVersionSnapshot> {
    return request<DocumentVersionSnapshot>(`/documents/${encodeURIComponent(documentId)}/versions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async restoreDocumentVersion(
    documentId: string,
    versionId: string
  ): Promise<{ success: boolean; version_tag: string; current_version_id: string; document: Document }> {
    return request<any>(
      `/documents/${encodeURIComponent(documentId)}/versions/${encodeURIComponent(versionId)}/restore`,
      {
        method: 'POST',
      }
    );
  },

  async parseTemplateImport(payload: {
    file?: File;
    content?: string;
    filename?: string;
  }): Promise<TemplateImportParseResult> {
    const token = getStoredToken();
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    if (payload.file) {
      const formData = new FormData();
      formData.append('file', payload.file);
      const res = await fetch(`${API_BASE}/templates/parse-import`, {
        method: 'POST',
        headers,
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      return data;
    }

    return request<TemplateImportParseResult>('/templates/parse-import', {
      method: 'POST',
      body: JSON.stringify({
        content: payload.content || '',
        filename: payload.filename || 'template.template.md',
      }),
    });
  },

  async exportTemplate(templateId: string, format: 'md' | 'json' | 'blank_form' = 'md'): Promise<void> {
    const token = getStoredToken();
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(
      `${API_BASE}/templates/${encodeURIComponent(templateId)}/export?format=${encodeURIComponent(format)}`,
      { headers }
    );
    if (!res.ok) {
      throw new Error(`Failed to export template (${res.status})`);
    }
    const blob = await res.blob();
    const cd = res.headers.get('Content-Disposition') || '';
    const match = cd.match(/filename="?([^"]+)"?/);
    const filename = match ? match[1] : `template.${format === 'json' ? 'json' : 'md'}`;

    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },

  async previewDocumentMarkdownImport(payload: {
    file?: File;
    content?: string;
    template_id?: string;
  }): Promise<DocumentImportPreviewResult> {
    const token = getStoredToken();
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    if (payload.file) {
      const formData = new FormData();
      formData.append('file', payload.file);
      if (payload.template_id) formData.append('template_id', payload.template_id);
      const res = await fetch(`${API_BASE}/documents/import-preview`, {
        method: 'POST',
        headers,
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      return data;
    }

    return request<DocumentImportPreviewResult>('/documents/import-preview', {
      method: 'POST',
      body: JSON.stringify({
        content: payload.content || '',
        template_id: payload.template_id || undefined,
      }),
    });
  },
};

