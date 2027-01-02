import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  FileUp,
  AlertTriangle,
  Sparkles,
  Layers,
} from 'lucide-react';

interface TemplateSyntaxGuidePageProps {
  onBack: () => void;
  onOpenImportModal?: () => void;
}

interface CodeExampleProps {
  title: string;
  filename?: string;
  code: string;
}

const CodeExample: React.FC<CodeExampleProps> = ({ title, filename, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors in restricted environments
    }
  };

  return (
    <div className="border border-slate-300 rounded-lg overflow-hidden bg-slate-900 text-slate-100">
      <div className="flex items-center justify-between px-4 py-2 bg-slate-800 border-b border-slate-700 text-xs">
        <div className="flex items-center gap-2 font-semibold text-slate-200">
          <span>{title}</span>
          {filename && (
            <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-700 text-slate-300">
              {filename}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-700 hover:bg-slate-600 text-slate-200 transition-colors"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="p-4 text-xs font-mono leading-relaxed overflow-x-auto whitespace-pre">
        {code}
      </pre>
    </div>
  );
};

const TEMPLATE_EXAMPLE = `---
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

## 3. Incident Commander <!-- @id: commander | type: short_text | required: true | placeholder: e.g., @alice -->
<!-- @desc: Primary owner coordinating resolution. -->

## 4. Executive Summary <!-- @id: summary | type: markdown | required: true -->
<!-- @desc: Summarize impact, duration, and resolution. -->
<!-- @view_markdown -->
*Tip: Include UTC timestamps and user-facing impact metrics.*
<!-- @end_view_markdown -->

### 4.1 Affected Systems <!-- @id: affected_systems | type: checklist -->
- [ ] API Gateway
- [ ] Primary Database

## 5. Remediation Snippet <!-- @id: fix_snippet | type: code -->
<!-- @desc: Paste the key command, SQL, or config patch. -->

## 6. Follow-up Note <!-- @id: followup_note | type: callout -->
<!-- @desc: Important reminder for the next on-call shift. -->

## 7. Investigation Iterations <!-- @id: investigation_iterations | type: iteration_container -->
<!-- @desc: Add one complete cycle per debugging hypothesis. -->
<!-- @child type: key_value | key: Reason | description: Root cause hypothesis | placeholder: Enter reason... -->
<!-- @child type: key_value | key: Todo | description: Action taken | placeholder: Enter action items... -->
<!-- @child type: key_value | key: Response | description: Observed outcome | placeholder: Enter response... -->
<!-- @child type: markdown_text | id: notes | label: Supporting Notes | placeholder: Paste logs or links... -->
<!-- @child type: markdown_readonly | id: evidence_rule | label: Evidence Rule -->
> Reference dashboard snapshots or trace IDs whenever available.
<!-- @end_child -->`;

const FILLED_DOC_EXAMPLE = `---
template_id: tpl-postmortem
title: 2027-01-02 API Gateway Outage
author: Alice Chen
status: draft
tags: [sev-1, api-gateway]
---

## 2. Severity <!-- @elem: severity -->
Sev-1

## 3. Incident Commander <!-- @elem: commander -->
@alice

## 4. Executive Summary <!-- @elem: summary -->
Gateway returned HTTP 502 for 14 minutes starting at 03:10 UTC.

### Overview
- Impact: ~18% of requests failed
- Resolution: Raised DB connection pool cap and rolled out hotfix

### 4.1 Affected Systems <!-- @elem: affected_systems -->
- [x] API Gateway
- [x] Primary Database

## 5. Remediation Snippet <!-- @elem: fix_snippet -->
\`\`\`sql
CREATE INDEX CONCURRENTLY idx_sessions_user_created
  ON sessions (user_id, created_at);
\`\`\`

## 7. Investigation Iterations <!-- @elem: investigation_iterations -->

### Iteration #1
- **Reason:** Connection pool exhausted on primary DB
- **Todo:** Raise pool cap and deploy hotfix
- **Response:** Error rate returned to 0% in 4 minutes

#### Supporting Notes
Dashboard snapshot captured at 03:24 UTC.

### Iteration #2
- **Reason:** Slow unindexed query held connections open
- **Todo:** Add composite index on sessions table
- **Response:** P99 dropped from 1.8s to 6ms`;

const MESSY_DOC_EXAMPLE = `---
title: Draft Outage Notes
---

## Summary
Short notes without exact numbering or @elem anchors.

## Investigation Iterations

### Iteration #1
- **Reason:** Cache miss storm
- **Todo:** Warm Redis keys
- **Owner:** Bob   <-- extra key: saved to Unmapped Imported Sections

## Customer Communications
Sent status page update at 03:15 UTC.  <-- extra section: preserved safely`;

const FIELD_TYPES = [
  { type: 'markdown', level: 'Any', notes: 'Multi-line editable Markdown body. Nested subheadings stay inside unless they match another template element.' },
  { type: 'pure_markdown', level: 'Any', notes: 'View-only text block. Uploaded edits never overwrite it (diffs go to Unmapped Imported Sections).' },
  { type: 'short_text', level: 'Any', notes: 'Single-line text input (owner, version, ticket ID).' },
  { type: 'select', level: 'Any', notes: 'Dropdown selection. Requires options: [A, B, C] and optional default: A.' },
  { type: 'callout', level: 'Any', notes: 'Alert/note block rendered with > [!NOTE].' },
  { type: 'code', level: 'Any', notes: 'Code snippet block. Outer triple-backtick fences are unwrapped automatically on import.' },
  { type: 'checklist', level: 'Any', notes: 'Task list using - [ ] and - [x]. Plain bullets are normalized to - [ ].' },
  { type: 'interactive_field', level: 'Any', notes: 'Description + editable value pair.' },
  { type: 'iteration_container', level: 'Any', notes: 'Repeatable group defined by <!-- @child ... --> directives (key_value, markdown_text, markdown_readonly).' },
  { type: 'iteration_group', level: 'Any', notes: 'Legacy alias for grouped repeatable key-value iterations.' },
  { type: 'interactive_list', level: 'Any', notes: 'Legacy iterative list.' },
  { type: 'repeatable_list', level: 'Any', notes: 'Legacy repeatable sub-items list.' },
];

export const TemplateSyntaxGuidePage: React.FC<TemplateSyntaxGuidePageProps> = ({
  onBack,
  onOpenImportModal,
}) => {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-300">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center text-xs font-semibold text-indigo-700 hover:text-indigo-900 mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" />
            Back to Templates
          </button>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <BookOpen className="w-7 h-7 text-indigo-600" />
            Template Syntax & Markdown Import Guide
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Write reusable templates in plain Markdown (<code className="font-mono">.template.md</code>) and auto-fill document forms by uploading <code className="font-mono">.md</code> files.
          </p>
        </div>

        {onOpenImportModal && (
          <button
            type="button"
            onClick={onOpenImportModal}
            className="inline-flex items-center px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded shadow-sm"
          >
            <FileUp className="w-4 h-4 mr-1.5" />
            Import Template Now
          </button>
        )}
      </div>

      {/* Quick Workflow Overview */}
      <section className="grid grid-cols-1 md:grid-cols-4 gap-3">
        {[
          { step: '1', title: 'Write or Export Template', desc: 'Author a .template.md file (or export any existing template as .template.md / .json).' },
          { step: '2', title: 'Import & Validate', desc: 'Upload it in Import Template. Missing or invalid type: directives show line-numbered errors.' },
          { step: '3', title: 'Download Blank Form', desc: 'Click Download Blank Form (.md) on any template card to get a pre-stamped skeleton.' },
          { step: '4', title: 'Fill & Import .md', desc: 'Fill locally (or with AI), then click Import .md in the editor to populate sections & iterations.' },
        ].map((item) => (
          <div key={item.step} className="bg-white border border-slate-200 rounded-lg p-4 shadow-sm">
            <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center mb-2">
              {item.step}
            </div>
            <div className="text-sm font-bold text-slate-900">{item.title}</div>
            <p className="text-xs text-slate-600 mt-1">{item.desc}</p>
          </div>
        ))}
      </section>

      {/* Section 1: Rules */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 shadow-sm space-y-4">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <Layers className="w-5 h-5 text-indigo-600" />
          1. How to Write a <code className="font-mono">.template.md</code> File
        </h2>

        <ul className="space-y-2 text-sm text-slate-700 list-disc pl-5">
          <li>
            <strong>YAML Frontmatter (metadata):</strong> Optional block at the top between <code className="font-mono">---</code> lines supporting <code className="font-mono">schema_version</code>, <code className="font-mono">title</code>, <code className="font-mono">description</code>, <code className="font-mono">category</code>, <code className="font-mono">icon</code>, and <code className="font-mono">tags</code>.
          </li>
          <li>
            <strong>Heading Level = Hierarchy Level:</strong> <code className="font-mono">##</code> = Level 1, <code className="font-mono">###</code> = Level 2, <code className="font-mono">####</code> = Level 3.
          </li>
          <li>
            <strong>Explicit <code className="font-mono">type:</code> is required:</strong> Every heading must end with a comment directive containing a valid <code className="font-mono">type:</code>, e.g. <code className="font-mono">&lt;!-- @id: summary | type: markdown --&gt;</code>. Headings missing <code className="font-mono">type:</code> fail dry-run validation before saving.
          </li>
          <li>
            <strong>Unique <code className="font-mono">@id</code>:</strong> Recommended on every heading (auto-slugified if omitted). Duplicate IDs are rejected.
          </li>
          <li>
            <strong>Optional Attributes:</strong> <code className="font-mono">required: true</code>, <code className="font-mono">options: [A, B, C]</code> (required for <code className="font-mono">select</code>), <code className="font-mono">default: ...</code>, <code className="font-mono">placeholder: ...</code>, <code className="font-mono">desc: ...</code>.
          </li>
          <li>
            <strong>Body Directives:</strong>
            <ul className="list-disc pl-5 mt-1 space-y-1 text-xs text-slate-600">
              <li><code className="font-mono">&lt;!-- @desc: Guidance for authors --&gt;</code> — Sets section help text.</li>
              <li><code className="font-mono">&lt;!-- @view_markdown --&gt; ... &lt;!-- @end_view_markdown --&gt;</code> — Adds a read-only reference block above the input field.</li>
              <li><code className="font-mono">&lt;!-- @child type: key_value | key: Reason | description: ... --&gt;</code> — Defines fields inside an <code className="font-mono">iteration_container</code>.</li>
              <li><code className="font-mono">&lt;!-- @child type: markdown_readonly --&gt; ... &lt;!-- @end_child --&gt;</code> — Defines a read-only note inside each iteration.</li>
            </ul>
          </li>
        </ul>

        <div className="p-3 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <span>
            <strong>Code fences are ignored:</strong> Any <code className="font-mono">#</code> heading or <code className="font-mono">&lt;!-- @... --&gt;</code> text inside triple-backtick code blocks is treated as normal code content, never as a template section.
          </span>
        </div>

        {/* Field type table */}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
              <tr>
                <th className="px-3 py-2">Field Type</th>
                <th className="px-3 py-2">Behavior</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {FIELD_TYPES.map((f) => (
                <tr key={f.type} className="bg-white">
                  <td className="px-3 py-2 font-mono font-semibold text-indigo-700 whitespace-nowrap">
                    {f.type}
                  </td>
                  <td className="px-3 py-2 text-slate-700">{f.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2: Complete Template Example */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-slate-900">2. Full Template Example (<code className="font-mono">.template.md</code>)</h2>
        <CodeExample
          title="Incident Postmortem Template"
          filename="incident-postmortem.template.md"
          code={TEMPLATE_EXAMPLE}
        />
      </section>

      {/* Section 3: How to Use With Markdown Document Upload */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 shadow-sm space-y-4">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-blue-600" />
          3. Filling & Importing a Document (<code className="font-mono">.md</code>)
        </h2>
        <p className="text-sm text-slate-700">
          When you click <strong>Import .md</strong> inside the Document Editor, DocForge runs a 4-tier matcher before making any changes:
        </p>
        <ol className="list-decimal pl-5 space-y-1.5 text-sm text-slate-700">
          <li><strong>Exact Anchor Match (100%):</strong> Matches <code className="font-mono">&lt;!-- @elem: id --&gt;</code> directly to the template element (used by Download Blank Form).</li>
          <li><strong>Normalized Heading Match (95%):</strong> Ignores section numbering (<code className="font-mono">1.</code>, <code className="font-mono">2.1</code>), punctuation, and case.</li>
          <li><strong>Fuzzy Match (60–90%):</strong> Shown as <em>Suggested</em> in the Reconciliation Modal so you can accept or reject it.</li>
          <li><strong>Missing & Extra Classification:</strong>
            <ul className="list-disc pl-5 mt-1 space-y-1 text-xs text-slate-600">
              <li>Missing required/optional template fields are clearly flagged.</li>
              <li>Extra headings, extra keys inside an iteration, or edits to a <code className="font-mono">pure_markdown</code> section are preserved as <strong>Unmapped Imported Sections</strong> by default.</li>
              <li><strong>Non-blocking:</strong> You can still <strong>Save Draft</strong> and <strong>Submit</strong> even when unmapped sections remain. Inside the editor, a collapsible drawer lets you inspect, move them into any template section, or remove them.</li>
            </ul>
          </li>
        </ol>
      </section>

      {/* Section 4: Filled Document Examples */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-slate-900">4. Document Import Examples</h2>
        <CodeExample
          title="Example A: Clean Filled Document (Exact Anchors + Iterations)"
          filename="api-gateway-outage.md"
          code={FILLED_DOC_EXAMPLE}
        />
        <CodeExample
          title="Example B: Messy Document (Missing Fields, Extra Section, Extra Iteration Key)"
          filename="rough-notes.md"
          code={MESSY_DOC_EXAMPLE}
        />
      </section>
    </div>
  );
};
