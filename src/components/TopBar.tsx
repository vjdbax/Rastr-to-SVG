import React from 'react';
import { Download } from 'lucide-react';
import type { ViewMode } from '../vector/types';

interface TopBarProps {
  viewMode: ViewMode;
  onChangeViewMode: (mode: ViewMode) => void;
  onOpenExport: () => void;
  hasDocument: boolean;
}

const VIEW_TABS: { id: ViewMode; label: string }[] = [
  { id: 'vector', label: 'Вектор' },
  { id: 'split', label: 'Сравнение' },
  { id: 'outline', label: 'Контуры' },
  { id: 'original', label: 'Исходник' },
];

export const TopBar: React.FC<TopBarProps> = ({
  viewMode,
  onChangeViewMode,
  onOpenExport,
  hasDocument,
}) => {
  return (
    <header className="h-14 shrink-0 border-b border-white/10 bg-[#14171D] px-5 flex items-center justify-between gap-8">
      {/* Zone 1: Single-line Brand Wordmark */}
      <div className="flex items-center shrink-0">
        <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
          VektorLab
        </span>
      </div>

      {/* Zone 2: Clean View Mode Navigation */}
      <nav
        aria-label="Режимы просмотра"
        className="flex items-center gap-1 bg-[#0E1014] p-1 rounded-lg border border-white/8 overflow-x-auto"
      >
        {VIEW_TABS.map((tab) => {
          const active = viewMode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeViewMode(tab.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                active
                  ? 'bg-[#222731] text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single Primary Action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onOpenExport}
          disabled={!hasDocument}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Экспорт SVG</span>
        </button>
      </div>
    </header>
  );
};
