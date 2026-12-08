import React, { useRef } from 'react';
import {
  Hand,
  ImageOff,
  Image as ImageIcon,
  Maximize2,
  MousePointer,
  PenTool,
  Pipette,
  Redo2,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { SAMPLE_ASSETS } from '../vector/presets';
import type { ArtboardBg, EditorTool, SampleAsset } from '../vector/types';

interface CanvasToolbarProps {
  activeSampleId: string | null;
  onSelectSample: (sample: SampleAsset) => void;
  onUploadFile: (file: File) => void;
  tool: EditorTool;
  onChangeTool: (tool: EditorTool) => void;
  ignoreBackground: boolean;
  onToggleIgnoreBackground: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomFit: () => void;
  artboardBg: ArtboardBg;
  onChangeArtboardBg: (bg: ArtboardBg) => void;
}

export const CanvasToolbar: React.FC<CanvasToolbarProps> = ({
  activeSampleId,
  onSelectSample,
  onUploadFile,
  tool,
  onChangeTool,
  ignoreBackground,
  onToggleIgnoreBackground,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  zoom,
  onZoomIn,
  onZoomOut,
  onZoomFit,
  artboardBg,
  onChangeArtboardBg,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="min-h-11 border-b border-white/10 bg-[#171A21] px-4 py-1.5 flex flex-wrap items-center justify-between gap-3">
      {/* Left: File Upload & Sample Assets */}
      <div className="flex items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          className="hidden"
          aria-label="Выбрать растровое изображение"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadFile(file);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-white/8 text-slate-100 hover:bg-white/14 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <Upload className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          <span>Загрузить фото</span>
        </button>

        <div className="h-4 w-px bg-white/12 shrink-0" aria-hidden="true" />

        <div className="flex items-center gap-1">
          {SAMPLE_ASSETS.map((sample) => {
            const isActive = activeSampleId === sample.id;
            return (
              <button
                key={sample.id}
                type="button"
                onClick={() => onSelectSample(sample)}
                className={`px-2.5 py-1.5 text-xs rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                  isActive
                    ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/6 border border-transparent'
                }`}
              >
                {sample.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Center: Editing Tools & Undo/Redo */}
      <div className="flex items-center gap-2">
        <div
          role="toolbar"
          aria-label="Инструменты редактирования"
          className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#0E1014] border border-white/8"
        >
          <button
            type="button"
            onClick={() => onChangeTool('select')}
            title="Выбор и перемещение контура (V)"
            aria-label="Выбор контура"
            aria-pressed={tool === 'select'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tool === 'select'
                ? 'bg-[#252B36] text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <MousePointer className="w-3.5 h-3.5 shrink-0" />
            <span>Выбор</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTool('node')}
            title="Редактор узлов и кривых Безье (A)"
            aria-label="Редактор узлов"
            aria-pressed={tool === 'node'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tool === 'node'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <PenTool className="w-3.5 h-3.5 shrink-0" />
            <span>Узлы</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTool(tool === 'eyedropper' ? 'select' : 'eyedropper')}
            title="Пипетка: открыть палитру вектора, добавить или удалить цвета (I)"
            aria-label="Пипетка"
            aria-pressed={tool === 'eyedropper'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tool === 'eyedropper'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Pipette className="w-3.5 h-3.5 shrink-0" />
            <span>Пипетка</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTool('pan')}
            title="Панорамирование холста (H)"
            aria-label="Панорама"
            aria-pressed={tool === 'pan'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tool === 'pan'
                ? 'bg-[#252B36] text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <Hand className="w-3.5 h-3.5 shrink-0" />
            <span>Рука</span>
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Отменить действие"
            title="Отменить (Ctrl+Z)"
            className="p-1.5 rounded text-slate-300 hover:bg-white/8 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Повторить действие"
            title="Повторить (Ctrl+Shift+Z)"
            className="p-1.5 rounded text-slate-300 hover:bg-white/8 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Right: Background Toggle, Artboard Background & Zoom */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleIgnoreBackground}
          aria-pressed={!ignoreBackground}
          aria-label="Переключить внешний фон изображения"
          title={
            ignoreBackground
              ? 'Внешний фон по краям удалён (нажмите, чтобы включить фон)'
              : 'Внешний фон включён как слой (нажмите, чтобы убрать фон)'
          }
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            !ignoreBackground
              ? 'bg-blue-600/20 border-blue-500/45 text-blue-200'
              : 'bg-[#0E1014] border-white/10 text-slate-300 hover:text-white'
          }`}
        >
          {ignoreBackground ? (
            <ImageOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          ) : (
            <ImageIcon className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          )}
          <span>{ignoreBackground ? 'Фон: Выкл' : 'Фон: Вкл'}</span>
        </button>

        <div
          role="group"
          aria-label="Фон монтажной области"
          className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#0E1014] border border-white/8"
        >
          {(
            [
              { id: 'checker', label: 'Сетка' },
              { id: 'white', label: 'Белый' },
              { id: 'dark', label: 'Тёмный' },
            ] as const
          ).map((bg) => (
            <button
              key={bg.id}
              type="button"
              onClick={() => onChangeArtboardBg(bg.id)}
              className={`px-2 py-1 text-[11px] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                artboardBg === bg.id
                  ? 'bg-[#252B36] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {bg.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 bg-[#0E1014] border border-white/8 rounded-md px-1 py-0.5">
          <button
            type="button"
            onClick={onZoomOut}
            aria-label="Уменьшить масштаб"
            className="p-1 text-slate-300 hover:text-white cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] tabular-nums text-slate-200 min-w-[3.2rem] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={onZoomIn}
            aria-label="Увеличить масштаб"
            className="p-1 text-slate-300 hover:text-white cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onZoomFit}
            aria-label="Вписать в экран"
            title="Вписать в экран"
            className="p-1 text-slate-400 hover:text-white cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
