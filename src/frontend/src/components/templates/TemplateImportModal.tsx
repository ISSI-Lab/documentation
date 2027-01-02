import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Save,
  Upload,
  X,
} from 'lucide-react';
import {
  Organization,
  Template,
  TemplateImportParseResult,
  TemplateVisibility,
} from '../../types';
import { api } from '../../api/client';

interface TemplateImportModalProps {
  isOpen: boolean;
  organizations: Organization[];
  activeOrganizationId?: string | null;
  onClose: () => void;
  onImported: (template: Template) => void;
  onOpenGuide?: () => void;
}

const SAMPLE_TEMPLATE_MD = `---
schema_version: 1
title: Incident Postmortem
description: Structured incident timeline and root-cause report.
category: Operations
icon: shield-alert
tags: [incident, postmortem]
---

## 1. Incident Policy <!-- @id: policy | type: pure_markdown -->
All Sev-1 incidents must be documented within 48 hours.

## 2. Severity <!-- @id: severity | type: select | required: true | options: [Sev-1, Sev-2, Sev-3] | default: Sev-1 -->
<!-- @desc: Highest impact level observed. -->

## 3. Executive Summary <!-- @id: summary | type: markdown | required: true -->
<!-- @desc: Summarize impact, duration, and resolution. -->

## 4. Investigation Iterations <!-- @id: investigation_iterations | type: iteration_container -->
<!-- @desc: Record each debugging hypothesis as one complete cycle. -->
<!-- @child type: key_value | key: Reason | description: Root cause hypothesis -->
<!-- @child type: key_value | key: Todo | description: Action taken -->
<!-- @child type: key_value | key: Response | description: Observed outcome -->
`;

export const TemplateImportModal: React.FC<TemplateImportModalProps> = ({
  isOpen,
  organizations,
  activeOrganizationId,
  onClose,
  onImported,
  onOpenGuide,
}) => {
  const [content, setContent] = useState(SAMPLE_TEMPLATE_MD);
  const [filename, setFilename] = useState('incident-postmortem.template.md');
  const [parseResult, setParseResult] = useState<TemplateImportParseResult | null>(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scope, setScope] = useState<'personal' | 'organization' | 'public'>(
    activeOrganizationId && activeOrganizationId !== 'all' ? 'organization' : 'personal'
  );
  const [selectedOrgId, setSelectedOrgId] = useState<string>(
    activeOrganizationId && activeOrganizationId !== 'all'
      ? activeOrganizationId
      : organizations[0]?.id || ''
  );
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const runParse = async (opts: { file?: File; content?: string; filename?: string }) => {
    try {
      setParsing(true);
      setError(null);
      const res = await api.parseTemplateImport(opts);
      setParseResult(res);
    } catch (err: any) {
      setError(err.message || 'Failed to validate template.');
      setParseResult(null);
    } finally {
      setParsing(false);
    }
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setFilename(file.name);
    const text = await file.text();
    setContent(text);
    await runParse({ file });
  };

  const handleSave = async () => {
    if (!parseResult?.valid || !parseResult.template) return;
    try {
      setSaving(true);
      setError(null);
      const visibility: TemplateVisibility = scope === 'public' ? 'public' : 'private';
      const created = await api.createTemplate({
        ...parseResult.template,
        visibility,
        organization_id: scope === 'organization' ? selectedOrgId || null : null,
      });
      onImported(created);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create template.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white border border-slate-300 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col rounded-lg overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <FileUp className="w-5 h-5 text-indigo-600" />
              Import Template (.template.md / .json)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Every heading in <code className="font-mono">.template.md</code> requires an explicit{' '}
              <code className="font-mono">type:</code> directive.
              {onOpenGuide && (
                <button
                  type="button"
                  onClick={onOpenGuide}
                  className="ml-2 text-indigo-700 hover:text-indigo-900 font-semibold underline"
                >
                  View Syntax Guide & Examples
                </button>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 rounded text-slate-700"
              >
                <Upload className="w-3.5 h-3.5 mr-1.5" />
                Choose File
              </button>
              <span className="text-xs font-mono text-slate-500">{filename}</span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".md,.markdown,.json"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
              />
            </div>

            <button
              type="button"
              onClick={() => runParse({ content, filename })}
              disabled={parsing || !content.trim()}
              className="inline-flex items-center px-3.5 py-1.5 text-xs font-semibold bg-indigo-600 text-white rounded hover:bg-indigo-700 disabled:opacity-50"
            >
              {parsing ? 'Validating...' : 'Validate Syntax'}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Source editor */}
            <div className="flex flex-col">
              <label className="text-xs font-semibold text-slate-700 mb-1">
                Template Source ({filename})
              </label>
              <textarea
                value={content}
                onChange={(e) => {
                  setContent(e.target.value);
                  setParseResult(null);
                }}
                rows={16}
                spellCheck={false}
                className="w-full font-mono text-xs p-3 border border-slate-300 rounded bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            {/* Validation preview */}
            <div className="flex flex-col border border-slate-200 rounded bg-slate-50 p-3 min-h-[260px]">
              <div className="text-xs font-semibold text-slate-700 mb-2">Validation & Preview</div>
              {error && (
                <div className="p-2.5 mb-2 text-xs bg-red-50 border border-red-200 text-red-700 rounded flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {!parseResult && !error && (
                <p className="text-xs text-slate-500 italic">
                  Upload a file or click <strong>Validate Syntax</strong> to check explicit field types and preview sections.
                </p>
              )}

              {parseResult && !parseResult.valid && (
                <div className="space-y-2">
                  <div className="text-xs font-bold text-red-700 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4" />
                    {parseResult.errors.length} validation error(s) found
                  </div>
                  <div className="space-y-1.5 max-h-72 overflow-y-auto">
                    {parseResult.errors.map((err, idx) => (
                      <div key={idx} className="p-2 bg-red-50 border border-red-200 rounded text-xs text-red-800">
                        <span className="font-mono font-bold mr-1.5">Line {err.line}:</span>
                        {err.message}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {parseResult && parseResult.valid && parseResult.template && (
                <div className="space-y-2.5 overflow-y-auto max-h-80">
                  <div className="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Valid {parseResult.format} ({parseResult.template.document_elements.length} sections)
                  </div>
                  <div className="bg-white border border-slate-200 rounded p-2.5 text-xs">
                    <div className="font-bold text-slate-900">{parseResult.template.title}</div>
                    {parseResult.template.description && (
                      <div className="text-slate-600 mt-0.5">{parseResult.template.description}</div>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    {parseResult.template.document_elements.map((el, idx) => (
                      <div
                        key={el.id || idx}
                        className="flex items-center justify-between text-xs bg-white border border-slate-200 rounded px-2.5 py-1.5"
                        style={{ marginLeft: `${Math.max(0, (el.level || 1) - 1) * 12}px` }}
                      >
                        <span className="font-medium text-slate-800 truncate">{el.label}</span>
                        <span className="font-mono text-[11px] px-1.5 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded ml-2 shrink-0">
                          {el.field_type}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Destination scope */}
          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-200 text-xs">
            <span className="font-semibold text-slate-700">Save To:</span>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as 'personal' | 'organization' | 'public')}
              className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
            >
              <option value="personal">Personal Templates</option>
              <option value="organization">Organization Template</option>
              <option value="public">Public Template Pool</option>
            </select>
            {scope === 'organization' && organizations.length > 0 && (
              <select
                value={selectedOrgId}
                onChange={(e) => setSelectedOrgId(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!parseResult?.valid || saving}
            className="inline-flex items-center px-4 py-1.5 text-xs font-semibold text-white bg-indigo-600 rounded hover:bg-indigo-700 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5 mr-1.5" />
            {saving ? 'Importing...' : 'Save Template'}
          </button>
        </div>
      </div>
    </div>
  );
};
