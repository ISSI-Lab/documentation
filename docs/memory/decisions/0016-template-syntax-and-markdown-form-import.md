# ADR-0016: Template Upload Syntax and Markdown-to-Form Document Import

- **Status**: Proposed
- **Date**: 2027-01-02
- **Deciders**: Project Team & AI Assistant

---

## 1. Context & Problem Statement

DocForge supports structured template-driven Markdown authoring (`DocumentElementConfig[]`, including `pure_markdown`, `interactive_field`, `iteration_container`, `iteration_group`, `interactive_list`, `repeatable_list`, `markdown`, `short_text`, `select`, `callout`, `code`, and `checklist`). Today, creating templates requires using the visual builder (`TemplateBuilder.tsx`), and filling a document requires keying in each section and repeatable iteration manually inside `DocumentEditor.tsx`.

Users need two streamlined workflows:
1. Upload a **template** defined in a readable text syntax rather than building every element manually in the UI.
2. Upload a **Markdown + metadata** document that automatically populates a preset document template's form fields—including repeatable iteration cycles—while detecting missing or extra sections that do not conform to the template.

---

## 2. Decisions

1. **Template Upload Format (`.template.md` / `.md` + optional `.json`)**:
   - Primary format uses **YAML frontmatter + Markdown headings + HTML comment directives (`<!-- @... -->`)**.
   - Optional `.json` import/export is supported as a lossless machine backup matching `TemplateCreatePayload`.
   - **Explicit `type:` is required** on every heading directive in `.template.md` (e.g., `<!-- @id: summary | type: markdown -->`). Headings missing `type:` or specifying an unknown `DocumentElementType` fail dry-run validation (`POST /api/v1/templates/parse-import`) with line-numbered errors before saving.
2. **Document Upload Format ("Markdown + Something")**:
   - Progressive fidelity through a single parser:
     - **Tier 1**: Plain `.md` (best-effort heading + fuzzy matching).
     - **Tier 2 (Recommended)**: `.md` + YAML frontmatter (`template_id`, `title`, `author`, `status`, `tags`) + optional `<!-- @elem: <element_id> -->` anchors.
     - **Tier 3 (Future)**: `.zip` bundle containing `document.md` plus referenced media/attachments.
   - Provide **Download Blank Form (`.md`)** per template so users can fill a pre-stamped skeleton locally (or via an AI assistant) and upload it back deterministically.
3. **4-Tier Section Matching & Tree-Aware Parsing**:
   - Match order: (1) exact `<!-- @elem: id -->` anchor, (2) normalized heading match (ignoring numbering/punctuation/case), (3) fuzzy token similarity (flagged as `suggested` for user confirmation), (4) unmatched classification (`missing_required`, `missing_optional`, or `extra`).
   - Parser ignores `#` headings and comment directives inside fenced code blocks.
   - Deeper subheadings inside a matched `markdown` field remain part of that field's body unless they match another template element at that level.
   - Repeatable containers (`iteration_container` / `iteration_group`) parse `### Iteration #N` blocks with `- **Key:** Value` items and `#### Label` markdown sub-blocks, surfacing missing or extra keys per iteration.
4. **Unmapped Imported Sections (Non-Blocking Preservation)**:
   - Store unmatched/extra content in a dedicated nullable `unmapped_sections` JSON column on `documents`—separate from `elements_data` so `compileDocumentMarkdown()` remains unaffected.
   - Each entry records `{ id, heading, level, content, source_line, reason }` where `reason` is `'extra_section' | 'extra_iteration_key' | 'readonly_diff'`.
   - Extra sections default to **Keep as Unmapped Imported Section** in the reconciliation preview modal (users may also manually map, append to a markdown field, or discard them).
   - `DocumentEditor.tsx` renders a collapsible **Unmapped Imported Sections** drawer when `unmapped_sections` is non-empty. **Unmapped sections do not block saving drafts or submitting deliverables.**

---

## 3. Architecture & Data Flow

```mermaid
flowchart LR
    A["Upload .md / .template.md"] --> B["Dry-Run Parse & Validate"]
    B --> C["Match Against Template Schema"]
    C --> D["Matched / Suggested / Missing / Extra / Field Warnings"]
    D --> E["Reconciliation Preview Modal"]
    E --> F["Save elements_data + unmapped_sections (Non-Blocking)"]
```

### Template Syntax Example (`.template.md`)

```markdown
---
schema_version: 1
title: Incident Postmortem
description: Structured incident timeline and root-cause report.
category: Operations
icon: shield-alert
tags: [incident, postmortem, sre]
---

## 1. Incident Policy <!-- @id: policy | type: pure_markdown -->
All Sev-1 incidents must be documented within 48 hours.

## 2. Severity <!-- @id: severity | type: select | required: true | options: [Sev-1, Sev-2, Sev-3] | default: Sev-1 -->
<!-- @desc: Choose the highest impact level observed. -->

## 3. Executive Summary <!-- @id: summary | type: markdown | required: true -->
<!-- @desc: Summarize impact, duration, and resolution. -->

## 4. Investigation Iterations <!-- @id: investigation_iterations | type: iteration_container -->
<!-- @desc: Add one complete cycle per debugging hypothesis. -->
<!-- @child type: key_value | key: Reason | description: Root cause hypothesis -->
<!-- @child type: key_value | key: Todo | description: Action taken -->
<!-- @child type: key_value | key: Response | description: Observed outcome -->
```

---

## 4. Planned Footprint

- **Database**: Add nullable `unmapped_sections JSON NULL` column to `documents` via `ensureColumnExists` in `src/backend/src/db.ts`.
- **Shared Logic**:
  - `templateSyntax.ts`: `parseTemplateMarkdown`, `serializeTemplateToMarkdown`, `generateBlankDocumentForm` (reusing `sanitizeDocumentElements`).
  - `documentImportMatcher.ts`: `parseDocumentMarkdown`, `matchDocumentToTemplate`.
- **Backend API**:
  - `POST /api/v1/templates/parse-import` — dry-run validation enforcing explicit `type:` on every heading.
  - `GET /api/v1/templates/:id/export?format=md|json|blank_form`
  - `POST /api/v1/documents/import-preview` — returns `{ matched, suggested, missing, extra, warnings, elements_data, unmapped_sections }`.
- **Frontend UI**:
  - `src/frontend/src/components/templates/TemplateImportModal.tsx`
  - `src/frontend/src/components/documents/DocumentMarkdownImportModal.tsx`
  - Collapsible **Unmapped Imported Sections** drawer in `src/frontend/src/components/documents/DocumentEditor.tsx`.
  - Optional "Fit into a Template Form" mode for `.md` uploads in `src/frontend/src/components/documents/UploadDocumentModal.tsx`.

---

## 5. Consequences

### Positive
- Templates remain readable, diffable, and valid GitHub-Flavored Markdown.
- Requiring explicit `type:` eliminates silent misconfiguration during template import.
- Pre-stamped blank forms make offline and AI-assisted document filling deterministic.
- Preserving unmapped sections separately guarantees zero data loss without blocking workflows or polluting `elements_data`.

### Trade-offs & Risks
- Adds a lightweight YAML parser dependency (e.g., `js-yaml`) to `src/backend/package.json`.
- Users uploading unannotated plain `.md` documents may need to review fuzzy/suggested matches in the reconciliation modal before applying.
