import {
  closestPointOnSubpath,
  evaluateCubicBezier,
  fitClosedLoopToBezierAnchors,
  insertAnchorOnSegment,
} from './geometry';
import type { Point2D, VectorDocument, VectorPath } from './types';

export function toggleLayerVisibility(
  doc: VectorDocument,
  layerId: string
): VectorDocument {
  return {
    ...doc,
    layers: doc.layers.map((l) =>
      l.id === layerId ? { ...l, visible: !l.visible } : l
    ),
  };
}

export function toggleLayerLock(
  doc: VectorDocument,
  layerId: string
): VectorDocument {
  return {
    ...doc,
    layers: doc.layers.map((l) =>
      l.id === layerId ? { ...l, locked: !l.locked } : l
    ),
  };
}

export function renameLayer(
  doc: VectorDocument,
  layerId: string,
  name: string
): VectorDocument {
  return {
    ...doc,
    layers: doc.layers.map((l) => (l.id === layerId ? { ...l, name } : l)),
  };
}

export function updateLayerColor(
  doc: VectorDocument,
  layerId: string,
  newColor: string
): VectorDocument {
  return {
    ...doc,
    layers: doc.layers.map((l) => {
      if (l.id !== layerId) return l;
      const prevColor = l.color.toUpperCase();
      return {
        ...l,
        color: newColor,
        paths: l.paths.map((p) => ({
          ...p,
          fill: p.fill.toUpperCase() === prevColor ? newColor : p.fill,
        })),
      };
    }),
  };
}

export function updateLayerOpacity(
  doc: VectorDocument,
  layerId: string,
  opacity: number
): VectorDocument {
  return {
    ...doc,
    layers: doc.layers.map((l) =>
      l.id === layerId ? { ...l, opacity: Math.max(0, Math.min(1, opacity)) } : l
    ),
  };
}

export function moveLayerOrder(
  doc: VectorDocument,
  layerId: string,
  direction: 'up' | 'down'
): VectorDocument {
  // Note: in SVG rendering, layers[last] renders on top; in UI list we display top-most layer first.
  // Moving "up" in visual stack = moving toward higher index in doc.layers.
  const idx = doc.layers.findIndex((l) => l.id === layerId);
  if (idx === -1) return doc;
  const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
  if (targetIdx < 0 || targetIdx >= doc.layers.length) return doc;

  const next = [...doc.layers];
  const [item] = next.splice(idx, 1);
  next.splice(targetIdx, 0, item);
  return { ...doc, layers: next };
}

export function reorderLayerRelative(
  doc: VectorDocument,
  draggedLayerId: string,
  targetLayerId: string,
  visualPosition: 'above' | 'below'
): VectorDocument {
  if (draggedLayerId === targetLayerId) return doc;
  // Operate in visual top-to-bottom stack order (reverse of SVG paint order)
  const visual = [...doc.layers].reverse();
  const fromIdx = visual.findIndex((l) => l.id === draggedLayerId);
  const targetOrigIdx = visual.findIndex((l) => l.id === targetLayerId);
  if (fromIdx === -1 || targetOrigIdx === -1) return doc;

  const [moved] = visual.splice(fromIdx, 1);
  const newTargetIdx = visual.findIndex((l) => l.id === targetLayerId);
  const insertIdx = visualPosition === 'above' ? newTargetIdx : newTargetIdx + 1;
  visual.splice(insertIdx, 0, moved);

  return {
    ...doc,
    layers: visual.reverse(),
  };
}

export function deleteLayer(doc: VectorDocument, layerId: string): VectorDocument {
  return {
    ...doc,
    layers: doc.layers.filter((l) => l.id !== layerId),
  };
}

export function mergeLayerWithBelow(
  doc: VectorDocument,
  layerId: string
): VectorDocument {
  const idx = doc.layers.findIndex((l) => l.id === layerId);
  if (idx <= 0) return doc;
  const upper = doc.layers[idx];
  const lower = doc.layers[idx - 1];
  const merged = {
    ...lower,
    paths: [...lower.paths, ...upper.paths],
  };
  const next = [...doc.layers];
  next.splice(idx - 1, 2, merged);
  return { ...doc, layers: next };
}

export function mergeLayersIntoTarget(
  doc: VectorDocument,
  targetLayerId: string,
  sourceLayerIds: string[]
): VectorDocument {
  const sourceSet = new Set(sourceLayerIds.filter((id) => id !== targetLayerId));
  if (sourceSet.size === 0) return doc;

  const targetLayer = doc.layers.find((l) => l.id === targetLayerId);
  if (!targetLayer) return doc;

  const targetColor = targetLayer.color.toUpperCase();
  const recoloredPaths: VectorPath[] = [];

  for (const layer of doc.layers) {
    if (layer.id === targetLayerId) {
      recoloredPaths.push(...layer.paths);
    } else if (sourceSet.has(layer.id)) {
      const oldColor = layer.color.toUpperCase();
      for (const p of layer.paths) {
        const nextFill = p.fill !== 'none' ? targetLayer.color : 'none';
        const nextStroke =
          p.stroke !== 'none' && p.stroke.toUpperCase() === oldColor
            ? targetLayer.color
            : p.stroke;
        recoloredPaths.push({
          ...p,
          fill: nextFill,
          stroke: nextStroke,
        });
      }
    }
  }

  return {
    ...doc,
    layers: doc.layers
      .filter((l) => !sourceSet.has(l.id))
      .map((l) =>
        l.id === targetLayerId
          ? {
              ...l,
              name: `${l.name.split(' (')[0]} (${targetColor})`,
              paths: recoloredPaths,
            }
          : l
      ),
  };
}

export function updatePathStyle(
  doc: VectorDocument,
  layerId: string,
  pathId: string,
  patch: Partial<Pick<VectorPath, 'fill' | 'stroke' | 'strokeWidth' | 'opacity'>>
): VectorDocument {
  return {
    ...doc,
    layers: doc.layers.map((l) =>
      l.id !== layerId
        ? l
        : {
            ...l,
            paths: l.paths.map((p) => (p.id === pathId ? { ...p, ...patch } : p)),
          }
    ),
  };
}

export function translatePath(
  doc: VectorDocument,
  layerId: string,
  pathId: string,
  dx: number,
  dy: number
): VectorDocument {
  return {
    ...doc,
    layers: doc.layers.map((l) =>
      l.id !== layerId || l.locked
        ? l
        : {
            ...l,
            paths: l.paths.map((p) =>
              p.id !== pathId
                ? p
                : {
                    ...p,
                    subpaths: p.subpaths.map((sp) => ({
                      ...sp,
                      points: sp.points.map((pt) => ({
                        ...pt,
                        x: Math.round((pt.x + dx) * 100) / 100,
                        y: Math.round((pt.y + dy) * 100) / 100,
                        handleIn: {
                          x: Math.round((pt.handleIn.x + dx) * 100) / 100,
                          y: Math.round((pt.handleIn.y + dy) * 100) / 100,
                        },
                        handleOut: {
                          x: Math.round((pt.handleOut.x + dx) * 100) / 100,
                          y: Math.round((pt.handleOut.y + dy) * 100) / 100,
                        },
                      })),
                    })),
                  }
            ),
          }
    ),
  };
}

export function deletePath(
  doc: VectorDocument,
  layerId: string,
  pathId: string
): VectorDocument {
  return {
    ...doc,
    layers: doc.layers.map((l) =>
      l.id !== layerId
        ? l
        : { ...l, paths: l.paths.filter((p) => p.id !== pathId) }
    ),
  };
}

export function simplifySinglePath(
  doc: VectorDocument,
  layerId: string,
  pathId: string,
  tolerance = 2.0
): VectorDocument {
  return {
    ...doc,
    layers: doc.layers.map((l) =>
      l.id !== layerId
        ? l
        : {
            ...l,
            paths: l.paths.map((p) => {
              if (p.id !== pathId) return p;
              return {
                ...p,
                subpaths: p.subpaths.map((sp) => {
                  if (sp.points.length <= 4) return sp;
                  const poly: Point2D[] = [];
                  const n = sp.points.length;
                  for (let i = 0; i < n; i++) {
                    const a = sp.points[i];
                    const b = sp.points[(i + 1) % n];
                    poly.push({ x: a.x, y: a.y });
                    const isLine =
                      Math.abs(a.handleOut.x - a.x) < 0.01 &&
                      Math.abs(a.handleOut.y - a.y) < 0.01 &&
                      Math.abs(b.handleIn.x - b.x) < 0.01 &&
                      Math.abs(b.handleIn.y - b.y) < 0.01;
                    if (!isLine) {
                      for (let s = 1; s <= 4; s++) {
                        poly.push(evaluateCubicBezier(a, a.handleOut, b.handleIn, b, s / 5));
                      }
                    }
                  }
                  const fitted = fitClosedLoopToBezierAnchors(
                    poly,
                    {
                      curveMode: 'smooth',
                      smoothing: 65,
                      simplifyTolerance: tolerance,
                      cornerAngle: 60,
                    },
                    true
                  );
                  return { ...sp, points: fitted.length >= 2 ? fitted : sp.points };
                }),
              };
            }),
          }
    ),
  };
}

export function moveAnchorNode(
  doc: VectorDocument,
  layerId: string,
  pathId: string,
  subpathIndex: number,
  pointIndex: number,
  nextX: number,
  nextY: number
): VectorDocument {
  return {
    ...doc,
    layers: doc.layers.map((l) => {
      if (l.id !== layerId || l.locked) return l;
      return {
        ...l,
        paths: l.paths.map((p) => {
          if (p.id !== pathId) return p;
          return {
            ...p,
            subpaths: p.subpaths.map((sp, sIdx) => {
              if (sIdx !== subpathIndex) return sp;
              return {
                ...sp,
                points: sp.points.map((pt, pIdx) => {
                  if (pIdx !== pointIndex) return pt;
                  const dx = nextX - pt.x;
                  const dy = nextY - pt.y;
                  return {
                    ...pt,
                    x: Math.round(nextX * 100) / 100,
                    y: Math.round(nextY * 100) / 100,
                    handleIn: {
                      x: Math.round((pt.handleIn.x + dx) * 100) / 100,
                      y: Math.round((pt.handleIn.y + dy) * 100) / 100,
                    },
                    handleOut: {
                      x: Math.round((pt.handleOut.x + dx) * 100) / 100,
                      y: Math.round((pt.handleOut.y + dy) * 100) / 100,
                    },
                  };
                }),
              };
            }),
          };
        }),
      };
    }),
  };
}

export function moveBezierHandle(
  doc: VectorDocument,
  layerId: string,
  pathId: string,
  subpathIndex: number,
  pointIndex: number,
  which: 'in' | 'out',
  hx: number,
  hy: number
): VectorDocument {
  return {
    ...doc,
    layers: doc.layers.map((l) => {
      if (l.id !== layerId || l.locked) return l;
      return {
        ...l,
        paths: l.paths.map((p) => {
          if (p.id !== pathId) return p;
          return {
            ...p,
            subpaths: p.subpaths.map((sp, sIdx) => {
              if (sIdx !== subpathIndex) return sp;
              return {
                ...sp,
                points: sp.points.map((pt, pIdx) => {
                  if (pIdx !== pointIndex) return pt;
                  const rx = Math.round(hx * 100) / 100;
                  const ry = Math.round(hy * 100) / 100;
                  if (pt.type === 'smooth') {
                    // Mirror angle on opposite handle while preserving opposite handle's length
                    const dx = rx - pt.x;
                    const dy = ry - pt.y;
                    const len = Math.hypot(dx, dy);
                    const opp = which === 'in' ? pt.handleOut : pt.handleIn;
                    const oppLen = Math.hypot(opp.x - pt.x, opp.y - pt.y);
                    const mirrored =
                      len > 0.01 && oppLen > 0.01
                        ? {
                            x: Math.round((pt.x - (dx / len) * oppLen) * 100) / 100,
                            y: Math.round((pt.y - (dy / len) * oppLen) * 100) / 100,
                          }
                        : opp;
                    return which === 'in'
                      ? { ...pt, handleIn: { x: rx, y: ry }, handleOut: mirrored }
                      : { ...pt, handleOut: { x: rx, y: ry }, handleIn: mirrored };
                  }
                  return which === 'in'
                    ? { ...pt, handleIn: { x: rx, y: ry } }
                    : { ...pt, handleOut: { x: rx, y: ry } };
                }),
              };
            }),
          };
        }),
      };
    }),
  };
}

export function toggleAnchorPointType(
  doc: VectorDocument,
  layerId: string,
  pathId: string,
  subpathIndex: number,
  pointIndex: number
): VectorDocument {
  return {
    ...doc,
    layers: doc.layers.map((l) => {
      if (l.id !== layerId || l.locked) return l;
      return {
        ...l,
        paths: l.paths.map((p) => {
          if (p.id !== pathId) return p;
          return {
            ...p,
            subpaths: p.subpaths.map((sp, sIdx) => {
              if (sIdx !== subpathIndex) return sp;
              const n = sp.points.length;
              return {
                ...sp,
                points: sp.points.map((pt, pIdx) => {
                  if (pIdx !== pointIndex) return pt;
                  if (pt.type === 'smooth') {
                    return {
                      ...pt,
                      type: 'corner',
                      handleIn: { x: pt.x, y: pt.y },
                      handleOut: { x: pt.x, y: pt.y },
                    };
                  }
                  const prev = sp.points[(pIdx - 1 + n) % n];
                  const next = sp.points[(pIdx + 1) % n];
                  const tx = next.x - prev.x;
                  const ty = next.y - prev.y;
                  const tLen = Math.hypot(tx, ty) || 1;
                  const ux = tx / tLen;
                  const uy = ty / tLen;
                  const dIn = Math.hypot(pt.x - prev.x, pt.y - prev.y) * 0.25;
                  const dOut = Math.hypot(next.x - pt.x, next.y - pt.y) * 0.25;
                  return {
                    ...pt,
                    type: 'smooth',
                    handleIn: {
                      x: Math.round((pt.x - ux * dIn) * 100) / 100,
                      y: Math.round((pt.y - uy * dIn) * 100) / 100,
                    },
                    handleOut: {
                      x: Math.round((pt.x + ux * dOut) * 100) / 100,
                      y: Math.round((pt.y + uy * dOut) * 100) / 100,
                    },
                  };
                }),
              };
            }),
          };
        }),
      };
    }),
  };
}

export function deleteAnchorPoint(
  doc: VectorDocument,
  layerId: string,
  pathId: string,
  subpathIndex: number,
  pointIndex: number
): VectorDocument {
  return {
    ...doc,
    layers: doc.layers.map((l) => {
      if (l.id !== layerId || l.locked) return l;
      return {
        ...l,
        paths: l.paths.map((p) => {
          if (p.id !== pathId) return p;
          return {
            ...p,
            subpaths: p.subpaths.map((sp, sIdx) => {
              if (sIdx !== subpathIndex || sp.points.length <= 3) return sp;
              return {
                ...sp,
                points: sp.points.filter((_, idx) => idx !== pointIndex),
              };
            }),
          };
        }),
      };
    }),
  };
}

export function insertAnchorOnPathAtPoint(
  doc: VectorDocument,
  layerId: string,
  pathId: string,
  target: Point2D,
  maxDistance = 14
): { doc: VectorDocument; inserted: { subpathIndex: number; pointIndex: number } | null } {
  const layer = doc.layers.find((l) => l.id === layerId);
  if (!layer || layer.locked) return { doc, inserted: null };
  const path = layer.paths.find((p) => p.id === pathId);
  if (!path) return { doc, inserted: null };

  let bestSubIdx = -1;
  let bestHit: ReturnType<typeof closestPointOnSubpath> = null;
  let bestDist = maxDistance;

  path.subpaths.forEach((sp, sIdx) => {
    const hit = closestPointOnSubpath(sp, target);
    if (hit && hit.distance < bestDist) {
      bestDist = hit.distance;
      bestSubIdx = sIdx;
      bestHit = hit;
    }
  });

  if (bestSubIdx === -1 || !bestHit) {
    return { doc, inserted: null };
  }

  const hit = bestHit as NonNullable<ReturnType<typeof closestPointOnSubpath>>;
  const nextDoc: VectorDocument = {
    ...doc,
    layers: doc.layers.map((l) =>
      l.id !== layerId
        ? l
        : {
            ...l,
            paths: l.paths.map((p) =>
              p.id !== pathId
                ? p
                : {
                    ...p,
                    subpaths: p.subpaths.map((sp, sIdx) =>
                      sIdx === bestSubIdx
                        ? insertAnchorOnSegment(sp, hit.segmentIndex, hit.t)
                        : sp
                    ),
                  }
            ),
          }
    ),
  };

  return {
    doc: nextDoc,
    inserted: {
      subpathIndex: bestSubIdx,
      pointIndex: hit.segmentIndex + 1,
    },
  };
}
