import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getPathBounds, subpathsToSvgPathD } from '../vector/geometry';
import {
  moveAnchorNode,
  moveBezierHandle,
  translatePath,
} from '../vector/operations';
import { rgbToHex } from '../vector/quantize';
import type {
  ArtboardBg,
  EditorTool,
  EyedropperMode,
  Point2D,
  SelectionState,
  VectorDocument,
  ViewMode,
} from '../vector/types';

interface VectorCanvasProps {
  doc: VectorDocument | null;
  rasterUrl: string | null;
  rasterRgba: Uint8ClampedArray | null;
  rasterTraceWidth: number;
  rasterTraceHeight: number;
  viewMode: ViewMode;
  artboardBg: ArtboardBg;
  outlinePreviewWidth: number;
  tool: EditorTool;
  eyedropperMode: EyedropperMode;
  onChangeEyedropperMode: (mode: EyedropperMode) => void;
  onEyedropperPick: (
    svgPoint: Point2D,
    mode: EyedropperMode,
    preferredVectorHex?: string
  ) => void;
  zoom: number;
  pan: Point2D;
  onChangeZoom: (nextZoom: number) => void;
  onChangePan: (nextPan: Point2D) => void;
  selection: SelectionState;
  onChangeSelection: (sel: SelectionState) => void;
  onBeginMutation: () => void;
  onMutateDocument: (nextDoc: VectorDocument) => void;
  onTogglePointType: (
    layerId: string,
    pathId: string,
    subpathIndex: number,
    pointIndex: number
  ) => void;
  onInsertNodeAt: (layerId: string, pathId: string, point: Point2D) => void;
  onDropImageFile: (file: File) => void;
  isTracing: boolean;
}

type DragAction =
  | { kind: 'pan'; startClient: Point2D; startPan: Point2D }
  | {
      kind: 'movePath';
      layerId: string;
      pathId: string;
      lastSvg: Point2D;
      moved: boolean;
    }
  | {
      kind: 'moveAnchor';
      layerId: string;
      pathId: string;
      subpathIndex: number;
      pointIndex: number;
      moved: boolean;
    }
  | {
      kind: 'moveHandle';
      layerId: string;
      pathId: string;
      subpathIndex: number;
      pointIndex: number;
      which: 'in' | 'out';
      moved: boolean;
    }
  | { kind: 'splitDivider' };

export const VectorCanvas: React.FC<VectorCanvasProps> = ({
  doc,
  rasterUrl,
  rasterRgba,
  rasterTraceWidth,
  rasterTraceHeight,
  viewMode,
  artboardBg,
  outlinePreviewWidth,
  tool,
  eyedropperMode,
  onChangeEyedropperMode,
  onEyedropperPick,
  zoom,
  pan,
  onChangeZoom,
  onChangePan,
  selection,
  onChangeSelection,
  onBeginMutation,
  onMutateDocument,
  onTogglePointType,
  onInsertNodeAt,
  onDropImageFile,
  isTracing,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const artboardRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<DragAction | null>(null);
  const [splitPct, setSplitPct] = useState(50);
  const [isDragOver, setIsDragOver] = useState(false);
  const [hoverSampleHex, setHoverSampleHex] = useState<string | null>(null);

  const clientToSvg = useCallback((clientX: number, clientY: number): Point2D => {
    const svg = svgRef.current;
    if (svg) {
      const ctm = svg.getScreenCTM();
      if (ctm) {
        const pt = svg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const transformed = pt.matrixTransform(ctm.inverse());
        return { x: transformed.x, y: transformed.y };
      }
    }
    const rect = artboardRef.current?.getBoundingClientRect();
    if (!rect || !doc || rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    return {
      x: ((clientX - rect.left) / rect.width) * doc.width,
      y: ((clientY - rect.top) / rect.height) * doc.height,
    };
  }, [doc]);

  const sampleRasterHexAtSvg = useCallback(
    (svgPt: Point2D): string | null => {
      if (!doc || !rasterRgba || rasterTraceWidth <= 0 || rasterTraceHeight <= 0) {
        return null;
      }
      const rx = Math.max(
        0,
        Math.min(
          rasterTraceWidth - 1,
          Math.floor((svgPt.x / doc.width) * rasterTraceWidth)
        )
      );
      const ry = Math.max(
        0,
        Math.min(
          rasterTraceHeight - 1,
          Math.floor((svgPt.y / doc.height) * rasterTraceHeight)
        )
      );
      const off = (ry * rasterTraceWidth + rx) * 4;
      if (rasterRgba[off + 3] < 64) return null;
      return rgbToHex(rasterRgba[off], rasterRgba[off + 1], rasterRgba[off + 2]);
    },
    [doc, rasterRgba, rasterTraceHeight, rasterTraceWidth]
  );

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || !doc) return;

      if (drag.kind === 'pan') {
        const dx = e.clientX - drag.startClient.x;
        const dy = e.clientY - drag.startClient.y;
        onChangePan({
          x: drag.startPan.x + dx,
          y: drag.startPan.y + dy,
        });
        return;
      }

      if (drag.kind === 'splitDivider') {
        const rect = artboardRef.current?.getBoundingClientRect();
        if (!rect || rect.width <= 0) return;
        const pct = Math.max(
          2,
          Math.min(98, ((e.clientX - rect.left) / rect.width) * 100)
        );
        setSplitPct(pct);
        return;
      }

      const svgPt = clientToSvg(e.clientX, e.clientY);

      if (drag.kind === 'movePath') {
        const dx = svgPt.x - drag.lastSvg.x;
        const dy = svgPt.y - drag.lastSvg.y;
        if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;
        if (!drag.moved) {
          onBeginMutation();
          drag.moved = true;
        }
        drag.lastSvg = svgPt;
        onMutateDocument(translatePath(doc, drag.layerId, drag.pathId, dx, dy));
        return;
      }

      if (drag.kind === 'moveAnchor') {
        if (!drag.moved) {
          onBeginMutation();
          drag.moved = true;
        }
        onMutateDocument(
          moveAnchorNode(
            doc,
            drag.layerId,
            drag.pathId,
            drag.subpathIndex,
            drag.pointIndex,
            svgPt.x,
            svgPt.y
          )
        );
        return;
      }

      if (drag.kind === 'moveHandle') {
        if (!drag.moved) {
          onBeginMutation();
          drag.moved = true;
        }
        onMutateDocument(
          moveBezierHandle(
            doc,
            drag.layerId,
            drag.pathId,
            drag.subpathIndex,
            drag.pointIndex,
            drag.which,
            svgPt.x,
            svgPt.y
          )
        );
      }
    };

    const handlePointerUp = () => {
      dragRef.current = null;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [clientToSvg, doc, onBeginMutation, onChangePan, onMutateDocument]);

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const next = Math.max(0.15, Math.min(12, zoom * factor));
      onChangeZoom(next);
    }
  };

  const selectedLayer = doc?.layers.find((l) => l.id === selection.layerId) ?? null;
  const selectedPath =
    selectedLayer?.paths.find((p) => p.id === selection.pathId) ?? null;
  const selectedBounds = selectedPath ? getPathBounds(selectedPath) : null;

  const artboardClass =
    artboardBg === 'checker'
      ? 'artboard-checkerboard'
      : artboardBg === 'white'
        ? 'bg-white'
        : 'bg-[#0B0D10]';

  const invScale = doc ? Math.max(doc.width, doc.height) / (600 * zoom) : 1 / zoom;
  const nodeR = 4.2 * invScale;
  const handleR = 3.2 * invScale;
  const uiStroke = 1.2 * invScale;

  return (
    <main
      ref={containerRef}
      onWheel={handleWheel}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('image/')) {
          onDropImageFile(file);
        }
      }}
      onPointerDown={(e) => {
        if (tool === 'pan' || e.button === 1) {
          e.preventDefault();
          dragRef.current = {
            kind: 'pan',
            startClient: { x: e.clientX, y: e.clientY },
            startPan: pan,
          };
        } else if (e.target === e.currentTarget) {
          onChangeSelection({
            layerId: selection.layerId,
            pathId: null,
            subpathIndex: null,
            pointIndex: null,
          });
        }
      }}
      className={`relative flex-1 min-h-0 overflow-hidden studio-grid-bg flex items-center justify-center select-none ${
        tool === 'pan'
          ? 'cursor-grab active:cursor-grabbing'
          : tool === 'eyedropper'
            ? 'cursor-crosshair'
            : 'cursor-default'
      }`}
    >
      {!doc ? (
        <div className="max-w-md text-center px-6 py-10 border border-dashed border-white/15 rounded-xl bg-[#14171D]/80">
          <p className="font-display text-base font-semibold text-white mb-2">
            Перетащите фото сюда или выберите образец сверху
          </p>
          <p className="text-xs text-slate-400 leading-relaxed">
            Поддерживаются PNG, JPG и WebP. Цвета определяются автоматически, а контуры Безье доступны для редактирования.
          </p>
        </div>
      ) : (
        <div
          ref={artboardRef}
          data-testid="artboard-frame"
          onPointerMove={(e) => {
            if (tool !== 'eyedropper') return;
            const pt = clientToSvg(e.clientX, e.clientY);
            setHoverSampleHex(sampleRasterHexAtSvg(pt));
          }}
          onPointerLeave={() => {
            if (hoverSampleHex !== null) setHoverSampleHex(null);
          }}
          onPointerDown={(e) => {
            if (tool !== 'eyedropper' || e.button !== 0) return;
            e.stopPropagation();
            const pt = clientToSvg(e.clientX, e.clientY);
            const activeMode: EyedropperMode = e.altKey ? 'remove' : eyedropperMode;
            onEyedropperPick(pt, activeMode);
          }}
          className={`relative shadow-2xl border border-white/12 transition-transform duration-75 ease-out ${
            tool === 'eyedropper' ? 'cursor-crosshair' : ''
          }`}
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            width: Math.min(680, doc.width),
            aspectRatio: `${doc.width} / ${doc.height}`,
          }}
        >
          {/* Artboard Backdrop */}
          <div className={`w-full h-full relative ${artboardClass}`}>
            {/* Original Raster Layer (shown in 'original' or left side of 'split') */}
            {(viewMode === 'original' || viewMode === 'split') && rasterUrl && (
              <img
                src={rasterUrl}
                alt="Исходное растровое фото"
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                style={
                  viewMode === 'split'
                    ? { clipPath: `inset(0 ${100 - splitPct}% 0 0)` }
                    : undefined
                }
              />
            )}

            {/* Interactive SVG Vector Layer */}
            {viewMode !== 'original' && (
              <svg
                ref={svgRef}
                data-testid="vector-svg-canvas"
                data-layer-count={doc.layers.length}
                data-selected-path={selection.pathId ?? ''}
                data-tool={tool}
                viewBox={`0 0 ${doc.width} ${doc.height}`}
                className="absolute inset-0 w-full h-full overflow-visible"
                style={
                  viewMode === 'split'
                    ? { clipPath: `inset(0 0 0 ${splitPct}%)` }
                    : undefined
                }
              >
                {doc.layers.map((layer) => {
                  if (!layer.visible) return null;
                  return (
                    <g
                      key={layer.id}
                      id={layer.id}
                      opacity={layer.opacity}
                      data-locked={layer.locked ? 'true' : 'false'}
                    >
                      {layer.paths.map((path) => {
                        const d = subpathsToSvgPathD(path.subpaths);
                        const isPathSelected =
                          selection.layerId === layer.id && selection.pathId === path.id;
                        const isOutlineView = viewMode === 'outline';
                        const outlineColor =
                          isPathSelected
                            ? '#3B82F6'
                            : layer.color === '#FFFFFF'
                              ? '#64748B'
                              : layer.color;

                        return (
                          <path
                            key={path.id}
                            id={path.id}
                            d={d}
                            fill={isOutlineView ? 'transparent' : path.fill}
                            fillRule="evenodd"
                            stroke={
                              isOutlineView
                                ? outlineColor
                                : path.stroke !== 'none'
                                  ? path.stroke
                                  : isPathSelected
                                    ? '#3B82F6'
                                    : 'none'
                            }
                            strokeWidth={
                              isOutlineView
                                ? Math.max(0.5, outlinePreviewWidth) *
                                  invScale *
                                  (isPathSelected ? 1.4 : 0.9)
                                : path.stroke !== 'none'
                                  ? path.strokeWidth
                                  : isPathSelected
                                    ? uiStroke * 1.1
                                    : 0
                            }
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            opacity={path.opacity}
                            className={
                              tool === 'eyedropper'
                                ? 'cursor-crosshair'
                                : layer.locked || tool === 'pan'
                                  ? 'pointer-events-none'
                                  : 'cursor-pointer'
                            }
                            onPointerDown={(e) => {
                              if (tool === 'eyedropper') {
                                e.stopPropagation();
                                const svgPt = clientToSvg(e.clientX, e.clientY);
                                const activeMode: EyedropperMode = e.altKey
                                  ? 'remove'
                                  : eyedropperMode;
                                onEyedropperPick(svgPt, activeMode, layer.color);
                                return;
                              }
                              if (tool === 'pan' || layer.locked) return;
                              e.stopPropagation();
                              onChangeSelection({
                                layerId: layer.id,
                                pathId: path.id,
                                subpathIndex: null,
                                pointIndex: null,
                              });
                              if (tool === 'select') {
                                const svgPt = clientToSvg(e.clientX, e.clientY);
                                dragRef.current = {
                                  kind: 'movePath',
                                  layerId: layer.id,
                                  pathId: path.id,
                                  lastSvg: svgPt,
                                  moved: false,
                                };
                              }
                            }}
                          />
                        );
                      })}
                    </g>
                  );
                })}

                {/* Bounding box for Select tool */}
                {tool === 'select' && selectedPath && selectedBounds && (
                  <rect
                    x={selectedBounds.minX}
                    y={selectedBounds.minY}
                    width={selectedBounds.width}
                    height={selectedBounds.height}
                    fill="none"
                    stroke="#3B82F6"
                    strokeWidth={uiStroke}
                    strokeDasharray={`${4 * invScale} ${3 * invScale}`}
                    className="pointer-events-none"
                  />
                )}

                {/* Bezier Nodes & Handles Overlay for Node tool */}
                {tool === 'node' && selectedPath && selectedLayer && !selectedLayer.locked && (
                  <g data-testid="bezier-editor-overlay">
                    <path
                      d={subpathsToSvgPathD(selectedPath.subpaths)}
                      fill="none"
                      stroke="#3B82F6"
                      strokeOpacity={0.55}
                      strokeWidth={uiStroke * 1.4}
                      className="cursor-crosshair"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const pt = clientToSvg(e.clientX, e.clientY);
                        onInsertNodeAt(selectedLayer.id, selectedPath.id, pt);
                      }}
                    />

                    {selectedPath.subpaths.map((sp, sIdx) =>
                      sp.points.map((pt, pIdx) => {
                        const isNodeSelected =
                          selection.subpathIndex === sIdx &&
                          selection.pointIndex === pIdx;
                        const hasIn =
                          Math.hypot(pt.handleIn.x - pt.x, pt.handleIn.y - pt.y) > 0.5;
                        const hasOut =
                          Math.hypot(pt.handleOut.x - pt.x, pt.handleOut.y - pt.y) > 0.5;

                        return (
                          <g key={`${sp.id}-${pIdx}`}>
                            {hasIn && (
                              <>
                                <line
                                  x1={pt.x}
                                  y1={pt.y}
                                  x2={pt.handleIn.x}
                                  y2={pt.handleIn.y}
                                  stroke="#60A5FA"
                                  strokeWidth={uiStroke * 0.9}
                                  className="pointer-events-none"
                                />
                                <circle
                                  cx={pt.handleIn.x}
                                  cy={pt.handleIn.y}
                                  r={handleR}
                                  fill="#0F172A"
                                  stroke="#60A5FA"
                                  strokeWidth={uiStroke}
                                  className="cursor-pointer"
                                  onPointerDown={(e) => {
                                    e.stopPropagation();
                                    onChangeSelection({
                                      layerId: selectedLayer.id,
                                      pathId: selectedPath.id,
                                      subpathIndex: sIdx,
                                      pointIndex: pIdx,
                                    });
                                    dragRef.current = {
                                      kind: 'moveHandle',
                                      layerId: selectedLayer.id,
                                      pathId: selectedPath.id,
                                      subpathIndex: sIdx,
                                      pointIndex: pIdx,
                                      which: 'in',
                                      moved: false,
                                    };
                                  }}
                                />
                              </>
                            )}

                            {hasOut && (
                              <>
                                <line
                                  x1={pt.x}
                                  y1={pt.y}
                                  x2={pt.handleOut.x}
                                  y2={pt.handleOut.y}
                                  stroke="#60A5FA"
                                  strokeWidth={uiStroke * 0.9}
                                  className="pointer-events-none"
                                />
                                <circle
                                  cx={pt.handleOut.x}
                                  cy={pt.handleOut.y}
                                  r={handleR}
                                  fill="#0F172A"
                                  stroke="#60A5FA"
                                  strokeWidth={uiStroke}
                                  className="cursor-pointer"
                                  onPointerDown={(e) => {
                                    e.stopPropagation();
                                    onChangeSelection({
                                      layerId: selectedLayer.id,
                                      pathId: selectedPath.id,
                                      subpathIndex: sIdx,
                                      pointIndex: pIdx,
                                    });
                                    dragRef.current = {
                                      kind: 'moveHandle',
                                      layerId: selectedLayer.id,
                                      pathId: selectedPath.id,
                                      subpathIndex: sIdx,
                                      pointIndex: pIdx,
                                      which: 'out',
                                      moved: false,
                                    };
                                  }}
                                />
                              </>
                            )}

                            {pt.type === 'smooth' ? (
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r={nodeR}
                                fill={isNodeSelected ? '#3B82F6' : '#FFFFFF'}
                                stroke={isNodeSelected ? '#FFFFFF' : '#2563EB'}
                                strokeWidth={uiStroke * 1.2}
                                className="cursor-move"
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  onTogglePointType(
                                    selectedLayer.id,
                                    selectedPath.id,
                                    sIdx,
                                    pIdx
                                  );
                                }}
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  onChangeSelection({
                                    layerId: selectedLayer.id,
                                    pathId: selectedPath.id,
                                    subpathIndex: sIdx,
                                    pointIndex: pIdx,
                                  });
                                  dragRef.current = {
                                    kind: 'moveAnchor',
                                    layerId: selectedLayer.id,
                                    pathId: selectedPath.id,
                                    subpathIndex: sIdx,
                                    pointIndex: pIdx,
                                    moved: false,
                                  };
                                }}
                              />
                            ) : (
                              <rect
                                x={pt.x - nodeR}
                                y={pt.y - nodeR}
                                width={nodeR * 2}
                                height={nodeR * 2}
                                fill={isNodeSelected ? '#3B82F6' : '#FFFFFF'}
                                stroke={isNodeSelected ? '#FFFFFF' : '#2563EB'}
                                strokeWidth={uiStroke * 1.2}
                                className="cursor-move"
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  onTogglePointType(
                                    selectedLayer.id,
                                    selectedPath.id,
                                    sIdx,
                                    pIdx
                                  );
                                }}
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  onChangeSelection({
                                    layerId: selectedLayer.id,
                                    pathId: selectedPath.id,
                                    subpathIndex: sIdx,
                                    pointIndex: pIdx,
                                  });
                                  dragRef.current = {
                                    kind: 'moveAnchor',
                                    layerId: selectedLayer.id,
                                    pathId: selectedPath.id,
                                    subpathIndex: sIdx,
                                    pointIndex: pIdx,
                                    moved: false,
                                  };
                                }}
                              />
                            )}
                          </g>
                        );
                      })
                    )}
                  </g>
                )}
              </svg>
            )}

            {/* Split View Divider locked strictly to the artboard coordinate space */}
            {viewMode === 'split' && (
              <div
                role="slider"
                data-testid="split-divider"
                aria-label="Разделитель сравнения исходника и вектора"
                aria-valuemin={2}
                aria-valuemax={98}
                aria-valuenow={Math.round(splitPct)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') setSplitPct((p) => Math.max(2, p - 2));
                  if (e.key === 'ArrowRight') setSplitPct((p) => Math.min(98, p + 2));
                }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragRef.current = { kind: 'splitDivider' };
                }}
                style={{
                  left: `${splitPct}%`,
                  transform: `translateX(-50%) scaleX(${1 / zoom})`,
                }}
                className="absolute top-0 bottom-0 w-0.5 bg-blue-500 cursor-ew-resize z-20 flex items-center justify-center"
              >
                <div
                  style={{ transform: `scaleY(${1 / zoom})` }}
                  className="w-6 h-8 rounded-full bg-[#14171D] border border-blue-400 text-white flex items-center justify-center shadow-lg text-[11px] font-mono shrink-0"
                >
                  ↔
                </div>
                <span
                  style={{ transform: `scaleY(${1 / zoom})` }}
                  className="absolute top-2.5 right-3 px-2 py-0.5 text-[11px] bg-[#14171D]/90 border border-white/10 rounded text-slate-200 whitespace-nowrap pointer-events-none"
                >
                  Растр
                </span>
                <span
                  style={{ transform: `scaleY(${1 / zoom})` }}
                  className="absolute top-2.5 left-3 px-2 py-0.5 text-[11px] bg-[#14171D]/90 border border-white/10 rounded text-blue-300 whitespace-nowrap pointer-events-none"
                >
                  Вектор SVG
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Drag & Drop File Overlay */}
      {isDragOver && (
        <div className="absolute inset-0 z-30 bg-blue-950/60 border-2 border-dashed border-blue-400 flex items-center justify-center pointer-events-none">
          <div className="px-5 py-3 rounded-lg bg-[#14171D] border border-blue-400/50 text-sm font-medium text-white">
            Отпустите изображение для трассировки в SVG
          </div>
        </div>
      )}

      {/* Eyedropper Mode & Live Color HUD */}
      {tool === 'eyedropper' && (
        <div
          data-testid="eyedropper-hud"
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#14171D]/95 border border-white/15 shadow-xl"
        >
          <div
            role="group"
            aria-label="Режим пипетки"
            className="flex items-center gap-1 p-0.5 rounded bg-[#0E1014] border border-white/8"
          >
            <button
              type="button"
              onClick={() => onChangeEyedropperMode('add')}
              aria-pressed={eyedropperMode === 'add'}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                eyedropperMode === 'add'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              + Добавить с оригинала
            </button>
            <button
              type="button"
              onClick={() => onChangeEyedropperMode('remove')}
              aria-pressed={eyedropperMode === 'remove'}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                eyedropperMode === 'remove'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              − Удалить цвет
            </button>
          </div>
          {hoverSampleHex && (
            <div className="flex items-center gap-1.5 pl-1 border-l border-white/10">
              <span
                className="w-4 h-4 rounded border border-white/25 shrink-0"
                style={{ backgroundColor: hoverSampleHex }}
              />
              <span className="font-mono text-[11px] text-slate-200 tabular-nums">
                {hoverSampleHex}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Tracing Progress Overlay */}
      {isTracing && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-lg bg-[#14171D]/95 border border-white/15 text-xs text-slate-200 shadow-lg">
          Построение векторных слоёв и контуров...
        </div>
      )}
    </main>
  );
};
