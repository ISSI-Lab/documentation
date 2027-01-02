import React, { useEffect, useState } from 'react';
import { Settings2, X } from 'lucide-react';
import { PdfDocumentSettings } from '../../../types';

interface PdfDocumentSettingsModalProps {
  isOpen: boolean;
  settings?: PdfDocumentSettings;
  onClose: () => void;
  onApply: (next: PdfDocumentSettings) => void;
}

export const PdfDocumentSettingsModal: React.FC<PdfDocumentSettingsModalProps> = ({
  isOpen,
  settings,
  onClose,
  onApply,
}) => {
  const [wmEnabled, setWmEnabled] = useState(false);
  const [wmText, setWmText] = useState('CONFIDENTIAL');
  const [wmColor, setWmColor] = useState('#DC2626');
  const [wmOpacity, setWmOpacity] = useState(0.16);
  const [wmSize, setWmSize] = useState(54);
  const [wmAngle, setWmAngle] = useState(35);

  const [hdrEnabled, setHdrEnabled] = useState(false);
  const [hdrLeft, setHdrLeft] = useState('');
  const [hdrCenter, setHdrCenter] = useState('');
  const [hdrRight, setHdrRight] = useState('');
  const [hdrSize, setHdrSize] = useState(9);

  const [ftrEnabled, setFtrEnabled] = useState(false);
  const [ftrLeft, setFtrLeft] = useState('');
  const [ftrCenter, setFtrCenter] = useState('Page {page} of {total}');
  const [ftrRight, setFtrRight] = useState('');
  const [ftrSize, setFtrSize] = useState(9);

  const [metaTitle, setMetaTitle] = useState('');
  const [metaAuthor, setMetaAuthor] = useState('');
  const [metaSubject, setMetaSubject] = useState('');
  const [metaKeywords, setMetaKeywords] = useState('');

  useEffect(() => {
    if (isOpen) {
      setWmEnabled(Boolean(settings?.watermark?.enabled));
      setWmText(settings?.watermark?.text || 'CONFIDENTIAL');
      setWmColor(settings?.watermark?.color || '#DC2626');
      setWmOpacity(settings?.watermark?.opacity ?? 0.16);
      setWmSize(settings?.watermark?.fontSize ?? 54);
      setWmAngle(settings?.watermark?.angle ?? 35);

      setHdrEnabled(Boolean(settings?.header?.enabled));
      setHdrLeft(settings?.header?.left || '');
      setHdrCenter(settings?.header?.center || '');
      setHdrRight(settings?.header?.right || '');
      setHdrSize(settings?.header?.fontSize ?? 9);

      setFtrEnabled(Boolean(settings?.footer?.enabled));
      setFtrLeft(settings?.footer?.left || '');
      setFtrCenter(settings?.footer?.center || 'Page {page} of {total}');
      setFtrRight(settings?.footer?.right || '');
      setFtrSize(settings?.footer?.fontSize ?? 9);

      setMetaTitle(settings?.metadata?.title || '');
      setMetaAuthor(settings?.metadata?.author || '');
      setMetaSubject(settings?.metadata?.subject || '');
      setMetaKeywords(settings?.metadata?.keywords || '');
    }
  }, [isOpen, settings]);

  if (!isOpen) return null;

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    onApply({
      watermark: {
        enabled: wmEnabled,
        text: wmText.trim(),
        color: wmColor,
        opacity: wmOpacity,
        fontSize: wmSize,
        angle: wmAngle,
      },
      header: {
        enabled: hdrEnabled,
        left: hdrLeft,
        center: hdrCenter,
        right: hdrRight,
        fontSize: hdrSize,
        color: '#475569',
      },
      footer: {
        enabled: ftrEnabled,
        left: ftrLeft,
        center: ftrCenter,
        right: ftrRight,
        fontSize: ftrSize,
        color: '#475569',
      },
      metadata: {
        title: metaTitle.trim(),
        author: metaAuthor.trim(),
        subject: metaSubject.trim(),
        keywords: metaKeywords.trim(),
      },
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div
        data-testid="pdf-settings-modal"
        className="bg-white border border-slate-300 shadow-2xl max-w-lg w-full flex flex-col max-h-[90vh]"
      >
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-rose-600" />
            Watermark, Headers &amp; Footers
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleApply} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 overflow-y-auto space-y-5 flex-1 min-h-0">
            {/* PDF Metadata */}
            <div className="space-y-2 border border-slate-200 p-3.5 bg-slate-50">
              <div className="text-xs font-bold text-slate-800">Document Properties (PDF Metadata)</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={metaTitle}
                  onChange={(e) => setMetaTitle(e.target.value)}
                  placeholder="PDF Title"
                  className="text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none"
                />
                <input
                  type="text"
                  value={metaAuthor}
                  onChange={(e) => setMetaAuthor(e.target.value)}
                  placeholder="Author"
                  className="text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none"
                />
                <input
                  type="text"
                  value={metaSubject}
                  onChange={(e) => setMetaSubject(e.target.value)}
                  placeholder="Subject"
                  className="text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none"
                />
                <input
                  type="text"
                  value={metaKeywords}
                  onChange={(e) => setMetaKeywords(e.target.value)}
                  placeholder="Keywords (comma-separated)"
                  className="text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none"
                />
              </div>
            </div>

            {/* Watermark */}
            <div className="space-y-2.5 border border-slate-200 p-3.5 bg-slate-50">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={wmEnabled}
                  onChange={(e) => setWmEnabled(e.target.checked)}
                />
                <span>Enable Diagonal Watermark</span>
              </label>

              {wmEnabled && (
                <div className="space-y-2.5 pt-1">
                  <input
                    type="text"
                    value={wmText}
                    onChange={(e) => setWmText(e.target.value)}
                    placeholder="e.g. CONFIDENTIAL or DRAFT"
                    className="w-full text-xs border border-slate-300 px-2.5 py-1.5 bg-white outline-none"
                  />
                  <div className="grid grid-cols-4 gap-2 text-xs">
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-600">Color</span>
                      <input
                        type="color"
                        value={wmColor}
                        onChange={(e) => setWmColor(e.target.value)}
                        className="w-full h-7 border border-slate-300 bg-white cursor-pointer"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-600">Opacity</span>
                      <input
                        type="number"
                        step="0.05"
                        min="0.05"
                        max="0.8"
                        value={wmOpacity}
                        onChange={(e) => setWmOpacity(Number(e.target.value))}
                        className="w-full border border-slate-300 px-2 py-1 bg-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-600">Size (pt)</span>
                      <input
                        type="number"
                        min="16"
                        max="120"
                        value={wmSize}
                        onChange={(e) => setWmSize(Number(e.target.value))}
                        className="w-full border border-slate-300 px-2 py-1 bg-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-slate-600">Angle°</span>
                      <input
                        type="number"
                        min="-90"
                        max="90"
                        value={wmAngle}
                        onChange={(e) => setWmAngle(Number(e.target.value))}
                        className="w-full border border-slate-300 px-2 py-1 bg-white"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Header */}
            <div className="space-y-2.5 border border-slate-200 p-3.5 bg-slate-50">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hdrEnabled}
                    onChange={(e) => setHdrEnabled(e.target.checked)}
                  />
                  <span>Enable Page Header</span>
                </label>
                <span className="text-[11px] text-slate-500">
                  Tokens: <code>{'{page}'}</code>, <code>{'{total}'}</code>
                </span>
              </div>
              {hdrEnabled && (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <input
                    type="text"
                    value={hdrLeft}
                    onChange={(e) => setHdrLeft(e.target.value)}
                    placeholder="Left"
                    className="text-xs border border-slate-300 px-2 py-1.5 bg-white outline-none"
                  />
                  <input
                    type="text"
                    value={hdrCenter}
                    onChange={(e) => setHdrCenter(e.target.value)}
                    placeholder="Center"
                    className="text-xs border border-slate-300 px-2 py-1.5 bg-white outline-none"
                  />
                  <input
                    type="text"
                    value={hdrRight}
                    onChange={(e) => setHdrRight(e.target.value)}
                    placeholder="Right"
                    className="text-xs border border-slate-300 px-2 py-1.5 bg-white outline-none"
                  />
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="space-y-2.5 border border-slate-200 p-3.5 bg-slate-50">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ftrEnabled}
                    onChange={(e) => setFtrEnabled(e.target.checked)}
                  />
                  <span>Enable Page Footer</span>
                </label>
                <span className="text-[11px] text-slate-500">
                  Auto page numbers supported
                </span>
              </div>
              {ftrEnabled && (
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <input
                    type="text"
                    value={ftrLeft}
                    onChange={(e) => setFtrLeft(e.target.value)}
                    placeholder="Left"
                    className="text-xs border border-slate-300 px-2 py-1.5 bg-white outline-none"
                  />
                  <input
                    type="text"
                    value={ftrCenter}
                    onChange={(e) => setFtrCenter(e.target.value)}
                    placeholder="Page {page} of {total}"
                    className="text-xs border border-slate-300 px-2 py-1.5 bg-white outline-none"
                  />
                  <input
                    type="text"
                    value={ftrRight}
                    onChange={(e) => setFtrRight(e.target.value)}
                    placeholder="Right"
                    className="text-xs border border-slate-300 px-2 py-1.5 bg-white outline-none"
                  />
                </div>
              )}
            </div>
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
              type="submit"
              data-testid="pdf-settings-apply-btn"
              className="px-4 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 border border-rose-700 cursor-pointer"
            >
              Apply to Document
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
