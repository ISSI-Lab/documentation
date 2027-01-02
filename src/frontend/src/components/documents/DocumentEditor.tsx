import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  Save,
  Eye,
  Columns,
  FileEdit,
  CheckCircle2,
  Circle,
  HelpCircle,
  Download,
  Layers,
  Sparkles,
  AlertCircle,
  Plus,
  Trash2,
  ListPlus,
  Users,
  User,
  Send,
  Lock,
  FileText,
  FileUp,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { marked } from 'marked';
import {
  ContainerChildElement,
  ContainerChildType,
  Document,
  DocumentElementConfig,
  DocumentStatus,
  DocumentType,
  IterationFieldConfig,
  IterationGroupItem,
  RepeatableSubItem,
  Template,
  UnmappedImportedSection,
  User as UserModel,
} from '../../types';
import { api } from '../../api/client';
import { MarkdownToolbar } from './MarkdownToolbar';
import { DocumentMarkdownImportModal } from './DocumentMarkdownImportModal';
import {
  DEFAULT_CONTAINER_CHILDREN,
  isIterativeElement,
  getContainerChildren,
  getElementIterationFields,
  createEmptyContainerIteration,
  createEmptyIteration,
  getNormalizedContainerIterations,
  getNormalizedIterations,
} from '../../utils/iterationUtils';

interface DocumentEditorProps {
  document: Document;
  template: Template | null;
  currentUser?: UserModel | null;
  onSave: (docId: string, patch: Partial<Document>) => Promise<void>;
  onBack: () => void;
  onSwitchToView: () => void;
  onOpenSubmissions?: () => void;
  onExportMarkdown: (docId: string) => void;
}

export const DocumentEditor: React.FC<DocumentEditorProps> = ({
  document,
  template,
  currentUser = null,
  onSave,
  onBack,
  onSwitchToView,
  onOpenSubmissions,
  onExportMarkdown,
}) => {
  const isMasterDeliverable = !document.copied_from_id;
  const isCreator = Boolean(
    !document.created_by || (currentUser && currentUser.id === document.created_by)
  );
  const isSubmittableMasterNonCreator = Boolean(
    document.is_submittable &&
    isMasterDeliverable &&
    !isCreator
  );
  const isPersonalMasterNonCreator = Boolean(
    document.document_type === 'personal' &&
    isSubmittableMasterNonCreator
  );
  const isTeamMasterNonCreator = Boolean(
    document.document_type === 'project_shared' &&
    isSubmittableMasterNonCreator
  );
  const isIndividualProject = document.project_association_type === 'individual';

  const [title, setTitle] = useState(document.title);
  const [status, setStatus] = useState<DocumentStatus>(document.status);
  const [author, setAuthor] = useState(document.author);
  const [tagsInput, setTagsInput] = useState((document.tags || []).join(', '));
  const [documentType, setDocumentType] = useState<DocumentType>(
    isIndividualProject ? 'personal' : (document.document_type || 'project_shared')
  );
  const [isSubmittable, setIsSubmittable] = useState<boolean>(document.is_submittable || false);
  const [elementsData, setElementsData] = useState<Record<string, any>>(document.elements_data || {});
  const [unmappedSections, setUnmappedSections] = useState<UnmappedImportedSection[]>(
    Array.isArray(document.unmapped_sections) ? document.unmapped_sections : []
  );
  const [showImportModal, setShowImportModal] = useState(false);
  const [unmappedExpanded, setUnmappedExpanded] = useState(true);

  useEffect(() => {
    if (isIndividualProject && documentType !== 'personal') {
      setDocumentType('personal');
    }
  }, [isIndividualProject, documentType]);

  const [viewMode, setViewMode] = useState<'edit' | 'split'>('edit');
  const [previewTabPerElement, setPreviewTabPerElement] = useState<Record<string, 'write' | 'preview'>>({});
  const [saving, setSaving] = useState(false);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  // Active section tracking
  const [activeSectionId, setActiveSectionId] = useState<string>('');
  const elementRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const textareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  // Whether current user is a writer eligible to directly submit this deliverable
  const canSubmit = Boolean(
    (document.is_submittable || isSubmittable) &&
    !isPersonalMasterNonCreator &&
    !isTeamMasterNonCreator &&
    !(isMasterDeliverable && isCreator && !isIndividualProject)
  );

  // Ensure default values are populated if missing and normalize iterative elements
  useEffect(() => {
    if (template?.document_elements) {
      const merged = { ...document.elements_data };
      for (const elem of template.document_elements) {
        if (isIterativeElement(elem)) {
          const children = getContainerChildren(elem);
          if (merged[elem.id] === undefined || merged[elem.id] === null || merged[elem.id] === '') {
            merged[elem.id] = getNormalizedContainerIterations(elem.default_value, children);
          } else {
            merged[elem.id] = getNormalizedContainerIterations(merged[elem.id], children);
          }
        } else if (merged[elem.id] === undefined) {
          merged[elem.id] = elem.default_value !== undefined ? elem.default_value : '';
        }
      }
      setElementsData(merged);
    }
  }, [template, document]);

  // Handle Ctrl+S / Cmd+S save
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const handleSave = async () => {
    if (isPersonalMasterNonCreator) {
      setSaveError('Personal documents can only be edited by their creator. Please copy a new document instance to make your edits.');
      return;
    }
    if (isTeamMasterNonCreator) {
      setSaveError('Master deliverables can only be edited by their creator. Please work on your team copy.');
      return;
    }
    try {
      setSaving(true);
      setSaveError(null);
      setSubmitSuccess(null);
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);

      await onSave(document.id, {
        title: title.trim(),
        status,
        author: author.trim(),
        tags,
        document_type: isCreator ? documentType : document.document_type,
        is_submittable: isCreator ? isSubmittable : document.is_submittable,
        elements_data: elementsData,
        unmapped_sections: unmappedSections,
      });

      setLastSavedTime(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
    } catch (err: any) {
      setSaveError(err.message || 'Failed to save document.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    if (isPersonalMasterNonCreator) {
      setSaveError('Personal documents can only be edited by their creator. Please copy a new document instance to make your edits.');
      return;
    }
    if (isTeamMasterNonCreator) {
      setSaveError('Master deliverables can only be edited by their creator. Please work on your team copy.');
      return;
    }

    const confirmMsg = document.assigned_team_id
      ? 'Are you ready to submit this shared document on behalf of your team for creator review?'
      : 'Are you ready to submit this document for creator review?';

    if (!window.confirm(confirmMsg)) return;

    try {
      setSubmitting(true);
      setSaveError(null);
      setSubmitSuccess(null);

      const tags = tagsInput
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);

      // 1. Save document with in_review status
      await onSave(document.id, {
        title: title.trim(),
        status: 'in_review',
        author: author.trim(),
        tags,
        document_type: isCreator ? documentType : document.document_type,
        is_submittable: isCreator ? isSubmittable : document.is_submittable,
        elements_data: elementsData,
        unmapped_sections: unmappedSections,
      });

      setStatus('in_review');

      // 2. Fetch or initialize the submission record and submit atomically
      const targetDocId = document.copied_from_id || document.id;
      const mySubm = await api.getMySubmission(targetDocId);
      await api.submitDocument(targetDocId, mySubm.id, {
        elements_data: elementsData,
      });

      setLastSavedTime(
        new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );

      setSubmitSuccess('Document successfully submitted for review!');

      setTimeout(() => {
        onSwitchToView();
      }, 600);
    } catch (err: any) {
      setSaveError(err.message || 'Failed to submit document.');
    } finally {
      setSubmitting(false);
    }
  };

  const updateElementValue = (elemId: string, value: any) => {
    setElementsData((prev) => ({
      ...prev,
      [elemId]: value,
    }));
  };

  // Iterative / Repeatable List Handlers (iterative array of editable elements: description - value)
  const handleAddRepeatableSubItem = (elemId: string) => {
    const currentList: RepeatableSubItem[] = Array.isArray(elementsData[elemId])
      ? [...elementsData[elemId]]
      : [];
    const nextIdx = currentList.length + 1;
    const newItem: RepeatableSubItem = {
      id: `sub_${Date.now()}_${nextIdx}`,
      description: `Item ${nextIdx} Description`,
      value: '',
      title: `Item ${nextIdx} Description`,
      content: '',
    };
    updateElementValue(elemId, [...currentList, newItem]);
  };

  const handleUpdateRepeatableSubItem = (
    elemId: string,
    subItemId: string,
    patch: Partial<RepeatableSubItem>
  ) => {
    const currentList: RepeatableSubItem[] = Array.isArray(elementsData[elemId])
      ? [...elementsData[elemId]]
      : [];
    const updated = currentList.map((item) => {
      if (item.id !== subItemId) return item;
      const merged = { ...item, ...patch };
      if (patch.description !== undefined) {
        merged.title = patch.description;
      } else if (patch.title !== undefined) {
        merged.description = patch.title;
      }
      if (patch.value !== undefined) {
        merged.content = patch.value;
      } else if (patch.content !== undefined) {
        merged.value = patch.content;
      }
      return merged;
    });
    updateElementValue(elemId, updated);
  };

  const handleRemoveRepeatableSubItem = (elemId: string, subItemId: string) => {
    const currentList: RepeatableSubItem[] = Array.isArray(elementsData[elemId])
      ? [...elementsData[elemId]]
      : [];
    const updated = currentList.filter((item) => item.id !== subItemId);
    updateElementValue(elemId, updated);
  };

  // Iterative Container Handlers (Iteration #1, #2... with all container child elements)
  const handleAddIteration = (elemId: string, childrenToUse?: ContainerChildElement[] | null) => {
    const listToUse = childrenToUse && childrenToUse.length > 0
      ? childrenToUse
      : DEFAULT_CONTAINER_CHILDREN;
    const currentList: any[] = Array.isArray(elementsData[elemId])
      ? getNormalizedContainerIterations(elementsData[elemId], listToUse)
      : [];
    const nextNum = currentList.length + 1;
    const newIteration = createEmptyContainerIteration(nextNum, listToUse);
    updateElementValue(elemId, [...currentList, newIteration]);
  };

  const handleUpdateIterationValue = (
    elemId: string,
    iterId: string,
    keyOrId: string,
    value: string
  ) => {
    const currentList: any[] = Array.isArray(elementsData[elemId])
      ? [...elementsData[elemId]]
      : [];
    const updated = currentList.map((item) => {
      if (item.id !== iterId) return item;
      const currentValues = { ...(item.values || {}) };
      currentValues[keyOrId] = value;
      let updatedFields = item.fields;
      if (Array.isArray(item.fields)) {
        const found = item.fields.some((f: any) => f.key === keyOrId);
        if (found) {
          updatedFields = item.fields.map((f: any) => (f.key === keyOrId ? { ...f, value } : f));
        } else {
          updatedFields = [...item.fields, { key: keyOrId, value }];
        }
      }
      return {
        ...item,
        values: currentValues,
        fields: updatedFields,
      };
    });
    updateElementValue(elemId, updated);
  };

  const handleRemoveIteration = (elemId: string, iterId: string) => {
    const currentList: any[] = Array.isArray(elementsData[elemId])
      ? [...elementsData[elemId]]
      : [];
    const filtered = currentList.filter((item) => item.id !== iterId);
    const renumbered = filtered.map((item, idx) => ({
      ...item,
      iteration_number: idx + 1,
      title: `Iteration #${idx + 1}`,
    }));
    updateElementValue(elemId, renumbered);
  };

  const handleInsertMarkdown = (elemId: string, prefix: string, suffix = '', defaultText = '') => {
    const textarea = textareaRefs.current[elemId];
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const currentVal = elementsData[elemId] || '';
    const selectedText = currentVal.substring(start, end) || defaultText;

    const replacement = `${prefix}${selectedText}${suffix}`;
    const newVal = currentVal.substring(0, start) + replacement + currentVal.substring(end);

    updateElementValue(elemId, newVal);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + prefix.length, start + prefix.length + selectedText.length);
    }, 0);
  };

  const scrollToSection = (elemId: string) => {
    setActiveSectionId(elemId);
    const target = elementRefs.current[elemId];
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const elementsList = template?.document_elements
    ? [...template.document_elements].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    : [];

  const getHeadingDepth = (level: number) => {
    const safe = Math.max(1, Math.min(level || 1, 5));
    return '#'.repeat(safe + 1);
  };

  // Compiled live markdown for Split View
  const getCompiledMarkdownLive = () => {
    const lines: string[] = [];
    lines.push(`# ${title || 'Untitled Document'}`);
    lines.push('');
    lines.push(
      `**Template:** ${template?.title || 'Document'} | **Status:** \`${status.toUpperCase()}\` | **Author:** ${author || 'Anonymous'}`
    );
    lines.push('');
    lines.push('---');
    lines.push('');

    for (const elem of elementsList) {
      const headingPrefix = getHeadingDepth(elem.level || 1);
      lines.push(`${headingPrefix} ${elem.label}`);
      lines.push('');

      // Pure markdown text element part. Only for viewing.
      if (elem.view_markdown && typeof elem.view_markdown === 'string' && elem.view_markdown.trim()) {
        lines.push(elem.view_markdown.trim());
        lines.push('');
      }

      const val = elementsData[elem.id];

      if (elem.field_type === 'pure_markdown') {
        const text = (val !== undefined && val !== null && String(val).trim())
          ? String(val).trim()
          : (elem.view_markdown && elem.view_markdown.trim()) || (elem.default_value && String(elem.default_value).trim()) || '_No content provided._';
        lines.push(text);
        lines.push('');
      } else if (elem.field_type === 'interactive_field') {
        if (typeof val === 'object' && val !== null && !Array.isArray(val)) {
          const desc = val.description || elem.description || '';
          const editVal = val.value !== undefined ? String(val.value).trim() : '';
          if (desc) {
            lines.push(`**${desc}:** ${editVal || '_No content provided._'}`);
          } else {
            lines.push(editVal || '_No content provided._');
          }
        } else {
          const text = String(val || '').trim();
          if (elem.description) {
            lines.push(`> ${elem.description}`);
            lines.push('');
          }
          lines.push(text ? text : '_No content provided._');
        }
        lines.push('');
      } else if (isIterativeElement(elem)) {
        const subHeadingPrefix = getHeadingDepth((elem.level || 1) + 1);
        const childHeadingPrefix = getHeadingDepth((elem.level || 1) + 2);
        const containerChildren = getContainerChildren(elem);
        const iterations = Array.isArray(val) ? val : [];

        if (iterations.length > 0) {
          iterations.forEach((iterItem: any, iterIdx: number) => {
            const iterNum = iterItem.iteration_number || (iterIdx + 1);
            const iterTitle = iterItem.title || `Iteration #${iterNum}`;
            lines.push(`${subHeadingPrefix} ${iterTitle}`);
            lines.push('');

            for (const child of containerChildren) {
              if (child.type === 'markdown_readonly') {
                const content = child.content?.trim();
                if (content) {
                  lines.push(content);
                  lines.push('');
                }
              } else if (child.type === 'markdown_text') {
                const itemVal = iterItem.values?.[child.id] !== undefined
                  ? iterItem.values[child.id]
                  : (iterItem.values?.[child.label || ''] !== undefined
                    ? iterItem.values[child.label || '']
                    : (iterItem[child.id] ?? child.default_value ?? ''));
                const textVal = String(itemVal || '').trim();
                if (child.label) {
                  lines.push(`${childHeadingPrefix} ${child.label}`);
                  lines.push('');
                }
                lines.push(textVal || '_No content provided._');
                lines.push('');
              } else {
                // key_value item (fixed key edited by template editor, value filled by writer)
                const keyName = child.key || child.label || child.id || 'Item';
                const itemVal = iterItem.values?.[keyName] !== undefined
                  ? iterItem.values[keyName]
                  : (iterItem.values?.[child.id] !== undefined
                    ? iterItem.values[child.id]
                    : (iterItem.fields?.find((x: any) => x.key === keyName)?.value ?? iterItem[keyName] ?? child.default_value ?? ''));
                const textVal = String(itemVal || '').trim();
                if (textVal.includes('\n')) {
                  lines.push(`- **${keyName}:**`);
                  for (const subLine of textVal.split('\n')) {
                    lines.push(`  ${subLine}`);
                  }
                } else {
                  lines.push(`- **${keyName}:** ${textVal || '_No content provided._'}`);
                }
              }
            }
            lines.push('');
          });
        } else {
          lines.push('_No iterations recorded._');
          lines.push('');
        }
      } else if (elem.field_type === 'callout') {
        lines.push(`> [!NOTE]\n> ${val || '_No note provided._'}`);
        lines.push('');
      } else if (elem.field_type === 'code') {
        lines.push(`\`\`\`\n${val || ''}\n\`\`\``);
        lines.push('');
      } else if (elem.field_type === 'select') {
        lines.push(`**Selection:** \`${val || 'None'}\``);
        lines.push('');
      } else {
        lines.push(val ? String(val) : '_No content provided._');
        lines.push('');
      }
    }
    return lines.join('\n');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Sticky Top Header Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 shadow-xs px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* Left: Back & Title */}
          <div className="flex items-center space-x-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={onBack}
              title="Return to Documents"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Document Title..."
                  className="text-lg font-bold text-slate-900 bg-transparent hover:bg-slate-100 focus:bg-white px-2 py-0.5 rounded border border-transparent focus:border-slate-300 outline-none w-full max-w-xl transition-all"
                />
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-500 px-2 mt-0.5">
                <span className="flex items-center gap-1 font-medium text-slate-600">
                  <Layers className="w-3 h-3 text-blue-500" />
                  {template?.title || 'Template Document'}
                </span>
                <span>•</span>
                {lastSavedTime ? (
                  <span className="text-emerald-600 font-medium">Saved at {lastSavedTime}</span>
                ) : (
                  <span>Unsaved changes</span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Controls & Actions */}
          <div className="flex items-center space-x-2 flex-shrink-0">
            {/* Status dropdown */}
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as DocumentStatus)}
              className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 bg-white focus:ring-2 focus:ring-blue-500 outline-none"
            >
              <option value="draft">Status: Draft</option>
              <option value="in_review">Status: In Review</option>
              <option value="approved">Status: Approved</option>
              <option value="published">Status: Published</option>
            </select>

            {/* Mode Switcher */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('edit')}
                title="Form Edit Mode"
                className={`flex items-center space-x-1 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  viewMode === 'edit'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileEdit className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('split')}
                title="Split Edit & Live Preview"
                className={`flex items-center space-x-1 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  viewMode === 'split'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Columns className="w-3.5 h-3.5" />
                <span>Split</span>
              </button>
            </div>

            {/* Import Markdown into Form */}
            {template && !isPersonalMasterNonCreator && !isTeamMasterNonCreator && (
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center px-3 py-1.5 text-xs font-semibold rounded-lg text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors"
                title="Import Markdown file to auto-fill template sections"
              >
                <FileUp className="w-3.5 h-3.5 mr-1" />
                Import .md
              </button>
            )}

            {/* Switch to full View/Preview */}
            <button
              type="button"
              onClick={onSwitchToView}
              className="inline-flex items-center px-3 py-1.5 text-xs font-semibold rounded-lg text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
              title="Switch to full Preview Reader Mode"
            >
              <Eye className="w-3.5 h-3.5 mr-1 text-slate-600" />
              Preview Mode
            </button>

            {/* Save (Draft) button */}
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || submitting}
              className={`inline-flex items-center px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50 ${
                canSubmit
                  ? 'text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300'
                  : 'text-white bg-blue-600 hover:bg-blue-700 shadow-sm'
              }`}
              title="Save current state as draft"
            >
              <Save className="w-3.5 h-3.5 mr-1" />
              {saving ? 'Saving...' : canSubmit ? 'Save Draft' : 'Save'}
            </button>

            {/* Direct Submit button for deliverable writers */}
            {canSubmit && (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={saving || submitting}
                className="inline-flex items-center px-4 py-1.5 text-xs font-semibold rounded-lg text-white bg-blue-600 hover:bg-blue-700 shadow-sm transition-colors disabled:opacity-50"
                title="Directly submit document for creator review"
              >
                <Send className="w-3.5 h-3.5 mr-1" />
                {submitting ? 'Submitting...' : 'Submit'}
              </button>
            )}
          </div>
        </div>
      </header>

      {document.copied_from_id && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 w-full mt-4">
          <div className="p-3 bg-violet-50 border border-violet-200 text-violet-800 text-xs rounded-lg flex items-center justify-between gap-2 shadow-2xs">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-600 flex-shrink-0" />
              <span>
                {document.assigned_team_id ? (
                  <>
                    <strong>Team Shared Working Instance:</strong> You are editing your team’s shared copy of this deliverable ({document.assigned_team_name ? `Team: ${document.assigned_team_name}` : 'Assigned Squad'}). Changes are shared within your team and will not alter the creator’s published specification or other teams' copies.
                  </>
                ) : (
                  <>
                    <strong>Personal Working Instance:</strong> You are editing your independent copy of this deliverable. Your changes are private and will not alter the creator’s published specification.
                  </>
                )}
              </span>
            </div>
          </div>
        </div>
      )}
      {isSubmittableMasterNonCreator && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 w-full mt-4">
          <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg flex items-center justify-between gap-2 shadow-2xs">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
              <span>
                {isPersonalMasterNonCreator ? (
                  <>
                    <strong>Published Specification:</strong> This personal document was authored by {document.creator_name || document.author}. Personal documents can only be edited by their creator.
                  </>
                ) : (
                  <>
                    <strong>Published Specification:</strong> This team deliverable was published by {document.creator_name || document.author}. The first member in your team to open it creates a shared team copy to collaborate and submit.
                  </>
                )}
              </span>
            </div>
          </div>
        </div>
      )}

      {saveError && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 w-full mt-4">
          <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
            <span>{saveError}</span>
          </div>
        </div>
      )}

      {submitSuccess && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 w-full mt-4">
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs rounded-lg flex items-center justify-between gap-2 shadow-2xs">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span>{submitSuccess}</span>
            </div>
          </div>
        </div>
      )}

      {/* Main Workspace Body */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex-1 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Hierarchical Table of Contents */}
          <div className="lg:col-span-3 space-y-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs sticky top-20">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Outline & Hierarchy
                </span>
                <span className="text-[13px] font-medium text-slate-500">
                  {Object.values(elementsData).filter(Boolean).length} / {elementsList.length}
                </span>
              </div>

              {/* Elements hierarchical outline */}
              <nav className="space-y-1">
                {elementsList.map((elem) => {
                  const hasContent = Boolean(elementsData[elem.id]);
                  const isActive = activeSectionId === elem.id;
                  const level = elem.level || 1;
                  const indentClass = level === 1 ? 'pl-2' : level === 2 ? 'pl-5' : 'pl-8';

                  return (
                    <button
                      key={elem.id}
                      type="button"
                      onClick={() => scrollToSection(elem.id)}
                      className={`w-full text-left flex items-center space-x-2 py-1.5 pr-2 rounded-lg text-xs font-medium transition-colors ${indentClass} ${
                        isActive
                          ? 'bg-blue-50 text-blue-700 font-semibold'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                      }`}
                    >
                      {hasContent ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-slate-300 flex-shrink-0" />
                      )}
                      <span className="truncate flex-1">
                        {level > 1 && <span className="text-slate-400 font-mono mr-1">↳</span>}
                        {elem.label}
                      </span>
                      {elem.required && <span className="text-red-500 text-[12px]">*</span>}
                    </button>
                  );
                })}
              </nav>

              {/* Document Meta fields */}
              <div className="mt-5 pt-4 border-t border-slate-100 space-y-3">
                <div>
                  <label className="block text-[13px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                    Author
                  </label>
                  <input
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="Author name..."
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs text-slate-800 outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-[13px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                    Tags
                  </label>
                  <input
                    type="text"
                    value={tagsInput}
                    onChange={(e) => setTagsInput(e.target.value)}
                    placeholder="architecture, api, v1"
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs text-slate-800 outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* Collaboration & Document Type */}
                <div className="pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[13px] font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-blue-600" /> Collaboration Type
                    </label>
                    {isIndividualProject ? (
                      <span className="inline-flex items-center gap-0.5 text-[12px] text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 font-medium">
                        <Lock className="w-2.5 h-2.5" /> Individual Project
                      </span>
                    ) : !isCreator ? (
                      <span className="inline-flex items-center gap-0.5 text-[12px] text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 font-medium">
                        <Lock className="w-2.5 h-2.5" /> Creator Only
                      </span>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      disabled={!isCreator || isIndividualProject}
                      onClick={() => isCreator && !isIndividualProject && setDocumentType('project_shared')}
                      className={`text-left p-2 rounded-lg border text-xs transition-colors ${
                        documentType === 'project_shared'
                          ? 'bg-blue-50/70 border-blue-500 text-blue-900 font-semibold'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                      } ${!isCreator || isIndividualProject ? 'cursor-not-allowed opacity-75' : ''}`}
                    >
                      <div className="flex items-center justify-between">
                        <span>Project Shared Doc</span>
                        {documentType === 'project_shared' && (
                          <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                        )}
                        {isIndividualProject && (
                          <span className="text-[11.5px] bg-slate-200 text-slate-600 px-1 py-0.2 rounded font-semibold">
                            Unavailable
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-slate-500 font-normal mt-0.5">
                        {isIndividualProject
                          ? 'Unavailable: Only personal docs allowed for individual projects'
                          : 'Shared editing (team submission)'}
                      </p>
                    </button>

                    <button
                      type="button"
                      disabled={!isCreator}
                      onClick={() => isCreator && setDocumentType('personal')}
                      className={`text-left p-2 rounded-lg border text-xs transition-colors ${
                        documentType === 'personal'
                          ? 'bg-purple-50/70 border-purple-500 text-purple-900 font-semibold'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                      } ${!isCreator ? 'cursor-not-allowed opacity-75' : ''}`}
                    >
                      <div className="flex items-center justify-between">
                        <span>Personal Doc</span>
                        {documentType === 'personal' && (
                          <span className="w-2 h-2 rounded-full bg-purple-600"></span>
                        )}
                      </div>
                      <p className="text-[12px] text-slate-500 font-normal mt-0.5">
                        {isIndividualProject
                          ? 'Individual per-person doc & submissions (Required)'
                          : 'Individual per-person doc & submissions'}
                      </p>
                    </button>
                  </div>
                  {isIndividualProject ? (
                    <p className="text-[12px] text-amber-700 mt-1 px-1 italic">
                      This project assigns tasks to individuals. All documents under it are personal deliverables.
                    </p>
                  ) : !isCreator ? (
                    <p className="text-[12px] text-amber-700 mt-1 px-1 italic">
                      Only the document creator can change collaboration type or toggle submissions.
                    </p>
                  ) : null}
                </div>

                {/* Submissions Toggle */}
                <div className="pt-2 border-t border-slate-100">
                  <label
                    className={`flex items-start gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200 transition-colors ${
                      isCreator ? 'cursor-pointer hover:bg-slate-100/70' : 'cursor-not-allowed opacity-75'
                    }`}
                  >
                    <input
                      type="checkbox"
                      disabled={!isCreator}
                      checked={isSubmittable}
                      onChange={(e) => isCreator && setIsSubmittable(e.target.checked)}
                      className={`mt-0.5 h-3.5 w-3.5 text-blue-600 rounded border-slate-300 focus:ring-blue-500 ${
                        !isCreator ? 'cursor-not-allowed' : ''
                      }`}
                    />
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800 flex items-center gap-1">
                          <Send className="w-3 h-3 text-blue-600" /> Enable Submissions
                        </span>
                        {!isCreator && <Lock className="w-3 h-3 text-amber-600 ml-1" />}
                      </div>
                      <p className="text-[12px] text-slate-500 mt-0.5 leading-tight">
                        {documentType === 'personal'
                          ? 'Individual submissions tracked per person for creator review.'
                          : 'Team submissions tracked per squad for creator review.'}
                      </p>
                    </div>
                  </label>
                  {!isCreator && (
                    <p className="text-[12px] text-amber-700 mt-1 px-1 italic">
                      Only the document creator can change collaboration type or toggle submissions.
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Center Column: Dynamic Form generated from Template Elements */}
          <div className={`${viewMode === 'split' ? 'lg:col-span-5' : 'lg:col-span-9'} space-y-6`}>
            {unmappedSections.length > 0 && (
              <div className="bg-purple-50 border border-purple-200 rounded-xl shadow-sm overflow-hidden">
                <button
                  type="button"
                  onClick={() => setUnmappedExpanded((prev) => !prev)}
                  className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-purple-100/60 transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-purple-700 shrink-0" />
                    <span className="text-xs font-bold text-purple-900">
                      Unmapped Imported Sections ({unmappedSections.length})
                    </span>
                    <span className="text-[11px] text-purple-700">
                      — preserved without blocking Save or Submit
                    </span>
                  </div>
                  {unmappedExpanded ? (
                    <ChevronUp className="w-4 h-4 text-purple-700" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-purple-700" />
                  )}
                </button>
                {unmappedExpanded && (
                  <div className="px-4 pb-4 space-y-2.5 border-t border-purple-200/80 pt-3">
                    {unmappedSections.map((sec) => (
                      <div
                        key={sec.id}
                        className="bg-white border border-purple-200 rounded-lg p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {sec.heading}
                            </span>
                            <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-purple-100 text-purple-800">
                              {sec.reason}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <select
                              defaultValue=""
                              onChange={(e) => {
                                const targetId = e.target.value;
                                if (!targetId) return;
                                setElementsData((prev) => {
                                  const existing = prev[targetId];
                                  const appended =
                                    typeof existing === 'string' && existing.trim()
                                      ? `${existing}\n\n### ${sec.heading}\n\n${sec.content}`
                                      : sec.content;
                                  return { ...prev, [targetId]: appended };
                                });
                                setUnmappedSections((prev) => prev.filter((u) => u.id !== sec.id));
                                e.target.value = '';
                              }}
                              className="text-[11px] px-2 py-1 border border-slate-300 rounded bg-white text-slate-700"
                            >
                              <option value="">Move to section...</option>
                              {elementsList.map((el) => (
                                <option key={el.id} value={el.id}>
                                  {el.label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() =>
                                setUnmappedSections((prev) => prev.filter((u) => u.id !== sec.id))
                              }
                              className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
                              title="Remove unmapped section"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <pre className="text-[11px] font-mono text-slate-600 whitespace-pre-wrap max-h-32 overflow-y-auto bg-slate-50 p-2 rounded border border-slate-200">
                          {sec.content || '(empty)'}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {elementsList.map((elem) => {
              const currentVal = elementsData[elem.id];
              const tab = previewTabPerElement[elem.id] || 'write';
              const level = elem.level || 1;

              // Border accent based on level
              const borderLevel =
                level === 1
                  ? 'border-slate-200 shadow-xs'
                  : level === 2
                  ? 'border-indigo-200 border-l-4 shadow-xs'
                  : 'border-purple-200 border-l-4 shadow-xs';

              return (
                <div
                  key={elem.id}
                  ref={(el) => (elementRefs.current[elem.id] = el)}
                  className={`bg-white rounded-xl p-5 space-y-3 focus-within:border-blue-300 transition-colors ${borderLevel}`}
                >
                  {/* Section Title, Level & Description */}
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[12px] font-bold px-1.5 py-0.5 rounded uppercase ${
                            level === 1
                              ? 'bg-blue-50 text-blue-700'
                              : level === 2
                              ? 'bg-indigo-50 text-indigo-700'
                              : 'bg-purple-50 text-purple-700'
                          }`}
                        >
                          Level {level}
                        </span>
                        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1">
                          {elem.label}
                          {elem.required && <span className="text-red-500 text-xs">*</span>}
                        </h3>
                      </div>

                      {elem.description && (
                        <p className="text-xs text-slate-500 mt-1 flex items-start gap-1">
                          <HelpCircle className="w-3.5 h-3.5 text-blue-500 mt-0.5 flex-shrink-0" />
                          <span>{elem.description}</span>
                        </p>
                      )}
                    </div>
                    <span className="text-[12px] uppercase font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                      {elem.field_type}
                    </span>
                  </div>

                  {/* PURE MARKDOWN TEXT PART: Only for viewing */}
                  {elem.view_markdown && (
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[13px] font-bold text-slate-500 uppercase tracking-wider">
                        <Eye className="w-3.5 h-3.5 text-blue-600" />
                        <span>Pure Markdown • Only for viewing</span>
                      </div>
                      <div
                        className="prose-custom text-xs text-slate-700 leading-relaxed"
                        dangerouslySetInnerHTML={{
                          __html: marked.parse(elem.view_markdown) as string,
                        }}
                      />
                    </div>
                  )}

                  {/* PURE MARKDOWN ELEMENT TYPE: Strictly for viewing, no input textarea */}
                  {elem.field_type === 'pure_markdown' && (
                    <div className="p-4 bg-slate-50/70 border border-slate-200 rounded-xl space-y-2.5">
                      <div className="flex items-center justify-between text-xs text-slate-500 pb-2 border-b border-slate-200">
                        <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                          <Eye className="w-4 h-4 text-blue-600" />
                          Pure Markdown Text (Viewing Only)
                        </span>
                        <span className="text-[12px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full font-bold">
                          View Only
                        </span>
                      </div>
                      <div
                        className="prose-custom text-xs text-slate-800 leading-relaxed"
                        dangerouslySetInnerHTML={{
                          __html: marked.parse(
                            currentVal || elem.view_markdown || elem.default_value || '_No content provided._'
                          ) as string,
                        }}
                      />
                    </div>
                  )}

                  {/* INTERACTIVE ELEMENT: Portion that can be put description and an input (editing) part */}
                  {elem.field_type === 'interactive_field' && (
                    <div className="space-y-3 p-4 bg-slate-50/60 border border-slate-200 rounded-xl">
                      {/* Portion that can be put description */}
                      <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-2xs">
                        <span className="text-[12px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                          Description (Key)
                        </span>
                        <p className="text-xs font-semibold text-slate-800">
                          {(typeof currentVal === 'object' && currentVal?.description) || elem.description || 'Editable Item Description'}
                        </p>
                      </div>

                      {/* Input (editing) part */}
                      <div className="space-y-1.5">
                        <span className="text-[12px] font-bold uppercase tracking-wider text-slate-500 block">
                          Editable Value (Input)
                        </span>
                        <textarea
                          rows={4}
                          value={
                            typeof currentVal === 'object' && currentVal !== null
                              ? (currentVal.value !== undefined ? currentVal.value : currentVal.content || '')
                              : currentVal || ''
                          }
                          onChange={(e) =>
                            updateElementValue(
                              elem.id,
                              typeof currentVal === 'object' && currentVal !== null
                                ? { ...currentVal, value: e.target.value, content: e.target.value }
                                : e.target.value
                            )
                          }
                          placeholder={elem.placeholder || 'Enter editable value...'}
                          className="w-full p-3 font-mono text-xs text-slate-900 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none resize-y"
                        />
                      </div>
                    </div>
                  )}

                  {/* ITERATIVE CONTAINER: Predefined group of child elements (Key-Value, Markdown Text, Markdown Readonly) added together per iteration */}
                  {isIterativeElement(elem) && (
                    <div className="space-y-4 pt-1">
                      {(() => {
                        const containerChildren = getContainerChildren(elem);
                        const iterations: IterationGroupItem[] = Array.isArray(currentVal)
                          ? currentVal
                          : [];

                        return (
                          <>
                            <div className="bg-blue-50/60 border border-blue-200 rounded-lg p-3 text-xs text-blue-900 flex items-start justify-between gap-3">
                              <div>
                                <span className="font-bold flex items-center gap-1.5 text-blue-950 mb-0.5">
                                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                                  Iterative Container • {containerChildren.length} Elements per Iteration Cycle
                                </span>
                                <div className="text-[13px] text-blue-800 leading-relaxed mt-1 flex flex-wrap items-center gap-1.5">
                                  <span>Each iteration groups together:</span>
                                  {containerChildren.map((child) => {
                                    if (child.type === 'markdown_readonly') {
                                      return (
                                        <span
                                          key={child.id}
                                          className="inline-flex items-center gap-1 bg-white px-2 py-0.5 rounded text-[12px] font-semibold text-slate-700 border border-slate-200"
                                          title="Template View-Only Markdown"
                                        >
                                          <Eye className="w-3 h-3 text-slate-500" />
                                          {child.label || 'Read-Only Markdown'}
                                        </span>
                                      );
                                    }
                                    if (child.type === 'markdown_text') {
                                      return (
                                        <span
                                          key={child.id}
                                          className="inline-flex items-center gap-1 bg-white px-2 py-0.5 rounded text-[12px] font-semibold text-purple-700 border border-purple-200"
                                          title="Writer Editable Markdown Block"
                                        >
                                          <FileText className="w-3 h-3 text-purple-500" />
                                          {child.label || 'Markdown Text'}
                                        </span>
                                      );
                                    }
                                    // key_value
                                    return (
                                      <span
                                        key={child.id}
                                        className="inline-flex items-center gap-1 bg-white px-2 py-0.5 rounded text-[12px] font-mono font-bold text-blue-900 border border-blue-200"
                                        title="Fixed Predefined Key"
                                      >
                                        <span className="text-blue-500 font-sans font-normal text-[11.5px] uppercase">Key:</span>
                                        {child.key || child.label}
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>
                              <span className="text-[13px] font-bold bg-white text-blue-700 px-2.5 py-1 rounded-lg border border-blue-200 flex-shrink-0 shadow-2xs">
                                {iterations.length} {iterations.length === 1 ? 'Iteration' : 'Iterations'}
                              </span>
                            </div>

                            {iterations.length > 0 ? (
                              iterations.map((iterItem: any, subIdx: number) => {
                                const iterNum = iterItem.iteration_number || subIdx + 1;
                                return (
                                  <div
                                    key={iterItem.id || subIdx}
                                    className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-xs"
                                  >
                                    {/* Iteration Card Header */}
                                    <div className="bg-slate-50/90 px-4 py-2.5 flex items-center justify-between border-b border-slate-200">
                                      <div className="flex items-center gap-2">
                                        <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200">
                                          Iteration #{iterNum}
                                        </span>
                                        <span className="text-xs font-semibold text-slate-700">
                                          Iterative Group of {containerChildren.length} Elements
                                        </span>
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => handleRemoveIteration(elem.id, iterItem.id)}
                                        title={`Delete Iteration #${iterNum}`}
                                        className="p-1 text-slate-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>

                                    {/* Iteration Child Elements */}
                                    <div className="p-4 space-y-4 bg-white">
                                      {containerChildren.map((child) => {
                                        if (child.type === 'markdown_readonly') {
                                          return (
                                            <div
                                              key={child.id}
                                              className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2"
                                            >
                                              <div className="flex items-center justify-between text-xs text-slate-600 border-b border-slate-200 pb-1.5">
                                                <span className="font-semibold flex items-center gap-1.5 text-slate-800">
                                                  <Eye className="w-3.5 h-3.5 text-slate-500" />
                                                  {child.label || 'Reference / Instructions'}
                                                </span>
                                                <span className="text-[12px] uppercase font-bold text-slate-400 bg-white px-1.5 py-0.5 rounded border border-slate-200">
                                                  Template Read-Only
                                                </span>
                                              </div>
                                              <div
                                                className="prose-custom text-xs text-slate-700 leading-relaxed"
                                                dangerouslySetInnerHTML={{
                                                  __html: marked.parse(child.content || '_No template instructions provided._') as string,
                                                }}
                                              />
                                            </div>
                                          );
                                        }

                                        if (child.type === 'markdown_text') {
                                          const textVal =
                                            iterItem.values?.[child.id] !== undefined
                                              ? iterItem.values[child.id]
                                              : (iterItem.values?.[child.label || ''] !== undefined
                                                ? iterItem.values[child.label || '']
                                                : (iterItem[child.id] ?? ''));

                                          return (
                                            <div key={child.id} className="space-y-1.5">
                                              <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-1.5">
                                                  <FileText className="w-3.5 h-3.5 text-purple-600" />
                                                  <span className="text-xs font-bold text-slate-800">
                                                    {child.label || 'Markdown Text'}
                                                  </span>
                                                  {child.description && (
                                                    <span className="text-[13px] text-slate-500 italic">
                                                      • {child.description}
                                                    </span>
                                                  )}
                                                </div>
                                                <span className="text-[12px] text-purple-600 font-semibold bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                                                  Editable Markdown
                                                </span>
                                              </div>
                                              <div className="border border-slate-200 rounded-lg overflow-hidden bg-white focus-within:ring-1 focus-within:ring-blue-500">
                                                <textarea
                                                  rows={4}
                                                  value={textVal}
                                                  onChange={(e) =>
                                                    handleUpdateIterationValue(
                                                      elem.id,
                                                      iterItem.id,
                                                      child.id,
                                                      e.target.value
                                                    )
                                                  }
                                                  placeholder={child.placeholder || `Enter ${child.label || 'markdown text'}...`}
                                                  className="w-full p-2.5 font-mono text-xs text-slate-800 outline-none resize-y"
                                                />
                                              </div>
                                            </div>
                                          );
                                        }

                                        // key_value element
                                        const keyName = child.key || child.label || child.id;
                                        const fieldVal =
                                          iterItem.values?.[keyName] !== undefined
                                            ? iterItem.values[keyName]
                                            : (iterItem.values?.[child.id] !== undefined
                                              ? iterItem.values[child.id]
                                              : (iterItem.fields?.find((x: any) => x.key === keyName)?.value ??
                                                 iterItem[keyName] ??
                                                 ''));

                                        return (
                                          <div key={child.id} className="space-y-1">
                                            <div className="flex items-center justify-between gap-2">
                                              <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className="text-xs font-bold text-slate-900 bg-slate-100 px-2.5 py-0.5 rounded border border-slate-200 font-mono">
                                                  {keyName}:
                                                </span>
                                                {child.description && (
                                                  <span className="text-[13px] text-slate-500 italic">
                                                    {child.description}
                                                  </span>
                                                )}
                                              </div>
                                              <span className="text-[12px] text-slate-400 font-medium uppercase tracking-wider">
                                                Predefined Key
                                              </span>
                                            </div>

                                            <div className="border border-slate-200 rounded-lg overflow-hidden bg-white focus-within:ring-1 focus-within:ring-blue-500">
                                              <textarea
                                                rows={2}
                                                value={fieldVal}
                                                onChange={(e) =>
                                                  handleUpdateIterationValue(
                                                    elem.id,
                                                    iterItem.id,
                                                    keyName,
                                                    e.target.value
                                                  )
                                                }
                                                placeholder={child.placeholder || `Enter value for ${keyName}...`}
                                                className="w-full p-2.5 font-mono text-xs text-slate-800 outline-none resize-y"
                                              />
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })
                            ) : (
                              <div className="text-center py-5 bg-slate-50 rounded-xl border border-dashed border-slate-300 text-xs text-slate-500">
                                No iterations recorded yet. Click the button below to add Iteration #1 with the entire container group ({containerChildren.map((c) => c.key || c.label).join(', ')}).
                              </div>
                            )}

                            {/* + Add Iteration button */}
                            <button
                              type="button"
                              onClick={() => handleAddIteration(elem.id, containerChildren)}
                              className="w-full py-2.5 px-4 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50/50 hover:bg-blue-50 text-blue-700 hover:text-blue-800 font-semibold text-xs flex items-center justify-center space-x-1.5 transition-colors shadow-2xs cursor-pointer"
                            >
                              <Plus className="w-4 h-4 text-blue-600" />
                              <span>+ Add Iteration #{iterations.length + 1} (Whole Group: {containerChildren.map((c) => c.key || c.label).join(', ')})</span>
                            </button>
                          </>
                        );
                      })()}
                    </div>
                  )}

                  {/* Standard Markdown Editor Field */}
                  {elem.field_type === 'markdown' && (
                    <div className="border border-slate-200 rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-blue-500 focus-within:border-transparent">
                      {/* Markdown Toolbar & Write/Preview Tab */}
                      <div className="flex items-center justify-between bg-slate-100/80 border-b border-slate-200 pr-2">
                        <MarkdownToolbar
                          onInsert={(prefix, suffix, defaultText) =>
                            handleInsertMarkdown(elem.id, prefix, suffix, defaultText)
                          }
                        />
                        <div className="flex items-center space-x-1 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewTabPerElement((prev) => ({ ...prev, [elem.id]: 'write' }))
                            }
                            className={`px-2 py-1 rounded font-medium ${
                              tab === 'write' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                            }`}
                          >
                            Write
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewTabPerElement((prev) => ({ ...prev, [elem.id]: 'preview' }))
                            }
                            className={`px-2 py-1 rounded font-medium ${
                              tab === 'preview' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                            }`}
                          >
                            Preview
                          </button>
                        </div>
                      </div>

                      {tab === 'write' ? (
                        <textarea
                          ref={(el) => (textareaRefs.current[elem.id] = el)}
                          rows={6}
                          value={currentVal || ''}
                          onChange={(e) => updateElementValue(elem.id, e.target.value)}
                          placeholder={elem.placeholder || 'Write markdown content here...'}
                          className="w-full p-3 font-mono text-xs text-slate-800 bg-white outline-none resize-y leading-relaxed"
                        />
                      ) : (
                        <div
                          className="p-4 prose-custom min-h-[140px] bg-slate-50/50 text-xs text-slate-800"
                          dangerouslySetInnerHTML={{
                            __html: marked.parse(currentVal || '_No content provided._') as string,
                          }}
                        />
                      )}
                    </div>
                  )}

                  {/* Short Text Field */}
                  {elem.field_type === 'short_text' && (
                    <input
                      type="text"
                      value={currentVal || ''}
                      onChange={(e) => updateElementValue(elem.id, e.target.value)}
                      placeholder={elem.placeholder || 'Enter short note...'}
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    />
                  )}

                  {/* Select Dropdown */}
                  {elem.field_type === 'select' && (
                    <select
                      value={currentVal || ''}
                      onChange={(e) => updateElementValue(elem.id, e.target.value)}
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                    >
                      {(elem.options && elem.options.length > 0
                        ? elem.options
                        : ['Option 1', 'Option 2']
                      ).map((opt, i) => (
                        <option key={i} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  )}

                  {/* Callout Field */}
                  {elem.field_type === 'callout' && (
                    <div className="border-l-4 border-blue-500 bg-blue-50/40 p-3 rounded-r-lg space-y-2">
                      <textarea
                        rows={3}
                        value={currentVal || ''}
                        onChange={(e) => updateElementValue(elem.id, e.target.value)}
                        placeholder={elem.placeholder || 'Important callout notes...'}
                        className="w-full p-2 border border-blue-200 rounded text-xs text-slate-800 bg-white focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                    </div>
                  )}

                  {/* Code Field */}
                  {elem.field_type === 'code' && (
                    <div className="rounded-lg overflow-hidden border border-slate-800 bg-slate-950">
                      <div className="bg-slate-900 px-3 py-1 text-[13px] text-slate-400 font-mono border-b border-slate-800">
                        Code Snippet Block
                      </div>
                      <textarea
                        rows={5}
                        value={currentVal || ''}
                        onChange={(e) => updateElementValue(elem.id, e.target.value)}
                        placeholder="// Enter code snippet..."
                        className="w-full p-3 font-mono text-xs text-emerald-400 bg-transparent outline-none resize-y"
                      />
                    </div>
                  )}

                  {/* Checklist Field */}
                  {elem.field_type === 'checklist' && (
                    <div className="space-y-2">
                      <textarea
                        rows={4}
                        value={currentVal || ''}
                        onChange={(e) => updateElementValue(elem.id, e.target.value)}
                        placeholder="- [ ] Task 1&#10;- [ ] Task 2"
                        className="w-full p-3 font-mono text-xs border border-slate-300 rounded-lg text-slate-800 focus:ring-2 focus:ring-blue-500 outline-none"
                      />
                      <p className="text-[13px] text-slate-400">
                        Format as <code>- [ ] Task</code> or <code>- [x] Completed task</code>.
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Right Column: Split Live Preview (Only shown when viewMode === 'split') */}
          {viewMode === 'split' && (
            <div className="lg:col-span-4 sticky top-20">
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 space-y-4 max-h-[calc(100vh-6rem)] overflow-y-auto">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                    Live Compiled Preview
                  </span>
                  <button
                    type="button"
                    onClick={() => onExportMarkdown(document.id)}
                    title="Export Markdown"
                    className="p-1 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                </div>

                <div
                  className="prose-custom text-xs text-slate-800"
                  dangerouslySetInnerHTML={{
                    __html: marked.parse(getCompiledMarkdownLive()) as string,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {template && (
        <DocumentMarkdownImportModal
          isOpen={showImportModal}
          template={template}
          currentElementsData={elementsData}
          onClose={() => setShowImportModal(false)}
          onApply={({
            elementsData: importedData,
            unmappedSections: importedUnmapped,
            mode,
            frontmatterTitle,
            frontmatterAuthor,
            frontmatterTags,
          }) => {
            setElementsData((prev) => {
              if (mode === 'overwrite') {
                return { ...prev, ...importedData };
              }
              const next = { ...prev };
              for (const [k, v] of Object.entries(importedData)) {
                const cur = next[k];
                const isEmpty =
                  cur === undefined ||
                  cur === null ||
                  cur === '' ||
                  (Array.isArray(cur) && cur.length === 0);
                if (isEmpty) {
                  next[k] = v;
                }
              }
              return next;
            });
            if (importedUnmapped.length > 0) {
              setUnmappedSections((prev) => [...prev, ...importedUnmapped]);
              setUnmappedExpanded(true);
            }
            if (frontmatterTitle && !title.trim()) setTitle(frontmatterTitle);
            if (frontmatterAuthor && !author.trim()) setAuthor(frontmatterAuthor);
            if (frontmatterTags && frontmatterTags.length > 0 && !tagsInput.trim()) {
              setTagsInput(frontmatterTags.join(', '));
            }
          }}
        />
      )}
    </div>
  );
};
