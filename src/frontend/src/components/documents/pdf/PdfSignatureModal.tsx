import React, { useEffect, useRef, useState } from 'react';
import { PenTool, Trash2, Type, Upload, X } from 'lucide-react';

interface PdfSignatureModalProps {
  isOpen: boolean;
  defaultName?: string;
  onClose: () => void;
  onSelectSignature: (dataUrl: string) => void;
}

const STORAGE_KEY = 'docforge_pdf_saved_signatures_v1';

const SIG_COLORS = ['#0F172A', '#1D4ED8', '#DC2626'];

export const PdfSignatureModal: React.FC<PdfSignatureModalProps> = ({
  isOpen,
  defaultName = '',
  onClose,
  onSelectSignature,
}) => {
  const [tab, setTab] = useState<'draw' | 'type' | 'upload'>('draw');
  const [inkColor, setInkColor] = useState<string>('#0F172A');
  const [typedName, setTypedName] = useState<string>(defaultName);
  const [uploadPreview, setUploadPreview] = useState<string | null>(null);
  const [saved, setSaved] = useState<string[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) setSaved(parsed.filter((s) => typeof s === 'string'));
      } catch {
        setSaved([]);
      }
      setTypedName((prev) => prev || defaultName);
      setUploadPreview(null);
      clearCanvas();
    }
  }, [isOpen, defaultName]);

  if (!isOpen) return null;

  const clearCanvas = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, c.width, c.height);
  };

  const getCanvasPoint = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current!;
    const rect = c.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * c.width,
      y: ((e.clientY - rect.top) / rect.height) * c.height,
    };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    setIsDrawing(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  };

  const handleMouseUp = () => {
    setIsDrawing(false);
  };

  const persistSignature = (dataUrl: string) => {
    const next = [dataUrl, ...saved.filter((s) => s !== dataUrl)].slice(0, 6);
    setSaved(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  };

  const removeSaved = (idx: number) => {
    const next = saved.filter((_, i) => i !== idx);
    setSaved(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const renderTypedToDataUrl = (text: string): string => {
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 140;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = inkColor;
    ctx.font = 'italic 58px Georgia, "Times New Roman", serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(text.trim(), canvas.width / 2, canvas.height / 2);
    return canvas.toDataURL('image/png');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleInsert = () => {
    let dataUrl: string | null = null;
    if (tab === 'draw') {
      const c = canvasRef.current;
      if (c) dataUrl = c.toDataURL('image/png');
    } else if (tab === 'type' && typedName.trim()) {
      dataUrl = renderTypedToDataUrl(typedName);
    } else if (tab === 'upload' && uploadPreview) {
      dataUrl = uploadPreview;
    }

    if (!dataUrl) return;
    persistSignature(dataUrl);
    onSelectSignature(dataUrl);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div
        data-testid="pdf-signature-modal"
        className="bg-white border border-slate-300 shadow-2xl max-w-lg w-full flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <PenTool className="w-4 h-4 text-rose-600" />
            Create or Insert Signature
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {/* Tabs */}
          <div className="flex border border-slate-300 bg-slate-50">
            {[
              { id: 'draw', label: 'Draw', icon: PenTool },
              { id: 'type', label: 'Type', icon: Type },
              { id: 'upload', label: 'Upload Image', icon: Upload },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id as 'draw' | 'type' | 'upload')}
                  className={`flex-1 py-2 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    tab === t.id
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Ink color selector for draw/type */}
          {tab !== 'upload' && (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <span className="font-semibold">Ink:</span>
                {SIG_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setInkColor(c)}
                    style={{ backgroundColor: c }}
                    className={`w-5 h-5 border cursor-pointer ${
                      inkColor === c ? 'ring-2 ring-rose-500 border-white' : 'border-slate-300'
                    }`}
                  />
                ))}
              </div>
              {tab === 'draw' && (
                <button
                  type="button"
                  onClick={clearCanvas}
                  className="text-xs text-slate-600 hover:text-rose-600 font-semibold cursor-pointer"
                >
                  Clear Pad
                </button>
              )}
            </div>
          )}

          {tab === 'draw' && (
            <div className="border-2 border-dashed border-slate-300 bg-slate-50">
              <canvas
                ref={canvasRef}
                width={480}
                height={160}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
                className="w-full h-40 cursor-crosshair block bg-white"
              />
            </div>
          )}

          {tab === 'type' && (
            <div className="space-y-3">
              <input
                type="text"
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                placeholder="Type your full name..."
                className="w-full text-sm border border-slate-300 px-3 py-2 outline-none focus:border-rose-600"
              />
              <div
                className="border border-slate-200 bg-slate-50 h-28 flex items-center justify-center italic text-4xl px-4 overflow-hidden"
                style={{ color: inkColor, fontFamily: 'Georgia, "Times New Roman", serif' }}
              >
                {typedName.trim() || 'Signature preview'}
              </div>
            </div>
          )}

          {tab === 'upload' && (
            <div className="space-y-3">
              <label className="block border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center cursor-pointer hover:border-rose-400">
                <Upload className="w-6 h-6 mx-auto text-slate-400 mb-1" />
                <span className="text-xs font-semibold text-slate-700">
                  Choose a PNG or JPG signature image
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {uploadPreview && (
                <div className="border border-slate-200 bg-white p-3 flex justify-center">
                  <img src={uploadPreview} alt="Uploaded signature" className="max-h-24 object-contain" />
                </div>
              )}
            </div>
          )}

          {/* Saved Reusable Signatures */}
          {saved.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="text-xs font-bold text-slate-700">Saved Signatures (click to reuse)</div>
              <div className="grid grid-cols-2 gap-2">
                {saved.map((sig, idx) => (
                  <div
                    key={idx}
                    className="relative group border border-slate-300 bg-slate-50 p-2 hover:border-rose-500 flex items-center justify-center"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSignature(sig);
                        onClose();
                      }}
                      className="w-full h-12 flex items-center justify-center cursor-pointer"
                    >
                      <img src={sig} alt={`Saved signature ${idx + 1}`} className="max-h-10 object-contain" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSaved(idx)}
                      title="Delete saved signature"
                      className="absolute top-1 right-1 p-1 text-slate-400 hover:text-rose-600 opacity-0 group-hover:opacity-100 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleInsert}
            data-testid="pdf-signature-insert-btn"
            className="px-4 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 border border-rose-700 cursor-pointer"
          >
            Insert Signature
          </button>
        </div>
      </div>
    </div>
  );
};
