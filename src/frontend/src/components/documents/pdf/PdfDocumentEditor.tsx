import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.js?url';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bold,
  Check,
  Download,
  FileText,
  FolderInput,
  Highlighter,
  History,
  Lock,
  MousePointer,
  PenTool,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  Square,
  StickyNote,
  Trash2,
  Type,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  Document,
  DocumentVersionSnapshot,
  Organization,
  PdfAnnotationItem,
  PdfAnnotationType,
  PdfAnnotationsState,
  User,
} from '../../../types';
import { api } from '../../../api/client';

if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;
}

type StudioTool = 'select' | PdfAnnotationType;

interface PdfDocumentEditorProps {
  document: Document;
  currentUser?: User | null;
  organizations?: Organization[];
  onBack: () => void;
  onDocumentUpdated?: (doc: Document) => void;
  onOpenMoveWorkspace?: (doc: Document) => void;
  showToast?: (message: string, type?: 'success' | 'error') => void;
}

interface RenderedPageMetric {
  width: number;
  height: number;
}

const COLOR_SWATCHES = ['#0F172A', '#2563EB', '#DC2626', '#16A34A', '#FACC15', '#9333EA'];

export const PdfDocumentEditor: React.FC<PdfDocumentEditorProps> = ({
  document: initialDocument,
  currentUser,
  organizations = [],
  onBack,
  onDocumentUpdated,
  onOpenMoveWorkspace,
  showToast,
}) => {
  const [docMeta, setDocMeta] = useState<Document>(initialDocument);
  const [title, setTitle] = useState<string>(initialDocument.title);
  const [canEdit, setCanEdit] = useState<boolean>(true);
  const [rev, setRev] = useState<number>(initialDocument.rev || 1);
  const [originalPageCount, setOriginalPageCount] = useState<number>(1);
  const [annotations, setAnnotations] = useState<PdfAnnotationsState>({
    pages: [{ originalPageIndex: 0, rotation: 0 }],
    items: [],
  });

  const [activeTool, setActiveTool] = useState<StudioTool>('select');
  const [activeColor, setActiveColor] = useState<string>('#2563EB');
  const [activeFontSize, setActiveFontSize] = useState<number>(14);
  const [activeBold, setActiveBold] = useState<boolean>(false);
  const [activeStrokeWidth, setActiveStrokeWidth] = useState<number>(2);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const [scale, setScale] = useState<number>(1.15);
  const [loading, setLoading] = useState<boolean>(true);
  const [pdfReady, setPdfReady] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [dirty, setDirty] = useState<boolean>(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);

  const [pageMetrics, setPageMetrics] = useState<Record<number, RenderedPageMetric>>({});
  const pdfDocRef = useRef<any>(null);
  const canvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});
  const pageContainerRefs = useRef<Record<number, HTMLDivElement | null>>({});

  // Interactive mouse gesture state (drag-create or drag-move)
  const [interaction, setInteraction] = useState<
    | null
    | {
        mode: 'move' | 'draw_box' | 'draw_pen';
        itemId: string;
        origPageIndex: number;
        startX: number;
        startY: number;
        origItemX: number;
        origItemY: number;
      }
  >(null);

  // Version checkpoint modal
  const [showVersionsModal, setShowVersionsModal] = useState(false);
  const [versions, setVersions] = useState<DocumentVersionSnapshot[]>([]);
  const [newVersionTag, setNewVersionTag] = useState('');
  const [newVersionComment, setNewVersionComment] = useState('');
  const [committingVer, setCommittingVer] = useState(false);

  const loadWorkspace = async () => {
    try {
      setLoading(true);
      setConflictError(null);
      const res = await api.getPdfDocument(initialDocument.id);
      setDocMeta(res.document);
      setTitle(res.document.title);
      setCanEdit(res.can_edit);
      setRev(res.pdf.rev);
      setOriginalPageCount(res.pdf.original_page_count || res.pdf.page_count || 1);
      setAnnotations(res.pdf.annotations);
      setSelectedItemId(null);
      setDirty(false);

      // Load original PDF into pdfjsLib so annotations render dynamically without double-baking
      const rawUrl = api.getPdfRawUrl(initialDocument.id, {
        source: 'original',
        cacheBust: res.pdf.created_at,
      });
      const task = pdfjsLib.getDocument({
        url: rawUrl,
        cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/',
        cMapPacked: true,
      });
      const loadedPdf = await task.promise;
      pdfDocRef.current = loadedPdf;
      setPdfReady(true);
    } catch (err: any) {
      showToast?.(err.message || 'Failed to load PDF document', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, [initialDocument.id]);

  // Render visible PDF pages onto canvases whenever pages, rotations, or scale change
  useEffect(() => {
    let cancelled = false;
    const renderAllPages = async () => {
      const pdfDoc = pdfDocRef.current;
      if (!pdfDoc || !pdfReady) return;
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const metrics: Record<number, RenderedPageMetric> = {};

      for (let displayIdx = 0; displayIdx < annotations.pages.length; displayIdx++) {
        if (cancelled) return;
        const dir = annotations.pages[displayIdx];
        const pageNum = dir.originalPageIndex + 1;
        if (pageNum < 1 || pageNum > pdfDoc.numPages) continue;
        try {
          const page = await pdfDoc.getPage(pageNum);
          const totalRotation = ((page.rotate || 0) + (dir.rotation || 0)) % 360;
          const cssViewport = page.getViewport({ scale, rotation: totalRotation });
          const renderViewport = page.getViewport({ scale: scale * dpr, rotation: totalRotation });

          metrics[displayIdx] = {
            width: cssViewport.width,
            height: cssViewport.height,
          };

          const key = `${displayIdx}-${dir.originalPageIndex}-${dir.rotation}`;
          const canvas = canvasRefs.current[key];
          if (canvas) {
            canvas.width = renderViewport.width;
            canvas.height = renderViewport.height;
            canvas.style.width = `${cssViewport.width}px`;
            canvas.style.height = `${cssViewport.height}px`;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;
            }
          }
        } catch {
          // ignore transient render cancellation
        }
      }
      if (!cancelled) {
        setPageMetrics(metrics);
      }
    };

    renderAllPages();
    return () => {
      cancelled = true;
    };
  }, [pdfReady, annotations.pages, scale]);

  const handleSave = async (): Promise<number | null> => {
    if (!canEdit) return rev;
    try {
      setSaving(true);
      setConflictError(null);
      const res = await api.savePdfDocument(docMeta.id, {
        title: title.trim() || docMeta.title,
        annotations,
        expected_rev: rev,
      });
      setDocMeta(res.document);
      setAnnotations(res.annotations);
      setRev(res.rev);
      setDirty(false);
      setLastSavedAt(new Date().toLocaleTimeString());
      onDocumentUpdated?.(res.document);
      showToast?.('PDF edits saved & baked into downloadable PDF', 'success');
      return res.rev;
    } catch (err: any) {
      if (err.status === 409) {
        setConflictError(err.message || 'Another collaborator saved a newer revision.');
      }
      showToast?.(err.message || 'Failed to save PDF edits', 'error');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    let targetRev = rev;
    if (dirty && canEdit) {
      const savedRev = await handleSave();
      if (savedRev !== null) targetRev = savedRev;
    }
    window.open(
      api.getPdfRawUrl(docMeta.id, {
        source: 'current',
        download: true,
        cacheBust: targetRev,
      }),
      '_blank'
    );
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

  const getNormalizedCoords = (
    e: React.MouseEvent,
    overlayEl: HTMLElement
  ): { nx: number; ny: number } => {
    const rect = overlayEl.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { nx, ny };
  };

  const handleOverlayMouseDown = (
    e: React.MouseEvent<HTMLDivElement>,
    origPageIndex: number
  ) => {
    if (!canEdit) return;
    if (e.target !== e.currentTarget) return;

    const { nx, ny } = getNormalizedCoords(e, e.currentTarget);

    if (activeTool === 'select') {
      setSelectedItemId(null);
      return;
    }

    const newId = `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const authorName = currentUser?.name || currentUser?.username || 'Author';

    if (activeTool === 'text') {
      const textItem: PdfAnnotationItem = {
        id: newId,
        type: 'text',
        pageIndex: origPageIndex,
        x: nx,
        y: ny,
        text: 'New text',
        fontSize: activeFontSize,
        fontWeight: activeBold ? 'bold' : 'normal',
        color: activeColor === '#FACC15' ? '#0F172A' : activeColor,
        author: authorName,
        createdAt: new Date().toISOString(),
      };
      setAnnotations((prev) => ({ ...prev, items: [...prev.items, textItem] }));
      setSelectedItemId(newId);
      setActiveTool('select');
      setDirty(true);
      return;
    }

    if (activeTool === 'note') {
      const noteItem: PdfAnnotationItem = {
        id: newId,
        type: 'note',
        pageIndex: origPageIndex,
        x: Math.min(0.74, nx),
        y: Math.min(0.85, ny),
        width: 0.24,
        text: 'Add comment...',
        color: '#F59E0B',
        author: authorName,
        createdAt: new Date().toISOString(),
      };
      setAnnotations((prev) => ({ ...prev, items: [...prev.items, noteItem] }));
      setSelectedItemId(newId);
      setActiveTool('select');
      setDirty(true);
      return;
    }

    if (activeTool === 'highlight' || activeTool === 'rect') {
      const boxItem: PdfAnnotationItem = {
        id: newId,
        type: activeTool,
        pageIndex: origPageIndex,
        x: nx,
        y: ny,
        width: 0.02,
        height: 0.02,
        color: activeTool === 'highlight' ? (activeColor === '#0F172A' ? '#FACC15' : activeColor) : activeColor,
        opacity: activeTool === 'highlight' ? 0.38 : 0.9,
        strokeWidth: activeStrokeWidth,
        author: authorName,
      };
      setAnnotations((prev) => ({ ...prev, items: [...prev.items, boxItem] }));
      setSelectedItemId(newId);
      setInteraction({
        mode: 'draw_box',
        itemId: newId,
        origPageIndex,
        startX: nx,
        startY: ny,
        origItemX: nx,
        origItemY: ny,
      });
      setDirty(true);
      return;
    }

    if (activeTool === 'drawing') {
      const drawItem: PdfAnnotationItem = {
        id: newId,
        type: 'drawing',
        pageIndex: origPageIndex,
        x: nx,
        y: ny,
        color: activeColor,
        strokeWidth: activeStrokeWidth,
        opacity: 0.9,
        points: [{ x: nx, y: ny }],
        author: authorName,
      };
      setAnnotations((prev) => ({ ...prev, items: [...prev.items, drawItem] }));
      setSelectedItemId(newId);
      setInteraction({
        mode: 'draw_pen',
        itemId: newId,
        origPageIndex,
        startX: nx,
        startY: ny,
        origItemX: nx,
        origItemY: ny,
      });
      setDirty(true);
    }
  };

  const handleOverlayMouseMove = (
    e: React.MouseEvent<HTMLDivElement>,
    origPageIndex: number
  ) => {
    if (!interaction || interaction.origPageIndex !== origPageIndex) return;
    const { nx, ny } = getNormalizedCoords(e, e.currentTarget);

    if (interaction.mode === 'move') {
      const dx = nx - interaction.startX;
      const dy = ny - interaction.startY;
      setAnnotations((prev) => ({
        ...prev,
        items: prev.items.map((it) =>
          it.id === interaction.itemId
            ? {
                ...it,
                x: Math.max(0, Math.min(0.95, interaction.origItemX + dx)),
                y: Math.max(0, Math.min(0.95, interaction.origItemY + dy)),
              }
            : it
        ),
      }));
      setDirty(true);
    } else if (interaction.mode === 'draw_box') {
      const minX = Math.min(interaction.startX, nx);
      const minY = Math.min(interaction.startY, ny);
      const w = Math.max(0.02, Math.abs(nx - interaction.startX));
      const h = Math.max(0.015, Math.abs(ny - interaction.startY));
      setAnnotations((prev) => ({
        ...prev,
        items: prev.items.map((it) =>
          it.id === interaction.itemId ? { ...it, x: minX, y: minY, width: w, height: h } : it
        ),
      }));
    } else if (interaction.mode === 'draw_pen') {
      setAnnotations((prev) => ({
        ...prev,
        items: prev.items.map((it) =>
          it.id === interaction.itemId
            ? { ...it, points: [...(it.points || []), { x: nx, y: ny }] }
            : it
        ),
      }));
    }
  };

  const handleOverlayMouseUp = () => {
    if (interaction) {
      setInteraction(null);
    }
  };

  const updateItem = (id: string, patch: Partial<PdfAnnotationItem>) => {
    setAnnotations((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    }));
    setDirty(true);
  };

  const deleteItem = (id: string) => {
    setAnnotations((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.id !== id),
    }));
    if (selectedItemId === id) setSelectedItemId(null);
    setDirty(true);
  };

  // Page Operations: Rotate, Move Up/Down, Delete, Reset
  const rotatePage = (displayIdx: number) => {
    if (!canEdit) return;
    setAnnotations((prev) => ({
      ...prev,
      pages: prev.pages.map((p, i) =>
        i === displayIdx ? { ...p, rotation: (p.rotation + 90) % 360 } : p
      ),
    }));
    setDirty(true);
  };

  const movePage = (displayIdx: number, delta: -1 | 1) => {
    if (!canEdit) return;
    const targetIdx = displayIdx + delta;
    if (targetIdx < 0 || targetIdx >= annotations.pages.length) return;
    setAnnotations((prev) => {
      const nextPages = [...prev.pages];
      const [moved] = nextPages.splice(displayIdx, 1);
      nextPages.splice(targetIdx, 0, moved);
      return { ...prev, pages: nextPages };
    });
    setDirty(true);
  };

  const removePage = (displayIdx: number) => {
    if (!canEdit || annotations.pages.length <= 1) return;
    setAnnotations((prev) => ({
      ...prev,
      pages: prev.pages.filter((_, i) => i !== displayIdx),
    }));
    setDirty(true);
  };

  const resetAllPages = () => {
    if (!canEdit) return;
    const restored = Array.from({ length: originalPageCount }, (_, i) => ({
      originalPageIndex: i,
      rotation: 0,
    }));
    setAnnotations((prev) => ({ ...prev, pages: restored }));
    setDirty(true);
  };

  const loadVersions = async () => {
    try {
      const res = await api.listDocumentVersions(docMeta.id);
      setVersions(res.versions || []);
    } catch {
      setVersions([]);
    }
  };

  const handleCommitVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVersionTag.trim()) return;
    try {
      setCommittingVer(true);
      if (dirty) await handleSave();
      await api.commitDocumentVersion(docMeta.id, {
        version_tag: newVersionTag.trim(),
        comment: newVersionComment.trim() || undefined,
      });
      setNewVersionTag('');
      setNewVersionComment('');
      await loadVersions();
      showToast?.('PDF version checkpoint saved', 'success');
    } catch (err: any) {
      showToast?.(err.message || 'Failed to commit PDF version', 'error');
    } finally {
      setCommittingVer(false);
    }
  };

  const handleRestoreVersion = async (ver: DocumentVersionSnapshot) => {
    if (!window.confirm(`Restore PDF version "${ver.version_tag}"?`)) return;
    try {
      await api.restoreDocumentVersion(docMeta.id, ver.id);
      setShowVersionsModal(false);
      await loadWorkspace();
      showToast?.(`Restored PDF version "${ver.version_tag}"`, 'success');
    } catch (err: any) {
      showToast?.(err.message || 'Failed to restore PDF version', 'error');
    }
  };

  const selectedItem = annotations.items.find((it) => it.id === selectedItemId) || null;
  const docOrg = organizations.find((o) => o.id === (docMeta.organization_id || docMeta.team_id));
  const isPersonalWorkspace =
    !docMeta.organization_id ||
    (currentUser?.username && docOrg?.name === `${currentUser.username}_workspace`) ||
    docMeta.document_type === 'personal';

  return (
    <div className="flex flex-col h-screen bg-slate-200 text-slate-900 overflow-hidden">
      {/* Header Bar */}
      <header className="bg-white border-b border-slate-300 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 z-20">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            data-testid="pdf-back-btn"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 border border-slate-300 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Documents</span>
          </button>

          <div className="flex items-center gap-2 min-w-0 flex-1 max-w-xl">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[12px] font-bold bg-rose-700 text-white uppercase tracking-wider flex-shrink-0">
              <FileText className="w-3 h-3" />
              PDF
            </span>
            <input
              type="text"
              value={title}
              disabled={!canEdit}
              data-testid="pdf-title-input"
              onChange={(e) => {
                setTitle(e.target.value);
                setDirty(true);
              }}
              className="text-sm font-bold text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-rose-600 focus:bg-white px-2 py-1 outline-none w-full truncate"
            />
          </div>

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

        <div className="flex items-center gap-2 flex-wrap">
          {lastSavedAt && !dirty && (
            <span className="text-[13px] text-emerald-700 font-medium flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> Saved {lastSavedAt}
            </span>
          )}
          {dirty && canEdit && (
            <span className="text-[13px] text-amber-700 font-semibold">Unsaved edits</span>
          )}

          {onOpenMoveWorkspace && (
            <button
              type="button"
              onClick={() => onOpenMoveWorkspace(docMeta)}
              data-testid="pdf-share-workspace-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 cursor-pointer"
            >
              <FolderInput className="w-3.5 h-3.5" />
              <span>Share / Workspace</span>
            </button>
          )}

          <button
            type="button"
            onClick={async () => {
              setShowVersionsModal(true);
              await loadVersions();
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            <span>Versions</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            data-testid="pdf-download-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-rose-600" />
            <span>Download .pdf</span>
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              data-testid="pdf-save-btn"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 border border-rose-700 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save PDF'}</span>
            </button>
          )}
        </div>
      </header>

      {conflictError && (
        <div className="bg-rose-50 border-b border-rose-300 px-4 py-2 flex items-center justify-between text-xs text-rose-800">
          <span>
            <strong>Revision Conflict:</strong> {conflictError}
          </span>
          <button
            type="button"
            onClick={loadWorkspace}
            className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-700 text-white font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" /> Reload Latest
          </button>
        </div>
      )}

      {/* PDF Studio Annotation & Zoom Toolbar */}
      <div className="bg-slate-50 border-b border-slate-300 px-3 py-1.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-700 z-10">
        {canEdit && (
          <>
            <button
              type="button"
              onClick={() => setActiveTool('select')}
              data-testid="pdf-tool-select"
              className={`inline-flex items-center gap-1 px-2.5 py-1 border font-semibold cursor-pointer ${
                activeTool === 'select'
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <MousePointer className="w-3.5 h-3.5" /> Select
            </button>

            <button
              type="button"
              onClick={() => setActiveTool('text')}
              data-testid="pdf-tool-text"
              className={`inline-flex items-center gap-1 px-2.5 py-1 border font-semibold cursor-pointer ${
                activeTool === 'text'
                  ? 'bg-blue-600 text-white border-blue-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Type className="w-3.5 h-3.5" /> Add Text
            </button>

            <button
              type="button"
              onClick={() => setActiveTool('highlight')}
              data-testid="pdf-tool-highlight"
              className={`inline-flex items-center gap-1 px-2.5 py-1 border font-semibold cursor-pointer ${
                activeTool === 'highlight'
                  ? 'bg-amber-500 text-white border-amber-600'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Highlighter className="w-3.5 h-3.5" /> Highlight
            </button>

            <button
              type="button"
              onClick={() => setActiveTool('drawing')}
              data-testid="pdf-tool-drawing"
              className={`inline-flex items-center gap-1 px-2.5 py-1 border font-semibold cursor-pointer ${
                activeTool === 'drawing'
                  ? 'bg-rose-600 text-white border-rose-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <PenTool className="w-3.5 h-3.5" /> Draw / Sign
            </button>

            <button
              type="button"
              onClick={() => setActiveTool('rect')}
              data-testid="pdf-tool-rect"
              className={`inline-flex items-center gap-1 px-2.5 py-1 border font-semibold cursor-pointer ${
                activeTool === 'rect'
                  ? 'bg-indigo-600 text-white border-indigo-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <Square className="w-3.5 h-3.5" /> Box
            </button>

            <button
              type="button"
              onClick={() => setActiveTool('note')}
              data-testid="pdf-tool-note"
              className={`inline-flex items-center gap-1 px-2.5 py-1 border font-semibold cursor-pointer ${
                activeTool === 'note'
                  ? 'bg-amber-600 text-white border-amber-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <StickyNote className="w-3.5 h-3.5" /> Note
            </button>

            <div className="h-5 w-px bg-slate-300 mx-1" />

            {/* Color Swatches */}
            <div className="flex items-center gap-1 px-1.5 py-1 bg-white border border-slate-300">
              {COLOR_SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setActiveColor(c);
                    if (selectedItem) updateItem(selectedItem.id, { color: c });
                  }}
                  style={{ backgroundColor: c }}
                  className={`w-4 h-4 border cursor-pointer ${
                    activeColor === c ? 'ring-2 ring-blue-600 border-white' : 'border-slate-300'
                  }`}
                  title={`Color ${c}`}
                />
              ))}
            </div>

            {/* Text Size & Bold */}
            <select
              aria-label="PDF text size"
              value={selectedItem?.fontSize || activeFontSize}
              onChange={(e) => {
                const sz = Number(e.target.value);
                setActiveFontSize(sz);
                if (selectedItem) updateItem(selectedItem.id, { fontSize: sz });
              }}
              className="border border-slate-300 bg-white px-2 py-1 outline-none"
            >
              {[10, 12, 14, 16, 18, 22, 28].map((s) => (
                <option key={s} value={s}>
                  {s}px
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                const next = !(selectedItem ? selectedItem.fontWeight === 'bold' : activeBold);
                setActiveBold(next);
                if (selectedItem) updateItem(selectedItem.id, { fontWeight: next ? 'bold' : 'normal' });
              }}
              className={`p-1.5 border cursor-pointer ${
                (selectedItem ? selectedItem.fontWeight === 'bold' : activeBold)
                  ? 'bg-blue-100 text-blue-800 border-blue-300'
                  : 'bg-white border-slate-300 hover:bg-slate-100'
              }`}
              title="Bold Text"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>

            {selectedItem && (
              <button
                type="button"
                onClick={() => deleteItem(selectedItem.id)}
                className="inline-flex items-center gap-1 px-2 py-1 text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-300 font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete Item
              </button>
            )}
          </>
        )}

        {/* Right Zoom Controls */}
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.65, Number((s - 0.15).toFixed(2))))}
            className="p-1 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="px-2 font-semibold text-slate-700 min-w-[48px] text-center">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.2, Number((s + 0.15).toFixed(2))))}
            className="p-1 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Studio Body: Left Page Manager + Center PDF Canvas Stack */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Page Operations Sidebar */}
        <aside className="w-56 bg-white border-r border-slate-300 flex flex-col hidden md:flex">
          <div className="px-3 py-2.5 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Pages ({annotations.pages.length})
            </span>
            {canEdit && (
              <button
                type="button"
                onClick={resetAllPages}
                title="Reset page order & rotations"
                className="text-xs text-slate-500 hover:text-blue-600 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {annotations.pages.map((dir, idx) => {
              const countOnPage = annotations.items.filter(
                (it) => it.pageIndex === dir.originalPageIndex
              ).length;
              return (
                <div
                  key={`${idx}-${dir.originalPageIndex}`}
                  className="border border-slate-300 bg-slate-50 p-2.5 space-y-2 hover:border-blue-400"
                >
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() =>
                        pageContainerRefs.current[idx]?.scrollIntoView({ behavior: 'smooth' })
                      }
                      className="text-xs font-bold text-slate-800 hover:text-blue-700 cursor-pointer"
                    >
                      Page {idx + 1}{' '}
                      {dir.originalPageIndex !== idx && (
                        <span className="text-[12px] text-slate-400 font-normal">
                          (orig #{dir.originalPageIndex + 1})
                        </span>
                      )}
                    </button>
                    {dir.rotation > 0 && (
                      <span className="text-[12px] font-semibold px-1.5 py-0.5 bg-amber-100 text-amber-800">
                        {dir.rotation}°
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[13px] text-slate-500">
                    <span>{countOnPage} annotations</span>
                    {canEdit && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => rotatePage(idx)}
                          title="Rotate 90°"
                          className="p-1 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        >
                          <RotateCw className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePage(idx, -1)}
                          title="Move Page Up"
                          className="p-1 hover:bg-slate-200 text-slate-700 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === annotations.pages.length - 1}
                          onClick={() => movePage(idx, 1)}
                          title="Move Page Down"
                          className="p-1 hover:bg-slate-200 text-slate-700 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        {annotations.pages.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removePage(idx)}
                            title="Delete Page"
                            className="p-1 hover:bg-rose-100 text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Center PDF Pages Stack */}
        <main className="flex-1 overflow-auto p-6 flex flex-col items-center gap-8 bg-slate-200">
          {loading ? (
            <div className="bg-white border border-slate-300 shadow-md w-[720px] h-[920px] animate-pulse" />
          ) : (
            annotations.pages.map((dir, displayIdx) => {
              const canvasKey = `${displayIdx}-${dir.originalPageIndex}-${dir.rotation}`;
              const metric = pageMetrics[displayIdx] || { width: 720, height: 930 };
              const pageItems = annotations.items.filter(
                (it) => it.pageIndex === dir.originalPageIndex
              );

              return (
                <div
                  key={canvasKey}
                  ref={(el) => {
                    pageContainerRefs.current[displayIdx] = el;
                  }}
                  className="bg-white shadow-xl border border-slate-400 relative select-none"
                  style={{ width: `${metric.width}px`, height: `${metric.height}px` }}
                >
                  {/* Base PDF.js High-DPI Canvas */}
                  <canvas
                    ref={(el) => {
                      canvasRefs.current[canvasKey] = el;
                    }}
                    className="block pointer-events-none"
                  />

                  {/* Interactive Vector & Annotation Overlay */}
                  <div
                    data-testid={`pdf-page-overlay-${displayIdx}`}
                    onMouseDown={(e) => handleOverlayMouseDown(e, dir.originalPageIndex)}
                    onMouseMove={(e) => handleOverlayMouseMove(e, dir.originalPageIndex)}
                    onMouseUp={handleOverlayMouseUp}
                    onMouseLeave={handleOverlayMouseUp}
                    className={`absolute inset-0 ${
                      activeTool === 'select' ? 'cursor-default' : 'cursor-crosshair'
                    }`}
                  >
                    {/* SVG Freehand Drawings Layer */}
                    <svg className="absolute inset-0 w-full h-full pointer-events-none">
                      {pageItems
                        .filter((it) => it.type === 'drawing' && it.points && it.points.length > 1)
                        .map((draw) => {
                          const pts = (draw.points || [])
                            .map((pt) => `${pt.x * metric.width},${pt.y * metric.height}`)
                            .join(' ');
                          const isSel = selectedItemId === draw.id;
                          return (
                            <polyline
                              key={draw.id}
                              points={pts}
                              fill="none"
                              stroke={draw.color || '#DC2626'}
                              strokeWidth={(draw.strokeWidth || 2) + (isSel ? 1.5 : 0)}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              opacity={draw.opacity ?? 0.9}
                              className="pointer-events-auto cursor-pointer"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setSelectedItemId(draw.id);
                              }}
                            />
                          );
                        })}
                    </svg>

                    {/* Box, Highlight, Text & Sticky Note Items */}
                    {pageItems
                      .filter((it) => it.type !== 'drawing')
                      .map((item) => {
                        const isSel = selectedItemId === item.id;
                        const leftPct = `${item.x * 100}%`;
                        const topPct = `${item.y * 100}%`;

                        if (item.type === 'highlight' || item.type === 'rect') {
                          return (
                            <div
                              key={item.id}
                              onMouseDown={(ev) => {
                                ev.stopPropagation();
                                setSelectedItemId(item.id);
                                if (canEdit && activeTool === 'select') {
                                  const parent = ev.currentTarget.parentElement!;
                                  const { nx, ny } = getNormalizedCoords(ev, parent);
                                  setInteraction({
                                    mode: 'move',
                                    itemId: item.id,
                                    origPageIndex: dir.originalPageIndex,
                                    startX: nx,
                                    startY: ny,
                                    origItemX: item.x,
                                    origItemY: item.y,
                                  });
                                }
                              }}
                              style={{
                                left: leftPct,
                                top: topPct,
                                width: `${(item.width ?? 0.2) * 100}%`,
                                height: `${(item.height ?? 0.05) * 100}%`,
                                backgroundColor:
                                  item.type === 'highlight' ? item.color || '#FACC15' : 'transparent',
                                opacity: item.type === 'highlight' ? item.opacity ?? 0.38 : 1,
                                border:
                                  item.type === 'rect'
                                    ? `${item.strokeWidth ?? 2}px solid ${item.color || '#2563EB'}`
                                    : isSel
                                    ? '2px dashed #1D4ED8'
                                    : 'none',
                              }}
                              className={`absolute cursor-move ${
                                isSel ? 'ring-2 ring-blue-600' : ''
                              }`}
                            />
                          );
                        }

                        if (item.type === 'text') {
                          return (
                            <div
                              key={item.id}
                              onMouseDown={(ev) => {
                                ev.stopPropagation();
                                setSelectedItemId(item.id);
                                if (
                                  canEdit &&
                                  activeTool === 'select' &&
                                  (ev.target as HTMLElement).tagName !== 'TEXTAREA'
                                ) {
                                  const parent = ev.currentTarget.parentElement!;
                                  const { nx, ny } = getNormalizedCoords(ev, parent);
                                  setInteraction({
                                    mode: 'move',
                                    itemId: item.id,
                                    origPageIndex: dir.originalPageIndex,
                                    startX: nx,
                                    startY: ny,
                                    origItemX: item.x,
                                    origItemY: item.y,
                                  });
                                }
                              }}
                              style={{ left: leftPct, top: topPct }}
                              className={`absolute group ${
                                isSel
                                  ? 'ring-2 ring-blue-600 bg-white/85'
                                  : 'hover:ring-1 hover:ring-blue-400 bg-transparent'
                              }`}
                            >
                              {canEdit && isSel && (
                                <div className="bg-blue-600 text-white text-[11.5px] px-1.5 py-0.5 flex items-center justify-between cursor-move">
                                  <span>Drag</span>
                                  <button
                                    type="button"
                                    onClick={() => deleteItem(item.id)}
                                    className="ml-2 hover:text-rose-200 cursor-pointer"
                                  >
                                    ×
                                  </button>
                                </div>
                              )}
                              <textarea
                                value={item.text || ''}
                                readOnly={!canEdit}
                                onChange={(ev) => updateItem(item.id, { text: ev.target.value })}
                                rows={Math.max(1, (item.text || '').split('\n').length)}
                                style={{
                                  fontSize: `${(item.fontSize || 14) * scale}px`,
                                  fontWeight: item.fontWeight || 'normal',
                                  color: item.color || '#0F172A',
                                  minWidth: '120px',
                                }}
                                className="bg-transparent outline-none px-1 py-0.5 resize leading-snug block"
                              />
                            </div>
                          );
                        }

                        // Sticky Note
                        return (
                          <div
                            key={item.id}
                            onMouseDown={(ev) => {
                              ev.stopPropagation();
                              setSelectedItemId(item.id);
                              if (
                                canEdit &&
                                activeTool === 'select' &&
                                (ev.target as HTMLElement).tagName !== 'TEXTAREA'
                              ) {
                                const parent = ev.currentTarget.parentElement!;
                                const { nx, ny } = getNormalizedCoords(ev, parent);
                                setInteraction({
                                  mode: 'move',
                                  itemId: item.id,
                                  origPageIndex: dir.originalPageIndex,
                                  startX: nx,
                                  startY: ny,
                                  origItemX: item.x,
                                  origItemY: item.y,
                                });
                              }
                            }}
                            style={{ left: leftPct, top: topPct, width: '190px' }}
                            className={`absolute bg-amber-100 border border-amber-400 shadow-md ${
                              isSel ? 'ring-2 ring-blue-600' : ''
                            }`}
                          >
                            <div className="bg-amber-300/80 px-2 py-1 text-[12px] font-bold text-amber-950 flex items-center justify-between cursor-move">
                              <span className="truncate">{item.author || 'Note'}</span>
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => deleteItem(item.id)}
                                  className="text-amber-900 hover:text-rose-700 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                            <textarea
                              value={item.text || ''}
                              readOnly={!canEdit}
                              onChange={(ev) => updateItem(item.id, { text: ev.target.value })}
                              rows={3}
                              className="w-full p-1.5 text-xs bg-amber-50 text-slate-800 outline-none resize-none block"
                            />
                          </div>
                        );
                      })}
                  </div>
                </div>
              );
            })
          )}
        </main>
      </div>

      {/* Footer Status Bar */}
      <footer className="bg-white border-t border-slate-300 px-4 py-1.5 flex items-center justify-between text-[13px] text-slate-600">
        <div className="flex items-center gap-4">
          <span>
            <strong>{annotations.pages.length}</strong> active pages
          </span>
          <span>
            <strong>{annotations.items.length}</strong> placed annotations
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span>Revision r{rev}</span>
          {!canEdit && (
            <span className="text-amber-700 font-semibold flex items-center gap-1">
              <Lock className="w-3 h-3" /> Read-Only
            </span>
          )}
        </div>
      </footer>

      {/* Version Checkpoints Modal */}
      {showVersionsModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-300 shadow-2xl max-w-lg w-full flex flex-col max-h-[85vh]">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <History className="w-4 h-4 text-rose-600" />
                PDF Version Checkpoints
              </h3>
              <button onClick={() => setShowVersionsModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              {canEdit && (
                <form onSubmit={handleCommitVersion} className="bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-slate-700">Save PDF Checkpoint</div>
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
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{committingVer ? 'Committing...' : 'Commit Version'}</span>
                  </button>
                </form>
              )}
              <div className="space-y-2">
                {versions.map((v) => (
                  <div
                    key={v.id}
                    className="border border-slate-200 p-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <span className="text-xs font-bold text-rose-800 bg-rose-50 border border-rose-200 px-2 py-0.5 mr-2">
                        v{v.version_tag}
                      </span>
                      <span className="text-xs text-slate-600">{v.creator_name}</span>
                      {v.comment && <p className="text-xs text-slate-500 mt-1">{v.comment}</p>}
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => handleRestoreVersion(v)}
                        className="px-2.5 py-1 text-xs font-semibold border border-slate-300 hover:border-rose-500 cursor-pointer"
                      >
                        Restore
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
