import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Info,
  Upload,
  X,
} from 'lucide-react';
import {
  DocumentImportPreviewResult,
  Template,
  UnmappedImportedSection,
} from '../../types';
import { api } from '../../api/client';

interface DocumentMarkdownImportModalProps {
  isOpen: boolean;
  template: Template;
  currentElementsData?: Record<string, any>;
  onClose: () => void;
  onApply: (result: {
    elementsData: Record<string, any>;
    unmappedSections: UnmappedImportedSection[];
    mode: 'fill_empty' | 'overwrite';
    frontmatterTitle?: string;
    frontmatterAuthor?: string;
    frontmatterTags?: string[];
  }) => void;
}

type ExtraAction = 'keep_unmapped' | 'discard' | string; // string starting with 'map:'

export const DocumentMarkdownImportModal: React.FC<DocumentMarkdownImportModalProps> = ({
  isOpen,
  template,
  onClose,
  onApply,
}) => {
  const [content, setContent] = useState('');
  const [filename, setFilename] = useState('');
  const [preview, setPreview] = useState<DocumentImportPreviewResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<'fill_empty' | 'overwrite'>('overwrite');
  const [filterTab, setFilterTab] = useState<'all' | 'attention' | 'extra'>('all');
  const [extraActions, setExtraActions] = useState<Record<string, ExtraAction>>({});
  const [suggestedDecisions, setSuggestedDecisions] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const runPreview = async (opts: { file?: File; content?: string }) => {
    try {
      setLoading(true);
      setError(null);
      const res = await api.previewDocumentMarkdownImport({
        ...opts,
        template_id: template.id,
      });
      setPreview(res);

      // Default all extra sections to keep as Unmapped Imported Sections (non-blocking)
      const defaultExtra: Record<string, ExtraAction> = {};
      for (const ex of res.extra) {
        defaultExtra[ex.id] = 'keep_unmapped';
      }
      setExtraActions(defaultExtra);

      // Default suggested fuzzy matches to accepted
      const defaultSuggested: Record<string, boolean> = {};
      for (const sg of res.suggested) {
        defaultSuggested[sg.element_id] = true;
      }
      setSuggestedDecisions(defaultSuggested);
    } catch (err: any) {
      setError(err.message || 'Failed to analyze Markdown file.');
      setPreview(null);
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setFilename(file.name);
    const text = await file.text();
    setContent(text);
    await runPreview({ file });
  };

  const handleApply = () => {
    if (!preview) return;
    const nextElements: Record<string, any> = { ...preview.elements_data };
    const nextUnmapped: UnmappedImportedSection[] = preview.unmapped_sections.filter(
      (u) => u.reason !== 'extra_section'
    );

    // Handle rejected fuzzy matches by moving them to unmapped
    for (const sg of preview.suggested) {
      if (suggestedDecisions[sg.element_id] === false) {
        delete nextElements[sg.element_id];
        nextUnmapped.push({
          id: `unmapped_rejected_${sg.element_id}_${sg.source_line}`,
          heading: sg.heading,
          level: sg.level,
          content: sg.raw_content,
          source_line: sg.source_line,
          reason: 'extra_section',
        });
      }
    }

    // Handle extra section actions
    for (const ex of preview.extra) {
      const action = extraActions[ex.id] || 'keep_unmapped';
      if (action === 'keep_unmapped') {
        nextUnmapped.push(ex);
      } else if (action.startsWith('map:')) {
        const targetId = action.slice(4);
        const existing = nextElements[targetId];
        if (typeof existing === 'string' && existing.trim()) {
          nextElements[targetId] = `${existing}\n\n### ${ex.heading}\n\n${ex.content}`;
        } else {
          nextElements[targetId] = ex.content;
        }
      }
      // 'discard' simply drops it
    }

    onApply({
      elementsData: nextElements,
      unmappedSections: nextUnmapped,
      mode,
      frontmatterTitle: preview.frontmatter.title,
      frontmatterAuthor: preview.frontmatter.author,
      frontmatterTags: preview.frontmatter.tags,
    });
    onClose();
  };

  const missingRequiredCount =
    preview?.missing.filter((m) => m.status === 'missing_required').length || 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="bg-white border border-slate-300 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col rounded-lg overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <FileUp className="w-5 h-5 text-blue-600" />
              Import Markdown into “{template.title}”
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Matched sections fill the form automatically. Extra sections are saved as{' '}
              <strong>Unmapped Imported Sections</strong> (non-blocking).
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
                Upload .md File
              </button>
              {filename && <span className="text-xs font-mono text-slate-500">{filename}</span>}
              <input
                ref={fileInputRef}
                type="file"
                accept=".md,.markdown,.txt"
                className="hidden"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
              />
            </div>

            <div className="flex items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 text-slate-700">
                <span>Mode:</span>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as 'fill_empty' | 'overwrite')}
                  className="px-2 py-1 border border-slate-300 rounded bg-white"
                >
                  <option value="overwrite">Overwrite matched sections</option>
                  <option value="fill_empty">Fill empty sections only</option>
                </select>
              </label>
              <button
                type="button"
                onClick={() => runPreview({ content })}
                disabled={loading || !content.trim()}
                className="px-3.5 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
              >
                {loading ? 'Analyzing...' : 'Analyze Markdown'}
              </button>
            </div>
          </div>

          {!preview && (
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={10}
              placeholder="Paste Markdown (with optional YAML frontmatter and <!-- @elem: id --> anchors) or upload a .md file..."
              className="w-full font-mono text-xs p-3 border border-slate-300 rounded bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          )}

          {error && (
            <div className="p-3 text-xs bg-red-50 border border-red-200 text-red-700 rounded flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {preview && (
            <div className="space-y-4">
              {/* Summary Bar */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                  {preview.matched.length} Matched
                </span>
                <span className="px-2.5 py-1 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                  {preview.suggested.length} Suggested
                </span>
                <span className="px-2.5 py-1 rounded bg-red-50 text-red-700 border border-red-200 font-semibold">
                  {missingRequiredCount} Missing Required
                </span>
                <span className="px-2.5 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                  {preview.missing.length - missingRequiredCount} Missing Optional
                </span>
                <span className="px-2.5 py-1 rounded bg-purple-50 text-purple-700 border border-purple-200 font-semibold">
                  {preview.extra.length} Extra
                </span>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="ml-auto text-xs text-slate-500 hover:text-slate-800 underline"
                >
                  Change File / Edit Source
                </button>
              </div>

              {/* Filter tabs */}
              <div className="flex items-center gap-1 border-b border-slate-200 text-xs">
                {(['all', 'attention', 'extra'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setFilterTab(t)}
                    className={`px-3 py-1.5 font-semibold border-b-2 transition-colors ${
                      filterTab === t
                        ? 'border-blue-600 text-blue-700'
                        : 'border-transparent text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {t === 'all' ? 'All Sections' : t === 'attention' ? 'Needs Attention' : 'Extra / Unmapped'}
                  </button>
                ))}
              </div>

              <div className="space-y-2.5 max-h-[42vh] overflow-y-auto pr-1">
                {/* Matched */}
                {filterTab === 'all' &&
                  preview.matched.map((m) => (
                    <div
                      key={m.element_id}
                      className="p-3 bg-emerald-50/50 border border-emerald-200 rounded text-xs flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{m.element_label}</span>
                          <span className="font-mono text-[11px] px-1.5 py-0.5 bg-white border border-slate-200 rounded text-slate-600">
                            {m.match_tier}
                          </span>
                        </div>
                        <div className="text-slate-600 mt-1 line-clamp-2 font-mono text-[11px]">
                          {Array.isArray(m.parsed_value)
                            ? `${m.parsed_value.length} iteration cycle(s) parsed`
                            : String(m.parsed_value || '(empty)')}
                        </div>
                      </div>
                    </div>
                  ))}

                {/* Suggested */}
                {(filterTab === 'all' || filterTab === 'attention') &&
                  preview.suggested.map((s) => (
                    <div
                      key={s.element_id}
                      className="p-3 bg-blue-50/60 border border-blue-200 rounded text-xs flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          <Info className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                          “{s.heading}” → {s.element_label} ({Math.round(s.confidence * 100)}%)
                        </div>
                        <div className="text-slate-600 mt-1 line-clamp-2 font-mono text-[11px]">
                          {Array.isArray(s.parsed_value)
                            ? `${s.parsed_value.length} iteration cycle(s)`
                            : String(s.parsed_value || '(empty)')}
                        </div>
                      </div>
                      <label className="inline-flex items-center gap-1.5 shrink-0 font-semibold text-blue-800">
                        <input
                          type="checkbox"
                          checked={suggestedDecisions[s.element_id] !== false}
                          onChange={(e) =>
                            setSuggestedDecisions((prev) => ({
                              ...prev,
                              [s.element_id]: e.target.checked,
                            }))
                          }
                        />
                        Accept
                      </label>
                    </div>
                  ))}

                {/* Missing */}
                {(filterTab === 'all' || filterTab === 'attention') &&
                  preview.missing.map((m) => (
                    <div
                      key={m.element_id}
                      className={`p-3 rounded text-xs border flex items-center justify-between ${
                        m.status === 'missing_required'
                          ? 'bg-red-50/60 border-red-200 text-red-900'
                          : 'bg-amber-50/60 border-amber-200 text-amber-900'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{m.element_label}</span>
                        <span className="text-[11px] font-normal">
                          ({m.status === 'missing_required' ? 'Missing required' : 'Missing optional — keeps default'})
                        </span>
                      </div>
                    </div>
                  ))}

                {/* Extra */}
                {(filterTab === 'all' || filterTab === 'extra') &&
                  preview.extra.map((ex) => (
                    <div
                      key={ex.id}
                      className="p-3 bg-purple-50/50 border border-purple-200 rounded text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-purple-900">
                          Extra section: “{ex.heading}”
                        </div>
                        <select
                          value={extraActions[ex.id] || 'keep_unmapped'}
                          onChange={(e) =>
                            setExtraActions((prev) => ({ ...prev, [ex.id]: e.target.value }))
                          }
                          className="px-2 py-1 border border-purple-300 rounded bg-white text-xs text-slate-800"
                        >
                          <option value="keep_unmapped">Keep as Unmapped Imported Section</option>
                          {template.document_elements.map((el) => (
                            <option key={el.id} value={`map:${el.id}`}>
                              Map / Append to “{el.label}”
                            </option>
                          ))}
                          <option value="discard">Discard</option>
                        </select>
                      </div>
                      <div className="text-slate-600 font-mono text-[11px] line-clamp-2 whitespace-pre-wrap">
                        {ex.content || '(empty)'}
                      </div>
                    </div>
                  ))}

                {/* Warnings */}
                {preview.warnings.length > 0 && filterTab !== 'extra' && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded text-xs space-y-1">
                    <div className="font-bold text-amber-800">Field Warnings</div>
                    {preview.warnings.map((w, idx) => (
                      <div key={idx} className="text-amber-700">
                        • {w}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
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
            onClick={handleApply}
            disabled={!preview}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded hover:bg-blue-700 disabled:opacity-50"
          >
            Apply to Form
          </button>
        </div>
      </div>
    </div>
  );
};
