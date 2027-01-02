export type UserType = 'organizer' | 'regular';

export interface User {
  id: string;
  username: string;
  email: string;
  name: string;
  user_type: UserType;
  is_verified?: boolean;
  created_at: string;
  updated_at: string;
}

export interface DemoUser {
  id: string;
  username: string;
  name: string;
  email: string;
  password?: string;
  user_type: UserType;
}

export type OrganizationRole = 'owner' | 'manager' | 'member';
export type TeamRole = OrganizationRole;

export interface OrganizationMember {
  organization_id: string;
  user_id: string;
  role: OrganizationRole;
  joined_at: string;
  username?: string;
  name?: string;
  email?: string;
  user_type?: UserType;
}
export type TeamMember = OrganizationMember;

export interface Organization {
  id: string;
  name: string;
  description: string;
  join_code: string;
  created_by: string;
  creator_name?: string;
  creator_username?: string;
  is_creator?: boolean;
  created_at: string;
  updated_at: string;
  members?: OrganizationMember[];
  user_role?: OrganizationRole;
  members_count?: number;
  projects_count?: number;
  documents_count?: number;
  projects?: Project[];
}
export type Team = Organization;

export interface OrganizationTeamMember {
  team_id: string;
  user_id: string;
  role: string; // 'lead' | 'member'
  joined_at: string;
  username?: string;
  name?: string;
  email?: string;
  user_type?: UserType;
}

export interface OrganizationTeam {
  id: string;
  organization_id: string;
  set_id?: string | null;
  set_name?: string;
  name: string;
  description: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  members_count?: number;
  members?: OrganizationTeamMember[];
}

export interface TeamAssignmentSetItem {
  set_id: string;
  team_id: string;
  assigned_role?: string | null;
  team_name?: string;
  team_description?: string;
  members_count?: number;
}

export interface TeamAssignmentSet {
  id: string;
  organization_id: string;
  name: string;
  description: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  teams_count?: number;
  teams?: OrganizationTeam[];
  items?: TeamAssignmentSetItem[];
  associated_projects_count?: number;
}

export interface ProjectTeamAssignment {
  id: string;
  project_id: string;
  team_id: string;
  assigned_role?: string | null;
  assigned_at: string;
  team_name?: string;
  team_description?: string;
  members_count?: number;
  members?: OrganizationTeamMember[];
}

export type ProjectAssociationType = 'team' | 'individual';
export type ProjectDocumentCreationPermission = 'creator_only' | 'all_members';

export interface ProjectIndividualMember {
  id: string;
  project_id: string;
  user_id: string;
  role: string;
  assigned_at: string;
  user_name?: string;
  user_email?: string;
}

export interface Project {
  id: string;
  organization_id: string | null;
  team_id?: string | null; // compatibility
  association_type?: ProjectAssociationType;
  document_creation_permission?: ProjectDocumentCreationPermission;
  team_assignment_set_id?: string | null;
  team_assignment_set_name?: string | null;
  name: string;
  description: string;
  created_by: string;
  creator_name?: string;
  creator_username?: string;
  created_at: string;
  updated_at: string;
  documents_count?: number;
  assigned_teams?: ProjectTeamAssignment[];
  individual_members?: ProjectIndividualMember[];
}

export type DocumentElementType =
  | 'iteration_container'
  | 'iteration_group'
  | 'pure_markdown'
  | 'interactive_field'
  | 'interactive_list'
  | 'repeatable_list'
  | 'markdown'
  | 'short_text'
  | 'select'
  | 'callout'
  | 'code'
  | 'checklist';

export type ContainerChildType = 'key_value' | 'markdown_text' | 'markdown_readonly';

export interface ContainerChildElement {
  id: string;
  type: ContainerChildType;
  key?: string; // For key_value: fixed key edited by template editor (viewed by writer)
  label?: string; // For markdown_text / key_value: display title or heading
  description?: string; // Guidance / instructions for document writer
  placeholder?: string; // Placeholder hint
  content?: string; // For markdown_readonly: pure markdown text view-only
  default_value?: string; // Default starter value for markdown_text or key_value
}

export interface IterationFieldConfig {
  id?: string;
  key: string; // e.g. "Reason", "Todo", "Response"
  label?: string;
  description?: string;
  placeholder?: string;
  default_value?: string;
}

export interface EditableItem {
  id: string;
  description: string;
  value: string;
  title?: string;
  content?: string;
}

export interface IterationGroupItem {
  id: string;
  iteration_number?: number;
  title?: string;
  values?: Record<string, any>;
  fields?: Array<{ key: string; value: string }>;
}

export type RepeatableSubItem = EditableItem;

export interface DocumentElementConfig {
  id: string;
  label: string;
  description: string;
  field_type: DocumentElementType;
  level: number; // 1 = H2 Section, 2 = H3 Subsection, 3 = H4 Sub-subsection
  placeholder: string;
  default_value: any;
  required: boolean;
  order: number;
  options?: string[] | null;
  view_markdown?: string | null;
  iteration_fields?: IterationFieldConfig[] | null;
  container_children?: ContainerChildElement[] | null;
}

export type TemplateVisibility = 'private' | 'public';

export interface Template {
  id: string;
  title: string;
  description: string;
  category: string;
  icon: string;
  visibility: TemplateVisibility;
  organization_id: string | null;
  team_id?: string | null; // compatibility
  created_by: string | null;
  creator_name?: string;
  creator_username?: string;
  tags: string[];
  document_elements: DocumentElementConfig[];
  created_at: string;
  updated_at: string;
}

export interface TemplateCreatePayload {
  title: string;
  description: string;
  category: string;
  icon: string;
  visibility?: TemplateVisibility;
  organization_id?: string | null;
  team_id?: string | null; // compatibility
  tags?: string[];
  document_elements: DocumentElementConfig[];
}

export type DocumentStatus = 'draft' | 'in_review' | 'submitted' | 'approved' | 'published';
export type DocumentType = 'personal' | 'project_shared';
export type SubmissionType = 'personal' | 'team';
export type SubmissionStatus = 'draft' | 'submitted' | 'reviewed' | 'not_started';

export interface SubmissionComment {
  id: string;
  submission_id: string;
  user_id: string;
  user_name?: string;
  user_email?: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface DocumentSubmission {
  id: string;
  document_id: string;
  project_id: string;
  submission_type: SubmissionType;
  user_id?: string | null;
  user_name?: string;
  user_email?: string;
  team_id?: string | null;
  team_name?: string;
  status: SubmissionStatus;
  elements_data: Record<string, any>;
  compiled_markdown: string;
  submitted_at?: string | null;
  created_at: string;
  updated_at: string;
  comments_count?: number;
  comments?: SubmissionComment[];
  document_title?: string;
  document_type?: DocumentType;
  project_name?: string;
  template_title?: string;
  document_creator_id?: string;
}

export interface UnmappedImportedSection {
  id: string;
  heading: string;
  level: number;
  content: string;
  source_line?: number;
  reason: 'extra_section' | 'extra_iteration_key' | 'readonly_diff';
}

export interface TemplateImportError {
  line: number;
  heading?: string;
  message: string;
}

export interface TemplateImportParseResult {
  valid: boolean;
  format: 'template_md' | 'json';
  errors: TemplateImportError[];
  warnings: string[];
  template: TemplateCreatePayload | null;
}

export interface DocumentImportMatchEntry {
  element_id: string;
  element_label: string;
  field_type: DocumentElementType;
  required: boolean;
  heading: string;
  level: number;
  source_line: number;
  match_tier: 'exact_anchor' | 'normalized_heading' | 'fuzzy';
  confidence: number;
  raw_content: string;
  parsed_value: any;
  warnings: string[];
}

export interface DocumentImportMissingEntry {
  element_id: string;
  element_label: string;
  field_type: DocumentElementType;
  required: boolean;
  default_value: any;
  status: 'missing_required' | 'missing_optional';
}

export interface DocumentImportPreviewResult {
  template_id: string;
  template_title: string;
  frontmatter: {
    template_id?: string;
    template_title?: string;
    title?: string;
    author?: string;
    status?: string;
    tags?: string[];
  };
  matched: DocumentImportMatchEntry[];
  suggested: DocumentImportMatchEntry[];
  missing: DocumentImportMissingEntry[];
  extra: UnmappedImportedSection[];
  warnings: string[];
  elements_data: Record<string, any>;
  unmapped_sections: UnmappedImportedSection[];
}

export interface Document {
  id: string;
  title: string;
  project_id: string | null;
  project_association_type?: ProjectAssociationType | null;
  organization_id: string | null;
  team_id?: string | null; // compatibility
  assigned_team_id?: string | null;
  assigned_team_name?: string | null;
  template_id: string;
  template_title: string;
  document_type: DocumentType;
  is_submittable: boolean;
  copied_from_id?: string | null;
  master_creator_id?: string | null;
  status: DocumentStatus;
  author: string;
  created_by: string | null;
  creator_name?: string;
  creator_username?: string;
  last_edited_by: string | null;
  tags: string[];
  elements_data: Record<string, any>;
  unmapped_sections?: UnmappedImportedSection[];
  compiled_markdown: string;
  format?: DocumentFormat;
  rev?: number;
  version_tag?: string | null;
  current_version_id?: string | null;
  latex_project?: LatexProject;
  submissions_count?: number;
  copies_count?: number;
  created_at: string;
  updated_at: string;
}

export interface DocumentCreatePayload {
  title: string;
  template_id: string;
  project_id?: string | null;
  organization_id?: string | null;
  team_id?: string | null; // compatibility
  document_type?: DocumentType;
  format?: DocumentFormat;
  compiler?: CompilerType;
  is_submittable?: boolean;
  author?: string;
  tags?: string[];
  elements_data?: Record<string, any>;
  unmapped_sections?: UnmappedImportedSection[];
}

export interface DocumentUpdatePayload {
  title?: string;
  status?: DocumentStatus;
  author?: string;
  project_id?: string | null;
  organization_id?: string | null;
  team_id?: string | null; // compatibility
  document_type?: DocumentType;
  format?: DocumentFormat;
  is_submittable?: boolean;
  tags?: string[];
  elements_data?: Record<string, any>;
  unmapped_sections?: UnmappedImportedSection[];
  compiled_markdown?: string;
}

export type DocumentFormat = 'markdown' | 'latex' | 'docx' | 'pdf' | 'markdown_file';

export interface WordPageSetup {
  pageSize: 'letter' | 'a4';
  orientation: 'portrait' | 'landscape';
  margins: 'normal' | 'narrow' | 'wide';
}

export interface WordDocumentData {
  id: string;
  document_id: string;
  content_html: string;
  content_json?: Record<string, any> | null;
  page_setup: WordPageSetup;
  original_filename?: string | null;
  file_size: number;
  rev: number;
  created_at: string;
  updated_at: string;
}

export interface WordWorkspaceResponse {
  document: Document;
  can_edit: boolean;
  word: WordDocumentData;
}

export type PdfAnnotationType =
  | 'text'
  | 'highlight'
  | 'drawing'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'whiteout'
  | 'redact'
  | 'stamp'
  | 'image'
  | 'form_text'
  | 'form_checkbox'
  | 'form_dropdown'
  | 'note';
export type PdfPageBackground = 'blank' | 'lined' | 'grid';
export type PdfPageSizePreset = 'letter' | 'a4' | 'legal';
export type PdfFontFamily = 'helvetica' | 'times' | 'courier';
export type PdfTextAlign = 'left' | 'center' | 'right';

export interface PdfAnnotationItem {
  id: string;
  type: PdfAnnotationType;
  pageIndex: number;
  pageId?: string;
  zIndex?: number;
  x: number;
  y: number;
  width?: number;
  height?: number;
  x2?: number;
  y2?: number;
  text?: string;
  fontFamily?: PdfFontFamily;
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  textDecoration?: 'none' | 'underline';
  textAlign?: PdfTextAlign;
  color?: string;
  fillColor?: string;
  opacity?: number;
  strokeWidth?: number;
  rotation?: number;
  imageDataUrl?: string;
  fieldName?: string;
  fieldOptions?: string[];
  checked?: boolean;
  placeholder?: string;
  points?: Array<{ x: number; y: number }>;
  author?: string;
  createdAt?: string;
}

export interface PdfMetadataSettings {
  title?: string;
  author?: string;
  subject?: string;
  keywords?: string;
}

export interface PdfWatermarkSettings {
  enabled: boolean;
  text: string;
  color?: string;
  opacity?: number;
  fontSize?: number;
  angle?: number;
}

export interface PdfHeaderFooterSettings {
  enabled: boolean;
  left?: string;
  center?: string;
  right?: string;
  fontSize?: number;
  color?: string;
}

export interface PdfDocumentSettings {
  watermark?: PdfWatermarkSettings;
  header?: PdfHeaderFooterSettings;
  footer?: PdfHeaderFooterSettings;
  metadata?: PdfMetadataSettings;
}

export interface PdfPageDirective {
  id?: string;
  source?: 'original' | 'blank';
  originalPageIndex: number;
  rotation: number;
  width?: number;
  height?: number;
  background?: PdfPageBackground;
}

export interface PdfAnnotationsState {
  pages: PdfPageDirective[];
  items: PdfAnnotationItem[];
  settings?: PdfDocumentSettings;
}

export interface PdfDocumentData {
  id: string;
  document_id: string;
  annotations: PdfAnnotationsState;
  original_page_count: number;
  page_count: number;
  original_filename?: string | null;
  file_size: number;
  rev: number;
  created_at: string;
  updated_at: string;
}

export interface PdfWorkspaceResponse {
  document: Document;
  can_edit: boolean;
  pdf: PdfDocumentData;
}

export interface DocumentVersionSnapshot {
  id: string;
  document_id: string;
  format: 'docx' | 'pdf' | 'markdown_file';
  version_number: number;
  version_tag: string;
  comment?: string | null;
  created_by?: string | null;
  creator_name?: string | null;
  created_at: string;
}

export interface WorkspaceMoveCopyPayload {
  mode: 'move' | 'copy';
  target_organization_id: string;
  target_project_id?: string | null;
  document_type?: DocumentType;
  title?: string;
}
export type CompilerType = 'pdflatex' | 'xelatex' | 'lualatex';

export interface LatexProject {
  id: string;
  document_id: string;
  name: string;
  description?: string;
  compiler: CompilerType;
  root_doc_id?: string | null;
  spell_check_language?: string;
  brand_variation_id?: string | null;
  image_name?: string | null;
  version_tag?: string | null;
  current_version_id?: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface LatexFolder {
  id: string;
  project_id: string;
  parent_folder_id?: string | null;
  name: string;
  path: string;
  created_at: string;
  updated_at: string;
}

export interface LatexDoc {
  id: string;
  project_id: string;
  folder_id?: string | null;
  name: string;
  path: string;
  content: string;
  rev: number;
  version: number;
  is_main?: boolean;
  created_at: string;
  updated_at: string;
}

export interface LatexFile {
  id: string;
  project_id: string;
  folder_id?: string | null;
  name: string;
  path: string;
  size: number;
  mime_type: string;
  created_at: string;
  updated_at: string;
}

export interface LatexZipUploadResponse {
  unzipped: true;
  archive_name: string;
  created_folders: LatexFolder[];
  created_docs: LatexDoc[];
  created_files: LatexFile[];
  renamed_count: number;
  skipped_count: number;
  total_extracted: number;
}

export type LatexUploadResponse =
  | LatexZipUploadResponse
  | (LatexDoc & { unzipped?: false; entity_type: 'doc'; renamed?: boolean })
  | (LatexFile & { unzipped?: false; entity_type?: 'file'; renamed?: boolean });

export interface LatexCompilationError {
  line: number;
  message: string;
  file: string;
  type?: 'error' | 'warning';
}

export interface LatexCompilation {
  id: string;
  project_id: string;
  status: 'success' | 'error' | 'compiling';
  compiler: CompilerType;
  logs?: string | null;
  errors?: LatexCompilationError[] | null;
  pdf_size?: number | null;
  pdf_url?: string | null;
  created_at: string;
}

export interface SynctexPdfLocation {
  page: number;
  x: number;
  y: number;
  h: number;
  v: number;
  width: number;
  height: number;
}

export interface SynctexSourceLocation {
  file: string;
  doc_id?: string | null;
  line: number;
  column: number;
}

export interface LatexTemplateFileEntry {
  name: string;
  path: string;
  content?: string;
  is_main?: boolean;
  folder?: string;
}

export interface LatexTemplate {
  id: string;
  title: string;
  description: string;
  category: string;
  compiler: CompilerType;
  main_file: string;
  icon: string;
  visibility: TemplateVisibility;
  organization_id: string | null;
  team_id?: string | null;
  created_by: string | null;
  creator_name?: string;
  creator_username?: string;
  tags: string[];
  template_files: LatexTemplateFileEntry[];
  thumbnail_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface LatexTemplateCreatePayload {
  title: string;
  description: string;
  category: string;
  compiler: CompilerType;
  main_file: string;
  icon: string;
  visibility?: TemplateVisibility;
  organization_id?: string | null;
  team_id?: string | null;
  tags?: string[];
  template_files: LatexTemplateFileEntry[];
}

export interface LatexWorkspaceData {
  project: LatexProject & {
    is_readonly?: boolean;
    is_current?: boolean;
    working_version_tag?: string | null;
    working_version_id?: string | null;
    viewing_version?: LatexVersionRecord | null;
  };
  folders: LatexFolder[];
  docs: LatexDoc[];
  files: LatexFile[];
  main_doc?: LatexDoc | null;
  latest_compilation?: LatexCompilation | null;
  is_readonly?: boolean;
  version_tag?: string | null;
  current_version_id?: string | null;
  working_version_tag?: string | null;
  working_version_id?: string | null;
}

export interface LatexVersionDoc {
  id: string;
  folder_id?: string | null;
  name: string;
  path: string;
  content: string;
  rev?: number;
  version?: number;
  is_main?: boolean;
}

export interface LatexVersionFile {
  id: string;
  folder_id?: string | null;
  name: string;
  path: string;
  size: number;
  mime_type: string;
}

export interface LatexVersionFolder {
  id: string;
  parent_folder_id?: string | null;
  name: string;
  path: string;
}

export interface LatexVersionSnapshotData {
  compiler: CompilerType;
  root_doc_id?: string | null;
  folders: LatexVersionFolder[];
  docs: LatexVersionDoc[];
  files: LatexVersionFile[];
}

export interface LatexVersionRecord {
  id: string;
  project_id: string;
  document_id: string;
  version_number: number;
  version_tag: string;
  label: string;
  comment?: string;
  user_id?: string | null;
  user_name?: string;
  is_current: boolean;
  created_at: string;
  snapshot: LatexVersionSnapshotData;
}

export interface LatexVersionListResponse {
  document_id: string;
  project_id: string;
  document_title: string;
  version_tag?: string | null;
  current_version_id?: string | null;
  current_workspace: {
    compiler: CompilerType;
    root_doc_id?: string | null;
    folders: LatexFolder[];
    docs: LatexDoc[];
    files: LatexFile[];
  };
  versions: LatexVersionRecord[];
}

