import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Combine,
  Eye,
  EyeOff,
  GripVertical,
  Lock,
  Pipette,
  RefreshCw,
  RotateCcw,
  Trash2,
  Unlock,
} from 'lucide-react';
import { countLayerNodes } from '../vector/geometry';
import { TRACE_PRESETS } from '../vector/presets';
import type {
  ContourRenderMode,
  CurveFitMode,
  EyedropperMode,
  LayerTopologyMode,
  PaletteColorEntry,
  SelectionState,
  SupersampleFactor,
  TracePresetId,
  TraceSettings,
  VectorDocument,
} from '../vector/types';

interface LeftSidebarProps {
  doc: VectorDocument | null;
  selection: SelectionState;
  onSelectLayer: (layerId: string) => void;
  onToggleVisibility: (layerId: string) => void;
  onToggleLock: (layerId: string) => void;
  onRecolorLayer: (layerId: string, color: string) => void;
  onRenameLayer: (layerId: string, name: string) => void;
  onMoveLayer: (layerId: string, direction: 'up' | 'down') => void;
  onReorderLayer: (
    draggedLayerId: string,
    targetLayerId: string,
    position: 'above' | 'below'
  ) => void;
  onMergeLayerDown: (layerId: string) => void;
  onMergeLayers: (targetLayerId: string, sourceLayerIds: string[]) => void;
  onDeleteLayer: (layerId: string) => void;
  settings: TraceSettings;
  paletteColors: PaletteColorEntry[];
  detectedColorCount: number | null;
  onChangeSettings: (next: TraceSettings) => void;
  onChangeGlobalSensitivity: (sensitivity: number) => void;
  onChangeLocalSensitivity: (hex: string, sensitivity: number) => void;
  onDeletePaletteColor: (hex: string) => void;
  onResetAutoPalette: () => void;
  onActivateEyedropper: (mode: EyedropperMode) => void;
  onDetectColorsNow: () => void;
  onApplyPreset: (presetId: TracePresetId) => void;
  autoApply: boolean;
  onChangeAutoApply: (enabled: boolean) => void;
  onRetrace: () => void;
  isTracing: boolean;
}

const CONTOUR_MODES: { id: ContourRenderMode; label: string }[] = [
  { id: 'fill', label: 'Заливка' },
  { id: 'fill-stroke', label: 'С обводкой' },
  { id: 'stroke-only', label: 'Контур' },
];

const CURVE_MODES: { id: CurveFitMode; label: string; hint: string }[] = [
  {
    id: 'auto',
    label: 'Аналитика',
    hint: 'Распознаёт круговые дуги и острые углы автоматически по допуску',
  },
  {
    id: 'smooth',
    label: 'Плавные',
    hint: 'Максимальная плавность длинных дуг и минимум опорных узлов',
  },
  {
    id: 'tight',
    label: 'Точные',
    hint: 'Минимальное отклонение от растра на мелких изгибах',
  },
  {
    id: 'poly',
    label: 'Ломаная',
    hint: 'Прямые полигональные отрезки без кривых Безье',
  },
];

const SUPERSAMPLE_FACTORS: { id: SupersampleFactor; label: string }[] = [
  { id: 1, label: '1×' },
  { id: 2, label: '2×' },
  { id: 4, label: '4×' },
];

const TOPOLOGY_MODES: { id: LayerTopologyMode; label: string; hint: string }[] = [
  {
    id: 'cutout',
    label: 'Общие границы',
    hint: 'Стык-в-стык без наложения: чистая мозаика слоёв',
  },
  {
    id: 'stacking',
    label: 'Наложение',
    hint: 'Нижние слои служат подложкой, меньше узлов и без зазоров',
  },
];

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  doc,
  selection,
  onSelectLayer,
  onToggleVisibility,
  onToggleLock,
  onRecolorLayer,
  onRenameLayer,
  onMoveLayer,
  onReorderLayer,
  onMergeLayerDown,
  onMergeLayers,
  onDeleteLayer,
  settings,
  paletteColors,
  detectedColorCount,
  onChangeSettings,
  onChangeGlobalSensitivity,
  onChangeLocalSensitivity,
  onDeletePaletteColor,
  onResetAutoPalette,
  onActivateEyedropper,
  onDetectColorsNow,
  onApplyPreset,
  autoApply,
  onChangeAutoApply,
  onRetrace,
  isTracing,
}) => {
  const [activeTab, setActiveTab] = useState<'layers' | 'trace'>('layers');
  const [editingLayerId, setEditingLayerId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [hexDraft, setHexDraft] = useState<{ layerId: string; value: string } | null>(null);
  const [checkedLayerIds, setCheckedLayerIds] = useState<string[]>([]);
  const [draggedLayerId, setDraggedLayerId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    layerId: string;
    position: 'above' | 'below';
  } | null>(null);

  const orderedLayers = doc ? [...doc.layers].reverse() : [];
  const validLayerIdSet = new Set(orderedLayers.map((l) => l.id));
  const activeCheckedIds = checkedLayerIds.filter((id) => validLayerIdSet.has(id));
  const mergeTargetLayer =
    activeCheckedIds.length >= 2
      ? orderedLayers.find((l) => l.id === activeCheckedIds[0]) ?? null
      : null;
  const activeCurveHint =
    CURVE_MODES.find((c) => c.id === settings.curveMode)?.hint ?? '';
  const activeBilateralStrength = settings.bilateralFilter
    ? settings.bilateralStrength
    : 0;

  return (
    <aside className="w-full lg:w-[292px] shrink-0 border-b lg:border-b-0 lg:border-r border-white/10 bg-[#14171D] flex flex-col min-h-0">
      {/* Segmented Panel Switcher */}
      <div className="p-3 border-b border-white/10">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0E1014] border border-white/8">
          <button
            type="button"
            onClick={() => setActiveTab('layers')}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'layers'
                ? 'bg-[#222731] text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Слои ({doc?.layers.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('trace')}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'trace'
                ? 'bg-[#222731] text-white'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Параметры
          </button>
        </div>
      </div>

      {activeTab === 'layers' ? (
        <div className="flex-1 flex flex-col min-h-0">
          {mergeTargetLayer && (
            <div
              data-testid="layers-merge-bar"
              className="px-3 py-2 bg-blue-600/15 border-b border-blue-500/30 flex items-center justify-between gap-2 shrink-0"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-3.5 h-3.5 rounded border border-white/25 shrink-0"
                  style={{ backgroundColor: mergeTargetLayer.color }}
                  title={`Результирующий цвет: ${mergeTargetLayer.color}`}
                />
                <span className="text-[11px] font-medium text-slate-200 truncate">
                  Выбрано: {activeCheckedIds.length}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onMergeLayers(mergeTargetLayer.id, activeCheckedIds);
                    setCheckedLayerIds([]);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded bg-blue-600 text-white hover:bg-blue-500 cursor-pointer"
                >
                  <Combine className="w-3 h-3" />
                  <span>Объединить</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCheckedLayerIds([])}
                  className="px-1.5 py-1 text-[11px] rounded text-slate-300 hover:bg-white/10 cursor-pointer"
                >
                  Сброс
                </button>
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto divide-y divide-white/8">
          {!doc || orderedLayers.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 leading-relaxed">
              Слои появятся после векторизации изображения. Загрузите фото или выберите образец.
            </div>
          ) : (
            orderedLayers.map((layer, visualIdx) => {
              const isSelected = selection.layerId === layer.id;
              const isChecked = activeCheckedIds.includes(layer.id);
              const nodeCount = countLayerNodes(layer);
              const isTop = visualIdx === 0;
              const isBottom = visualIdx === orderedLayers.length - 1;

              const isDragging = draggedLayerId === layer.id;
              const isDropAbove =
                dropTarget?.layerId === layer.id && dropTarget.position === 'above';
              const isDropBelow =
                dropTarget?.layerId === layer.id && dropTarget.position === 'below';

              return (
                <div
                  key={layer.id}
                  data-testid={`layer-item-${layer.id}`}
                  draggable={editingLayerId !== layer.id}
                  onDragStart={(e) => {
                    if (editingLayerId === layer.id) {
                      e.preventDefault();
                      return;
                    }
                    setDraggedLayerId(layer.id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', layer.id);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    const sourceId = draggedLayerId || e.dataTransfer.getData('text/plain');
                    if (sourceId === layer.id) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pos: 'above' | 'below' =
                      e.clientY < rect.top + rect.height / 2 ? 'above' : 'below';
                    if (
                      dropTarget?.layerId !== layer.id ||
                      dropTarget.position !== pos
                    ) {
                      setDropTarget({ layerId: layer.id, position: pos });
                    }
                  }}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      if (dropTarget?.layerId === layer.id) {
                        setDropTarget(null);
                      }
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const sourceId = draggedLayerId || e.dataTransfer.getData('text/plain');
                    const pos = dropTarget?.layerId === layer.id ? dropTarget.position : 'above';
                    setDraggedLayerId(null);
                    setDropTarget(null);
                    if (sourceId && sourceId !== layer.id) {
                      onReorderLayer(sourceId, layer.id, pos);
                    }
                  }}
                  onDragEnd={() => {
                    setDraggedLayerId(null);
                    setDropTarget(null);
                  }}
                  className={`px-3 py-2.5 transition-colors border-t-2 border-b-2 ${
                    isDropAbove
                      ? 'border-t-blue-500 border-b-transparent'
                      : isDropBelow
                        ? 'border-t-transparent border-b-blue-500'
                        : 'border-t-transparent border-b-transparent'
                  } ${isDragging ? 'opacity-45' : ''} ${
                    isSelected ? 'bg-blue-600/12' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    {orderedLayers.length >= 2 && (
                      <input
                        type="checkbox"
                        checked={isChecked}
                        aria-label={`Выбрать слой ${layer.name} для объединения`}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setCheckedLayerIds((prev) =>
                              prev.includes(layer.id) ? prev : [...prev, layer.id]
                            );
                          } else {
                            setCheckedLayerIds((prev) =>
                              prev.filter((id) => id !== layer.id)
                            );
                          }
                        }}
                        className="rounded border-white/20 bg-[#0E1014] text-blue-600 focus:ring-blue-500 shrink-0 cursor-pointer"
                      />
                    )}
                    <span
                      title="Перетащите мышкой для изменения порядка слоя"
                      aria-hidden="true"
                      className="text-slate-600 hover:text-slate-300 cursor-grab active:cursor-grabbing shrink-0"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </span>
                    <label
                      className="relative w-5 h-5 rounded border border-white/20 shrink-0 cursor-pointer overflow-hidden"
                      style={{ backgroundColor: layer.color }}
                      title={`Цвет слоя: ${layer.color}`}
                    >
                      <input
                        type="color"
                        value={layer.color}
                        aria-label={`Изменить цвет слоя ${layer.name}`}
                        onChange={(e) => onRecolorLayer(layer.id, e.target.value.toUpperCase())}
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      />
                    </label>

                    <div className="flex-1 min-w-0">
                      {editingLayerId === layer.id ? (
                        <input
                          type="text"
                          value={draftName}
                          autoFocus
                          aria-label="Новое имя слоя"
                          onChange={(e) => setDraftName(e.target.value)}
                          onBlur={() => {
                            if (draftName.trim()) onRenameLayer(layer.id, draftName.trim());
                            setEditingLayerId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              if (draftName.trim()) onRenameLayer(layer.id, draftName.trim());
                              setEditingLayerId(null);
                            } else if (e.key === 'Escape') {
                              setEditingLayerId(null);
                            }
                          }}
                          className="w-full bg-[#0E1014] border border-blue-500 rounded px-1.5 py-0.5 text-xs text-white focus:outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectLayer(layer.id)}
                          onDoubleClick={() => {
                            setEditingLayerId(layer.id);
                            setDraftName(layer.name);
                          }}
                          className="w-full text-left cursor-pointer focus-visible:outline-none"
                        >
                          <div className="text-xs font-medium text-slate-100 truncate">
                            {layer.name}
                          </div>
                          <div className="text-[11px] text-slate-400 tabular-nums mt-0.5 flex items-center gap-1.5">
                            <span>{layer.paths.length} конт.</span>
                            <span aria-hidden="true">·</span>
                            <span>{nodeCount} узл.</span>
                          </div>
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleVisibility(layer.id)}
                        aria-label={
                          layer.visible
                            ? `Скрыть слой ${layer.name}`
                            : `Показать слой ${layer.name}`
                        }
                        title={layer.visible ? 'Скрыть слой' : 'Показать слой'}
                        className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/8 cursor-pointer"
                      >
                        {layer.visible ? (
                          <Eye className="w-3.5 h-3.5" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5 text-slate-600" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleLock(layer.id)}
                        aria-label={
                          layer.locked
                            ? `Разблокировать слой ${layer.name}`
                            : `Заблокировать слой ${layer.name}`
                        }
                        title={layer.locked ? 'Разблокировать' : 'Заблокировать'}
                        className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/8 cursor-pointer"
                      >
                        {layer.locked ? (
                          <Lock className="w-3.5 h-3.5 text-amber-400" />
                        ) : (
                          <Unlock className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isSelected && (
                    <div className="mt-2 pt-2 border-t border-white/6 space-y-2">
                      {/* Manual HEX color input & quick merge target */}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-300">Цвет</span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={7}
                            aria-label={`HEX цвет слоя ${layer.name}`}
                            value={
                              hexDraft?.layerId === layer.id
                                ? hexDraft.value
                                : layer.color.toUpperCase()
                            }
                            onChange={(e) => {
                              const val = e.target.value.toUpperCase();
                              setHexDraft({ layerId: layer.id, value: val });
                              if (/^#[0-9A-F]{6}$/.test(val)) {
                                onRecolorLayer(layer.id, val);
                              }
                            }}
                            onBlur={() => setHexDraft(null)}
                            className="w-[74px] bg-[#0E1014] border border-white/15 rounded px-1.5 py-0.5 font-mono text-[11px] text-slate-100 tabular-nums focus:outline-none focus:border-blue-500"
                          />
                        </div>
                      </div>

                      {layer.id !== 'layer-image-outline' && (() => {
                        const paletteEntry = paletteColors.find(
                          (c) => c.hex.toUpperCase() === layer.color.toUpperCase()
                        );
                        if (!paletteEntry) return null;
                        return (
                          <div>
                            <div className="flex items-center justify-between text-[11px] mb-1">
                              <label
                                htmlFor={`layer-sens-${layer.id}`}
                                className="text-slate-300"
                              >
                                Чувствительность цвета
                              </label>
                              <span className="font-mono tabular-nums text-slate-200">
                                {paletteEntry.sensitivity}%
                              </span>
                            </div>
                            <input
                              id={`layer-sens-${layer.id}`}
                              type="range"
                              min={0}
                              max={100}
                              step={2}
                              value={paletteEntry.sensitivity}
                              onChange={(e) =>
                                onChangeLocalSensitivity(
                                  paletteEntry.hex,
                                  Number(e.target.value)
                                )
                              }
                              className="w-full studio-slider"
                            />
                          </div>
                        );
                      })()}

                      {orderedLayers.length >= 2 && (
                        <div className="flex items-center gap-1.5">
                          <label
                            htmlFor={`merge-target-${layer.id}`}
                            className="text-[11px] text-slate-400 shrink-0"
                          >
                            Слить в:
                          </label>
                          <select
                            id={`merge-target-${layer.id}`}
                            value=""
                            onChange={(e) => {
                              const targetId = e.target.value;
                              if (targetId) {
                                onMergeLayers(targetId, [targetId, layer.id]);
                              }
                            }}
                            className="flex-1 min-w-0 bg-[#0E1014] border border-white/12 rounded px-1.5 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
                          >
                            <option value="">Выберите слой / цвет...</option>
                            {orderedLayers
                              .filter((other) => other.id !== layer.id)
                              .map((other) => (
                                <option key={other.id} value={other.id}>
                                  {other.name}
                                </option>
                              ))}
                          </select>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isTop}
                            onClick={() => onMoveLayer(layer.id, 'up')}
                            aria-label={`Поднять слой ${layer.name}`}
                            title="Поднять слой выше"
                            className="p-1 rounded text-slate-300 hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBottom}
                            onClick={() => onMoveLayer(layer.id, 'down')}
                            aria-label={`Опустить слой ${layer.name}`}
                            title="Опустить слой ниже"
                            className="p-1 rounded text-slate-300 hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBottom}
                            onClick={() => onMergeLayerDown(layer.id)}
                            aria-label={`Объединить слой ${layer.name} с нижним`}
                            title="Объединить с нижним слоем"
                            className="p-1 rounded text-slate-300 hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                          >
                            <Combine className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => onDeleteLayer(layer.id)}
                          aria-label={`Удалить слой ${layer.name}`}
                          title="Удалить слой"
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Удалить</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {/* Tracing Presets */}
          <div>
            <div className="text-xs font-medium text-slate-300 mb-2">Пресеты трассировки</div>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(TRACE_PRESETS) as TracePresetId[]).map((presetId) => (
                <button
                  key={presetId}
                  type="button"
                  onClick={() => onApplyPreset(presetId)}
                  className="px-2.5 py-1.5 text-xs rounded-md bg-[#0E1014] border border-white/10 text-slate-200 hover:border-blue-500/60 hover:text-white transition-colors text-left truncate cursor-pointer"
                >
                  {TRACE_PRESETS[presetId].label}
                </button>
              ))}
            </div>
          </div>

          {/* 1. Managed Preprocessing BEFORE Tracing */}
          <div className="border-t border-white/8 pt-4 space-y-3">
            <div className="text-xs font-medium text-slate-300">
              Предобработка перед трассировкой
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="bilateral-strength" className="text-slate-300">
                  Сглаживание полутонов (Bilateral)
                </label>
                <span className="font-mono tabular-nums text-slate-100">
                  {activeBilateralStrength === 0 ? 'Выкл' : `${activeBilateralStrength}%`}
                </span>
              </div>
              <input
                id="bilateral-strength"
                type="range"
                min={0}
                max={100}
                step={5}
                value={activeBilateralStrength}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  onChangeSettings({
                    ...settings,
                    bilateralFilter: val > 0,
                    bilateralStrength: val,
                  });
                }}
                className="w-full studio-slider"
              />
              <p className="text-[11px] text-slate-400 leading-snug mt-1">
                Убирает рваные пятна на градиентах текстуры, сохраняя резкость глаз и границ
              </p>
            </div>

            <div className="space-y-2 pt-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-300">Апскейл перед трассировкой</span>
                <div
                  role="group"
                  aria-label="Апскейл перед трассировкой"
                  className="grid grid-cols-3 gap-0.5 p-0.5 rounded-md bg-[#0E1014] border border-white/8"
                >
                  {SUPERSAMPLE_FACTORS.map((sf) => (
                    <button
                      key={sf.id}
                      type="button"
                      aria-pressed={settings.supersampleFactor === sf.id}
                      onClick={() =>
                        onChangeSettings({ ...settings, supersampleFactor: sf.id })
                      }
                      className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                        settings.supersampleFactor === sf.id
                          ? 'bg-[#252B36] text-white'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {sf.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.thinDetailStrokes}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, thinDetailStrokes: e.target.checked })
                  }
                  className="rounded border-white/20 bg-[#0E1014] text-blue-600 focus:ring-blue-500"
                />
                <span>Усиление тонких деталей (усы, ресницы)</span>
              </label>

              {settings.thinDetailStrokes && (
                <div className="pl-1">
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <label htmlFor="thin-detail-sens" className="text-slate-300">
                      Захват тонких штрихов
                    </label>
                    <span className="font-mono tabular-nums text-slate-100">
                      {settings.thinDetailSensitivity}%
                    </span>
                  </div>
                  <input
                    id="thin-detail-sens"
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={settings.thinDetailSensitivity}
                    onChange={(e) =>
                      onChangeSettings({
                        ...settings,
                        thinDetailSensitivity: Number(e.target.value),
                      })
                    }
                    className="w-full studio-slider"
                  />
                </div>
              )}
            </div>
          </div>

          {/* 2. Colors & Strict Grayscale */}
          <div className="border-t border-white/8 pt-4 space-y-3">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.grayscaleMode}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    grayscaleMode: e.target.checked,
                    customPalette: null,
                  })
                }
                className="rounded border-white/20 bg-[#0E1014] text-blue-600 focus:ring-blue-500"
              />
              <span>Строгий монохром (Grayscale)</span>
            </label>

            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.autoColorCount}
                  onChange={(e) => {
                    if (e.target.checked) {
                      onDetectColorsNow();
                    } else {
                      onChangeSettings({ ...settings, autoColorCount: false });
                    }
                  }}
                  className="rounded border-white/20 bg-[#0E1014] text-blue-600 focus:ring-blue-500"
                />
                <span>Автоопределение цветов</span>
              </label>
              {!settings.autoColorCount && (
                <button
                  type="button"
                  onClick={onDetectColorsNow}
                  className="text-[11px] text-blue-400 hover:text-blue-300 cursor-pointer whitespace-nowrap"
                >
                  Определить
                </button>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="trace-colors" className="text-slate-300">
                  Количество цветов
                </label>
                <span className="font-mono tabular-nums text-slate-100">
                  {settings.autoColorCount && detectedColorCount !== null
                    ? `${detectedColorCount} (авто)`
                    : settings.colorCount}
                </span>
              </div>
              <input
                id="trace-colors"
                type="range"
                min={2}
                max={16}
                step={1}
                value={
                  settings.customPalette && settings.customPalette.length > 0
                    ? settings.customPalette.length
                    : settings.autoColorCount && detectedColorCount !== null
                      ? detectedColorCount
                      : settings.colorCount
                }
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    autoColorCount: false,
                    customPalette: null,
                    colorCount: Number(e.target.value),
                  })
                }
                className="w-full studio-slider"
              />
            </div>

            {!settings.grayscaleMode && (
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <label htmlFor="trace-global-sensitivity" className="text-slate-300">
                    Чувствительность оттенков
                  </label>
                  <span className="font-mono tabular-nums text-slate-100">
                    {settings.globalColorSensitivity}%
                  </span>
                </div>
                <input
                  id="trace-global-sensitivity"
                  type="range"
                  min={0}
                  max={100}
                  step={2}
                  value={settings.globalColorSensitivity}
                  onChange={(e) => onChangeGlobalSensitivity(Number(e.target.value))}
                  className="w-full studio-slider"
                />
              </div>
            )}

            {/* Active Vector Palette + Local Color Sensitivity + Eyedropper */}
            <div className="pt-1 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-300">
                  Палитра вектора ({paletteColors.length})
                </span>
                <div className="flex items-center gap-1.5">
                  {settings.customPalette && (
                    <button
                      type="button"
                      onClick={onResetAutoPalette}
                      title="Вернуться к автоматическому определению цветов"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] rounded bg-white/6 text-slate-300 hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Авто</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onActivateEyedropper('add')}
                    title="Взять цвет с оригинала пипеткой"
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30 cursor-pointer"
                  >
                    <Pipette className="w-3 h-3" />
                    <span>Пипетка</span>
                  </button>
                </div>
              </div>

              {paletteColors.length > 0 && (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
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
              )}
            </div>
          </div>

          {/* 3. Bezier Curve Fitting (Clean 2-Axis Controls) & Topology */}
          <div className="border-t border-white/8 pt-4 space-y-3">
            <div className="space-y-2">
              <div className="text-xs font-medium text-slate-300">
                Режим кривых Безье
              </div>
              <div
                role="group"
                aria-label="Режим кривых Безье"
                className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0E1014] border border-white/8"
              >
                {CURVE_MODES.map((cm) => (
                  <button
                    key={cm.id}
                    type="button"
                    aria-pressed={settings.curveMode === cm.id}
                    onClick={() => onChangeSettings({ ...settings, curveMode: cm.id })}
                    className={`px-2 py-1.5 text-[11px] font-medium rounded transition-colors truncate cursor-pointer ${
                      settings.curveMode === cm.id
                        ? 'bg-[#252B36] text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {cm.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                {activeCurveHint}
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="trace-simplify" className="text-slate-300">
                  Точность прилегания (допуск)
                </label>
                <span className="font-mono tabular-nums text-slate-100">
                  {settings.simplifyTolerance.toFixed(1)} px
                </span>
              </div>
              <input
                id="trace-simplify"
                type="range"
                min={0.3}
                max={3.5}
                step={0.1}
                value={settings.simplifyTolerance}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    simplifyTolerance: Number(e.target.value),
                  })
                }
                className="w-full studio-slider"
              />
              <div className="flex justify-between text-[10px] text-slate-500 mt-0.5">
                <span>Точнее (больше узлов)</span>
                <span>Плавнее дуги</span>
              </div>
            </div>

            {settings.curveMode !== 'poly' && (
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <label htmlFor="trace-corner" className="text-slate-300">
                    Острота углов
                  </label>
                  <span className="font-mono tabular-nums text-slate-100">
                    {settings.cornerAngle}°
                  </span>
                </div>
                <input
                  id="trace-corner"
                  type="range"
                  min={20}
                  max={135}
                  step={5}
                  value={settings.cornerAngle}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, cornerAngle: Number(e.target.value) })
                  }
                  className="w-full studio-slider"
                />
              </div>
            )}

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="trace-detail" className="text-slate-300">
                  Порог мелких деталей
                </label>
                <span className="font-mono tabular-nums text-slate-100">
                  {settings.detailThreshold} px²
                </span>
              </div>
              <input
                id="trace-detail"
                type="range"
                min={2}
                max={80}
                step={2}
                value={settings.detailThreshold}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    detailThreshold: Number(e.target.value),
                  })
                }
                className="w-full studio-slider"
              />
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="text-xs font-medium text-slate-300">Топология слоёв</div>
              <div
                role="group"
                aria-label="Топология слоёв"
                className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0E1014] border border-white/8"
              >
                {TOPOLOGY_MODES.map((tm) => (
                  <button
                    key={tm.id}
                    type="button"
                    aria-pressed={settings.topologyMode === tm.id}
                    onClick={() =>
                      onChangeSettings({ ...settings, topologyMode: tm.id })
                    }
                    className={`px-2 py-1.5 text-[11px] font-medium rounded transition-colors truncate cursor-pointer ${
                      settings.topologyMode === tm.id
                        ? 'bg-[#252B36] text-white'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {tm.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                {TOPOLOGY_MODES.find((t) => t.id === settings.topologyMode)?.hint ?? ''}
              </p>
            </div>
          </div>

          {/* Contour Mode & Thickness */}
          <div className="border-t border-white/8 pt-4 space-y-3">
            <div className="text-xs font-medium text-slate-300">Режим контура</div>
            <div
              role="group"
              aria-label="Режим контура"
              className="grid grid-cols-[1fr_1.3fr_1fr] gap-1 p-1 rounded-lg bg-[#0E1014] border border-white/8"
            >
              {CONTOUR_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeSettings({ ...settings, contourMode: m.id })}
                  className={`px-1.5 py-1.5 text-[11px] font-medium rounded transition-colors truncate cursor-pointer ${
                    settings.contourMode === m.id
                      ? 'bg-[#252B36] text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label htmlFor="contour-thickness" className="text-slate-300">
                  Толщина контура
                </label>
                <span className="font-mono tabular-nums text-slate-100">
                  {settings.contourStrokeWidth.toFixed(1)} px
                </span>
              </div>
              <input
                id="contour-thickness"
                type="range"
                min={0.5}
                max={12}
                step={0.5}
                value={settings.contourStrokeWidth}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    contourStrokeWidth: Number(e.target.value),
                  })
                }
                className="w-full studio-slider"
              />
            </div>

            {settings.contourMode !== 'fill' && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-slate-300">Цвет линий</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeSettings({
                        ...settings,
                        contourStrokeColor:
                          settings.contourStrokeColor === 'auto' ? '#0F172A' : 'auto',
                      })
                    }
                    className={`px-2 py-1 text-[11px] rounded border transition-colors cursor-pointer ${
                      settings.contourStrokeColor === 'auto'
                        ? 'bg-blue-600/20 border-blue-500/50 text-blue-300'
                        : 'bg-[#0E1014] border-white/12 text-slate-300'
                    }`}
                  >
                    Цвет слоя
                  </button>
                  {settings.contourStrokeColor !== 'auto' && (
                    <input
                      type="color"
                      aria-label="Цвет линий контура"
                      value={settings.contourStrokeColor}
                      onChange={(e) =>
                        onChangeSettings({
                          ...settings,
                          contourStrokeColor: e.target.value.toUpperCase(),
                        })
                      }
                      className="w-6 h-6 rounded border border-white/15 bg-transparent cursor-pointer"
                    />
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Whole-Image Silhouette Outline with Offset */}
          <div className="border-t border-white/8 pt-4 space-y-3">
            <label className="flex items-center gap-2.5 text-xs font-medium text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.imageOutlineEnabled}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    imageOutlineEnabled: e.target.checked,
                  })
                }
                className="rounded border-white/20 bg-[#0E1014] text-blue-600 focus:ring-blue-500"
              />
              <span>Обводка изображения (силуэт)</span>
            </label>

            {settings.imageOutlineEnabled && (
              <div className="space-y-3 pl-1">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label htmlFor="image-outline-offset" className="text-slate-300">
                      Отступ обводки
                    </label>
                    <span className="font-mono tabular-nums text-slate-100">
                      {settings.imageOutlineOffset} px
                    </span>
                  </div>
                  <input
                    id="image-outline-offset"
                    type="range"
                    min={0}
                    max={40}
                    step={1}
                    value={settings.imageOutlineOffset}
                    onChange={(e) =>
                      onChangeSettings({
                        ...settings,
                        imageOutlineOffset: Number(e.target.value),
                      })
                    }
                    className="w-full studio-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <label htmlFor="image-outline-width" className="text-slate-300">
                      Толщина обводки
                    </label>
                    <span className="font-mono tabular-nums text-slate-100">
                      {settings.imageOutlineWidth.toFixed(1)} px
                    </span>
                  </div>
                  <input
                    id="image-outline-width"
                    type="range"
                    min={1}
                    max={12}
                    step={0.5}
                    value={settings.imageOutlineWidth}
                    onChange={(e) =>
                      onChangeSettings({
                        ...settings,
                        imageOutlineWidth: Number(e.target.value),
                      })
                    }
                    className="w-full studio-slider"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-300">Цвет обводки</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      aria-label="Цвет внешней обводки изображения"
                      value={settings.imageOutlineColor}
                      onChange={(e) =>
                        onChangeSettings({
                          ...settings,
                          imageOutlineColor: e.target.value.toUpperCase(),
                        })
                      }
                      className="w-6 h-6 rounded border border-white/15 bg-transparent cursor-pointer"
                    />
                    <span className="font-mono text-xs text-slate-200 tabular-nums">
                      {settings.imageOutlineColor}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Background, Despeckle & Auto-Apply */}
          <div className="border-t border-white/8 pt-4 space-y-3">
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-300">
                Внешний фон фото
              </div>
              <div
                role="group"
                aria-label="Внешний фон фото"
                className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0E1014] border border-white/8"
              >
                <button
                  type="button"
                  aria-pressed={settings.ignoreBackground}
                  onClick={() =>
                    onChangeSettings({ ...settings, ignoreBackground: true })
                  }
                  className={`px-2 py-1.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                    settings.ignoreBackground
                      ? 'bg-[#252B36] text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  Убран по краям
                </button>
                <button
                  type="button"
                  aria-pressed={!settings.ignoreBackground}
                  onClick={() =>
                    onChangeSettings({ ...settings, ignoreBackground: false })
                  }
                  className={`px-2 py-1.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                    !settings.ignoreBackground
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  Включён
                </button>
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                Внутренние белые детали (глаза, блики) сохраняются при удалении фона
              </p>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.despeckle}
                onChange={(e) =>
                  onChangeSettings({ ...settings, despeckle: e.target.checked })
                }
                className="rounded border-white/20 bg-[#0E1014] text-blue-600 focus:ring-blue-500"
              />
              <span>Фильтр растрового шума (3×3)</span>
            </label>

            <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={autoApply}
                onChange={(e) => onChangeAutoApply(e.target.checked)}
                className="rounded border-white/20 bg-[#0E1014] text-blue-600 focus:ring-blue-500"
              />
              <span>Автоприменение контуров</span>
            </label>
          </div>

          <button
            type="button"
            onClick={onRetrace}
            disabled={isTracing}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isTracing ? 'animate-spin' : ''}`} />
            <span>{isTracing ? 'Трассировка...' : 'Пересчитать контуры'}</span>
          </button>
        </div>
      )}
    </aside>
  );
};
