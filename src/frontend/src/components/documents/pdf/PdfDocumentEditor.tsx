import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.js?url';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Bold,
  BringToFront,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  Download,
  Eraser,
  EyeOff,
  FilePlus,
  FileText,
  FolderInput,
  Highlighter,
  History,
  Image as ImageIcon,
  Italic,
  KeyRound,
  List,
  Lock,
  Merge,
  Minus,
  MousePointer,
  PenTool,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  Scissors,
  Search,
  SendToBack,
  Settings2,
  Square,
  Stamp,
  StickyNote,
  TextCursorInput,
  Trash2,
  Type,
  Underline,
  Undo2,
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
  PdfDocumentSettings,
  PdfFontFamily,
  PdfPageBackground,
  PdfPageDirective,
  PdfTextAlign,
  User,
} from '../../../types';
import { api } from '../../../api/client';
import { PdfSignatureModal } from './PdfSignatureModal';
import { PdfDocumentSettingsModal } from './PdfDocumentSettingsModal';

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
const STAMP_PRESETS = ['APPROVED', 'DRAFT', 'CONFIDENTIAL', 'FINAL', 'REVIEWED', 'REJECTED'];
const MAX_HISTORY = 50;

function makePageId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function getDirectiveId(dir: PdfPageDirective, fallbackIdx: number): string {
  return dir.id || (dir.source === 'blank' ? `blank-${fallbackIdx}` : `orig-${dir.originalPageIndex}`);
}

function itemBelongsToPage(item: PdfAnnotationItem, dir: PdfPageDirective, dirIdx: number): boolean {
  const pid = getDirectiveId(dir, dirIdx);
  if (item.pageId) {
    return item.pageId === pid;
  }
  return dir.source !== 'blank' && item.pageIndex === dir.originalPageIndex;
}

function getBlankPageMetric(dir: PdfPageDirective, scale: number): RenderedPageMetric {
  const baseW = dir.width || 612;
  const baseH = dir.height || 792;
  const isRotated = (dir.rotation || 0) % 180 !== 0;
  return {
    width: (isRotated ? baseH : baseW) * scale,
    height: (isRotated ? baseW : baseH) * scale,
  };
}

function getBlankBackgroundStyle(
  background: PdfPageBackground | undefined,
  scale: number
): React.CSSProperties {
  if (background === 'lined') {
    const spacing = Math.max(12, Math.round(28 * scale));
    const marginX = Math.round(60 * scale);
    return {
      backgroundColor: '#FFFFFF',
      backgroundImage: `linear-gradient(to right, transparent ${marginX - 1}px, #f3c2c2 ${marginX - 1}px, #f3c2c2 ${marginX}px, transparent ${marginX}px), repeating-linear-gradient(to bottom, transparent 0px, transparent ${spacing - 1}px, #d6e0ed ${spacing - 1}px, #d6e0ed ${spacing}px)`,
      backgroundPosition: `0 ${Math.round(56 * scale)}px`,
    };
  }
  if (background === 'grid') {
    const step = Math.max(10, Math.round(24 * scale));
    return {
      backgroundColor: '#FFFFFF',
      backgroundImage: `linear-gradient(to right, #d6e0ed 1px, transparent 1px), linear-gradient(to bottom, #d6e0ed 1px, transparent 1px)`,
      backgroundSize: `${step}px ${step}px`,
    };
  }
  return { backgroundColor: '#FFFFFF' };
}

function replacePageTokens(text: string | undefined, pageNum: number, total: number): string {
  if (!text) return '';
  return text.replace(/\{page\}/gi, String(pageNum)).replace(/\{total\}/gi, String(total));
}

function cssFontFamily(family?: PdfFontFamily): string {
  if (family === 'times') return '"Times New Roman", Times, Georgia, serif';
  if (family === 'courier') return '"Courier New", Courier, monospace';
  return 'Helvetica, Arial, sans-serif';
}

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
    pages: [{ id: 'orig-0', source: 'original', originalPageIndex: 0, rotation: 0 }],
    items: [],
    settings: {},
  });

  // Undo / Redo history stacks
  const [past, setPast] = useState<PdfAnnotationsState[]>([]);
  const [future, setFuture] = useState<PdfAnnotationsState[]>([]);
  const annotationsRef = useRef<PdfAnnotationsState>(annotations);
  annotationsRef.current = annotations;

  const [activeTool, setActiveTool] = useState<StudioTool>('select');
  const [activeColor, setActiveColor] = useState<string>('#2563EB');
  const [activeFontFamily, setActiveFontFamily] = useState<PdfFontFamily>('helvetica');
  const [activeFontSize, setActiveFontSize] = useState<number>(14);
  const [activeBold, setActiveBold] = useState<boolean>(false);
  const [activeItalic, setActiveItalic] = useState<boolean>(false);
  const [activeUnderline, setActiveUnderline] = useState<boolean>(false);
  const [activeAlign, setActiveAlign] = useState<PdfTextAlign>('left');
  const [activeStrokeWidth, setActiveStrokeWidth] = useState<number>(2);
  const [activeStampPreset, setActiveStampPreset] = useState<string>('APPROVED');
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [activePageIdx, setActivePageIdx] = useState<number>(0);
  const [newPageBackground, setNewPageBackground] = useState<PdfPageBackground>('blank');

  const [scale, setScale] = useState<number>(1.15);
  const [loading, setLoading] = useState<boolean>(true);
  const [pdfReady, setPdfReady] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [dirty, setDirty] = useState<boolean>(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);

  const [pageMetrics, setPageMetrics] = useState<Record<string, RenderedPageMetric>>({});
  const pdfDocRef = useRef<any>(null);
  const canvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});
  const pageContainerRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const mergeInputRef = useRef<HTMLInputElement | null>(null);

  // Interactive mouse gesture state
  const [interaction, setInteraction] = useState<
    | null
    | {
        mode: 'move' | 'resize' | 'draw_box' | 'draw_line' | 'draw_pen';
        itemId: string;
        pageId: string;
        startX: number;
        startY: number;
        origItemX: number;
        origItemY: number;
        origItemW: number;
        origItemH: number;
      }
  >(null);
  const preGestureSnapshotRef = useRef<PdfAnnotationsState | null>(null);

  // Modals
  const [showVersionsModal, setShowVersionsModal] = useState(false);
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showExtractModal, setShowExtractModal] = useState(false);
  const [extractRange, setExtractRange] = useState('1');
  const [showProtectModal, setShowProtectModal] = useState(false);
  const [protectPassword, setProtectPassword] = useState('');
  const [protecting, setProtecting] = useState(false);
  const [merging, setMerging] = useState(false);

  // Search & Text Layer
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [pageTexts, setPageTexts] = useState<Record<number, string>>({});
  const [searchHitIdx, setSearchHitIdx] = useState(0);
  const [selectTextMode, setSelectTextMode] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [versions, setVersions] = useState<DocumentVersionSnapshot[]>([]);
  const [newVersionTag, setNewVersionTag] = useState('');
  const [newVersionComment, setNewVersionComment] = useState('');
  const [committingVer, setCommittingVer] = useState(false);

  const pushHistory = (snapshot: PdfAnnotationsState) => {
    setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snapshot]);
    setFuture([]);
  };

  const commitAnnotations = (
    updater: (prev: PdfAnnotationsState) => PdfAnnotationsState
  ) => {
    const prev = annotationsRef.current;
    const next = updater(prev);
    pushHistory(prev);
    setAnnotations(next);
    setDirty(true);
  };

  const handleUndo = () => {
    if (!canEdit || past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((prev) => prev.slice(0, -1));
    setFuture((prev) => [annotationsRef.current, ...prev.slice(0, MAX_HISTORY - 1)]);
    setAnnotations(previous);
    setDirty(true);
    setSelectedItemId(null);
  };

  const handleRedo = () => {
    if (!canEdit || future.length === 0) return;
    const next = future[0];
    setFuture((prev) => prev.slice(1));
    setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), annotationsRef.current]);
    setAnnotations(next);
    setDirty(true);
    setSelectedItemId(null);
  };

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
      setPast([]);
      setFuture([]);
      setSelectedItemId(null);
      setDirty(false);

      const rawUrl = api.getPdfRawUrl(initialDocument.id, {
        source: 'original',
        cacheBust: `${res.pdf.created_at}-${res.pdf.rev}`,
      });
      const task = pdfjsLib.getDocument({
        url: rawUrl,
        cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/cmaps/',
        cMapPacked: true,
      });
      const loadedPdf = await task.promise;
      pdfDocRef.current = loadedPdf;
      setPdfReady(true);

      // Extract plain text per original page for instant Ctrl+F search
      const extracted: Record<number, string> = {};
      for (let p = 1; p <= loadedPdf.numPages; p++) {
        try {
          const pg = await loadedPdf.getPage(p);
          const tc = await pg.getTextContent();
          extracted[p - 1] = tc.items.map((it: any) => it.str || '').join(' ');
        } catch {
          extracted[p - 1] = '';
        }
      }
      setPageTexts(extracted);
    } catch (err: any) {
      showToast?.(err.message || 'Failed to load PDF document', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, [initialDocument.id]);

  // Render visible PDF pages onto canvases
  useEffect(() => {
    let cancelled = false;
    const renderAllPages = async () => {
      const pdfDoc = pdfDocRef.current;
      if (!pdfDoc || !pdfReady) return;
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const metrics: Record<string, RenderedPageMetric> = {};

      for (let displayIdx = 0; displayIdx < annotations.pages.length; displayIdx++) {
        if (cancelled) return;
        const dir = annotations.pages[displayIdx];
        const pid = getDirectiveId(dir, displayIdx);

        if (dir.source === 'blank') {
          metrics[pid] = getBlankPageMetric(dir, scale);
          continue;
        }

        const pageNum = dir.originalPageIndex + 1;
        if (pageNum < 1 || pageNum > pdfDoc.numPages) continue;
        try {
          const page = await pdfDoc.getPage(pageNum);
          const totalRotation = ((page.rotate || 0) + (dir.rotation || 0)) % 360;
          const cssViewport = page.getViewport({ scale, rotation: totalRotation });
          const renderViewport = page.getViewport({ scale: scale * dpr, rotation: totalRotation });

          metrics[pid] = {
            width: cssViewport.width,
            height: cssViewport.height,
          };

          const key = `${pid}-${dir.rotation}`;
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

  const handleMergeFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canEdit) return;
    try {
      setMerging(true);
      if (dirty) await handleSave();
      const res = await api.mergePdfDocument(docMeta.id, file);
      showToast?.(`Merged ${res.added_pages} page(s) from "${file.name}"`, 'success');
      await loadWorkspace();
    } catch (err: any) {
      showToast?.(err.message || 'Failed to merge PDF', 'error');
    } finally {
      setMerging(false);
    }
  };

  const handleExtractPages = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extractRange.trim()) return;
    if (dirty && canEdit) {
      await handleSave();
    }
    window.open(api.getPdfExtractUrl(docMeta.id, extractRange.trim()), '_blank');
    setShowExtractModal(false);
  };

  const handleProtectPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (protectPassword.length < 4) {
      showToast?.('Password must be at least 4 characters', 'error');
      return;
    }
    try {
      setProtecting(true);
      if (dirty && canEdit) {
        await handleSave();
      }
      const blob = await api.downloadProtectedPdf(docMeta.id, protectPassword);
      const url = URL.createObjectURL(blob);
      const a = window.document.createElement('a');
      a.href = url;
      a.download = `${(title || 'document').replace(/[^a-zA-Z0-9._-]+/g, '_')}_protected.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setShowProtectModal(false);
      setProtectPassword('');
      showToast?.('Password-protected PDF downloaded', 'success');
    } catch (err: any) {
      showToast?.(err.message || 'Failed to protect PDF', 'error');
    } finally {
      setProtecting(false);
    }
  };

  // Compute matching page indices for Ctrl+F search (searches both original PDF text and placed annotations)
  const searchMatches: number[] = (() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const hits: number[] = [];
    annotations.pages.forEach((dir, idx) => {
      const origTxt = dir.source !== 'blank' ? (pageTexts[dir.originalPageIndex] || '').toLowerCase() : '';
      const annTxt = annotations.items
        .filter((it) => itemBelongsToPage(it, dir, idx))
        .map((it) => it.text || '')
        .join(' ')
        .toLowerCase();
      if (origTxt.includes(q) || annTxt.includes(q)) {
        hits.push(idx);
      }
    });
    return hits;
  })();

  const jumpToSearchHit = (nextIdx: number) => {
    if (searchMatches.length === 0) return;
    const wrapped = ((nextIdx % searchMatches.length) + searchMatches.length) % searchMatches.length;
    setSearchHitIdx(wrapped);
    const pageIdx = searchMatches[wrapped];
    setActivePageIdx(pageIdx);
    pageContainerRefs.current[pageIdx]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const insertImageDataUrl = (dataUrl: string, defaultWidth = 0.28, defaultHeight = 0.14) => {
    const targetIdx = Math.min(activePageIdx, Math.max(0, annotations.pages.length - 1));
    const dir = annotations.pages[targetIdx];
    if (!dir) return;
    const pid = getDirectiveId(dir, targetIdx);
    const newId = `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nextZ = getNextZIndex(annotationsRef.current.items);

    const imgItem: PdfAnnotationItem = {
      id: newId,
      type: 'image',
      pageIndex: dir.originalPageIndex,
      pageId: pid,
      zIndex: nextZ,
      x: 0.36,
      y: 0.35,
      width: defaultWidth,
      height: defaultHeight,
      imageDataUrl: dataUrl,
      opacity: 1,
      author: currentUser?.name || currentUser?.username || 'Author',
      createdAt: new Date().toISOString(),
    };
    commitAnnotations((prev) => ({ ...prev, items: [...prev.items, imgItem] }));
    setSelectedItemId(newId);
    setActiveTool('select');
    showToast?.(`Inserted onto Page ${targetIdx + 1}`, 'success');
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        insertImageDataUrl(reader.result, 0.3, 0.2);
      }
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setShowSearchBar(true);
        setTimeout(() => searchInputRef.current?.focus(), 40);
        return;
      }

      if (!isTyping && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (!isTyping && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (!isTyping && canEdit && selectedItemId && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        deleteItem(selectedItemId);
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

  const getNextZIndex = (items: PdfAnnotationItem[]): number => {
    return items.reduce((max, it) => Math.max(max, it.zIndex ?? 0), 0) + 1;
  };

  const handleOverlayMouseDown = (
    e: React.MouseEvent<HTMLDivElement>,
    dir: PdfPageDirective,
    displayIdx: number
  ) => {
    setActivePageIdx(displayIdx);
    if (!canEdit) return;
    if (e.target !== e.currentTarget) return;

    const { nx, ny } = getNormalizedCoords(e, e.currentTarget);
    const pid = getDirectiveId(dir, displayIdx);

    if (activeTool === 'select') {
      setSelectedItemId(null);
      return;
    }

    const newId = `ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const authorName = currentUser?.name || currentUser?.username || 'Author';
    const nextZ = getNextZIndex(annotationsRef.current.items);

    if (activeTool === 'text') {
      const textItem: PdfAnnotationItem = {
        id: newId,
        type: 'text',
        pageIndex: dir.originalPageIndex,
        pageId: pid,
        zIndex: nextZ,
        x: nx,
        y: ny,
        text: 'New text',
        fontFamily: activeFontFamily,
        fontSize: activeFontSize,
        fontWeight: activeBold ? 'bold' : 'normal',
        fontStyle: activeItalic ? 'italic' : 'normal',
        textDecoration: activeUnderline ? 'underline' : 'none',
        textAlign: activeAlign,
        color: activeColor === '#FACC15' ? '#0F172A' : activeColor,
        author: authorName,
        createdAt: new Date().toISOString(),
      };
      commitAnnotations((prev) => ({ ...prev, items: [...prev.items, textItem] }));
      setSelectedItemId(newId);
      setActiveTool('select');
      return;
    }

    if (activeTool === 'stamp') {
      const stampColor =
        activeStampPreset === 'APPROVED' || activeStampPreset === 'FINAL'
          ? '#16A34A'
          : activeStampPreset === 'REVIEWED'
          ? '#2563EB'
          : '#DC2626';
      const stampItem: PdfAnnotationItem = {
        id: newId,
        type: 'stamp',
        pageIndex: dir.originalPageIndex,
        pageId: pid,
        zIndex: nextZ,
        x: Math.min(0.75, nx),
        y: Math.min(0.9, ny),
        width: 0.22,
        height: 0.055,
        text: activeStampPreset,
        color: stampColor,
        rotation: -8,
        author: authorName,
        createdAt: new Date().toISOString(),
      };
      commitAnnotations((prev) => ({ ...prev, items: [...prev.items, stampItem] }));
      setSelectedItemId(newId);
      setActiveTool('select');
      return;
    }

    if (activeTool === 'note') {
      const noteItem: PdfAnnotationItem = {
        id: newId,
        type: 'note',
        pageIndex: dir.originalPageIndex,
        pageId: pid,
        zIndex: nextZ,
        x: Math.min(0.74, nx),
        y: Math.min(0.85, ny),
        width: 0.24,
        height: 0.12,
        text: 'Add comment...',
        color: '#F59E0B',
        author: authorName,
        createdAt: new Date().toISOString(),
      };
      commitAnnotations((prev) => ({ ...prev, items: [...prev.items, noteItem] }));
      setSelectedItemId(newId);
      setActiveTool('select');
      return;
    }

    if (activeTool === 'line' || activeTool === 'arrow') {
      const lineItem: PdfAnnotationItem = {
        id: newId,
        type: activeTool,
        pageIndex: dir.originalPageIndex,
        pageId: pid,
        zIndex: nextZ,
        x: nx,
        y: ny,
        x2: nx,
        y2: ny,
        color: activeColor,
        strokeWidth: activeStrokeWidth,
        opacity: 0.95,
        author: authorName,
      };
      preGestureSnapshotRef.current = annotationsRef.current;
      setAnnotations((prev) => ({ ...prev, items: [...prev.items, lineItem] }));
      setSelectedItemId(newId);
      setInteraction({
        mode: 'draw_line',
        itemId: newId,
        pageId: pid,
        startX: nx,
        startY: ny,
        origItemX: nx,
        origItemY: ny,
        origItemW: 0,
        origItemH: 0,
      });
      setDirty(true);
      return;
    }

    if (
      activeTool === 'highlight' ||
      activeTool === 'rect' ||
      activeTool === 'ellipse' ||
      activeTool === 'whiteout' ||
      activeTool === 'redact'
    ) {
      const boxItem: PdfAnnotationItem = {
        id: newId,
        type: activeTool,
        pageIndex: dir.originalPageIndex,
        pageId: pid,
        zIndex: nextZ,
        x: nx,
        y: ny,
        width: 0.02,
        height: 0.02,
        text: activeTool === 'redact' ? 'REDACTED' : undefined,
        color:
          activeTool === 'highlight'
            ? activeColor === '#0F172A'
              ? '#FACC15'
              : activeColor
            : activeColor,
        fillColor:
          activeTool === 'whiteout'
            ? '#FFFFFF'
            : activeTool === 'redact'
            ? '#0D0D0D'
            : undefined,
        opacity: activeTool === 'highlight' ? 0.38 : 1,
        strokeWidth: activeStrokeWidth,
        author: authorName,
      };
      preGestureSnapshotRef.current = annotationsRef.current;
      setAnnotations((prev) => ({ ...prev, items: [...prev.items, boxItem] }));
      setSelectedItemId(newId);
      setInteraction({
        mode: 'draw_box',
        itemId: newId,
        pageId: pid,
        startX: nx,
        startY: ny,
        origItemX: nx,
        origItemY: ny,
        origItemW: 0.02,
        origItemH: 0.02,
      });
      setDirty(true);
      return;
    }

    if (
      activeTool === 'form_text' ||
      activeTool === 'form_checkbox' ||
      activeTool === 'form_dropdown'
    ) {
      const formItem: PdfAnnotationItem = {
        id: newId,
        type: activeTool,
        pageIndex: dir.originalPageIndex,
        pageId: pid,
        zIndex: nextZ,
        x: Math.min(0.85, nx),
        y: Math.min(0.92, ny),
        width: activeTool === 'form_checkbox' ? 0.032 : 0.28,
        height: activeTool === 'form_checkbox' ? 0.025 : 0.042,
        fieldName: `${activeTool}_${Math.floor(Math.random() * 900 + 100)}`,
        placeholder: activeTool === 'form_text' ? 'Enter text...' : undefined,
        fieldOptions: activeTool === 'form_dropdown' ? ['Option 1', 'Option 2', 'Option 3'] : undefined,
        text: activeTool === 'form_dropdown' ? 'Option 1' : '',
        checked: false,
        fontSize: 11,
        color: '#0F172A',
        author: authorName,
        createdAt: new Date().toISOString(),
      };
      commitAnnotations((prev) => ({ ...prev, items: [...prev.items, formItem] }));
      setSelectedItemId(newId);
      setActiveTool('select');
      return;
    }

    if (activeTool === 'drawing') {
      const drawItem: PdfAnnotationItem = {
        id: newId,
        type: 'drawing',
        pageIndex: dir.originalPageIndex,
        pageId: pid,
        zIndex: nextZ,
        x: nx,
        y: ny,
        color: activeColor,
        strokeWidth: activeStrokeWidth,
        opacity: 0.9,
        points: [{ x: nx, y: ny }],
        author: authorName,
      };
      preGestureSnapshotRef.current = annotationsRef.current;
      setAnnotations((prev) => ({ ...prev, items: [...prev.items, drawItem] }));
      setSelectedItemId(newId);
      setInteraction({
        mode: 'draw_pen',
        itemId: newId,
        pageId: pid,
        startX: nx,
        startY: ny,
        origItemX: nx,
        origItemY: ny,
        origItemW: 0,
        origItemH: 0,
      });
      setDirty(true);
    }
  };

  const handleOverlayMouseMove = (e: React.MouseEvent<HTMLDivElement>, pageId: string) => {
    if (!interaction || interaction.pageId !== pageId) return;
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
    } else if (interaction.mode === 'resize') {
      const dx = nx - interaction.startX;
      const dy = ny - interaction.startY;
      setAnnotations((prev) => ({
        ...prev,
        items: prev.items.map((it) =>
          it.id === interaction.itemId
            ? {
                ...it,
                width: Math.max(0.04, Math.min(1 - it.x, interaction.origItemW + dx)),
                height: Math.max(0.02, Math.min(1 - it.y, interaction.origItemH + dy)),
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
    } else if (interaction.mode === 'draw_line') {
      setAnnotations((prev) => ({
        ...prev,
        items: prev.items.map((it) =>
          it.id === interaction.itemId ? { ...it, x2: nx, y2: ny } : it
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
      if (preGestureSnapshotRef.current) {
        pushHistory(preGestureSnapshotRef.current);
        preGestureSnapshotRef.current = null;
      }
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
    commitAnnotations((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.id !== id),
    }));
    if (selectedItemId === id) setSelectedItemId(null);
  };

  const bringForward = (id: string) => {
    commitAnnotations((prev) => {
      const maxZ = prev.items.reduce((m, it) => Math.max(m, it.zIndex ?? 0), 0);
      return {
        ...prev,
        items: prev.items.map((it) => (it.id === id ? { ...it, zIndex: maxZ + 1 } : it)),
      };
    });
  };

  const sendBackward = (id: string) => {
    commitAnnotations((prev) => {
      const minZ = prev.items.reduce((m, it) => Math.min(m, it.zIndex ?? 1), 1);
      return {
        ...prev,
        items: prev.items.map((it) =>
          it.id === id ? { ...it, zIndex: Math.max(0, minZ - 1) } : it
        ),
      };
    });
  };

  const applyDocumentSettings = (nextSettings: PdfDocumentSettings) => {
    commitAnnotations((prev) => ({
      ...prev,
      settings: nextSettings,
    }));
    showToast?.('Updated watermark & header/footer settings', 'success');
  };

  // Page Operations
  const addBlankPage = (
    insertAfterIdx?: number,
    background: PdfPageBackground = newPageBackground
  ) => {
    if (!canEdit) return;
    const refDir =
      insertAfterIdx !== undefined
        ? annotations.pages[insertAfterIdx]
        : annotations.pages[annotations.pages.length - 1];
    const newPage: PdfPageDirective = {
      id: makePageId('blank'),
      source: 'blank',
      originalPageIndex: -1,
      rotation: 0,
      width: refDir?.width || 612,
      height: refDir?.height || 792,
      background,
    };
    const targetPos =
      insertAfterIdx !== undefined ? insertAfterIdx + 1 : annotations.pages.length;

    commitAnnotations((prev) => {
      const nextPages = [...prev.pages];
      nextPages.splice(targetPos, 0, newPage);
      return { ...prev, pages: nextPages };
    });

    setTimeout(() => {
      pageContainerRefs.current[targetPos]?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
    showToast?.(`Added blank ${background} page at position ${targetPos + 1}`, 'success');
  };

  const duplicatePage = (displayIdx: number) => {
    if (!canEdit) return;
    const srcDir = annotations.pages[displayIdx];
    if (!srcDir) return;
    const newId = makePageId(srcDir.source === 'blank' ? 'blank-dup' : 'orig-dup');
    const clonedDir: PdfPageDirective = { ...srcDir, id: newId };

    commitAnnotations((prev) => {
      const nextPages = [...prev.pages];
      nextPages.splice(displayIdx + 1, 0, clonedDir);
      const clonedItems: PdfAnnotationItem[] = prev.items
        .filter((it) => itemBelongsToPage(it, srcDir, displayIdx))
        .map((it) => ({
          ...it,
          id: `ann-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          pageId: newId,
          points: it.points ? it.points.map((pt) => ({ ...pt })) : undefined,
        }));
      return { ...prev, pages: nextPages, items: [...prev.items, ...clonedItems] };
    });
    showToast?.(`Duplicated page ${displayIdx + 1}`, 'success');
  };

  const rotatePage = (displayIdx: number) => {
    if (!canEdit) return;
    commitAnnotations((prev) => ({
      ...prev,
      pages: prev.pages.map((p, i) =>
        i === displayIdx ? { ...p, rotation: (p.rotation + 90) % 360 } : p
      ),
    }));
  };

  const movePage = (displayIdx: number, delta: -1 | 1) => {
    if (!canEdit) return;
    const targetIdx = displayIdx + delta;
    if (targetIdx < 0 || targetIdx >= annotations.pages.length) return;
    commitAnnotations((prev) => {
      const nextPages = [...prev.pages];
      const [moved] = nextPages.splice(displayIdx, 1);
      nextPages.splice(targetIdx, 0, moved);
      return { ...prev, pages: nextPages };
    });
  };

  const removePage = (displayIdx: number) => {
    if (!canEdit || annotations.pages.length <= 1) return;
    const targetDir = annotations.pages[displayIdx];
    commitAnnotations((prev) => ({
      ...prev,
      pages: prev.pages.filter((_, i) => i !== displayIdx),
      items: prev.items.filter((it) => !itemBelongsToPage(it, targetDir, displayIdx)),
    }));
  };

  const resetAllPages = () => {
    if (!canEdit) return;
    if (!window.confirm('Reset page order, rotations, and remove inserted blank pages?')) return;
    const restored: PdfPageDirective[] = Array.from({ length: originalPageCount }, (_, i) => ({
      id: `orig-${i}`,
      source: 'original',
      originalPageIndex: i,
      rotation: 0,
    }));
    commitAnnotations((prev) => ({ ...prev, pages: restored }));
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

  const startResize = (ev: React.MouseEvent, item: PdfAnnotationItem, pid: string) => {
    ev.stopPropagation();
    const overlay = ev.currentTarget.closest('[data-pdf-overlay="true"]') as HTMLElement | null;
    if (!overlay) return;
    const { nx, ny } = getNormalizedCoords(ev, overlay);
    preGestureSnapshotRef.current = annotationsRef.current;
    setInteraction({
      mode: 'resize',
      itemId: item.id,
      pageId: pid,
      startX: nx,
      startY: ny,
      origItemX: item.x,
      origItemY: item.y,
      origItemW: item.width ?? 0.2,
      origItemH: item.height ?? 0.08,
    });
  };

  const docSettings = annotations.settings || {};

  return (
    <div className="flex flex-col h-screen bg-slate-200 text-slate-900 overflow-hidden">
      {/* Hidden File Inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg"
        className="hidden"
        onChange={handleImageUpload}
      />
      <input
        ref={mergeInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={handleMergeFile}
      />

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
            className={`hidden lg:inline-flex items-center gap-1 text-[12px] font-bold px-2.5 py-1 border ${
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
            <span className="text-[12px] text-emerald-700 font-medium flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> Saved {lastSavedAt}
            </span>
          )}
          {dirty && canEdit && (
            <span className="text-[12px] text-amber-700 font-semibold">Unsaved edits</span>
          )}

          <button
            type="button"
            onClick={() => {
              setShowSearchBar((prev) => !prev);
              setTimeout(() => searchInputRef.current?.focus(), 40);
            }}
            data-testid="pdf-search-toggle-btn"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border cursor-pointer ${
              showSearchBar
                ? 'bg-amber-50 text-amber-800 border-amber-400'
                : 'text-slate-700 bg-white hover:bg-slate-100 border-slate-300'
            }`}
            title="Search text in PDF (Ctrl+F)"
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowProtectModal(true)}
            data-testid="pdf-protect-btn"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 cursor-pointer"
            title="Download password-protected PDF"
          >
            <KeyRound className="w-3.5 h-3.5 text-slate-600" />
          </button>

          {canEdit && (
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              data-testid="pdf-doc-settings-btn"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 cursor-pointer"
              title="Watermark, Headers & Footers"
            >
              <Settings2 className="w-3.5 h-3.5 text-slate-600" />
              <span className="hidden sm:inline">Watermark / H&amp;F</span>
            </button>
          )}

          {onOpenMoveWorkspace && (
            <button
              type="button"
              onClick={() => onOpenMoveWorkspace(docMeta)}
              data-testid="pdf-share-workspace-btn"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 cursor-pointer"
            >
              <FolderInput className="w-3.5 h-3.5" />
              <span>Share</span>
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
            <span className="hidden sm:inline">Versions</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            data-testid="pdf-download-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-rose-600" />
            <span>Download</span>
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

      {showSearchBar && (
        <div className="bg-amber-50 border-b border-amber-300 px-4 py-1.5 flex items-center gap-2 text-xs z-20">
          <Search className="w-3.5 h-3.5 text-amber-700" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchHitIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                jumpToSearchHit(e.shiftKey ? searchHitIdx - 1 : searchHitIdx + 1);
              } else if (e.key === 'Escape') {
                setShowSearchBar(false);
              }
            }}
            placeholder="Search text across pages & annotations..."
            className="border border-amber-300 bg-white px-2.5 py-1 outline-none focus:border-amber-600 w-72 max-w-full"
          />
          <span className="text-amber-900 font-semibold min-w-[85px]">
            {searchQuery.trim()
              ? searchMatches.length > 0
                ? `${searchHitIdx + 1} / ${searchMatches.length} pages`
                : 'No matches'
              : ''}
          </span>
          <button
            type="button"
            disabled={searchMatches.length === 0}
            onClick={() => jumpToSearchHit(searchHitIdx - 1)}
            className="p-1 bg-white border border-amber-300 hover:bg-amber-100 disabled:opacity-40 cursor-pointer"
            title="Previous match"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={searchMatches.length === 0}
            onClick={() => jumpToSearchHit(searchHitIdx + 1)}
            className="p-1 bg-white border border-amber-300 hover:bg-amber-100 disabled:opacity-40 cursor-pointer"
            title="Next match"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowSearchBar(false)}
            className="ml-auto p-1 text-amber-800 hover:text-amber-950 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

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

      {/* Primary Tools Toolbar */}
      <div className="bg-slate-50 border-b border-slate-300 px-3 py-1.5 flex flex-wrap items-center gap-1 text-xs text-slate-700 z-10">
        {canEdit && (
          <>
            <button
              type="button"
              onClick={handleUndo}
              disabled={past.length === 0}
              data-testid="pdf-undo-btn"
              title="Undo (Ctrl+Z)"
              className="p-1.5 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={future.length === 0}
              data-testid="pdf-redo-btn"
              title="Redo (Ctrl+Shift+Z)"
              className="p-1.5 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>

            <div className="h-5 w-px bg-slate-300 mx-0.5" />

            {[
              { id: 'select', label: 'Select', icon: MousePointer, activeCls: 'bg-slate-800 text-white border-slate-800' },
              { id: 'text', label: 'Text', icon: Type, activeCls: 'bg-blue-600 text-white border-blue-700' },
              { id: 'highlight', label: 'Highlight', icon: Highlighter, activeCls: 'bg-amber-500 text-white border-amber-600' },
              { id: 'drawing', label: 'Draw', icon: PenTool, activeCls: 'bg-rose-600 text-white border-rose-700' },
              { id: 'rect', label: 'Rect', icon: Square, activeCls: 'bg-indigo-600 text-white border-indigo-700' },
              { id: 'ellipse', label: 'Circle', icon: Circle, activeCls: 'bg-indigo-600 text-white border-indigo-700' },
              { id: 'line', label: 'Line', icon: Minus, activeCls: 'bg-indigo-600 text-white border-indigo-700' },
              { id: 'arrow', label: 'Arrow', icon: ArrowUpRight, activeCls: 'bg-indigo-600 text-white border-indigo-700' },
              { id: 'whiteout', label: 'Whiteout', icon: Eraser, activeCls: 'bg-slate-700 text-white border-slate-800' },
              { id: 'redact', label: 'Redact', icon: EyeOff, activeCls: 'bg-black text-white border-black' },
              { id: 'form_text', label: 'Input', icon: TextCursorInput, activeCls: 'bg-sky-600 text-white border-sky-700' },
              { id: 'form_checkbox', label: 'Check', icon: CheckSquare, activeCls: 'bg-sky-600 text-white border-sky-700' },
              { id: 'form_dropdown', label: 'Select Box', icon: List, activeCls: 'bg-sky-600 text-white border-sky-700' },
              { id: 'note', label: 'Note', icon: StickyNote, activeCls: 'bg-amber-600 text-white border-amber-700' },
            ].map((tool) => {
              const Icon = tool.icon;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => setActiveTool(tool.id as StudioTool)}
                  data-testid={`pdf-tool-${tool.id}`}
                  className={`inline-flex items-center gap-1 px-2 py-1 border font-semibold cursor-pointer ${
                    activeTool === tool.id
                      ? tool.activeCls
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden xl:inline">{tool.label}</span>
                </button>
              );
            })}

            <div className="h-5 w-px bg-slate-300 mx-0.5" />

            {/* Stamp preset + tool */}
            <div className="inline-flex items-center border border-slate-300 bg-white">
              <button
                type="button"
                onClick={() => setActiveTool('stamp')}
                data-testid="pdf-tool-stamp"
                className={`inline-flex items-center gap-1 px-2 py-1 font-semibold cursor-pointer ${
                  activeTool === 'stamp' ? 'bg-rose-600 text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
                title="Place Stamp"
              >
                <Stamp className="w-3.5 h-3.5" />
              </button>
              <select
                aria-label="Stamp preset"
                value={activeStampPreset}
                onChange={(e) => {
                  setActiveStampPreset(e.target.value);
                  setActiveTool('stamp');
                }}
                className="text-[11px] font-bold px-1.5 py-1 bg-white outline-none border-l border-slate-200"
              >
                {STAMP_PRESETS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            {/* Image & Signature */}
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              data-testid="pdf-insert-image-btn"
              className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-slate-300 hover:bg-slate-100 font-semibold cursor-pointer"
              title="Insert Image (PNG/JPG)"
            >
              <ImageIcon className="w-3.5 h-3.5 text-emerald-700" />
              <span className="hidden xl:inline">Image</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSignatureModal(true)}
              data-testid="pdf-open-signature-btn"
              className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-slate-300 hover:bg-slate-100 font-semibold cursor-pointer"
              title="Create or Insert Signature"
            >
              <PenTool className="w-3.5 h-3.5 text-rose-700" />
              <span className="hidden xl:inline">Sign</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectTextMode((prev) => !prev);
                setActiveTool('select');
              }}
              data-testid="pdf-text-select-toggle"
              className={`inline-flex items-center gap-1 px-2 py-1 border font-semibold cursor-pointer ${
                selectTextMode
                  ? 'bg-emerald-600 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
              title="Toggle selectable page text panel for copying"
            >
              <FileText className="w-3.5 h-3.5" />
            </button>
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
          <span className="px-2 font-semibold text-slate-700 min-w-[46px] text-center">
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

      {/* Secondary Contextual Formatting Bar */}
      {canEdit && (
        <div className="bg-white border-b border-slate-300 px-3 py-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-700 z-10">
          {/* Color Swatches */}
          <div className="flex items-center gap-1 px-1.5 py-0.5 bg-slate-50 border border-slate-200">
            {COLOR_SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setActiveColor(c);
                  if (selectedItem) {
                    commitAnnotations((prev) => ({
                      ...prev,
                      items: prev.items.map((it) =>
                        it.id === selectedItem.id ? { ...it, color: c } : it
                      ),
                    }));
                  }
                }}
                style={{ backgroundColor: c }}
                className={`w-4 h-4 border cursor-pointer ${
                  activeColor === c ? 'ring-2 ring-blue-600 border-white' : 'border-slate-300'
                }`}
                title={`Color ${c}`}
              />
            ))}
          </div>

          {/* Font Family */}
          <select
            aria-label="Font family"
            value={selectedItem?.fontFamily || activeFontFamily}
            onChange={(e) => {
              const fam = e.target.value as PdfFontFamily;
              setActiveFontFamily(fam);
              if (selectedItem) updateItem(selectedItem.id, { fontFamily: fam });
            }}
            className="border border-slate-300 bg-white px-2 py-0.5 text-[11px] outline-none"
          >
            <option value="helvetica">Helvetica</option>
            <option value="times">Times Roman</option>
            <option value="courier">Courier</option>
          </select>

          {/* Font Size */}
          <select
            aria-label="PDF text size"
            value={selectedItem?.fontSize || activeFontSize}
            onChange={(e) => {
              const sz = Number(e.target.value);
              setActiveFontSize(sz);
              if (selectedItem) updateItem(selectedItem.id, { fontSize: sz });
            }}
            className="border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] outline-none"
          >
            {[8, 10, 12, 14, 16, 18, 22, 28, 36, 48].map((s) => (
              <option key={s} value={s}>
                {s}px
              </option>
            ))}
          </select>

          {/* Bold / Italic / Underline */}
          <button
            type="button"
            onClick={() => {
              const next = !(selectedItem ? selectedItem.fontWeight === 'bold' : activeBold);
              setActiveBold(next);
              if (selectedItem) updateItem(selectedItem.id, { fontWeight: next ? 'bold' : 'normal' });
            }}
            className={`p-1 border cursor-pointer ${
              (selectedItem ? selectedItem.fontWeight === 'bold' : activeBold)
                ? 'bg-blue-100 text-blue-800 border-blue-300'
                : 'bg-white border-slate-300 hover:bg-slate-100'
            }`}
            title="Bold"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !(selectedItem ? selectedItem.fontStyle === 'italic' : activeItalic);
              setActiveItalic(next);
              if (selectedItem) updateItem(selectedItem.id, { fontStyle: next ? 'italic' : 'normal' });
            }}
            className={`p-1 border cursor-pointer ${
              (selectedItem ? selectedItem.fontStyle === 'italic' : activeItalic)
                ? 'bg-blue-100 text-blue-800 border-blue-300'
                : 'bg-white border-slate-300 hover:bg-slate-100'
            }`}
            title="Italic"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !(selectedItem
                ? selectedItem.textDecoration === 'underline'
                : activeUnderline);
              setActiveUnderline(next);
              if (selectedItem) {
                updateItem(selectedItem.id, { textDecoration: next ? 'underline' : 'none' });
              }
            }}
            className={`p-1 border cursor-pointer ${
              (selectedItem ? selectedItem.textDecoration === 'underline' : activeUnderline)
                ? 'bg-blue-100 text-blue-800 border-blue-300'
                : 'bg-white border-slate-300 hover:bg-slate-100'
            }`}
            title="Underline"
          >
            <Underline className="w-3.5 h-3.5" />
          </button>

          {/* Alignment */}
          {(['left', 'center', 'right'] as PdfTextAlign[]).map((al) => {
            const Icon = al === 'left' ? AlignLeft : al === 'center' ? AlignCenter : AlignRight;
            const current = selectedItem?.textAlign || activeAlign;
            return (
              <button
                key={al}
                type="button"
                onClick={() => {
                  setActiveAlign(al);
                  if (selectedItem) updateItem(selectedItem.id, { textAlign: al });
                }}
                className={`p-1 border cursor-pointer ${
                  current === al
                    ? 'bg-blue-100 text-blue-800 border-blue-300'
                    : 'bg-white border-slate-300 hover:bg-slate-100'
                }`}
                title={`Align ${al}`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            );
          })}

          {/* Stroke Width */}
          <select
            aria-label="Stroke width"
            value={selectedItem?.strokeWidth || activeStrokeWidth}
            onChange={(e) => {
              const sw = Number(e.target.value);
              setActiveStrokeWidth(sw);
              if (selectedItem) updateItem(selectedItem.id, { strokeWidth: sw });
            }}
            className="border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] outline-none"
          >
            {[1, 2, 3, 4, 6, 8].map((w) => (
              <option key={w} value={w}>
                {w}pt stroke
              </option>
            ))}
          </select>

          {selectedItem &&
            (selectedItem.type === 'form_text' ||
              selectedItem.type === 'form_checkbox' ||
              selectedItem.type === 'form_dropdown') && (
              <>
                <div className="h-4 w-px bg-slate-300 mx-0.5" />
                <input
                  type="text"
                  value={selectedItem.fieldName || ''}
                  onChange={(e) => updateItem(selectedItem.id, { fieldName: e.target.value })}
                  placeholder="Field name"
                  title="AcroForm field name"
                  className="border border-sky-300 bg-sky-50 px-2 py-0.5 text-[11px] outline-none w-32"
                />
                {selectedItem.type === 'form_dropdown' && (
                  <input
                    type="text"
                    value={(selectedItem.fieldOptions || []).join(', ')}
                    onChange={(e) =>
                      updateItem(selectedItem.id, {
                        fieldOptions: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    placeholder="Options (comma-sep)"
                    title="Dropdown options (comma-separated)"
                    className="border border-sky-300 bg-sky-50 px-2 py-0.5 text-[11px] outline-none w-44"
                  />
                )}
              </>
            )}

          {selectedItem && (
            <>
              <div className="h-4 w-px bg-slate-300 mx-0.5" />
              <button
                type="button"
                onClick={() => bringForward(selectedItem.id)}
                title="Bring to Front"
                className="p-1 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
              >
                <BringToFront className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => sendBackward(selectedItem.id)}
                title="Send to Back"
                className="p-1 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
              >
                <SendToBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => deleteItem(selectedItem.id)}
                className="inline-flex items-center gap-1 px-2 py-0.5 text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-300 font-semibold cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> Delete
              </button>
            </>
          )}
        </div>
      )}

      {/* Main Studio Body */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Page Operations Sidebar */}
        <aside className="w-60 bg-white border-r border-slate-300 flex flex-col hidden md:flex">
          <div className="px-3 py-2.5 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Pages ({annotations.pages.length})
            </span>
            {canEdit && (
              <button
                type="button"
                onClick={resetAllPages}
                title="Reset page order, rotations & remove added blank pages"
                className="text-xs text-slate-500 hover:text-blue-600 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            )}
          </div>

          {/* Add Blank Page + Merge / Extract Controls */}
          <div className="p-2.5 border-b border-slate-200 bg-slate-50 space-y-2">
            {canEdit && (
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="New blank page style"
                  value={newPageBackground}
                  onChange={(e) => setNewPageBackground(e.target.value as PdfPageBackground)}
                  className="flex-1 text-[11px] border border-slate-300 bg-white px-2 py-1 outline-none"
                >
                  <option value="blank">Blank</option>
                  <option value="lined">Lined</option>
                  <option value="grid">Grid</option>
                </select>
                <button
                  type="button"
                  onClick={() => addBlankPage(undefined, newPageBackground)}
                  data-testid="pdf-add-blank-page-btn"
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-white bg-rose-600 hover:bg-rose-700 border border-rose-700 cursor-pointer"
                >
                  <FilePlus className="w-3 h-3" /> Add
                </button>
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              {canEdit && (
                <button
                  type="button"
                  disabled={merging}
                  onClick={() => mergeInputRef.current?.click()}
                  data-testid="pdf-merge-btn"
                  className="inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 cursor-pointer disabled:opacity-50"
                  title="Append pages from another PDF"
                >
                  <Merge className="w-3 h-3 text-indigo-600" />
                  <span>{merging ? 'Merging...' : 'Merge PDF'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setExtractRange(`1-${annotations.pages.length}`);
                  setShowExtractModal(true);
                }}
                data-testid="pdf-extract-btn"
                className="inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 cursor-pointer"
                title="Extract/split page range to a new PDF"
              >
                <Scissors className="w-3 h-3 text-rose-600" />
                <span>Extract</span>
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {annotations.pages.map((dir, idx) => {
              const pid = getDirectiveId(dir, idx);
              const countOnPage = annotations.items.filter((it) =>
                itemBelongsToPage(it, dir, idx)
              ).length;
              const isBlank = dir.source === 'blank';
              const isActive = idx === activePageIdx;

              return (
                <div
                  key={pid}
                  onClick={() => setActivePageIdx(idx)}
                  className={`border p-2.5 space-y-2 cursor-pointer ${
                    isActive
                      ? 'border-rose-500 bg-rose-50/40'
                      : 'border-slate-300 bg-slate-50 hover:border-rose-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setActivePageIdx(idx);
                        pageContainerRefs.current[idx]?.scrollIntoView({ behavior: 'smooth' });
                      }}
                      className="text-xs font-bold text-slate-800 hover:text-rose-700 cursor-pointer truncate"
                    >
                      Page {idx + 1}{' '}
                      {isBlank ? (
                        <span className="text-[11px] text-rose-700 font-semibold">
                          ({dir.background || 'blank'})
                        </span>
                      ) : (
                        dir.originalPageIndex !== idx && (
                          <span className="text-[11px] text-slate-400 font-normal">
                            (orig #{dir.originalPageIndex + 1})
                          </span>
                        )
                      )}
                    </button>
                    {dir.rotation > 0 && (
                      <span className="text-[11px] font-semibold px-1.5 py-0.5 bg-amber-100 text-amber-800 flex-shrink-0">
                        {dir.rotation}°
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[12px] text-slate-500">
                    <span>{countOnPage} items</span>
                    {canEdit && (
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            addBlankPage(idx, newPageBackground);
                          }}
                          title="Insert blank page after"
                          className="p-1 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            duplicatePage(idx);
                          }}
                          title="Duplicate page"
                          data-testid={`pdf-dup-page-${idx}`}
                          className="p-1 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            rotatePage(idx);
                          }}
                          title="Rotate 90°"
                          className="p-1 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        >
                          <RotateCw className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            movePage(idx, -1);
                          }}
                          title="Move Page Up"
                          className="p-1 hover:bg-slate-200 text-slate-700 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === annotations.pages.length - 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            movePage(idx, 1);
                          }}
                          title="Move Page Down"
                          className="p-1 hover:bg-slate-200 text-slate-700 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        {annotations.pages.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              removePage(idx);
                            }}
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
              const pid = getDirectiveId(dir, displayIdx);
              const isBlank = dir.source === 'blank';
              const canvasKey = `${pid}-${dir.rotation}`;
              const metric =
                pageMetrics[pid] ||
                (isBlank ? getBlankPageMetric(dir, scale) : { width: 704, height: 911 });
              const pageItems = annotations.items
                .filter((it) => itemBelongsToPage(it, dir, displayIdx))
                .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
              const pageNum = displayIdx + 1;
              const totalPages = annotations.pages.length;

              return (
                <div
                  key={canvasKey}
                  ref={(el) => {
                    pageContainerRefs.current[displayIdx] = el;
                  }}
                  className="bg-white shadow-xl border border-slate-400 relative select-none overflow-hidden"
                  style={{
                    width: `${metric.width}px`,
                    height: `${metric.height}px`,
                    ...(isBlank ? getBlankBackgroundStyle(dir.background, scale) : {}),
                  }}
                >
                  {/* Base PDF.js Canvas */}
                  {!isBlank && (
                    <canvas
                      ref={(el) => {
                        canvasRefs.current[canvasKey] = el;
                      }}
                      className="block pointer-events-none"
                    />
                  )}

                  {/* Watermark preview layer */}
                  {docSettings.watermark?.enabled && docSettings.watermark.text?.trim() && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden">
                      <span
                        style={{
                          color: docSettings.watermark.color || '#DC2626',
                          opacity: docSettings.watermark.opacity ?? 0.16,
                          fontSize: `${(docSettings.watermark.fontSize ?? 54) * scale}px`,
                          transform: `rotate(${-(docSettings.watermark.angle ?? 35)}deg)`,
                          fontWeight: 700,
                          letterSpacing: '0.08em',
                        }}
                        className="whitespace-nowrap select-none"
                      >
                        {docSettings.watermark.text}
                      </span>
                    </div>
                  )}

                  {/* Header preview layer */}
                  {docSettings.header?.enabled && (
                    <div
                      className="absolute left-0 right-0 top-0 px-9 py-3 flex items-center justify-between pointer-events-none"
                      style={{
                        fontSize: `${(docSettings.header.fontSize ?? 9) * scale}px`,
                        color: docSettings.header.color || '#475569',
                      }}
                    >
                      <span>{replacePageTokens(docSettings.header.left, pageNum, totalPages)}</span>
                      <span>{replacePageTokens(docSettings.header.center, pageNum, totalPages)}</span>
                      <span>{replacePageTokens(docSettings.header.right, pageNum, totalPages)}</span>
                    </div>
                  )}

                  {/* Footer preview layer */}
                  {docSettings.footer?.enabled && (
                    <div
                      className="absolute left-0 right-0 bottom-0 px-9 py-3 flex items-center justify-between pointer-events-none"
                      style={{
                        fontSize: `${(docSettings.footer.fontSize ?? 9) * scale}px`,
                        color: docSettings.footer.color || '#475569',
                      }}
                    >
                      <span>{replacePageTokens(docSettings.footer.left, pageNum, totalPages)}</span>
                      <span>{replacePageTokens(docSettings.footer.center, pageNum, totalPages)}</span>
                      <span>{replacePageTokens(docSettings.footer.right, pageNum, totalPages)}</span>
                    </div>
                  )}

                  {/* Interactive Vector & Annotation Overlay */}
                  <div
                    data-pdf-overlay="true"
                    data-testid={`pdf-page-overlay-${displayIdx}`}
                    onMouseDown={(e) => handleOverlayMouseDown(e, dir, displayIdx)}
                    onMouseMove={(e) => handleOverlayMouseMove(e, pid)}
                    onMouseUp={handleOverlayMouseUp}
                    onMouseLeave={handleOverlayMouseUp}
                    className={`absolute inset-0 ${
                      activeTool === 'select' ? 'cursor-default' : 'cursor-crosshair'
                    }`}
                  >
                    {/* SVG Freehand Drawings, Lines & Arrows Layer */}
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

                      {pageItems
                        .filter((it) => it.type === 'line' || it.type === 'arrow')
                        .map((ln) => {
                          const x1 = ln.x * metric.width;
                          const y1 = ln.y * metric.height;
                          const x2 = (ln.x2 ?? ln.x + 0.15) * metric.width;
                          const y2 = (ln.y2 ?? ln.y) * metric.height;
                          const color = ln.color || '#DC2626';
                          const sw = ln.strokeWidth || 2;
                          const isSel = selectedItemId === ln.id;
                          const angle = Math.atan2(y2 - y1, x2 - x1);
                          const headLen = Math.max(10, sw * 4.5);
                          const spread = 0.45;
                          const ax1 = x2 - headLen * Math.cos(angle - spread);
                          const ay1 = y2 - headLen * Math.sin(angle - spread);
                          const ax2 = x2 - headLen * Math.cos(angle + spread);
                          const ay2 = y2 - headLen * Math.sin(angle + spread);

                          return (
                            <g
                              key={ln.id}
                              className="pointer-events-auto cursor-pointer"
                              onClick={(ev) => {
                                ev.stopPropagation();
                                setSelectedItemId(ln.id);
                              }}
                            >
                              <line
                                x1={x1}
                                y1={y1}
                                x2={x2}
                                y2={y2}
                                stroke="transparent"
                                strokeWidth={12}
                              />
                              <line
                                x1={x1}
                                y1={y1}
                                x2={x2}
                                y2={y2}
                                stroke={color}
                                strokeWidth={sw + (isSel ? 1.5 : 0)}
                                strokeLinecap="round"
                              />
                              {ln.type === 'arrow' && (
                                <>
                                  <line
                                    x1={x2}
                                    y1={y2}
                                    x2={ax1}
                                    y2={ay1}
                                    stroke={color}
                                    strokeWidth={sw + (isSel ? 1.5 : 0)}
                                    strokeLinecap="round"
                                  />
                                  <line
                                    x1={x2}
                                    y1={y2}
                                    x2={ax2}
                                    y2={ay2}
                                    stroke={color}
                                    strokeWidth={sw + (isSel ? 1.5 : 0)}
                                    strokeLinecap="round"
                                  />
                                </>
                              )}
                            </g>
                          );
                        })}
                    </svg>

                    {/* Box, Ellipse, Whiteout, Highlight, Stamp, Image, Text & Sticky Note Items */}
                    {pageItems
                      .filter(
                        (it) => it.type !== 'drawing' && it.type !== 'line' && it.type !== 'arrow'
                      )
                      .map((item) => {
                        const isSel = selectedItemId === item.id;
                        const leftPct = `${item.x * 100}%`;
                        const topPct = `${item.y * 100}%`;

                        if (
                          item.type === 'highlight' ||
                          item.type === 'rect' ||
                          item.type === 'ellipse' ||
                          item.type === 'whiteout' ||
                          item.type === 'redact'
                        ) {
                          return (
                            <div
                              key={item.id}
                              onMouseDown={(ev) => {
                                ev.stopPropagation();
                                setSelectedItemId(item.id);
                                if (canEdit && activeTool === 'select') {
                                  const parent = ev.currentTarget.parentElement!;
                                  const { nx, ny } = getNormalizedCoords(ev, parent);
                                  preGestureSnapshotRef.current = annotationsRef.current;
                                  setInteraction({
                                    mode: 'move',
                                    itemId: item.id,
                                    pageId: pid,
                                    startX: nx,
                                    startY: ny,
                                    origItemX: item.x,
                                    origItemY: item.y,
                                    origItemW: item.width ?? 0.2,
                                    origItemH: item.height ?? 0.05,
                                  });
                                }
                              }}
                              style={{
                                left: leftPct,
                                top: topPct,
                                width: `${(item.width ?? 0.2) * 100}%`,
                                height: `${(item.height ?? 0.05) * 100}%`,
                                borderRadius: item.type === 'ellipse' ? '50%' : undefined,
                                backgroundColor:
                                  item.type === 'highlight'
                                    ? item.color || '#FACC15'
                                    : item.type === 'whiteout'
                                    ? item.fillColor || '#FFFFFF'
                                    : item.type === 'redact'
                                    ? '#0D0D0D'
                                    : item.fillColor || 'transparent',
                                opacity: item.type === 'highlight' ? item.opacity ?? 0.38 : 1,
                                border:
                                  item.type === 'rect' || item.type === 'ellipse'
                                    ? `${item.strokeWidth ?? 2}px solid ${item.color || '#2563EB'}`
                                    : item.type === 'whiteout' && isSel
                                    ? '1px dashed #64748B'
                                    : isSel
                                    ? '2px dashed #1D4ED8'
                                    : 'none',
                                zIndex: item.zIndex ?? 1,
                              }}
                              className={`absolute cursor-move flex items-center justify-center ${
                                isSel ? 'ring-2 ring-blue-600' : ''
                              }`}
                            >
                              {item.type === 'redact' && (
                                <span className="text-[10px] font-bold tracking-widest text-white/90 select-none pointer-events-none truncate px-1">
                                  {(item.text || 'REDACTED').toUpperCase()}
                                </span>
                              )}
                              {canEdit && isSel && (
                                <div
                                  onMouseDown={(ev) => startResize(ev, item, pid)}
                                  title="Drag to resize"
                                  className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 bg-blue-600 border-2 border-white cursor-se-resize shadow"
                                />
                              )}
                            </div>
                          );
                        }

                        if (
                          item.type === 'form_text' ||
                          item.type === 'form_checkbox' ||
                          item.type === 'form_dropdown'
                        ) {
                          return (
                            <div
                              key={item.id}
                              onMouseDown={(ev) => {
                                ev.stopPropagation();
                                setSelectedItemId(item.id);
                                const tag = (ev.target as HTMLElement).tagName;
                                if (
                                  canEdit &&
                                  activeTool === 'select' &&
                                  tag !== 'INPUT' &&
                                  tag !== 'SELECT'
                                ) {
                                  const parent = ev.currentTarget.parentElement!;
                                  const { nx, ny } = getNormalizedCoords(ev, parent);
                                  preGestureSnapshotRef.current = annotationsRef.current;
                                  setInteraction({
                                    mode: 'move',
                                    itemId: item.id,
                                    pageId: pid,
                                    startX: nx,
                                    startY: ny,
                                    origItemX: item.x,
                                    origItemY: item.y,
                                    origItemW: item.width ?? 0.28,
                                    origItemH: item.height ?? 0.042,
                                  });
                                }
                              }}
                              style={{
                                left: leftPct,
                                top: topPct,
                                width:
                                  item.type === 'form_checkbox'
                                    ? `${Math.max(18, (item.width ?? 0.032) * metric.width)}px`
                                    : `${(item.width ?? 0.28) * 100}%`,
                                height:
                                  item.type === 'form_checkbox'
                                    ? `${Math.max(18, (item.width ?? 0.032) * metric.width)}px`
                                    : `${(item.height ?? 0.042) * 100}%`,
                                zIndex: item.zIndex ?? 7,
                              }}
                              className={`absolute bg-sky-50/90 border border-sky-500 flex items-center cursor-move ${
                                isSel ? 'ring-2 ring-blue-600' : ''
                              }`}
                            >
                              {item.type === 'form_text' && (
                                <input
                                  type="text"
                                  readOnly={!canEdit}
                                  value={item.text || ''}
                                  onChange={(ev) => updateItem(item.id, { text: ev.target.value })}
                                  placeholder={item.placeholder || item.fieldName || 'Text field'}
                                  className="w-full h-full bg-transparent px-1.5 text-xs text-slate-900 outline-none"
                                />
                              )}
                              {item.type === 'form_checkbox' && (
                                <input
                                  type="checkbox"
                                  disabled={!canEdit}
                                  checked={Boolean(item.checked)}
                                  onChange={(ev) => updateItem(item.id, { checked: ev.target.checked })}
                                  className="w-full h-full cursor-pointer accent-sky-600"
                                />
                              )}
                              {item.type === 'form_dropdown' && (
                                <select
                                  disabled={!canEdit}
                                  value={item.text || ''}
                                  onChange={(ev) => updateItem(item.id, { text: ev.target.value })}
                                  className="w-full h-full bg-transparent px-1 text-xs text-slate-900 outline-none"
                                >
                                  {(item.fieldOptions && item.fieldOptions.length > 0
                                    ? item.fieldOptions
                                    : ['Option 1', 'Option 2']
                                  ).map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              )}
                              {canEdit && isSel && item.type !== 'form_checkbox' && (
                                <div
                                  onMouseDown={(ev) => startResize(ev, item, pid)}
                                  title="Drag to resize"
                                  className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 bg-blue-600 border-2 border-white cursor-se-resize shadow"
                                />
                              )}
                            </div>
                          );
                        }

                        if (item.type === 'stamp') {
                          return (
                            <div
                              key={item.id}
                              onMouseDown={(ev) => {
                                ev.stopPropagation();
                                setSelectedItemId(item.id);
                                if (canEdit && activeTool === 'select') {
                                  const parent = ev.currentTarget.parentElement!;
                                  const { nx, ny } = getNormalizedCoords(ev, parent);
                                  preGestureSnapshotRef.current = annotationsRef.current;
                                  setInteraction({
                                    mode: 'move',
                                    itemId: item.id,
                                    pageId: pid,
                                    startX: nx,
                                    startY: ny,
                                    origItemX: item.x,
                                    origItemY: item.y,
                                    origItemW: item.width ?? 0.22,
                                    origItemH: item.height ?? 0.055,
                                  });
                                }
                              }}
                              style={{
                                left: leftPct,
                                top: topPct,
                                width: `${(item.width ?? 0.22) * 100}%`,
                                height: `${(item.height ?? 0.055) * 100}%`,
                                borderColor: item.color || '#DC2626',
                                color: item.color || '#DC2626',
                                transform: `rotate(${-(item.rotation ?? -8)}deg)`,
                                zIndex: item.zIndex ?? 4,
                              }}
                              className={`absolute border-[3px] bg-white/80 flex items-center justify-center font-extrabold tracking-widest cursor-move ${
                                isSel ? 'ring-2 ring-blue-600' : ''
                              }`}
                            >
                              <span
                                style={{
                                  fontSize: `${Math.max(10, Math.min(20, (item.height ?? 0.055) * metric.height * 0.48))}px`,
                                }}
                              >
                                {(item.text || 'APPROVED').toUpperCase()}
                              </span>
                              {canEdit && isSel && (
                                <div
                                  onMouseDown={(ev) => startResize(ev, item, pid)}
                                  title="Drag to resize"
                                  className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 bg-blue-600 border-2 border-white cursor-se-resize shadow"
                                />
                              )}
                            </div>
                          );
                        }

                        if (item.type === 'image' && item.imageDataUrl) {
                          return (
                            <div
                              key={item.id}
                              onMouseDown={(ev) => {
                                ev.stopPropagation();
                                setSelectedItemId(item.id);
                                if (canEdit && activeTool === 'select') {
                                  const parent = ev.currentTarget.parentElement!;
                                  const { nx, ny } = getNormalizedCoords(ev, parent);
                                  preGestureSnapshotRef.current = annotationsRef.current;
                                  setInteraction({
                                    mode: 'move',
                                    itemId: item.id,
                                    pageId: pid,
                                    startX: nx,
                                    startY: ny,
                                    origItemX: item.x,
                                    origItemY: item.y,
                                    origItemW: item.width ?? 0.25,
                                    origItemH: item.height ?? 0.12,
                                  });
                                }
                              }}
                              style={{
                                left: leftPct,
                                top: topPct,
                                width: `${(item.width ?? 0.25) * 100}%`,
                                height: `${(item.height ?? 0.12) * 100}%`,
                                zIndex: item.zIndex ?? 5,
                              }}
                              className={`absolute cursor-move ${
                                isSel ? 'ring-2 ring-blue-600' : 'hover:ring-1 hover:ring-blue-400'
                              }`}
                            >
                              <img
                                src={item.imageDataUrl}
                                alt="PDF overlay"
                                draggable={false}
                                className="w-full h-full object-contain pointer-events-none block"
                              />
                              {canEdit && isSel && (
                                <div
                                  onMouseDown={(ev) => startResize(ev, item, pid)}
                                  title="Drag to resize"
                                  className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 bg-blue-600 border-2 border-white cursor-se-resize shadow"
                                />
                              )}
                            </div>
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
                                  preGestureSnapshotRef.current = annotationsRef.current;
                                  setInteraction({
                                    mode: 'move',
                                    itemId: item.id,
                                    pageId: pid,
                                    startX: nx,
                                    startY: ny,
                                    origItemX: item.x,
                                    origItemY: item.y,
                                    origItemW: item.width ?? 0.2,
                                    origItemH: item.height ?? 0.05,
                                  });
                                }
                              }}
                              style={{ left: leftPct, top: topPct, zIndex: item.zIndex ?? 3 }}
                              className={`absolute group ${
                                isSel
                                  ? 'ring-2 ring-blue-600 bg-white/85'
                                  : 'hover:ring-1 hover:ring-blue-400 bg-transparent'
                              }`}
                            >
                              {canEdit && isSel && (
                                <div className="bg-blue-600 text-white text-[11px] px-1.5 py-0.5 flex items-center justify-between cursor-move">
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
                                  fontFamily: cssFontFamily(item.fontFamily),
                                  fontSize: `${(item.fontSize || 14) * scale}px`,
                                  fontWeight: item.fontWeight || 'normal',
                                  fontStyle: item.fontStyle || 'normal',
                                  textDecoration: item.textDecoration || 'none',
                                  textAlign: item.textAlign || 'left',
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
                                preGestureSnapshotRef.current = annotationsRef.current;
                                setInteraction({
                                  mode: 'move',
                                  itemId: item.id,
                                  pageId: pid,
                                  startX: nx,
                                  startY: ny,
                                  origItemX: item.x,
                                  origItemY: item.y,
                                  origItemW: item.width ?? 0.24,
                                  origItemH: item.height ?? 0.12,
                                });
                              }
                            }}
                            style={{
                              left: leftPct,
                              top: topPct,
                              width: `${(item.width ?? 0.24) * 100}%`,
                              minWidth: '140px',
                              zIndex: item.zIndex ?? 6,
                            }}
                            className={`absolute bg-amber-100 border border-amber-400 shadow-md ${
                              isSel ? 'ring-2 ring-blue-600' : ''
                            }`}
                          >
                            <div className="bg-amber-300/80 px-2 py-1 text-[11px] font-bold text-amber-950 flex items-center justify-between cursor-move">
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
                            {canEdit && isSel && (
                              <div
                                onMouseDown={(ev) => startResize(ev, item, pid)}
                                title="Drag to resize"
                                className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 bg-blue-600 border-2 border-white cursor-se-resize shadow"
                              />
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>
              );
            })
          )}
        </main>

        {/* Optional Extracted Text Drawer for Selecting & Copying Text */}
        {selectTextMode && (
          <aside className="w-72 bg-white border-l border-slate-300 flex flex-col hidden lg:flex">
            <div className="px-3 py-2.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Page {activePageIdx + 1} Text
              </span>
              <button
                type="button"
                onClick={() => setSelectTextMode(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 text-xs text-slate-700 leading-relaxed select-text whitespace-pre-wrap">
              {annotations.pages[activePageIdx]?.source === 'blank'
                ? 'This is a blank page (no original PDF text stream).'
                : pageTexts[annotations.pages[activePageIdx]?.originalPageIndex ?? 0] ||
                  'No selectable text found on this page (it may be scanned or image-only).'}
            </div>
          </aside>
        )}
      </div>

      {/* Footer Status Bar */}
      <footer className="bg-white border-t border-slate-300 px-4 py-1.5 flex items-center justify-between text-[12px] text-slate-600">
        <div className="flex items-center gap-4">
          <span>
            <strong>{annotations.pages.length}</strong> active pages
          </span>
          <span>
            <strong>{annotations.items.length}</strong> placed items
          </span>
          <span className="hidden md:inline text-slate-400">
            Ctrl+Z / Ctrl+Shift+Z Undo/Redo • Delete removes selected item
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

      {/* Signature Modal */}
      <PdfSignatureModal
        isOpen={showSignatureModal}
        defaultName={currentUser?.name || currentUser?.username || ''}
        onClose={() => setShowSignatureModal(false)}
        onSelectSignature={(dataUrl) => insertImageDataUrl(dataUrl, 0.24, 0.08)}
      />

      {/* Watermark / Header / Footer Settings Modal */}
      <PdfDocumentSettingsModal
        isOpen={showSettingsModal}
        settings={annotations.settings}
        onClose={() => setShowSettingsModal(false)}
        onApply={applyDocumentSettings}
      />

      {/* Password Protect Export Modal */}
      {showProtectModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-300 shadow-2xl max-w-sm w-full">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-rose-600" />
                Password-Protect PDF
              </h3>
              <button
                type="button"
                onClick={() => setShowProtectModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleProtectPdf} className="p-4 space-y-3">
              <p className="text-xs text-slate-600">
                Download an AES-256 encrypted copy of this PDF (requires <code>qpdf</code> in the
                backend container).
              </p>
              <input
                type="password"
                minLength={4}
                value={protectPassword}
                onChange={(e) => setProtectPassword(e.target.value)}
                placeholder="Enter password (min 4 chars)"
                className="w-full text-xs border border-slate-300 px-3 py-1.5 outline-none focus:border-rose-600"
                required
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowProtectModal(false)}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={protecting}
                  className="px-3.5 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 cursor-pointer disabled:opacity-60"
                >
                  {protecting ? 'Encrypting...' : 'Download Protected'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Extract / Split Page Range Modal */}
      {showExtractModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-300 shadow-2xl max-w-sm w-full">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Scissors className="w-4 h-4 text-rose-600" />
                Extract / Split Pages
              </h3>
              <button
                type="button"
                onClick={() => setShowExtractModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleExtractPages} className="p-4 space-y-3">
              <p className="text-xs text-slate-600">
                Enter pages to download as a new PDF (max {annotations.pages.length}):
              </p>
              <input
                type="text"
                value={extractRange}
                onChange={(e) => setExtractRange(e.target.value)}
                placeholder="e.g. 1-3, 5"
                className="w-full text-xs border border-slate-300 px-3 py-1.5 outline-none focus:border-rose-600"
                required
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowExtractModal(false)}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 cursor-pointer"
                >
                  Download Extracted PDF
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Version Checkpoints Modal */}
      {showVersionsModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-300 shadow-2xl max-w-lg w-full flex flex-col max-h-[85vh]">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <History className="w-4 h-4 text-rose-600" />
                PDF Version Checkpoints
              </h3>
              <button
                onClick={() => setShowVersionsModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              {canEdit && (
                <form
                  onSubmit={handleCommitVersion}
                  className="bg-slate-50 border border-slate-200 p-3.5 space-y-2.5"
                >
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
