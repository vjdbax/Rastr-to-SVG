import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Pipette,
  RotateCcw,
  Scissors,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { countLayerNodes, documentToSvgString } from '../vector/geometry';
import type {
  EyedropperMode,
  PaletteColorEntry,
  SelectionState,
  VectorDocument,
} from '../vector/types';

interface RightInspectorProps {
  doc: VectorDocument | null;
  selection: SelectionState;
  onUpdatePathStyle: (
    layerId: string,
    pathId: string,
    patch: { fill?: string; stroke?: string; strokeWidth?: number; opacity?: number }
  ) => void;
  onSimplifyPath: (layerId: string, pathId: string) => void;
  onDeletePath: (layerId: string, pathId: string) => void;
  onMoveAnchorNumeric: (
    layerId: string,
    pathId: string,
    subpathIndex: number,
    pointIndex: number,
    x: number,
    y: number
  ) => void;
  onTogglePointType: (
    layerId: string,
    pathId: string,
    subpathIndex: number,
    pointIndex: number
  ) => void;
  onDeletePoint: (
    layerId: string,
    pathId: string,
    subpathIndex: number,
    pointIndex: number
  ) => void;
  isEyedropperActive: boolean;
  eyedropperMode: EyedropperMode;
  onChangeEyedropperMode: (mode: EyedropperMode) => void;
  onExitEyedropper: () => void;
  paletteColors: PaletteColorEntry[];
  isCustomPalette: boolean;
  onChangeLocalSensitivity: (hex: string, sensitivity: number) => void;
  onDeletePaletteColor: (hex: string) => void;
  onResetAutoPalette: () => void;
}

export const RightInspector: React.FC<RightInspectorProps> = ({
  doc,
  selection,
  onUpdatePathStyle,
  onSimplifyPath,
  onDeletePath,
  onMoveAnchorNumeric,
  onTogglePointType,
  onDeletePoint,
  isEyedropperActive,
  eyedropperMode,
  onChangeEyedropperMode,
  onExitEyedropper,
  paletteColors,
  isCustomPalette,
  onChangeLocalSensitivity,
  onDeletePaletteColor,
  onResetAutoPalette,
}) => {
  const [copied, setCopied] = useState(false);

  const selectedLayer = doc?.layers.find((l) => l.id === selection.layerId) ?? null;
  const selectedPath =
    selectedLayer?.paths.find((p) => p.id === selection.pathId) ?? null;
  const selectedSubpath =
    selectedPath && selection.subpathIndex !== null
      ? selectedPath.subpaths[selection.subpathIndex] ?? null
      : null;
  const selectedPoint =
    selectedSubpath && selection.pointIndex !== null
      ? selectedSubpath.points[selection.pointIndex] ?? null
      : null;

  const stats = useMemo(() => {
    if (!doc) return { paths: 0, nodes: 0 };
    let paths = 0;
    let nodes = 0;
    for (const l of doc.layers) {
      paths += l.paths.length;
      nodes += countLayerNodes(l);
    }
    return { paths, nodes };
  }, [doc]);

  const svgPreview = useMemo(() => {
    if (!doc) return '';
    const full = documentToSvgString(doc);
    return full.length > 900 ? `${full.slice(0, 900)}\n  <!-- ... -->\n</svg>` : full;
  }, [doc]);

  const handleCopySvg = async () => {
    if (!doc) return;
    try {
      await navigator.clipboard.writeText(documentToSvgString(doc));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored if permission denied
    }
  };

  return (
    <aside className="w-full lg:w-[272px] shrink-0 border-t lg:border-t-0 lg:border-l border-white/10 bg-[#14171D] flex flex-col min-h-0 overflow-y-auto divide-y divide-white/8">
      {/* Vector Palette (activates in Eyedropper mode) */}
      {isEyedropperActive && (
        <section
          className="p-4 space-y-3 bg-emerald-950/15"
          data-testid="right-vector-palette"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
              <Pipette className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Палитра вектора ({paletteColors.length})</span>
            </h2>
            <div className="flex items-center gap-1">
              {isCustomPalette && (
                <button
                  type="button"
                  onClick={onResetAutoPalette}
                  title="Вернуться к автоматическому определению цветов"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] rounded bg-white/8 text-slate-200 hover:text-white cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Авто</span>
                </button>
              )}
              <button
                type="button"
                onClick={onExitEyedropper}
                aria-label="Закрыть режим пипетки"
                title="Выйти из режима пипетки (Esc)"
                className="p-1 rounded text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div
            role="group"
            aria-label="Действие пипетки"
            className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0E1014] border border-white/10"
          >
            <button
              type="button"
              aria-pressed={eyedropperMode === 'add'}
              onClick={() => onChangeEyedropperMode('add')}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                eyedropperMode === 'add'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              + Добавить цвет
            </button>
            <button
              type="button"
              aria-pressed={eyedropperMode === 'remove'}
              onClick={() => onChangeEyedropperMode('remove')}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                eyedropperMode === 'remove'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              − Удалить цвет
            </button>
          </div>

          <p className="text-[11px] text-slate-400 leading-snug">
            {eyedropperMode === 'add'
              ? 'Кликните по фото или контуру, чтобы добавить цвет в палитру вектора.'
              : 'Кликните по цвету на холсте или в списке, чтобы удалить его из палитры.'}
          </p>

          {paletteColors.length > 0 ? (
            <div className="space-y-1.5">
              {paletteColors.map((entry) => (
                <div
                  key={entry.hex}
                  className="p-2 rounded-md bg-[#0E1014] border border-white/8 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-4 h-4 rounded border border-white/20 shrink-0"
                        style={{ backgroundColor: entry.hex }}
                      />
                      <span className="font-mono text-[11px] text-slate-200 tabular-nums">
                        {entry.hex}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {entry.sensitivity}%
                      </span>
                      <button
                        type="button"
                        disabled={paletteColors.length <= 1}
                        onClick={() => onDeletePaletteColor(entry.hex)}
                        aria-label={`Удалить цвет ${entry.hex}`}
                        title="Удалить цвет из вектора"
                        className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={2}
                    aria-label={`Чувствительность цвета ${entry.hex}`}
                    value={entry.sensitivity}
                    onChange={(e) =>
                      onChangeLocalSensitivity(entry.hex, Number(e.target.value))
                    }
                    className="w-full studio-slider"
                  />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">
              Палитра появится после векторизации изображения.
            </p>
          )}
        </section>
      )}

      {/* Node Inspector (when an anchor point is selected) */}
      {selectedLayer && selectedPath && selectedPoint && selection.subpathIndex !== null && selection.pointIndex !== null && (
        <section className="p-4 space-y-3" data-testid="node-inspector">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-white">Выбранный узел</h2>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              #{selection.pointIndex + 1}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="node-x"
                className="block text-[11px] text-slate-400 mb-1"
              >
                Позиция X
              </label>
              <input
                id="node-x"
                type="number"
                step="0.5"
                value={selectedPoint.x}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!Number.isNaN(val)) {
                    onMoveAnchorNumeric(
                      selectedLayer.id,
                      selectedPath.id,
                      selection.subpathIndex!,
                      selection.pointIndex!,
                      val,
                      selectedPoint.y
                    );
                  }
                }}
                className="w-full bg-[#0E1014] border border-white/12 rounded px-2 py-1 text-xs font-mono tabular-nums text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="node-y"
                className="block text-[11px] text-slate-400 mb-1"
              >
                Позиция Y
              </label>
              <input
                id="node-y"
                type="number"
                step="0.5"
                value={selectedPoint.y}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  if (!Number.isNaN(val)) {
                    onMoveAnchorNumeric(
                      selectedLayer.id,
                      selectedPath.id,
                      selection.subpathIndex!,
                      selection.pointIndex!,
                      selectedPoint.x,
                      val
                    );
                  }
                }}
                className="w-full bg-[#0E1014] border border-white/12 rounded px-2 py-1 text-xs font-mono tabular-nums text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onTogglePointType(
                  selectedLayer.id,
                  selectedPath.id,
                  selection.subpathIndex!,
                  selection.pointIndex!
                )
              }
              className="flex-1 px-2.5 py-1.5 text-xs rounded-md bg-[#0E1014] border border-white/12 text-slate-200 hover:border-blue-500/60 transition-colors cursor-pointer whitespace-nowrap"
            >
              {selectedPoint.type === 'smooth' ? 'Сделать углом' : 'Сделать гладким'}
            </button>
            <button
              type="button"
              disabled={(selectedSubpath?.points.length ?? 0) <= 3}
              onClick={() =>
                onDeletePoint(
                  selectedLayer.id,
                  selectedPath.id,
                  selection.subpathIndex!,
                  selection.pointIndex!
                )
              }
              aria-label="Удалить выбранный узел"
              className="p-1.5 rounded-md bg-[#0E1014] border border-white/12 text-rose-400 hover:bg-rose-500/15 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      )}

      {/* Contour / Path Inspector */}
      {selectedLayer && selectedPath ? (
        <section className="p-4 space-y-4" data-testid="path-inspector">
          <div>
            <h2 className="text-xs font-semibold text-white">Свойства контура</h2>
            <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
              {selectedPath.subpaths.length}{' '}
              {selectedPath.subpaths.length === 1 ? 'контур' : 'подконтура (с вырезами)'} ·{' '}
              {selectedPath.subpaths.reduce((acc, s) => acc + s.points.length, 0)} узл.
            </p>
          </div>

          {/* Fill Color */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-300">Заливка</span>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Цвет заливки контура"
                value={selectedPath.fill === 'none' ? '#000000' : selectedPath.fill}
                onChange={(e) =>
                  onUpdatePathStyle(selectedLayer.id, selectedPath.id, {
                    fill: e.target.value.toUpperCase(),
                  })
                }
                className="w-6 h-6 rounded border border-white/15 bg-transparent cursor-pointer"
              />
              <span className="font-mono text-xs text-slate-200 tabular-nums">
                {selectedPath.fill}
              </span>
            </div>
          </div>

          {/* Stroke */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-300">Обводка</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePathStyle(selectedLayer.id, selectedPath.id, {
                      stroke: selectedPath.stroke === 'none' ? '#111827' : 'none',
                      strokeWidth: selectedPath.stroke === 'none' ? 2 : 0,
                    })
                  }
                  className="px-2 py-0.5 text-[11px] rounded bg-[#0E1014] border border-white/12 text-slate-200 hover:border-blue-500/60 cursor-pointer"
                >
                  {selectedPath.stroke === 'none' ? 'Добавить' : 'Убрать'}
                </button>
                {selectedPath.stroke !== 'none' && (
                  <input
                    type="color"
                    aria-label="Цвет обводки контура"
                    value={selectedPath.stroke}
                    onChange={(e) =>
                      onUpdatePathStyle(selectedLayer.id, selectedPath.id, {
                        stroke: e.target.value.toUpperCase(),
                      })
                    }
                    className="w-6 h-6 rounded border border-white/15 bg-transparent cursor-pointer"
                  />
                )}
              </div>
            </div>

            {selectedPath.stroke !== 'none' && (
              <div>
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-slate-400">Толщина обводки</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {selectedPath.strokeWidth} px
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={16}
                  step={0.5}
                  value={selectedPath.strokeWidth}
                  onChange={(e) =>
                    onUpdatePathStyle(selectedLayer.id, selectedPath.id, {
                      strokeWidth: Number(e.target.value),
                    })
                  }
                  className="w-full studio-slider"
                />
              </div>
            )}
          </div>

          {/* Opacity */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="text-slate-300">Непрозрачность</span>
              <span className="font-mono tabular-nums text-slate-100">
                {Math.round(selectedPath.opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={selectedPath.opacity}
              onChange={(e) =>
                onUpdatePathStyle(selectedLayer.id, selectedPath.id, {
                  opacity: Number(e.target.value),
                })
              }
              className="w-full studio-slider"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onSimplifyPath(selectedLayer.id, selectedPath.id)}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md bg-[#0E1014] border border-white/12 text-slate-200 hover:border-blue-500/60 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>Упростить</span>
            </button>
            <button
              type="button"
              onClick={() => onDeletePath(selectedLayer.id, selectedPath.id)}
              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md bg-[#0E1014] border border-white/12 text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Scissors className="w-3.5 h-3.5 shrink-0" />
              <span>Удалить</span>
            </button>
          </div>
        </section>
      ) : !isEyedropperActive ? (
        <section className="p-4 space-y-2">
          <h2 className="text-xs font-semibold text-white">Редактирование контуров</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Кликните по любой фигуре на холсте, чтобы изменить цвет, обводку или перетащить узлы кривой Безье.
          </p>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            В режиме «Узлы» клик по линии контура добавляет новую точку, а двойной клик по точке переключает тип (гладкий / угол).
          </p>
        </section>
      ) : null}

      {/* Document Metrics */}
      {doc && (
        <section className="p-4 space-y-2.5">
          <h2 className="text-xs font-semibold text-white">Параметры SVG</h2>
          <dl className="grid grid-cols-2 gap-y-2 text-xs">
            <dt className="text-slate-400">Размер</dt>
            <dd className="text-right font-mono tabular-nums text-slate-200">
              {doc.width} × {doc.height}
            </dd>
            <dt className="text-slate-400">Слоёв</dt>
            <dd className="text-right font-mono tabular-nums text-slate-200">
              {doc.layers.length}
            </dd>
            <dt className="text-slate-400">Контуров</dt>
            <dd className="text-right font-mono tabular-nums text-slate-200">
              {stats.paths}
            </dd>
            <dt className="text-slate-400">Узлов</dt>
            <dd className="text-right font-mono tabular-nums text-slate-200">
              {stats.nodes}
            </dd>
          </dl>
        </section>
      )}

      {/* Live SVG Markup Preview */}
      {doc && (
        <section className="p-4 space-y-2.5 flex-1 flex flex-col min-h-[180px]">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-white">Код SVG</h2>
            <button
              type="button"
              onClick={handleCopySvg}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-white/8 text-slate-200 hover:bg-white/14 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span>Скопировано</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Копировать</span>
                </>
              )}
            </button>
          </div>
          <pre className="flex-1 bg-[#0B0D10] border border-white/8 rounded-md p-2.5 text-[10px] leading-relaxed font-mono text-slate-400 overflow-auto max-h-48 whitespace-pre">
            {svgPreview}
          </pre>
        </section>
      )}
    </aside>
  );
};
