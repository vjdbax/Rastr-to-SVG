/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { CanvasToolbar } from './components/CanvasToolbar';
import { ExportModal } from './components/ExportModal';
import { LeftSidebar } from './components/LeftSidebar';
import { RightInspector } from './components/RightInspector';
import { TopBar } from './components/TopBar';
import { VectorCanvas } from './components/VectorCanvas';
import { historyReducer, INITIAL_HISTORY_STATE } from './vector/history';
import {
  loadRasterFromFile,
  loadRasterFromUrl,
  type LoadedRasterImage,
} from './vector/imageLoader';
import {
  deleteAnchorPoint,
  deleteLayer,
  deletePath,
  insertAnchorOnPathAtPoint,
  mergeLayersIntoTarget,
  mergeLayerWithBelow,
  moveAnchorNode,
  moveLayerOrder,
  renameLayer,
  reorderLayerRelative,
  simplifySinglePath,
  toggleAnchorPointType,
  toggleLayerLock,
  toggleLayerVisibility,
  updateLayerColor,
  updatePathStyle,
} from './vector/operations';
import {
  DEFAULT_TRACE_SETTINGS,
  SAMPLE_ASSETS,
  TRACE_PRESETS,
} from './vector/presets';
import {
  preprocessRasterForTracing,
  type PreprocessedRaster,
} from './vector/preprocess';
import {
  computeLuminance,
  estimateOptimalColorCount,
  hexToRgb,
  isImageNearMonochrome,
  perceptualColorDistSq,
  quantizeImageData,
  rgbToHex,
  type QuantizedResult,
} from './vector/quantize';
import { traceQuantizedToDocument } from './vector/trace';
import type {
  ArtboardBg,
  EditorTool,
  EyedropperMode,
  PaletteColorEntry,
  Point2D,
  SampleAsset,
  SelectionState,
  TracePresetId,
  TraceSettings,
  VectorDocument,
  ViewMode,
} from './vector/types';

const EMPTY_SELECTION: SelectionState = {
  layerId: null,
  pathId: null,
  subpathIndex: null,
  pointIndex: null,
};

const TEXT_INPUT_TYPES = new Set([
  'text',
  'number',
  'search',
  'email',
  'password',
  'url',
  'tel',
]);

interface PreprocessCache {
  key: string;
  prep: PreprocessedRaster;
}

interface QuantizeCache {
  key: string;
  result: QuantizedResult;
  detectedColors: number;
}

export default function App() {
  const [raster, setRaster] = useState<LoadedRasterImage | null>(null);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(SAMPLE_ASSETS[0].id);
  const [settings, setSettings] = useState<TraceSettings>({
    ...DEFAULT_TRACE_SETTINGS,
    ...SAMPLE_ASSETS[0].defaultSettings,
  });
  const [detectedColorCount, setDetectedColorCount] = useState<number | null>(null);
  const [activePalette, setActivePalette] = useState<PaletteColorEntry[]>([]);
  const [autoApply, setAutoApply] = useState(true);

  const [history, dispatchHistory] = useReducer(historyReducer, INITIAL_HISTORY_STATE);
  const doc = history.present;

  const [selection, setSelection] = useState<SelectionState>(EMPTY_SELECTION);
  const [tool, setTool] = useState<EditorTool>('select');
  const [eyedropperMode, setEyedropperMode] = useState<EyedropperMode>('add');
  const [viewMode, setViewMode] = useState<ViewMode>('vector');
  const [artboardBg, setArtboardBg] = useState<ArtboardBg>('dark');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point2D>({ x: 0, y: 0 });
  const [isTracing, setIsTracing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);

  const objectUrlRef = useRef<string | null>(null);
  const preprocessCacheRef = useRef<PreprocessCache | null>(null);
  const quantizeCacheRef = useRef<QuantizeCache | null>(null);
  const suppressNextAutoTraceRef = useRef(false);

  const commitDocChange = useCallback(
    (updater: (current: VectorDocument) => VectorDocument) => {
      dispatchHistory({ type: 'COMMIT_UPDATER', updater });
    },
    []
  );

  const handleBeginMutation = useCallback(() => {
    dispatchHistory({ type: 'BEGIN_DRAG' });
  }, []);

  const handleLiveMutateDoc = useCallback((nextDoc: VectorDocument) => {
    dispatchHistory({ type: 'LIVE_UPDATE', doc: nextDoc });
  }, []);

  const handleUndo = useCallback(() => {
    dispatchHistory({ type: 'UNDO' });
  }, []);

  const handleRedo = useCallback(() => {
    dispatchHistory({ type: 'REDO' });
  }, []);

  const runVectorization = useCallback(
    (image: LoadedRasterImage, traceOpts: TraceSettings, pushHistory = false) => {
      setIsTracing(true);
      setErrorMsg(null);
      requestAnimationFrame(() => {
        try {
          const globalSens = traceOpts.globalColorSensitivity ?? 55;
          const customPal =
            Array.isArray(traceOpts.customPalette) && traceOpts.customPalette.length > 0
              ? traceOpts.customPalette
              : null;

          const ssFactor = traceOpts.supersampleFactor ?? 2;
          const useBilateral =
            (traceOpts.bilateralFilter ?? true) && (traceOpts.bilateralStrength ?? 55) > 0;
          const bilateralStr = traceOpts.bilateralStrength ?? 55;
          const grayscaleMode = traceOpts.grayscaleMode ?? false;
          const prepKey = `${image.srcUrl}|${ssFactor}|${useBilateral}|${bilateralStr}`;

          let prep: PreprocessedRaster;
          if (preprocessCacheRef.current?.key === prepKey) {
            prep = preprocessCacheRef.current.prep;
          } else {
            prep = preprocessRasterForTracing(
              image.rgba,
              image.traceWidth,
              image.traceHeight,
              {
                bilateralFilter: useBilateral,
                bilateralStrength: bilateralStr,
                supersampleFactor: ssFactor,
              }
            );
            preprocessCacheRef.current = { key: prepKey, prep };
          }

          const detected = estimateOptimalColorCount(
            prep.rgba,
            prep.width,
            prep.height,
            globalSens,
            grayscaleMode
          );
          setDetectedColorCount(detected);
          const effectiveColors = customPal
            ? customPal.length
            : traceOpts.autoColorCount
              ? detected
              : traceOpts.colorCount;

          const customKey = customPal
            ? customPal.map((c) => `${c.hex}:${c.sensitivity}`).join(',')
            : 'auto';
          const cacheKey = `${prepKey}|${effectiveColors}|${traceOpts.ignoreBackground}|${traceOpts.despeckle}|${globalSens}|${grayscaleMode}|${customKey}`;
          let quantized: QuantizedResult;
          if (quantizeCacheRef.current?.key === cacheKey) {
            quantized = quantizeCacheRef.current.result;
          } else {
            quantized = quantizeImageData(
              prep.rgba,
              prep.width,
              prep.height,
              effectiveColors,
              {
                ignoreBackground: traceOpts.ignoreBackground,
                despeckle: traceOpts.despeckle,
                globalColorSensitivity: globalSens,
                grayscaleMode,
                customPalette: customPal,
              }
            );
            quantizeCacheRef.current = {
              key: cacheKey,
              result: quantized,
              detectedColors: detected,
            };
          }

          if (customPal) {
            setActivePalette(customPal);
          } else {
            const derived: PaletteColorEntry[] = quantized.palette
              .map((hex, idx) => ({ hex, count: quantized.pixelCounts[idx] ?? 0 }))
              .filter((entry) => entry.count > 0)
              .sort((a, b) => b.count - a.count)
              .map((entry) => ({ hex: entry.hex, sensitivity: 50 }));
            setActivePalette(derived);
          }

          const traced = traceQuantizedToDocument(
            quantized,
            image.naturalWidth,
            image.naturalHeight,
            traceOpts,
            image.name,
            prep.scaleFactor
          );

          dispatchHistory({
            type: pushHistory ? 'COMMIT_DOC' : 'LOAD_DOC',
            doc: traced,
          });
          setSelection({
            layerId: traced.layers[traced.layers.length - 1]?.id ?? null,
            pathId: null,
            subpathIndex: null,
            pointIndex: null,
          });
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Ошибка векторизации изображения'
          );
        } finally {
          setIsTracing(false);
        }
      });
    },
    []
  );

  const loadSample = useCallback(
    async (sample: SampleAsset) => {
      setIsTracing(true);
      setErrorMsg(null);
      try {
        const loaded = await loadRasterFromUrl(
          sample.src,
          sample.label,
          DEFAULT_TRACE_SETTINGS.maxTraceDimension
        );
        const mergedDefaults: TraceSettings = {
          ...DEFAULT_TRACE_SETTINGS,
          ...sample.defaultSettings,
        };
        const isMono =
          sample.defaultSettings.grayscaleMode ??
          isImageNearMonochrome(loaded.rgba, loaded.traceWidth, loaded.traceHeight);
        const autoCount = estimateOptimalColorCount(
          loaded.rgba,
          loaded.traceWidth,
          loaded.traceHeight,
          mergedDefaults.globalColorSensitivity,
          isMono
        );
        const nextSettings: TraceSettings = {
          ...mergedDefaults,
          grayscaleMode: isMono,
          autoColorCount: true,
          customPalette: null,
          colorCount: autoCount,
        };
        suppressNextAutoTraceRef.current = true;
        preprocessCacheRef.current = null;
        quantizeCacheRef.current = null;
        setSettings(nextSettings);
        setDetectedColorCount(autoCount);
        setActiveSampleId(sample.id);
        setArtboardBg(sample.id === 'panther' ? 'dark' : 'white');
        setRaster(loaded);
        setZoom(1);
        setPan({ x: 0, y: 0 });
        runVectorization(loaded, nextSettings, false);
      } catch (err) {
        setIsTracing(false);
        setErrorMsg(
          err instanceof Error ? err.message : 'Не удалось загрузить образец'
        );
      }
    },
    [runVectorization]
  );

  const handleUploadFile = useCallback(
    async (file: File) => {
      setIsTracing(true);
      setErrorMsg(null);
      try {
        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current);
          objectUrlRef.current = null;
        }
        const loaded = await loadRasterFromFile(file, settings.maxTraceDimension);
        objectUrlRef.current = loaded.srcUrl;
        const isMono = isImageNearMonochrome(
          loaded.rgba,
          loaded.traceWidth,
          loaded.traceHeight
        );
        const autoCount = estimateOptimalColorCount(
          loaded.rgba,
          loaded.traceWidth,
          loaded.traceHeight,
          settings.globalColorSensitivity,
          isMono
        );
        const nextSettings: TraceSettings = {
          ...settings,
          grayscaleMode: isMono,
          autoColorCount: true,
          customPalette: null,
          colorCount: autoCount,
        };
        suppressNextAutoTraceRef.current = true;
        preprocessCacheRef.current = null;
        quantizeCacheRef.current = null;
        setSettings(nextSettings);
        setDetectedColorCount(autoCount);
        setActiveSampleId(null);
        setRaster(loaded);
        setArtboardBg('checker');
        setZoom(1);
        setPan({ x: 0, y: 0 });
        runVectorization(loaded, nextSettings, false);
      } catch (err) {
        setIsTracing(false);
        setErrorMsg(
          err instanceof Error ? err.message : 'Не удалось прочитать файл изображения'
        );
      }
    },
    [runVectorization, settings]
  );

  // Automatic debounced re-vectorization when settings change (pushes to undo stack!)
  useEffect(() => {
    if (!raster || !autoApply) return;
    if (suppressNextAutoTraceRef.current) {
      suppressNextAutoTraceRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      runVectorization(raster, settings, true);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [autoApply, raster, runVectorization, settings]);

  // Initial load of the first sample asset
  useEffect(() => {
    void loadSample(SAMPLE_ASSETS[0]);
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Layout-independent keyboard shortcuts (works on Russian ЙЦУКЕН & English QWERTY)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextField =
        target !== null &&
        (target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          (target.tagName === 'INPUT' &&
            TEXT_INPUT_TYPES.has((target as HTMLInputElement).type || 'text')));

      const lowerKey = e.key.toLowerCase();
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        (e.code === 'KeyZ' || lowerKey === 'z' || lowerKey === 'я')
      ) {
        if (isTextField) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        (e.code === 'KeyY' || lowerKey === 'y' || lowerKey === 'н')
      ) {
        if (isTextField) return;
        e.preventDefault();
        handleRedo();
        return;
      }

      if (isTextField || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === 'KeyV') setTool('select');
      else if (e.code === 'KeyA') setTool('node');
      else if (e.code === 'KeyI') setTool('eyedropper');
      else if (e.code === 'KeyH') setTool('pan');
      else if (e.code === 'Escape' && tool === 'eyedropper') setTool('select');
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (
          tool === 'node' &&
          selection.layerId &&
          selection.pathId &&
          selection.subpathIndex !== null &&
          selection.pointIndex !== null
        ) {
          e.preventDefault();
          commitDocChange((d) =>
            deleteAnchorPoint(
              d,
              selection.layerId!,
              selection.pathId!,
              selection.subpathIndex!,
              selection.pointIndex!
            )
          );
          setSelection((s) => ({ ...s, pointIndex: null }));
        } else if (selection.layerId && selection.pathId) {
          e.preventDefault();
          commitDocChange((d) => deletePath(d, selection.layerId!, selection.pathId!));
          setSelection((s) => ({
            ...s,
            pathId: null,
            subpathIndex: null,
            pointIndex: null,
          }));
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commitDocChange, handleRedo, handleUndo, selection, tool]);

  const handleApplyPreset = (presetId: TracePresetId) => {
    const nextSettings: TraceSettings = {
      ...settings,
      ...TRACE_PRESETS[presetId].settings,
      customPalette: null,
    };
    setSettings(nextSettings);
    if (!autoApply && raster) {
      runVectorization(raster, nextSettings, true);
    }
  };

  const handleDetectColorsNow = () => {
    if (!raster) return;
    const autoCount = estimateOptimalColorCount(
      raster.rgba,
      raster.traceWidth,
      raster.traceHeight,
      settings.globalColorSensitivity,
      settings.grayscaleMode
    );
    setDetectedColorCount(autoCount);
    const nextSettings: TraceSettings = {
      ...settings,
      autoColorCount: true,
      customPalette: null,
      colorCount: autoCount,
    };
    setSettings(nextSettings);
    if (!autoApply) {
      runVectorization(raster, nextSettings, true);
    }
  };

  const handleChangeGlobalSensitivity = (val: number) => {
    const nextSettings: TraceSettings = {
      ...settings,
      globalColorSensitivity: val,
    };
    setSettings(nextSettings);
    if (!autoApply && raster) {
      runVectorization(raster, nextSettings, true);
    }
  };

  const handleChangeLocalSensitivity = (hex: string, sensitivity: number) => {
    const targetHex = hex.toUpperCase();
    const base =
      settings.customPalette && settings.customPalette.length > 0
        ? settings.customPalette
        : activePalette;
    if (base.length === 0) return;

    const nextPalette = base.map((entry) =>
      entry.hex.toUpperCase() === targetHex ? { ...entry, sensitivity } : entry
    );
    const nextSettings: TraceSettings = {
      ...settings,
      autoColorCount: false,
      colorCount: nextPalette.length,
      customPalette: nextPalette,
    };
    setActivePalette(nextPalette);
    setSettings(nextSettings);
    if (!autoApply && raster) {
      runVectorization(raster, nextSettings, true);
    }
  };

  const handleDeletePaletteColor = (hex: string) => {
    const targetHex = hex.toUpperCase();
    const base =
      settings.customPalette && settings.customPalette.length > 0
        ? settings.customPalette
        : activePalette;
    if (base.length <= 1) return;

    const nextPalette = base.filter((entry) => entry.hex.toUpperCase() !== targetHex);
    if (nextPalette.length === 0) return;

    const nextSettings: TraceSettings = {
      ...settings,
      autoColorCount: false,
      colorCount: nextPalette.length,
      customPalette: nextPalette,
    };
    setActivePalette(nextPalette);
    setSettings(nextSettings);
    if (!autoApply && raster) {
      runVectorization(raster, nextSettings, true);
    }
  };

  const handleResetAutoPalette = () => {
    if (!raster) {
      setSettings((s) => ({ ...s, customPalette: null, autoColorCount: true }));
      return;
    }
    const autoCount = estimateOptimalColorCount(
      raster.rgba,
      raster.traceWidth,
      raster.traceHeight,
      settings.globalColorSensitivity,
      settings.grayscaleMode
    );
    const nextSettings: TraceSettings = {
      ...settings,
      autoColorCount: true,
      customPalette: null,
      colorCount: autoCount,
    };
    setSettings(nextSettings);
    if (!autoApply) {
      runVectorization(raster, nextSettings, true);
    }
  };

  const handleEyedropperPick = (
    svgPoint: Point2D,
    mode: EyedropperMode,
    preferredVectorHex?: string
  ) => {
    if (!raster || !doc) return;
    const rx = Math.max(
      0,
      Math.min(
        raster.traceWidth - 1,
        Math.floor((svgPoint.x / doc.width) * raster.traceWidth)
      )
    );
    const ry = Math.max(
      0,
      Math.min(
        raster.traceHeight - 1,
        Math.floor((svgPoint.y / doc.height) * raster.traceHeight)
      )
    );
    const off = (ry * raster.traceWidth + rx) * 4;
    let sampledHex: string | null = null;
    if (raster.rgba[off + 3] >= 64) {
      if (settings.grayscaleMode) {
        const lum = computeLuminance(
          raster.rgba[off],
          raster.rgba[off + 1],
          raster.rgba[off + 2]
        );
        sampledHex = rgbToHex(lum, lum, lum);
      } else {
        sampledHex = rgbToHex(
          raster.rgba[off],
          raster.rgba[off + 1],
          raster.rgba[off + 2]
        );
      }
    }

    const base =
      settings.customPalette && settings.customPalette.length > 0
        ? settings.customPalette
        : activePalette;

    if (mode === 'add') {
      if (!sampledHex) return;
      const sRgb = hexToRgb(sampledHex);
      let existingIdx = -1;
      let bestDistSq = Infinity;
      for (let i = 0; i < base.length; i++) {
        const c = hexToRgb(base[i].hex);
        const dSq = perceptualColorDistSq(
          sRgb.r,
          sRgb.g,
          sRgb.b,
          c.r,
          c.g,
          c.b,
          settings.globalColorSensitivity
        );
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          existingIdx = i;
        }
      }

      const nextPalette: PaletteColorEntry[] =
        existingIdx >= 0 && bestDistSq < 110
          ? base.map((entry, idx) =>
              idx === existingIdx
                ? {
                    hex: sampledHex,
                    sensitivity: Math.min(100, Math.max(60, entry.sensitivity + 16)),
                  }
                : entry
            )
          : [...base, { hex: sampledHex, sensitivity: 62 }];

      const nextSettings: TraceSettings = {
        ...settings,
        autoColorCount: false,
        colorCount: nextPalette.length,
        customPalette: nextPalette,
      };
      setActivePalette(nextPalette);
      setSettings(nextSettings);
      if (!autoApply) {
        runVectorization(raster, nextSettings, true);
      }
      return;
    }

    // mode === 'remove'
    if (base.length <= 1) return;
    const targetHex = preferredVectorHex ?? sampledHex;
    if (!targetHex) return;

    const exactIdx = base.findIndex(
      (entry) => entry.hex.toUpperCase() === targetHex.toUpperCase()
    );
    let removeIdx = exactIdx;
    if (removeIdx < 0) {
      const tRgb = hexToRgb(targetHex);
      let bestD = Infinity;
      for (let i = 0; i < base.length; i++) {
        const c = hexToRgb(base[i].hex);
        const d = perceptualColorDistSq(
          tRgb.r,
          tRgb.g,
          tRgb.b,
          c.r,
          c.g,
          c.b,
          settings.globalColorSensitivity
        );
        if (d < bestD) {
          bestD = d;
          removeIdx = i;
        }
      }
    }
    if (removeIdx < 0) return;

    const nextPalette = base.filter((_, idx) => idx !== removeIdx);
    const nextSettings: TraceSettings = {
      ...settings,
      autoColorCount: false,
      colorCount: nextPalette.length,
      customPalette: nextPalette,
    };
    setActivePalette(nextPalette);
    setSettings(nextSettings);
    if (!autoApply) {
      runVectorization(raster, nextSettings, true);
    }
  };

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#111317] text-[#F1F3F5] lg:overflow-hidden">
      <TopBar
        viewMode={viewMode}
        onChangeViewMode={setViewMode}
        onOpenExport={() => setShowExportModal(true)}
        hasDocument={doc !== null && doc.layers.length > 0}
      />

      <CanvasToolbar
        activeSampleId={activeSampleId}
        onSelectSample={(sample) => void loadSample(sample)}
        onUploadFile={(file) => void handleUploadFile(file)}
        tool={tool}
        onChangeTool={setTool}
        ignoreBackground={settings.ignoreBackground}
        onToggleIgnoreBackground={() =>
          setSettings((s) => ({ ...s, ignoreBackground: !s.ignoreBackground }))
        }
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        zoom={zoom}
        onZoomIn={() => setZoom((z) => Math.min(12, z * 1.25))}
        onZoomOut={() => setZoom((z) => Math.max(0.15, z * 0.8))}
        onZoomFit={() => {
          setZoom(1);
          setPan({ x: 0, y: 0 });
        }}
        artboardBg={artboardBg}
        onChangeArtboardBg={setArtboardBg}
      />

      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-2 bg-rose-950/70 border-b border-rose-500/40 text-xs text-rose-200 flex items-center justify-between"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="underline hover:text-white cursor-pointer"
          >
            Скрыть
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        <LeftSidebar
          doc={doc}
          selection={selection}
          onSelectLayer={(layerId) =>
            setSelection({
              layerId,
              pathId: null,
              subpathIndex: null,
              pointIndex: null,
            })
          }
          onToggleVisibility={(layerId) =>
            commitDocChange((d) => toggleLayerVisibility(d, layerId))
          }
          onToggleLock={(layerId) => commitDocChange((d) => toggleLayerLock(d, layerId))}
          onRecolorLayer={(layerId, color) =>
            commitDocChange((d) => updateLayerColor(d, layerId, color))
          }
          onRenameLayer={(layerId, name) =>
            commitDocChange((d) => renameLayer(d, layerId, name))
          }
          onMoveLayer={(layerId, direction) =>
            commitDocChange((d) => moveLayerOrder(d, layerId, direction))
          }
          onReorderLayer={(draggedId, targetId, position) =>
            commitDocChange((d) =>
              reorderLayerRelative(d, draggedId, targetId, position)
            )
          }
          onMergeLayerDown={(layerId) =>
            commitDocChange((d) => mergeLayerWithBelow(d, layerId))
          }
          onMergeLayers={(targetLayerId, sourceLayerIds) => {
            commitDocChange((d) =>
              mergeLayersIntoTarget(d, targetLayerId, sourceLayerIds)
            );
            setSelection((s) => ({ ...s, layerId: targetLayerId, pathId: null }));
          }}
          onDeleteLayer={(layerId) => {
            commitDocChange((d) => deleteLayer(d, layerId));
            if (selection.layerId === layerId) setSelection(EMPTY_SELECTION);
          }}
          settings={settings}
          paletteColors={activePalette}
          detectedColorCount={detectedColorCount}
          onChangeSettings={setSettings}
          onChangeGlobalSensitivity={handleChangeGlobalSensitivity}
          onChangeLocalSensitivity={handleChangeLocalSensitivity}
          isEyedropperActive={tool === 'eyedropper'}
          onActivateEyedropper={(mode) => {
            setEyedropperMode(mode);
            setTool((prev) => (prev === 'eyedropper' ? 'select' : 'eyedropper'));
          }}
          onDetectColorsNow={handleDetectColorsNow}
          onApplyPreset={handleApplyPreset}
          autoApply={autoApply}
          onChangeAutoApply={setAutoApply}
          onRetrace={() => {
            if (raster) runVectorization(raster, settings, true);
          }}
          isTracing={isTracing}
        />

        <VectorCanvas
          doc={doc}
          rasterUrl={raster?.srcUrl ?? null}
          rasterRgba={raster?.rgba ?? null}
          rasterTraceWidth={raster?.traceWidth ?? 0}
          rasterTraceHeight={raster?.traceHeight ?? 0}
          viewMode={viewMode}
          artboardBg={artboardBg}
          outlinePreviewWidth={settings.contourStrokeWidth}
          tool={tool}
          eyedropperMode={eyedropperMode}
          onChangeEyedropperMode={setEyedropperMode}
          onEyedropperPick={handleEyedropperPick}
          zoom={zoom}
          pan={pan}
          onChangeZoom={setZoom}
          onChangePan={setPan}
          selection={selection}
          onChangeSelection={setSelection}
          onBeginMutation={handleBeginMutation}
          onMutateDocument={handleLiveMutateDoc}
          onTogglePointType={(layerId, pathId, subIdx, ptIdx) =>
            commitDocChange((d) => toggleAnchorPointType(d, layerId, pathId, subIdx, ptIdx))
          }
          onInsertNodeAt={(layerId, pathId, pt) => {
            if (!doc) return;
            const res = insertAnchorOnPathAtPoint(doc, layerId, pathId, pt, 16);
            if (res.inserted) {
              dispatchHistory({ type: 'COMMIT_DOC', doc: res.doc });
              setSelection({
                layerId,
                pathId,
                subpathIndex: res.inserted.subpathIndex,
                pointIndex: res.inserted.pointIndex,
              });
            }
          }}
          onDropImageFile={(file) => void handleUploadFile(file)}
          isTracing={isTracing}
        />

        <RightInspector
          doc={doc}
          selection={selection}
          onUpdatePathStyle={(layerId, pathId, patch) =>
            commitDocChange((d) => updatePathStyle(d, layerId, pathId, patch))
          }
          onSimplifyPath={(layerId, pathId) =>
            commitDocChange((d) => simplifySinglePath(d, layerId, pathId, 2.2))
          }
          onDeletePath={(layerId, pathId) => {
            commitDocChange((d) => deletePath(d, layerId, pathId));
            setSelection((s) => ({
              ...s,
              pathId: null,
              subpathIndex: null,
              pointIndex: null,
            }));
          }}
          onMoveAnchorNumeric={(layerId, pathId, subIdx, ptIdx, x, y) =>
            commitDocChange((d) => moveAnchorNode(d, layerId, pathId, subIdx, ptIdx, x, y))
          }
          onTogglePointType={(layerId, pathId, subIdx, ptIdx) =>
            commitDocChange((d) => toggleAnchorPointType(d, layerId, pathId, subIdx, ptIdx))
          }
          onDeletePoint={(layerId, pathId, subIdx, ptIdx) => {
            commitDocChange((d) => deleteAnchorPoint(d, layerId, pathId, subIdx, ptIdx));
            setSelection((s) => ({ ...s, pointIndex: null }));
          }}
          isEyedropperActive={tool === 'eyedropper'}
          eyedropperMode={eyedropperMode}
          onChangeEyedropperMode={setEyedropperMode}
          onExitEyedropper={() => setTool('select')}
          paletteColors={activePalette}
          isCustomPalette={Boolean(settings.customPalette)}
          onChangeLocalSensitivity={handleChangeLocalSensitivity}
          onDeletePaletteColor={handleDeletePaletteColor}
          onResetAutoPalette={handleResetAutoPalette}
        />
      </div>

      {showExportModal && doc && (
        <ExportModal doc={doc} onClose={() => setShowExportModal(false)} />
      )}
    </div>
  );
}
