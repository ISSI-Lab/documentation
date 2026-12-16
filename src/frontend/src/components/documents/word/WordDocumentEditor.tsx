import React, { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { Extension, Node, mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import UnderlineExtension from '@tiptap/extension-underline';
import TextStyle from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import FontFamily from '@tiptap/extension-font-family';
import SubscriptExtension from '@tiptap/extension-subscript';
import SuperscriptExtension from '@tiptap/extension-superscript';
import LinkExtension from '@tiptap/extension-link';
import ImageExtension from '@tiptap/extension-image';
import TableExtension from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Placeholder from '@tiptap/extension-placeholder';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  Building2,
  Check,
  CheckSquare,
  Download,
  Eraser,
  FileText,
  FolderInput,
  Highlighter,
  History,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  ListTree,
  Lock,
  Plus,
  Printer,
  Quote,
  Redo2,
  RefreshCw,
  Save,
  SeparatorHorizontal,
  Settings,
  Strikethrough,
  Subscript as SubscriptIcon,
  Superscript as SuperscriptIcon,
  Table as TableIcon,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import {
  Document,
  DocumentVersionSnapshot,
  Organization,
  User,
  WordPageSetup,
} from '../../../types';
import { api } from '../../../api/client';

// Custom TipTap FontSize extension on textStyle
const FontSizeExtension = Extension.create({
  name: 'fontSize',
  addOptions() {
    return {
      types: ['textStyle'],
    };
  },
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => element.style.fontSize?.replace(/['"]+/g, '') || null,
            renderHTML: (attributes) => {
              if (!attributes.fontSize) return {};
              return { style: `font-size: ${attributes.fontSize}` };
            },
          },
        },
      },
    ];
  },
});

// Custom TipTap PageBreak node (<hr data-page-break="true" />)
const PageBreakNode = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  parseHTML() {
    return [{ tag: 'hr[data-page-break="true"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'hr',
      mergeAttributes(HTMLAttributes, {
        'data-page-break': 'true',
        title: 'Page Break',
      }),
    ];
  },
});

interface WordDocumentEditorProps {
  document: Document;
  currentUser?: User | null;
  organizations?: Organization[];
  onBack: () => void;
  onDocumentUpdated?: (doc: Document) => void;
  onOpenMoveWorkspace?: (doc: Document) => void;
  showToast?: (message: string, type?: 'success' | 'error') => void;
}

const FONT_FAMILIES = [
  { label: 'Calibri', value: 'Calibri' },
  { label: 'Arial', value: 'Arial' },
  { label: 'Times New Roman', value: 'Times New Roman' },
  { label: 'Georgia', value: 'Georgia' },
  { label: 'Inter', value: 'Inter' },
  { label: 'Courier New', value: 'Courier New' },
];

const FONT_SIZES = ['9pt', '10pt', '11pt', '12pt', '14pt', '16pt', '18pt', '22pt', '28pt', '36pt'];

const TEXT_COLORS = ['#0F172A', '#1D4ED8', '#DC2626', '#15803D', '#7E22CE', '#B45309', '#475569'];
const HIGHLIGHT_COLORS = ['#FEF08A', '#BBF7D0', '#BAE6FD', '#FBCFE8', '#FED7AA'];

export const WordDocumentEditor: React.FC<WordDocumentEditorProps> = ({
  document: initialDocument,
  currentUser,
  organizations = [],
  onBack,
  onDocumentUpdated,
  onOpenMoveWorkspace,
  showToast,
}) => {
  const [docMeta, setDocMeta] = useState<Document>(initialDocument);
  const [title, setTitle] = useState(initialDocument.title);
  const [canEdit, setCanEdit] = useState(true);
  const [rev, setRev] = useState<number>(initialDocument.rev || 1);
  const [pageSetup, setPageSetup] = useState<WordPageSetup>({
    pageSize: 'letter',
    orientation: 'portrait',
    margins: 'normal',
  });
  const [zoom, setZoom] = useState<number>(100);
  const [showOutline, setShowOutline] = useState<boolean>(true);
  const [showPageSetupPanel, setShowPageSetupPanel] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [dirty, setDirty] = useState<boolean>(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);

  // Version checkpoint modal state
  const [showVersionsModal, setShowVersionsModal] = useState(false);
  const [versions, setVersions] = useState<DocumentVersionSnapshot[]>([]);
  const [newVersionTag, setNewVersionTag] = useState('');
  const [newVersionComment, setNewVersionComment] = useState('');
  const [committingVer, setCommittingVer] = useState(false);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const suppressDirtyRef = useRef<boolean>(false);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
      }),
      UnderlineExtension,
      TextStyle,
      FontSizeExtension,
      FontFamily,
      Color,
      Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      SubscriptExtension,
      SuperscriptExtension,
      LinkExtension.configure({ openOnClick: false }),
      ImageExtension.configure({ inline: true, allowBase64: true }),
      TableExtension.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: 'Start typing your Word document here...' }),
      PageBreakNode,
    ],
    content: '<p></p>',
    editable: canEdit,
    editorProps: {
      attributes: {
        class: 'word-prosemirror',
        'data-testid': 'word-editor-canvas',
      },
    },
    onUpdate: () => {
      if (!suppressDirtyRef.current) {
        setDirty(true);
      }
    },
  });

  const loadWorkspace = async () => {
    try {
      setLoading(true);
      setConflictError(null);
      const res = await api.getWordDocument(initialDocument.id);
      setDocMeta(res.document);
      setTitle(res.document.title);
      setCanEdit(res.can_edit);
      setRev(res.word.rev);
      if (res.word.page_setup) {
        setPageSetup(res.word.page_setup);
      }
      if (editor) {
        suppressDirtyRef.current = true;
        editor.setEditable(res.can_edit);
        if (res.word.content_json && res.word.content_json.type === 'doc') {
          editor.commands.setContent(res.word.content_json);
        } else {
          editor.commands.setContent(res.word.content_html || '<p></p>');
        }
        setTimeout(() => {
          suppressDirtyRef.current = false;
        }, 50);
      }
      setDirty(false);
    } catch (err: any) {
      showToast?.(err.message || 'Failed to load MS Word document', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (editor) {
      loadWorkspace();
    }
  }, [initialDocument.id, Boolean(editor)]);

  const handleSave = async () => {
    if (!editor || !canEdit) return;
    try {
      setSaving(true);
      setConflictError(null);
      const html = editor.getHTML();
      const json = editor.getJSON();
      const res = await api.saveWordDocument(docMeta.id, {
        title: title.trim() || docMeta.title,
        content_html: html,
        content_json: json as Record<string, any>,
        page_setup: pageSetup,
        expected_rev: rev,
      });
      setRev(res.rev);
      setDocMeta(res.document);
      setDirty(false);
      setLastSavedAt(new Date().toLocaleTimeString());
      onDocumentUpdated?.(res.document);
      showToast?.('MS Word document saved (.docx updated)', 'success');
    } catch (err: any) {
      if (err.status === 409) {
        setConflictError(err.message || 'Another collaborator saved a newer version.');
      }
      showToast?.(err.message || 'Failed to save MS Word document', 'error');
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleImageSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editor) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        editor.chain().focus().setImage({ src: reader.result, alt: file.name }).run();
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleInsertLink = () => {
    if (!editor) return;
    const prev = editor.getAttributes('link').href || 'https://';
    const url = window.prompt('Enter link URL:', prev);
    if (url === null) return;
    if (!url.trim()) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    editor.chain().focus().setLink({ href: url.trim() }).run();
  };

  const loadVersions = async () => {
    try {
      const res = await api.listDocumentVersions(docMeta.id);
      setVersions(res.versions || []);
    } catch {
      setVersions([]);
    }
  };

  const handleOpenVersions = async () => {
    setShowVersionsModal(true);
    await loadVersions();
  };

  const handleCommitVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVersionTag.trim()) return;
    try {
      setCommittingVer(true);
      if (dirty) {
        await handleSave();
      }
      await api.commitDocumentVersion(docMeta.id, {
        version_tag: newVersionTag.trim(),
        comment: newVersionComment.trim() || undefined,
      });
      setNewVersionTag('');
      setNewVersionComment('');
      await loadVersions();
      showToast?.('Version checkpoint saved', 'success');
    } catch (err: any) {
      showToast?.(err.message || 'Failed to commit version', 'error');
    } finally {
      setCommittingVer(false);
    }
  };

  const handleRestoreVersion = async (ver: DocumentVersionSnapshot) => {
    if (!window.confirm(`Restore version "${ver.version_tag}" as current working document?`)) return;
    try {
      await api.restoreDocumentVersion(docMeta.id, ver.id);
      setShowVersionsModal(false);
      await loadWorkspace();
      showToast?.(`Restored version "${ver.version_tag}"`, 'success');
    } catch (err: any) {
      showToast?.(err.message || 'Failed to restore version', 'error');
    }
  };

  // Extract live document outline & stats
  const plainText = editor ? editor.getText() : '';
  const wordCount = plainText.trim() ? plainText.trim().split(/\s+/).length : 0;
  const charCount = plainText.length;

  const headings: Array<{ level: number; text: string; pos: number }> = [];
  if (editor) {
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'heading' && node.textContent.trim()) {
        headings.push({
          level: Number(node.attrs?.level || 1),
          text: node.textContent.trim(),
          pos,
        });
      }
    });
  }

  const docOrg = organizations.find((o) => o.id === (docMeta.organization_id || docMeta.team_id));
  const isPersonalWorkspace =
    !docMeta.organization_id ||
    (currentUser?.username && docOrg?.name === `${currentUser.username}_workspace`) ||
    docMeta.document_type === 'personal';

  const sheetWidthPx =
    pageSetup.orientation === 'landscape'
      ? pageSetup.pageSize === 'a4'
        ? 1122
        : 1056
      : pageSetup.pageSize === 'a4'
      ? 794
      : 816;

  const sheetPaddingPx =
    pageSetup.margins === 'narrow' ? 48 : pageSetup.margins === 'wide' ? 120 : 84;

  return (
    <div className="flex flex-col h-screen bg-slate-200 text-slate-900 overflow-hidden">
      {/* Hidden image input */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleImageSelected}
      />

      {/* Top Application Header Bar */}
      <header className="bg-white border-b border-slate-300 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 no-print z-20">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            data-testid="word-back-btn"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 border border-slate-300 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Documents</span>
          </button>

          <div className="flex items-center gap-2 min-w-0 flex-1 max-w-xl">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[12px] font-bold bg-blue-700 text-white uppercase tracking-wider flex-shrink-0">
              <FileText className="w-3 h-3" />
              DOCX
            </span>
            <input
              type="text"
              value={title}
              disabled={!canEdit}
              data-testid="word-title-input"
              onChange={(e) => {
                setTitle(e.target.value);
                setDirty(true);
              }}
              className="text-sm font-bold text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-blue-600 focus:bg-white px-2 py-1 outline-none w-full truncate"
              placeholder="Document Title"
            />
          </div>

          {/* Workspace Badge */}
          <span
            className={`hidden md:inline-flex items-center gap-1 text-[13px] font-bold px-2.5 py-1 border ${
              isPersonalWorkspace
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : 'bg-indigo-50 text-indigo-800 border-indigo-300'
            }`}
          >
            {isPersonalWorkspace ? (
              <>
                <Lock className="w-3 h-3 text-emerald-600" />
                <span>Personal Workspace</span>
              </>
            ) : (
              <>
                <Users className="w-3 h-3 text-indigo-600" />
                <span>Shared: {docOrg?.name || 'Organization'}</span>
              </>
            )}
          </span>
        </div>

        {/* Right Header Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          {lastSavedAt && !dirty && (
            <span className="text-[13px] text-emerald-700 font-medium flex items-center gap-1 mr-1">
              <Check className="w-3.5 h-3.5" /> Saved {lastSavedAt}
            </span>
          )}
          {dirty && canEdit && (
            <span className="text-[13px] text-amber-700 font-semibold mr-1">Unsaved changes</span>
          )}

          {onOpenMoveWorkspace && (
            <button
              type="button"
              onClick={() => onOpenMoveWorkspace(docMeta)}
              data-testid="word-share-workspace-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 cursor-pointer"
              title="Move or copy this MS Word document to a shared workspace"
            >
              <FolderInput className="w-3.5 h-3.5" />
              <span>Share / Workspace</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleOpenVersions}
            data-testid="word-versions-btn"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 cursor-pointer"
          >
            <History className="w-3.5 h-3.5 text-slate-600" />
            <span>Versions</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 cursor-pointer"
            title="Print or Save as PDF"
          >
            <Printer className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => window.open(api.getWordDownloadUrl(docMeta.id), '_blank')}
            data-testid="word-download-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-blue-600" />
            <span>Download .docx</span>
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              data-testid="word-save-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 border border-blue-700 shadow-xs cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Conflict Alert Banner */}
      {conflictError && (
        <div className="bg-rose-50 border-b border-rose-300 px-4 py-2 flex items-center justify-between text-xs text-rose-800 no-print">
          <span>
            <strong>Revision Conflict:</strong> {conflictError}
          </span>
          <button
            type="button"
            onClick={loadWorkspace}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-700 text-white font-semibold hover:bg-rose-800 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" /> Reload Latest Revision
          </button>
        </div>
      )}

      {/* MS Word Ribbon Formatting Toolbar */}
      {canEdit && editor && (
        <div className="bg-slate-50 border-b border-slate-300 px-3 py-1.5 flex flex-wrap items-center gap-1 text-slate-700 no-print z-10 relative">
          {/* Outline toggle */}
          <button
            type="button"
            onClick={() => setShowOutline((v) => !v)}
            title="Toggle Document Outline"
            className={`p-1.5 border ${
              showOutline
                ? 'bg-blue-50 text-blue-700 border-blue-300'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
            } cursor-pointer`}
          >
            <ListTree className="w-3.5 h-3.5" />
          </button>

          <div className="h-5 w-px bg-slate-300 mx-0.5" />

          {/* Undo / Redo */}
          <button
            type="button"
            onClick={() => editor.chain().focus().undo().run()}
            disabled={!editor.can().undo()}
            title="Undo (Ctrl+Z)"
            className="p-1.5 hover:bg-slate-200 disabled:opacity-40 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().redo().run()}
            disabled={!editor.can().redo()}
            title="Redo (Ctrl+Y)"
            className="p-1.5 hover:bg-slate-200 disabled:opacity-40 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <div className="h-5 w-px bg-slate-300 mx-0.5" />

          {/* Paragraph / Heading Style */}
          <select
            aria-label="Heading style"
            value={
              editor.isActive('heading', { level: 1 })
                ? 'h1'
                : editor.isActive('heading', { level: 2 })
                ? 'h2'
                : editor.isActive('heading', { level: 3 })
                ? 'h3'
                : editor.isActive('heading', { level: 4 })
                ? 'h4'
                : 'p'
            }
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'p') editor.chain().focus().setParagraph().run();
              else if (v === 'h1') editor.chain().focus().toggleHeading({ level: 1 }).run();
              else if (v === 'h2') editor.chain().focus().toggleHeading({ level: 2 }).run();
              else if (v === 'h3') editor.chain().focus().toggleHeading({ level: 3 }).run();
              else if (v === 'h4') editor.chain().focus().toggleHeading({ level: 4 }).run();
            }}
            className="text-xs border border-slate-300 bg-white px-2 py-1 font-medium outline-none"
          >
            <option value="p">Normal Text</option>
            <option value="h1">Heading 1</option>
            <option value="h2">Heading 2</option>
            <option value="h3">Heading 3</option>
            <option value="h4">Heading 4</option>
          </select>

          {/* Font Family */}
          <select
            aria-label="Font family"
            value={editor.getAttributes('textStyle').fontFamily || 'Calibri'}
            onChange={(e) => editor.chain().focus().setFontFamily(e.target.value).run()}
            className="text-xs border border-slate-300 bg-white px-2 py-1 outline-none max-w-[125px]"
          >
            {FONT_FAMILIES.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>

          {/* Font Size */}
          <select
            aria-label="Font size"
            value={editor.getAttributes('textStyle').fontSize || '11pt'}
            onChange={(e) =>
              editor.chain().focus().setMark('textStyle', { fontSize: e.target.value }).run()
            }
            className="text-xs border border-slate-300 bg-white px-1.5 py-1 outline-none w-16"
          >
            {FONT_SIZES.map((sz) => (
              <option key={sz} value={sz}>
                {sz}
              </option>
            ))}
          </select>

          <div className="h-5 w-px bg-slate-300 mx-0.5" />

          {/* Inline Marks */}
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBold().run()}
            title="Bold"
            className={`p-1.5 cursor-pointer ${editor.isActive('bold') ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-200'}`}
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            title="Italic"
            className={`p-1.5 cursor-pointer ${editor.isActive('italic') ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-200'}`}
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            title="Underline"
            className={`p-1.5 cursor-pointer ${editor.isActive('underline') ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-200'}`}
          >
            <UnderlineIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleStrike().run()}
            title="Strikethrough"
            className={`p-1.5 cursor-pointer ${editor.isActive('strike') ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-200'}`}
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleSubscript().run()}
            title="Subscript"
            className={`p-1.5 cursor-pointer ${editor.isActive('subscript') ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-200'}`}
          >
            <SubscriptIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleSuperscript().run()}
            title="Superscript"
            className={`p-1.5 cursor-pointer ${editor.isActive('superscript') ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-200'}`}
          >
            <SuperscriptIcon className="w-3.5 h-3.5" />
          </button>

          {/* Text Color Swatches */}
          <div className="flex items-center gap-0.5 px-1 py-0.5 border border-slate-300 bg-white" title="Text Color">
            {TEXT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => editor.chain().focus().setColor(c).run()}
                style={{ backgroundColor: c }}
                className="w-3.5 h-3.5 border border-slate-300 cursor-pointer"
                title={`Text color ${c}`}
              />
            ))}
          </div>

          {/* Highlight Swatches */}
          <div className="flex items-center gap-0.5 px-1 py-0.5 border border-slate-300 bg-white" title="Highlight">
            <Highlighter className="w-3 h-3 text-slate-500 mr-0.5" />
            {HIGHLIGHT_COLORS.map((hc) => (
              <button
                key={hc}
                type="button"
                onClick={() => editor.chain().focus().toggleHighlight({ color: hc }).run()}
                style={{ backgroundColor: hc }}
                className="w-3.5 h-3.5 border border-slate-300 cursor-pointer"
                title={`Highlight ${hc}`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
            title="Clear Formatting"
            className="p-1.5 hover:bg-slate-200 cursor-pointer"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>

          <div className="h-5 w-px bg-slate-300 mx-0.5" />

          {/* Alignment */}
          <button
            type="button"
            onClick={() => editor.chain().focus().setTextAlign('left').run()}
            title="Align Left"
            className={`p-1.5 cursor-pointer ${editor.isActive({ textAlign: 'left' }) ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-200'}`}
          >
            <AlignLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().setTextAlign('center').run()}
            title="Align Center"
            className={`p-1.5 cursor-pointer ${editor.isActive({ textAlign: 'center' }) ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-200'}`}
          >
            <AlignCenter className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().setTextAlign('right').run()}
            title="Align Right"
            className={`p-1.5 cursor-pointer ${editor.isActive({ textAlign: 'right' }) ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-200'}`}
          >
            <AlignRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().setTextAlign('justify').run()}
            title="Justify"
            className={`p-1.5 cursor-pointer ${editor.isActive({ textAlign: 'justify' }) ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-200'}`}
          >
            <AlignJustify className="w-3.5 h-3.5" />
          </button>

          <div className="h-5 w-px bg-slate-300 mx-0.5" />

          {/* Lists & Quote */}
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            title="Bulleted List"
            className={`p-1.5 cursor-pointer ${editor.isActive('bulletList') ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-200'}`}
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            title="Numbered List"
            className={`p-1.5 cursor-pointer ${editor.isActive('orderedList') ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-200'}`}
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleTaskList().run()}
            title="Checklist"
            className={`p-1.5 cursor-pointer ${editor.isActive('taskList') ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-200'}`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            title="Blockquote"
            className={`p-1.5 cursor-pointer ${editor.isActive('blockquote') ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-200'}`}
          >
            <Quote className="w-3.5 h-3.5" />
          </button>

          <div className="h-5 w-px bg-slate-300 mx-0.5" />

          {/* Insert Objects */}
          <button
            type="button"
            onClick={() =>
              editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
            }
            title="Insert 3x3 Table"
            className="p-1.5 hover:bg-slate-200 cursor-pointer flex items-center gap-1 text-xs font-medium"
          >
            <TableIcon className="w-3.5 h-3.5" />
          </button>

          {editor.isActive('table') && (
            <div className="flex items-center gap-1 px-1.5 py-0.5 bg-blue-50 border border-blue-200 text-[13px] font-semibold text-blue-800">
              <button
                type="button"
                onClick={() => editor.chain().focus().addRowAfter().run()}
                className="px-1 hover:bg-blue-100 cursor-pointer"
                title="Add Row Below"
              >
                +Row
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().deleteRow().run()}
                className="px-1 hover:bg-blue-100 cursor-pointer"
                title="Delete Row"
              >
                -Row
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().addColumnAfter().run()}
                className="px-1 hover:bg-blue-100 cursor-pointer"
                title="Add Column Right"
              >
                +Col
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().deleteColumn().run()}
                className="px-1 hover:bg-blue-100 cursor-pointer"
                title="Delete Column"
              >
                -Col
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().deleteTable().run()}
                className="px-1 text-rose-700 hover:bg-rose-100 cursor-pointer"
                title="Delete Table"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            title="Insert Image"
            className="p-1.5 hover:bg-slate-200 cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleInsertLink}
            title="Insert Link"
            className={`p-1.5 cursor-pointer ${editor.isActive('link') ? 'bg-blue-100 text-blue-800' : 'hover:bg-slate-200'}`}
          >
            <LinkIcon className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => editor.chain().focus().insertContent({ type: 'pageBreak' }).run()}
            title="Insert Page Break"
            className="p-1.5 hover:bg-slate-200 cursor-pointer"
          >
            <SeparatorHorizontal className="w-3.5 h-3.5" />
          </button>

          {/* Page Setup Popover */}
          <div className="ml-auto flex items-center gap-2 relative">
            <button
              type="button"
              onClick={() => setShowPageSetupPanel((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Page Setup</span>
            </button>

            {showPageSetupPanel && (
              <div className="absolute right-0 top-9 w-64 bg-white border border-slate-300 shadow-xl p-3 z-30 space-y-2.5 text-xs">
                <div className="flex items-center justify-between font-bold text-slate-800 pb-1 border-b border-slate-200">
                  <span>Page Layout</span>
                  <button onClick={() => setShowPageSetupPanel(false)} className="text-slate-400 hover:text-slate-700">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Paper Size</label>
                  <select
                    value={pageSetup.pageSize}
                    onChange={(e) => {
                      setPageSetup((p) => ({ ...p, pageSize: e.target.value as 'letter' | 'a4' }));
                      setDirty(true);
                    }}
                    className="w-full border border-slate-300 px-2 py-1 bg-white"
                  >
                    <option value="letter">US Letter (8.5&quot; x 11&quot;)</option>
                    <option value="a4">A4 (210mm x 297mm)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Orientation</label>
                  <select
                    value={pageSetup.orientation}
                    onChange={(e) => {
                      setPageSetup((p) => ({
                        ...p,
                        orientation: e.target.value as 'portrait' | 'landscape',
                      }));
                      setDirty(true);
                    }}
                    className="w-full border border-slate-300 px-2 py-1 bg-white"
                  >
                    <option value="portrait">Portrait</option>
                    <option value="landscape">Landscape</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Margins</label>
                  <select
                    value={pageSetup.margins}
                    onChange={(e) => {
                      setPageSetup((p) => ({
                        ...p,
                        margins: e.target.value as 'normal' | 'narrow' | 'wide',
                      }));
                      setDirty(true);
                    }}
                    className="w-full border border-slate-300 px-2 py-1 bg-white"
                  >
                    <option value="normal">Normal (1 in)</option>
                    <option value="narrow">Narrow (0.5 in)</option>
                    <option value="wide">Wide (1.5 in)</option>
                  </select>
                </div>
              </div>
            )}

            <select
              aria-label="Zoom"
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="text-xs border border-slate-300 bg-white px-1.5 py-1 outline-none"
            >
              <option value={75}>75%</option>
              <option value={100}>100%</option>
              <option value={125}>125%</option>
              <option value={150}>150%</option>
            </select>
          </div>
        </div>
      )}

      {/* Main Split Workspace: Left Outline + Center Paginated Desk */}
      <div className="flex-1 flex overflow-hidden">
        {showOutline && (
          <aside className="w-60 bg-white border-r border-slate-300 flex flex-col no-print hidden lg:flex">
            <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Document Outline
              </span>
              <button
                type="button"
                onClick={() => setShowOutline(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
              {headings.length === 0 ? (
                <p className="text-xs text-slate-400 italic px-2 py-4">
                  Add Heading 1–4 blocks to build a navigable outline.
                </p>
              ) : (
                headings.map((h, i) => (
                  <button
                    key={`${h.pos}-${i}`}
                    type="button"
                    onClick={() => {
                      editor?.chain().focus().setTextSelection(h.pos + 1).scrollIntoView().run();
                    }}
                    style={{ paddingLeft: `${(h.level - 1) * 12 + 8}px` }}
                    className="w-full text-left py-1 pr-2 text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-700 truncate block cursor-pointer"
                  >
                    {h.text}
                  </button>
                ))
              )}
            </div>
          </aside>
        )}

        {/* Paginated Word Paper Sheet Area */}
        <main className="flex-1 overflow-auto p-4 sm:p-8 flex justify-center items-start bg-slate-200/80">
          {loading ? (
            <div className="bg-white border border-slate-300 shadow-md w-[816px] h-[900px] animate-pulse p-16" />
          ) : (
            <div
              style={{
                width: `${sheetWidthPx}px`,
                minHeight: pageSetup.orientation === 'landscape' ? '816px' : '1056px',
                padding: `${sheetPaddingPx}px`,
                transform: `scale(${zoom / 100})`,
                transformOrigin: 'top center',
              }}
              className="bg-white border border-slate-300 shadow-lg transition-all mb-16"
            >
              <EditorContent editor={editor} />
            </div>
          )}
        </main>
      </div>

      {/* Bottom MS Word Status Bar */}
      <footer className="bg-white border-t border-slate-300 px-4 py-1.5 flex items-center justify-between text-[13px] text-slate-600 no-print">
        <div className="flex items-center gap-4">
          <span>
            <strong>{wordCount}</strong> words
          </span>
          <span>
            <strong>{charCount}</strong> characters
          </span>
          <span className="uppercase">
            {pageSetup.pageSize} &bull; {pageSetup.orientation}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span>Revision r{rev}</span>
          {!canEdit && (
            <span className="text-amber-700 font-semibold flex items-center gap-1">
              <Lock className="w-3 h-3" /> Read-Only View
            </span>
          )}
        </div>
      </footer>

      {/* Version Checkpoints Modal */}
      {showVersionsModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
          <div className="bg-white border border-slate-300 shadow-2xl max-w-lg w-full flex flex-col max-h-[85vh]">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <History className="w-4 h-4 text-blue-600" />
                MS Word Version Checkpoints
              </h3>
              <button onClick={() => setShowVersionsModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {canEdit && (
                <form onSubmit={handleCommitVersion} className="bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-slate-700">Save New Version Checkpoint</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={newVersionTag}
                      onChange={(e) => setNewVersionTag(e.target.value)}
                      placeholder="Tag (e.g. v1.0)"
                      className="text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none"
                      required
                    />
                    <input
                      type="text"
                      value={newVersionComment}
                      onChange={(e) => setNewVersionComment(e.target.value)}
                      placeholder="Optional note..."
                      className="sm:col-span-2 text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={committingVer}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{committingVer ? 'Committing...' : 'Commit Version'}</span>
                  </button>
                </form>
              )}

              <div className="space-y-2">
                {versions.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-4">No version checkpoints yet.</p>
                ) : (
                  versions.map((v) => (
                    <div
                      key={v.id}
                      className="border border-slate-200 p-3 flex items-center justify-between gap-3 bg-white"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5">
                            v{v.version_tag}
                          </span>
                          <span className="text-xs text-slate-600 font-medium">
                            {v.creator_name || 'Author'}
                          </span>
                          <span className="text-[13px] text-slate-400">
                            {new Date(v.created_at).toLocaleString()}
                          </span>
                        </div>
                        {v.comment && <p className="text-xs text-slate-600 mt-1">{v.comment}</p>}
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => handleRestoreVersion(v)}
                          className="px-2.5 py-1 text-xs font-semibold text-slate-700 hover:text-blue-700 border border-slate-300 hover:border-blue-400 bg-slate-50 cursor-pointer"
                        >
                          Restore
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
