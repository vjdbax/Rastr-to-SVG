import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { documentToSvgString } from '../vector/geometry';
import type { VectorDocument } from '../vector/types';

interface ExportModalProps {
  doc: VectorDocument;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ doc, onClose }) => {
  const [includeHidden, setIncludeHidden] = useState(false);
  const [copied, setCopied] = useState(false);

  const svgContent = useMemo(
    () => documentToSvgString(doc, { includeHiddenLayers: includeHidden }),
    [doc, includeHidden]
  );

  const sizeKb = (new Blob([svgContent]).size / 1024).toFixed(1);

  const handleDownload = () => {
    const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeName = doc.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9а-яА-Я_-]+/g, '_');
    link.href = url;
    link.download = `${safeName || 'vector'}.svg`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(svgContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#14171D] border border-white/12 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <h2 id="export-modal-title" className="font-display text-base font-semibold text-white">
              Экспорт многослойного SVG
            </h2>
            <p className="text-xs text-slate-400 tabular-nums mt-0.5">
              {doc.layers.length} слоёв · {doc.width} × {doc.height} px · {sizeKb} КБ
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно экспорта"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/8 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={includeHidden}
              onChange={(e) => setIncludeHidden(e.target.checked)}
              className="rounded border-white/20 bg-[#0E1014] text-blue-600 focus:ring-blue-500"
            />
            <span>Включить скрытые слои (с атрибутом display=&quot;none&quot;)</span>
          </label>

          <pre className="bg-[#0B0D10] border border-white/10 rounded-lg p-3 text-[11px] font-mono text-slate-300 max-h-64 overflow-auto whitespace-pre">
            {svgContent.length > 4000
              ? `${svgContent.slice(0, 4000)}\n\n<!-- Показаны первые 4000 символов (${sizeKb} КБ всего) -->`
              : svgContent}
          </pre>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-white/8 text-slate-100 hover:bg-white/14 transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Скопировано</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Копировать код SVG</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-500 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Скачать .svg</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
