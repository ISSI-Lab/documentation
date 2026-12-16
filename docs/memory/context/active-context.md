# Shared AI Context Bank: Active Workstreams & Sprint State

This file tracks the current sprint state, active workstreams, and recent changes so any developer or AI assistant starting a new session immediately understands what is in progress.

---

## Current Sprint Focus
- **Goal**: Full-stack User Authentication, Democratic Organization & Project Collaboration, Guest-accessible Public Template Pool, Personal Homepage Dashboard, and Scoped Document Authoring.
- **Active Branch**: `main`

---

## Active Workstreams
| Workstream | Owner | Status | Current Focus |
| :--- | :--- | :--- | :--- |
| Project Scaffolding | Team | Completed | Root layout, docs hub, Docker Compose orchestration |
| MySQL Database | AI Agent | Completed | Schema DDL (`init.sql`), persistent volume, user auth, organizations, projects, templates, and documents tables |
| Backend Service | AI Agent | Completed | Node 20 / Express API, JWT auth, bcrypt hashing, organization/project RBAC, template & document CRUD |
| Frontend Service | AI Agent | Completed | Personal Homepage, Public Template Pool, Document Dashboard, Auth Modal, Account Modal, Organization Management |
| Host & Container Proxy | AI Agent | Completed | Container Nginx port `3939`, reverse proxy `/api/`, production Host Nginx guide |
| Email Service & Registration | AI Agent | Completed | AES-256-GCM `email_config.json`, default `EMAIL_CONFIG_SECRET`, CLI wizard (`scripts/setup_email.sh`), Docker integration in `scripts/start.sh`, verification email dispatch |
| Organization Domain Refactoring | AI Agent | Completed | Elevated teams to top-level organizations across DB schemas, backend APIs, frontend UI, and tests to prepare for future nested sub-teams ([ADR-0005](../decisions/0005-refactor-team-domain-to-organization.md)) |
| Organization Teams & Assignment Sets | AI Agent | Completed | Implemented functional sub-teams within organizations, per-project team assignments, and reusable organization-wide team assignment sets with project association and export capabilities ([ADR-0006](../decisions/0006-teams-and-reusable-project-team-assignment-sets.md)) |
| Strict Team vs Individual Project Association | AI Agent | Completed | Implemented strictly mutually exclusive project association (Team vs. Individual, zero hybrid), database schemas, transition safeguards, and roster management ([ADR-0006](../decisions/0006-teams-and-reusable-project-team-assignment-sets.md)) |
| Team Formation Nomenclature Standard | AI Agent | Completed | Standardized user-facing UI labels, toasts, modals, badges, and navigation links to "Team Formation" / "Formation" across all views ([ADR-0006](../decisions/0006-teams-and-reusable-project-team-assignment-sets.md)) |
| Personal & Team Document Submissions | AI Agent | Completed | Implemented personal & team shared document types, submittable deliverables, pre-populated submission drafts, creator review roster, status tracking, and feedback threads ([ADR-0007](../decisions/0007-personal-and-team-document-submissions-and-review-system.md)) |
| Individual vs Team Project Document Alignment | AI Agent | Completed | Enforced strict alignment: projects with individual association strictly allow personal documents (individual submissions only); team formation projects allow both personal and shared documents; creator-only collaboration and submission controls; in-editor submission button |
| Project & Document Creator Permissions & Team Formations | AI Agent | Completed | Enforced organization creator/owner project creation authority, configurable project document creation permissions (`creator_only` vs `all_members`), document creator review roster isolation, and non-creator guardrails across UI and API |
| Organization & Team Formation Unification with Role Separation | AI Agent | Completed | Combined organization workspace with in-situ team formation; enforced strict role separation where Organization Creator forms teams, manages sets, and creates projects, while Organization Members have view-only access across projects, formations, and staffing ([ADR-0006](../decisions/0006-teams-and-reusable-project-team-assignment-sets.md)) |
| Global Top Navbar Organization Switcher | AI Agent | Completed | Added persistent top navbar organization switcher dropdown with Creator/Member badge indicators, quick navigation to organization creation, and reactive global syncing across documents, templates, projects, and team formations |
| Dedicated Project Page & Staffing Migration | AI Agent | Completed | Migrated project assignments and staffing from Team Formation to dedicated Project Page (`ProjectManagement.tsx`) with in-situ organization switching (Creator vs Member), project CRUD, team set cloning, and staffing modals |
| Dedicated Create Organization Page & Pure Org List | AI Agent | Completed | Built dedicated `CreateOrganizationPage.tsx` view for creating organizations, streamlined `OrganizationManagement.tsx` into a pure organization list with prominent join tokens and member rosters, and linked navbar selection switcher |
| Project & Document Creator Tile Metadata | AI Agent | Completed | Exposed creator metadata (creator name & username) via SQL JOINs across project and document APIs, and rendered creator attribution badges on project tiles and document tiles across Project Management, Document List, Document Viewer, and Personal Homepage |
| Personal Private Organization & Standalone Docs | AI Agent | Completed | Auto-provisioned `{username}_workspace` for demo users, existing database users, and on first login/registration; enabled standalone personal document authoring (`project_id = null`) and private project containers within personal workspaces; protected private workspaces from outside joins |
| Personal & Team Submittable Document Copies & Isolation | AI Agent | Completed | Enforced independent copy instances for submittable documents: personal documents copy per individual; team-shared documents copy per team on first open with shared team editing; master specifications protected from non-creator edits; edits synced to review roster ([ADR-0008](../decisions/0008-independent-personal-submittable-document-copies.md)) |
| Project & Document Deletion Protection Rules | AI Agent | Completed | Allowed project creators to delete projects; enforced doc creator deletion rules: submittable docs can be deleted only if no copies exist (otherwise blocked with snackbar), and non-submittable docs prompt creator with warning confirmation popup before deletion |
| Organization Deletion Guardrails | AI Agent | Completed | Enabled organization creators to delete organizations if empty (0 projects, 0 documents) and not personal private workspace; enforced snackbar error messages if personal workspace, non-creator, or if projects/documents remain |
| Pure Markdown View-Only & Iterative Editable Elements | AI Agent | Completed | Implemented pure markdown text elements (view-only), interactive elements with description & input parts, and iterative arrays of editable elements with description (key) and value (editable) pairs ([ADR-0009](../decisions/0009-pure-markdown-and-iterative-editable-elements.md)) |
| Unified Whole-List Iteration Addition & Predefined Keys | AI Agent | Completed | Unified iterative elements (`iteration_group`, `interactive_list`, `repeatable_list`) so document writers can only add the entire whole list of template-defined keys (e.g. Reason, Todo, Response) together as an iteration cycle, eliminating single key-value additions ([ADR-0010](../decisions/0010-grouped-iteration-elements-with-predefined-keys.md)) |
| Iterative Container Architecture (`iteration_container`) | AI Agent | Completed | Implemented container paradigm where template creators can configure arbitrary child elements (key-value, editable markdown text, and view-only markdown), and document writers add the whole container child group together per iteration cycle ([ADR-0011](../decisions/0011-iterative-container-architecture.md)) |
| Template Copy Across Creator Organizations | AI Agent | Completed | Implemented template copying from one organization to the creator's other organization with role validation, deep-cloning of elements, creator attribution, and interactive UI modals ([ADR-0012](../decisions/0012-template-copy-between-creator-organizations.md)) |
| Submittable Document Submission Workflow | AI Agent | Completed | Fixed first-time submission errors, atomic submission with elements data, database status enum compatibility, direct in-editor "Submit" and "Save Draft" actions, external "Submission" viewer button in document list, and eliminated redundant draft saving in submission workspace |
| LaTeX Multi-File Editing & Compilation | AI Agent | Completed | Ported LaTeX editing, multi-file hierarchy, TeX Live compiler, and live PDF preview from latex_tool into DocForge with MySQL 8.0 backend ([ADR-0013](../decisions/0013-latex-multi-file-editing-and-compilation-integration.md)) |
| Public & Private LaTeX Template Scoping | AI Agent | Completed | Implemented Public, Personal, and Organization scopes for LaTeX templates with strict unauthenticated public-only filtering, full CRUD (`LatexTemplateBuilder.tsx`), cross-organization copy, and unified category filtering ([ADR-0013](../decisions/0013-latex-multi-file-editing-and-compilation-integration.md)) |
| LaTeX Document Version Control (Commit & Version Page) | AI Agent | Completed | Added version tag display, Commit button (with version input popup modal), and Version button on every LaTeX document in the document list, plus a dedicated Version Page (`LatexVersionPage.tsx`) to inspect each version, compare against current working files, and restore any previous version as the current working one ([ADR-0013](../decisions/0013-latex-multi-file-editing-and-compilation-integration.md)) |
| LaTeX File Move & Folder Management | AI Agent | Completed | Move button modal & HTML5 drag-and-drop to relocate files and binary assets into folders or root, direct file creation and upload buttons on folders, target folder selector in new file modal, hierarchical tree visualization, and backend move/path cascading APIs |
| LaTeX SyncTeX Bidirectional Mapping | AI Agent | Completed | Overleaf-style bidirectional navigation: Source-to-PDF (`->`) jump with animated highlight overlay, and PDF-to-Source (`<-`) jump with cursor placement and line highlighting across single and multi-file projects ([ADR-0014](../decisions/0014-latex-synctex-bidirectional-mapping.md)) |
| MS Word Editing, Multi-Format Personal Uploads & Shared Workspace Promotion | AI Agent | Completed | Native paginated MS Word (`.docx`) editor & OOXML serializer, multi-format uploads (`.pdf`, `.docx`, `.tex`/`.zip`, `.md`) into Personal Workspaces, interactive PDF Studio (`pdfjs-dist` + `pdf-lib`), Freeform Markdown Split IDE, and Move/Copy promotion to Shared Workspaces with `rev` conflict protection ([ADR-0015](../decisions/0015-multi-format-upload-word-pdf-editors-and-workspace-promotion.md)) |
| Slim Personal & Site Homepage Banners and Top Navbar Actions | AI Agent | Completed | Slimmed Personal & Site Homepage banners (with `Welcome, {user}!` greeting and single thin stats bar), labeled top-bar dropdowns `Organization` (with `+ Create Organization`) and `Work` (with `Team Formations` and without `Organizations`), placed `Join Organization` and `New Document` in the sticky top navbar, removed role sublabel under top-right account name, and calibrated global typography & bold weights (`500`/`600`, `14px`–`16px`) after ChatGPT's design system |
| Strict Personal vs Per-Organization Workspace Scoping & Tokens Split | AI Agent | Completed | Isolated Personal Home strictly to the user's permanent `{username}_workspace` (removing all delete buttons on personal workspaces), divided `All Organizations & Tokens` into `All Organizations` (the sole global view displaying all organizations, all projects, and all documents) and `All Tokens` (`OrganizationTokensPage.tsx` showing join tokens only), and enforced strict per-organization scoping across Home, Documents, Templates, Projects, Team Formations, and Submissions Hub |

---

## Recent Significant Decisions
- Adopted multi-tier architecture: Host Nginx -> Container Nginx + ReactJS -> NodeJS -> MySQL ([ADR-0003](../decisions/0003-host-nginx-container-react-node-mysql-architecture.md)).
- Implemented user authentication, open team creation with Owner/Manager/Member roles, scoped asset visibility, and personal homepage dashboard ([ADR-0004](../decisions/0004-user-authentication-and-hierarchical-team-collaboration.md)).
- Refactored top-level collaborative tenant from Team to Organization to facilitate nested sub-teams in future phases ([ADR-0005](../decisions/0005-refactor-team-domain-to-organization.md)).
- Designed and built sub-teams in organizations, granular project team assignments, and reusable organization-wide Team Assignment Sets ([ADR-0006](../decisions/0006-teams-and-reusable-project-team-assignment-sets.md)).
- Enforced strict mutual exclusion between Team and Individual project association (explicitly disallowing hybrid models), guaranteeing unambiguous project ownership and staffing.
- Implemented user registration account verification token flow with strict 30-second token expiration and resend capabilities.
- Added encrypted email configuration file (`src/backend/config/email_config.json`) with `smtp.appunity.net` defaults, managed via `scripts/setup_email.sh` / `scripts/manage_email_config.py`, auto-loaded by `scripts/start.sh`, and documented in [`docs/memory/runbooks/email-configuration-guide.md`](../runbooks/email-configuration-guide.md).
- Consolidated startup and deployment automation into `scripts/start.sh` (defaulting to development with phpMyAdmin on port `28080`, and `--prod` for production).
- Implemented automatic host port collision detection and auto-reallocation in `scripts/start.sh` to prevent `port is already allocated` errors across different developer machines.
- Automated Host Nginx site configuration (`/etc/nginx/sites-available/` and `/etc/nginx/sites-enabled/`), Certbot SSL bootstrapping/issuance, and Host Nginx restarting in `scripts/start.sh --prod --init`.
- Implemented personal vs project shared document types with submittable deliverables, supporting individual member submissions for personal documents and team-based shared submissions for project shared documents, complete with creator review rosters, status transitions, and interactive feedback threads ([ADR-0007](../decisions/0007-personal-and-team-document-submissions-and-review-system.md)).
- Enforced strict consistency between project association types and document collaboration types: documents under individual projects strictly permit Personal Documents (each individual submits their own deliverable), while documents under team formation projects permit both Personal Documents (individual member deliverables) and Project Shared Documents (team-based deliverables). Enforced that only document creators can modify collaboration types or toggle submissions, and surfaced a direct "Submission" button in the document editor header.
- Streamlined document creation workflow by eliminating the redundant "Document Ownership and Scope" card selector in favor of a clean Workspace Location dropdown, leaving a single, unambiguous "Document Type & Collaboration" selector strictly constrained by project association type.
- Enforced role boundaries and permissions across Project Creators, Document Creators, and Team Formations:
  1. Only organization creators, owners, and managers can create projects.
  2. Project creators can configure project document creation permissions as `"creator_only"` (owner/creator only) or `"all_members"` (each member).
  3. In `creator_only` projects, non-creator organization members are blocked (403 Forbidden) and locked in the UI from creating documents.
  4. In `all_members` projects, any organization member can create documents, and the authoring member becomes the document creator (`document.created_by = user.id`).
  5. Only the document creator can change collaboration type or toggle submissions.
  6. Submissions review rosters are restricted to the document creator (and org managers). Regular members can only see and edit their own personal submission or their assigned team's submission.
- Unified Organization Workspace with in-situ Team Formation & Role Separation:
  1. Integrated Team Formation and squad creation directly within `OrganizationManagement.tsx` so the Organization Creator can form teams and reusable assignment sets without context switching.
  2. Strict Role Distinction between Organization Creator and Organization Member:
     - **Organization Creator** (`org.created_by = user.id`): Exclusive authority to create and update organizations, form teams within sets, manage assignment sets, create projects, assign project staffing (Team vs. Individual), regenerate join tokens, and manage member roles.
     - **Organization Member**: When entering an organization where they are not the creator, the member cannot create teams, cannot create assignment sets, and cannot create projects. Members have view-only access across projects, team formations, and project documents.
  3. Full-Stack Guardrails: Backend routes in `organizations.ts` and `projects.ts` enforce `isOrganizationCreator(userId, orgId)` returning `403 Forbidden` on mutation attempts by non-creators. Frontend views (`OrganizationManagement`, `TeamManagement`, `ProjectTeamAssignmentModal`, `PersonalHomepage`) conditionally render mutation controls exclusively for creators and render informational view-only banners attributing management to the organization creator.
- Persistent Top Navbar Organization Switcher & Cross-Page State Alignment:
  1. Implemented a prominent Organization Switcher in `Navigation.tsx` immediately adjacent to the brand logo on the top bar. It displays the active organization, a Creator (Crown) vs Member (Users) role badge, active selection indicators, and direct buttons to create an organization or view all organizations.
  2. Extracted Create Organization into a dedicated page (`CreateOrganizationPage.tsx`), setting the newly created organization as active upon creation.
  3. Streamlined `OrganizationManagement.tsx` to remove the embedded project section, leaving a focused list of organizations with prominent join tokens (with copy & regenerate actions), member count, member management roster, and "Create New Organization" action.
  4. Cross-Page Reactive Syncing: Switching an organization via the top navbar dropdown automatically updates active states and filtered content across Projects (`ProjectManagement.tsx`), Documents (`DocumentList.tsx`), Team Formations (`TeamManagement.tsx`), and Templates (`TemplateList.tsx`).
  4. Streamlined `TeamManagement.tsx` to focus purely on defining reusable Team Formations & Squads with on-page organization switching.
- Project and Document Creator Information Display on Tiles:
  1. Updated backend models and database queries (`projects.ts`, `documents.ts`, and `organizations.ts`) to join the `users` table on `created_by = users.id` to retrieve `creator_name` and `creator_username`.
  2. Exposed `creator_name` and `creator_username` in frontend `Project` and `Document` interfaces.
  3. Rendered prominent project creator attribution badges on project tiles in `ProjectManagement.tsx` and in the "Your Projects" grid in `PersonalHomepage.tsx`.
  4. Rendered clear document creator badges on document tiles in `DocumentList.tsx`, in the "Recent Documents" list in `PersonalHomepage.tsx`, and in `DocumentViewer.tsx`.
  5. Enforced strict Creator-Only Document Creation locks on the Documents page (`DocumentList.tsx`): when viewing a `creator_only` project as a non-creator, the header "New Document" button and empty-state "Create Document" button are disabled and locked (`Lock` icon + "Creator Only"), an informational banner is rendered explaining creator exclusivity, and parent `App.tsx` and modal initialization guard against opening or preselecting creator-only projects.
- Personal Private Organization (`{username}_workspace`), Standalone Personal Documents, and Private Projects:
  1. Automated Provisioning: Created `ensureUserPersonalOrganization` in `src/backend/src/db.ts` to guarantee that every user has a personal private organization named `{username}_workspace` with the user as creator and owner.
  2. Lifecycle Integration: Seeded personal workspaces for all demo users (`config/default-config.json`) and existing database users in `seedConfigData`, and hooked auto-creation into `POST /register`, `POST /login` (first-time login), `POST /verify`, and `GET /me`.
  3. Standalone Personal Documents: Documents created without a project container (`project_id = null`) are permitted in `{username}_workspace` (and across the platform) and strictly treated as `'personal'` documents (`docType = 'personal'`).
  4. Private Project Containers: Under their personal workspace, the user is the organization creator and can create private projects as containers to organize documents.
  5. Access Controls & Join Protection: Personal private workspaces are protected in `POST /organizations/join` from outside users joining (`403 Forbidden`).
  6. Visual Distinction: Top navbar switcher, Organization Management, Personal Homepage, and Document Creation modal display a dedicated "Personal Workspace" badge with lock icon, confidential status, and clean standalone document authoring options.
- Submittable Personal and Team Document Independent Copy Instances and Isolation ([ADR-0008](../decisions/0008-independent-personal-submittable-document-copies.md)):
  1. Strict Instance Separation: Master submittable documents are published specifications. Backend `PUT /api/v1/documents/:id` strictly rejects non-creator edits on master submittable documents (`403 Forbidden`). Only the document creator can edit the published specification.
  2. Personal Deliverables: When an individual opens or edits a published personal submittable deliverable, an independent personal document instance (`copied_from_id = masterDoc.id`, `created_by = user.id`) is provisioned or opened via `POST /api/v1/documents/:id/copy`.
  3. Team Deliverables: When a team-shared submittable document is published, whoever in the assigned team first opens or edits the document provisions a shared copy for the team (`copied_from_id = masterDoc.id`, `assigned_team_id = team.id`). Subsequent team members opening the document retrieve that same team copy to share editing within the team. Different teams maintain distinct instances, ensuring inter-team isolation.
  4. Automatic Submission Synchronization: Saving edits on a personal or team copied instance automatically synchronizes elements and compiled markdown into `document_submissions`, updating the creator's review roster without corrupting the master document. Reciprocally, edits in the submission workspace sync back into the copy instance.
  5. Isolated Document Listing: In `GET /api/v1/documents`, personal copies are isolated strictly to their owner, and team copies are isolated strictly to members of that assigned team, ensuring document lists remain uncluttered and secure.
- Project & Document Deletion Protection Rules:
  1. Project Creator Deletion: Project creators (`created_by = user.id`) can delete projects in both `ProjectManagement.tsx` and `PersonalHomepage.tsx`. Backend `DELETE /api/v1/projects/:id` allows project creators (and org owners/creators) to delete projects with clean cascading deletion of all associated document submissions, comments, copies, documents, and project rosters.
  2. Doc Creator Permission: Only the document creator can initiate or execute deletion on their documents.
  3. Submittable Document Protection: If a document is submittable (`is_submittable = true`), deletion is permitted only if no copies have been created (`copies_count = 0`). If copies have already been created (`copies_count > 0`), deletion is blocked and a bottom snackbar message is displayed stating the doc cannot be deleted.
  4. Non-Submittable Document Confirmation: If a document is non-submittable, the creator can delete it and a warning popup modal (`DeleteDocumentModal`) is presented asking the creator to confirm permanent deletion.
- Organization Deletion Rules & Safeguards:
  1. Personal Private Organization Protection: Personal private workspaces (`{username}_workspace`) are permanently protected and can never be deleted. Deletion attempts return `400 Bad Request` and trigger an error snackbar stating the personal workspace cannot be deleted.
  2. Organization Creator Permission: Only the organization creator can delete an organization. Non-creators are blocked with `403 Forbidden` and receive an error snackbar stating that only the organization creator can delete it.
  3. Zero Projects & Zero Documents Requirement: An organization can only be deleted if it has 0 projects and 0 documents. If either projects or documents remain, deletion is blocked (`400 Bad Request`) and an error snackbar is displayed informing the user to remove all projects and documents first.
  4. Cascade Cleanup: Deleting an eligible empty organization cascades across organization members, teams, team members, assignment sets, and set items in a database transaction.
- Pure Markdown View-Only and Iterative Editable Document Elements ([ADR-0009](../decisions/0009-pure-markdown-and-iterative-editable-elements.md)):
  1. Pure Markdown View-Only: Added `pure_markdown` element type and `view_markdown` property on any element in `DocumentElementConfig`. In `DocumentEditor` and `ParticipantSubmissionWorkspace`, pure markdown is rendered strictly for viewing without an editable textarea, protecting specifications and guidelines.
  2. Interactive / Iterative Element: Added `interactive_field` element type containing a description portion (key) and an input (editing) part for author response.
  3. Iterative Array of Editable Elements: Enhanced `interactive_list` and `repeatable_list` so that each editable element is structured as a `description - value` pair (key is description and value is editable), supporting dynamic item additions, key editing, and value responses.
- Grouped Iteration Elements with Predefined Keys per Iteration ([ADR-0010](../decisions/0010-grouped-iteration-elements-with-predefined-keys.md)):
  1. Grouped Iteration Element Type: Added `iteration_group` type and `iteration_fields` property (`IterationFieldConfig[]`) to `DocumentElementConfig`.
  2. Template Creator Governance: Template creators specify the exact number of key-value list items per iteration and define the fixed keys (e.g., `Reason`, `Todo`, `Response`). Document writers cannot rename or delete these keys.
  3. Whole-List Unit Addition for Document Writers: In `DocumentEditor` and `ParticipantSubmissionWorkspace`, when writers click `+ Add Iteration`, the entire whole list defined in the template is added together as an iteration cycle (e.g. Iteration #2 with Reason, Todo, Response all together). Legacy single-item additions ("one key-value by one key-value") are completely removed.
  4. Markdown Compiler: Deterministically compiles iterations into Markdown subheadings (`### Iteration #1`, `### Iteration #2`) with itemized entries (`- **Reason:** ...`, `- **Todo:** ...`, `- **Response:** ...`).
  5. Template Builder UX: Added creator configurator for key list editing, preset configurations (`Reason, Todo, Response` and 4-step plans), quick add buttons, and outline hierarchy preview.
  6. Demo Seeds: Seeded `investigation_iterations` into `tpl-postmortem` template to showcase grouped iterations out-of-the-box.
- Template Copying Between Creator Organizations ([ADR-0012](../decisions/0012-template-copy-between-creator-organizations.md)):
  1. Cross-Organization Reusability: Enabled users to duplicate templates from one organization to another organization created by the user via `POST /api/v1/templates/:id/copy`.
  2. Role & Security Enforcement: Strictly required the caller to be the creator of the target organization (`isOrganizationCreator`). Restricted source copy authority to template creators and organization creators/managers. Prevented self-copy to the same organization.
  3. Deep Element Cloning: Deep-cloned and sanitized document elements across all field types (including nested iterative containers, repeatable lists, interactive fields, and markdown).
  4. Template Creator Attribution: Added SQL joins to retrieve `creator_name` and `creator_username`, and rendered creator badges on template cards.
  5. Interactive UI Experience: Built `CopyTemplateModal.tsx` filtering destinations strictly to the creator's other organizations, added `Copy` buttons on template cards in `TemplateList.tsx` and in `TemplateBuilder.tsx`, and reactive switcher realignment upon copy completion.
- Submittable Document Submission Workflow Cleanup & Error Resolution:
  1. Atomic Submission: Enhanced `POST /api/v1/documents/:id/submissions/:submissionId/submit` to accept optional `elements_data` payload directly in the request body, merging form responses, re-compiling Markdown, setting `status = 'submitted'`, and updating timestamps in a single atomic database operation.
  2. Database Status Enum Compatibility: Updated `documents` table DDL and added migration in `db.ts` to include `'submitted'` in the `status` enum, and synchronized document copy instances to `status = 'in_review'` on submit and `status = 'draft'` on unsubmit to prevent enum truncation errors.
  3. Idempotent Submission Handling: Made the submission endpoint idempotent so re-clicking submit or submitting an already submitted record updates timestamp and elements safely without throwing errors.
  4. Reviewer Roster Placeholder Alignment: Standardized unstarted participant and team IDs in `GET /api/v1/documents/:id/submissions` to `placeholder-${id}` with `status = 'not_started'`, and added `isPlaceholderId` helper in `SubmissionReviewDashboard.tsx` to prevent 404 detail fetches on unstarted items and cleanly render empty-state placeholders.
  5. In-Editor Auto-Save on Submission Navigation: In `DocumentEditor.tsx`, clicking the "Submission" header button now auto-saves any pending document changes before transitioning to the submission workspace.
  6. Direct In-Editor "Submit" Action & External "Submission" Viewer:
     - In `DocumentEditor.tsx`: Deliverable writers now have a direct **"Submit"** button alongside "Save Draft". Clicking "Submit" atomically saves current elements data, marks the document copy as `status = 'in_review'`, calls the submission API, and transitions seamlessly. The confusing intermediate "Submission" button in the editor header was removed.
     - In `DocumentList.tsx`: Writers can click the **"Submission"** / **"Team Submission"** button outside of the editor on their document cards to view their submitted deliverable, review status, and feedback thread.
     - In `ParticipantSubmissionWorkspace.tsx`: Streamlined into a dedicated Submission & Review Hub defaulting to the compiled document preview alongside reviewer comments. Removed the redundant "Save Draft" button since draft saving belongs in `DocumentEditor.tsx`; replaced ambiguous "In Progress (Draft)" with explicit states (`Draft (Not Yet Submitted)`, `Submitted (Awaiting Review)`, `Reviewed by Creator`) and clean action triggers (`Edit in Editor`, `Submit Document`, `Unsubmit to Edit`).
- Separated environment blueprints into `docs/ops/config-templates/.env.dev` and `docs/ops/config-templates/.env.prod`.
- Streamlined LaTeX Document Creation Modal (`CreateLatexDocumentModal.tsx`) & Editor Settings Panel (`LatexDocumentEditor.tsx`):
  1. Replaced the starter template block grid with a scalable `<select>` dropdown menu (`#latex-template-select`) and compact single-template summary banner to accommodate growing template libraries.
  2. Passed `latexTemplates` directly from `App.tsx` into `CreateLatexDocumentModal.tsx` and synchronized `initialTemplateId` on open so clicking "Use Template" in the LaTeX templates tab immediately pre-selects the exact template the user clicked, pre-filling the draft title and compiler engine.
  3. Moved the LaTeX compiler engine (`pdfLaTeX`, `XeLaTeX`, `LuaLaTeX`) and auto-compile options out of the inline toolbar and into a clean **Settings** gear icon button (`[data-testid="latex-settings-btn"]`) that opens a dedicated Project Settings popover panel (`[data-testid="latex-settings-panel"]`) in `LatexDocumentEditor.tsx` (and a collapsible Settings button in `CreateLatexDocumentModal.tsx`).
  4. Removed redundant external PDF Zoom In / Zoom Out toolbar buttons (`pdfZoom`) from `LatexDocumentEditor.tsx`, relying directly on the embedded PDF viewer's native zoom controls.
  5. Streamlined LaTeX document cards in `DocumentList.tsx` (and `PersonalHomepage.tsx`): removed the `DRAFT` status tag for LaTeX documents (since LaTeX documents are always in an editing/saved state), consolidated the redundant `Preview` and `LaTeX IDE` buttons into a single **Edit** button that enters the LaTeX editor, and added an **Info** button (`[data-testid="latex-doc-info-btn-{id}"]`) that opens a modal (`[data-testid="latex-doc-info-modal"]`) for editing the document title and adding/managing tags.
- LaTeX Document Version Control (Commit Modal, Version Tag Display & Version Page):
  1. Database & Backend Endpoints (`src/backend/src/db.ts`, `src/backend/src/routes/latexRoutes.ts`, `src/backend/src/routes/documents.ts`):
     - Added `version_tag` and `current_version_id` columns to `documents` and `latex_projects`, and `user_name` to `latex_doc_snapshots`.
     - Implemented `POST /api/v1/documents/:id/latex/versions` (and `/commit`) to snapshot all current folders, `.tex`/`.bib` text files, and binary assets into `latex_doc_snapshots` under the user-entered version tag and update the document's active `version_tag`.
     - Implemented `GET /api/v1/documents/:id/latex/versions` and `GET /api/v1/documents/:id/latex/versions/:versionId` to list all committed versions alongside the current working workspace.
     - Implemented `POST /api/v1/documents/:id/latex/versions/:versionId/restore` (and `/checkout`) to restore a previous version's folders, text documents, and binary files as the current working version and update the active `version_tag`.
  2. Frontend Document List & Version Page (`DocumentList.tsx`, `LatexVersionPage.tsx`, `App.tsx`):
     - Displayed the active version tag badge (`[data-testid="latex-doc-version-tag-{id}"]`), **Commit** button (`[data-testid="latex-doc-commit-btn-{id}"]`), and **Version** button (`[data-testid="latex-doc-version-btn-{id}"]`) on each LaTeX document in `DocumentList.tsx`.
     - Clicking **Commit** opens a popup modal (`[data-testid="latex-doc-commit-modal"]`) with a version input (`[data-testid="latex-commit-version-input"]`) and optional commit note.
     - Clicking **Version** opens `LatexVersionPage.tsx` (`[data-testid="latex-version-page"]`), allowing users to inspect every committed version's files and source code, compare differences with the current working state, or make any previous version the current working version (`[data-testid="make-current-version-btn"]` / `[data-testid="restore-version-btn-{verId}"]`).
- LaTeX Document Editor File Panel Expand & Hide (`LatexDocumentEditor.tsx`):
  1. Header Hide Button: Added a direct hide button (`[data-testid="hide-file-panel-btn"]`) in the file tree header next to folder/file controls to collapse the file panel with a single click.
  2. Collapsed Left Strip & Expand Button: When hidden, renders a sleek collapsed left vertical strip (`[data-testid="collapsed-file-panel-strip"]`) with an expand button (`[data-testid="expand-file-panel-btn"]`) and interactive file count label (`[data-testid="expand-file-panel-label-btn"]`) to instantly expand the file panel back.
  3. Header Toolbar Toggle: Added a persistent "Files" toggle button (`[data-testid="toggle-file-panel-btn"]`) on the main editor header toolbar to toggle file panel visibility across all view modes (split, editor, preview).
  4. Tabs Bar Toggle & Shortcut: Updated the editor tab bar toggle button (`[data-testid="tab-toggle-file-panel-btn"]`) with responsive chevrons and bound `Ctrl+B` / `Cmd+B` keyboard shortcut for seamless IDE-style file panel expansion and hiding.
- LaTeX Document Editor File Relocation & Folder File Management (`LatexDocumentEditor.tsx`, `latexRoutes.ts`):
  1. Backend File & Asset Relocation API (`POST /api/v1/documents/:id/latex/move`):
     - Added endpoint handling both text documents (`doc`) and binary assets (`file`).
     - Updates `folder_id` and recalculates relative compilation and disk `path` (e.g. `sections/ch1.tex` vs root `ch1.tex`) based on target folder.
     - Cascading relative path updates: enhanced `POST /api/v1/documents/:id/latex/rename` so renaming a folder recursively recalculates paths across all nested documents and binary assets.
  2. Move Button & Modal (`[data-testid="move-doc-btn-{id}"]`, `[data-testid="move-file-btn-{id}"]`, `[data-testid="latex-move-modal"]`):
     - Placed a dedicated Move button (`FolderInputIcon`) on each document and binary asset row in the project files panel.
     - Clicking opens a destination selection modal (`[data-testid="move-destination-select"]`) listing Root Directory and all available folders with item counts, updating file placement with confirmation (`[data-testid="confirm-move-btn"]`).
  3. HTML5 Drag-and-Drop:
     - Enabled HTML5 drag-and-drop (`draggable`, `onDragStart`, `onDragOver`, `onDragLeave`, `onDrop`) across all documents and binary assets.
     - Files can be dragged directly onto folder rows or onto the root files drop zone with clear visual ring/highlight indicators (`dragOverFolderId`).
  4. Direct File Creation & Upload Under Folders:
     - Added direct `+` Add File button (`[data-testid="add-file-to-folder-btn-{id}"]`) on folder rows pre-selecting the target folder in the creation modal.
     - Added direct Upload Asset button (`[data-testid="upload-to-folder-btn-{id}"]`) on folder rows for instant binary asset upload directly scoped to that folder.
     - Added Folder target dropdown (`[data-testid="new-file-folder-select"]`) in the New File modal allowing destination folder selection upon creation.
  5. Hierarchical Tree Rendering:
     - Replaced flat lists with a structured hierarchy displaying folders with item badges, expand/collapse toggles, indented child documents and assets, and a distinct Root Files section with full move and drop support.
- LaTeX SyncTeX Bidirectional Mapping (Overleaf-Style Left <-> Right Navigation) ([ADR-0014](../decisions/0014-latex-synctex-bidirectional-mapping.md)):
  1. TeX Live SyncTeX Generation & Persistence:
     - Enabled `-synctex=1` in `compileLatexProject` (`latexCompiler.ts`) across `pdflatex`, `xelatex`, and `lualatex`.
     - Saved compressed synchronization files (`output.synctex.gz`) to MySQL table `latex_compilations.synctex_data` (`LONGBLOB`) and maintained a local fast workspace cache in `/tmp/latex_synctex_cache/${projectId}`.
  2. Backend SyncTeX CLI Services & Endpoints (`latexCompiler.ts`, `latexRoutes.ts`):
     - `POST /api/v1/documents/:id/latex/sync/source-to-pdf`: Executes `synctex view` to resolve the current LaTeX source line/column into PDF `{ page, x, y, h, v, width, height }`.
     - `POST /api/v1/documents/:id/latex/sync/pdf-to-source`: Executes `synctex edit` to map PDF click coordinates back to source code `{ file, doc_id, line, column }`.
  3. Interactive PDF.js Viewer & Overleaf UI Controls (`LatexPdfViewer.tsx`, `LatexDocumentEditor.tsx`):
     - Integrated `pdfjs-dist` to render PDF pages onto high-DPI canvases with interactive click overlay layers.
     - Added target pin marker when clicking anywhere on the PDF and converted mouse coordinates to 72 DPI PDF points.
     - Built Overleaf-style central SyncTeX Divider Bar with **Right Arrow** (`[data-testid="synctex-source-to-pdf-btn"]`) and **Left Arrow** (`[data-testid="synctex-pdf-to-source-btn"]`).
     - Added animated amber pulse highlight box over mapped PDF bounding boxes, line number highlighting in editor, cursor repositioning and smooth scrolling, keyboard shortcuts (`Ctrl+Alt+Right` and `Ctrl+Alt+Left`), and PDF double-click reverse sync.
     - Fully verified across both single-file documents and multi-file projects with included sub-documents.

---

## Cross-Machine Resume Instructions
1. Start the application in development mode: `./scripts/start.sh` (or for production: `./scripts/start.sh --prod`).
2. First-time production Host Nginx SSL setup and deployment: `./scripts/start.sh --prod --init`.
3. Stop containers: `./scripts/stop.sh` (or `./scripts/stop.sh --volumes` for full wipe).
4. Run doc validation: `python3 agent_tool/validate_docs.py`.




