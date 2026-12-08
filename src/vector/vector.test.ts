import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateOptimalColorCount, quantizeImageData } from './quantize';
import {
  buildContourHierarchy,
  computeMaskOutwardOffset,
  extractClosedLoopsFromMask,
  extractPlanarRegionBezierLoops,
  extractPlanarRegionLoops,
  traceRgbaToVectorDocument,
} from './trace';
import { historyReducer, INITIAL_HISTORY_STATE } from './history';
import {
  closestPointOnSubpath,
  documentToSvgString,
  fitClosedLoopToBezierAnchors,
  insertAnchorOnSegment,
  polygonSignedArea,
  subpathsToSvgPathD,
} from './geometry';
import {
  deleteAnchorPoint,
  insertAnchorOnPathAtPoint,
  mergeLayerWithBelow,
  moveAnchorNode,
  moveBezierHandle,
  reorderLayerRelative,
  toggleAnchorPointType,
  updateLayerColor,
} from './operations';
import { DEFAULT_TRACE_SETTINGS } from './presets';

function makeRgbaBuffer(
  width: number,
  height: number,
  painter: (x: number, y: number) => [number, number, number, number]
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = painter(x, y);
      const idx = (y * width + x) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }
  return buf;
}

test('quantizeImageData separates foreground colors and detects uniform border background', () => {
  const w = 32;
  const h = 32;
  const buf = makeRgbaBuffer(w, h, (x, y) => {
    if (x >= 6 && x < 16 && y >= 6 && y < 26) return [220, 40, 40, 255]; // red block
    if (x >= 18 && x < 26 && y >= 8 && y < 24) return [30, 120, 220, 255]; // blue block
    return [255, 255, 255, 255]; // white background
  });

  const q = quantizeImageData(buf, w, h, 3, { ignoreBackground: true, despeckle: false });
  assert.equal(q.palette.length, 3);
  assert.notEqual(q.backgroundClusterIndex, null);
  const bgHex = q.palette[q.backgroundClusterIndex!];
  assert.equal(bgHex, '#FFFFFF');
});

test('extractClosedLoopsFromMask and buildContourHierarchy preserve outer contour and inner hole', () => {
  const w = 24;
  const h = 24;
  const mask = new Uint8Array(w * h);
  // Ring: outer [4..20), hole [9..15)
  for (let y = 4; y < 20; y++) {
    for (let x = 4; x < 20; x++) {
      const inHole = x >= 9 && x < 15 && y >= 9 && y < 15;
      if (!inHole) mask[y * w + x] = 1;
    }
  }

  const loops = extractClosedLoopsFromMask(mask, w, h);
  assert.equal(loops.length, 2);

  const groups = buildContourHierarchy(loops, 4);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].length, 2); // 1 outer + 1 hole

  const outerArea = Math.abs(polygonSignedArea(groups[0][0]));
  const holeArea = Math.abs(polygonSignedArea(groups[0][1]));
  assert.equal(outerArea, 256); // 16x16
  assert.equal(holeArea, 36); // 6x6
});

test('traceRgbaToVectorDocument produces layered SVG with evenodd paths and valid markup', () => {
  const w = 40;
  const h = 40;
  const buf = makeRgbaBuffer(w, h, (x, y) => {
    const dx = x - 20;
    const dy = y - 20;
    const d2 = dx * dx + dy * dy;
    if (d2 <= 16) return [245, 200, 40, 255]; // yellow center
    if (d2 <= 144 && d2 > 49) return [25, 30, 40, 255]; // dark ring with hole
    return [255, 255, 255, 255];
  });

  const doc = traceRgbaToVectorDocument(buf, w, h, 400, 400, {
    ...DEFAULT_TRACE_SETTINGS,
    colorCount: 3,
    detailThreshold: 4,
    ignoreBackground: true,
  }, 'Тест кольцо');

  assert.equal(doc.width, 400);
  assert.equal(doc.height, 400);
  // Dark ring + enclosed interior white ring + yellow center (outer white border removed)
  assert.equal(doc.layers.length, 3);
  const darkRingLayer = doc.layers.find((l) => l.color !== '#FFFFFF' && !l.color.startsWith('#F'));
  assert.ok(darkRingLayer && darkRingLayer.paths[0].subpaths.length === 2);

  const svg = documentToSvgString(doc);
  assert.ok(svg.includes('viewBox="0 0 400 400"'));
  assert.ok(svg.includes('fill-rule="evenodd"'));
  assert.ok(svg.includes('<g id="'));
  assert.ok(svg.includes('<path id="'));
});

test('insertAnchorOnSegment splits Bezier curve cleanly without dropping points', () => {
  const subpath = {
    id: 'sp-1',
    closed: true,
    points: [
      {
        x: 0,
        y: 0,
        handleIn: { x: 0, y: 20 },
        handleOut: { x: 20, y: 0 },
        type: 'smooth' as const,
      },
      {
        x: 100,
        y: 0,
        handleIn: { x: 80, y: 0 },
        handleOut: { x: 100, y: 20 },
        type: 'smooth' as const,
      },
      {
        x: 50,
        y: 100,
        handleIn: { x: 70, y: 80 },
        handleOut: { x: 30, y: 80 },
        type: 'smooth' as const,
      },
    ],
  };

  const hit = closestPointOnSubpath(subpath, { x: 50, y: 0 });
  assert.ok(hit !== null);
  assert.equal(hit.segmentIndex, 0);

  const updated = insertAnchorOnSegment(subpath, hit.segmentIndex, hit.t);
  assert.equal(updated.points.length, 4);
  const d = subpathsToSvgPathD([updated]);
  assert.ok(d.startsWith('M 0 0'));
  assert.ok(d.endsWith('Z'));
});

test('layer and node operations update colors, merge layers, and edit Bezier handles cleanly', () => {
  const w = 36;
  const h = 36;
  const buf = makeRgbaBuffer(w, h, (x, y) => {
    if (x >= 4 && x < 16 && y >= 4 && y < 32) return [200, 50, 50, 255];
    if (x >= 20 && x < 32 && y >= 4 && y < 32) return [40, 160, 90, 255];
    return [255, 255, 255, 255];
  });

  let doc = traceRgbaToVectorDocument(buf, w, h, 360, 360, {
    ...DEFAULT_TRACE_SETTINGS,
    colorCount: 3,
    detailThreshold: 4,
    ignoreBackground: true,
  });

  assert.equal(doc.layers.length, 2);
  const firstLayer = doc.layers[0];
  const firstPath = firstLayer.paths[0];

  // Recolor layer
  doc = updateLayerColor(doc, firstLayer.id, '#FF5500');
  assert.equal(doc.layers[0].color, '#FF5500');
  assert.equal(doc.layers[0].paths[0].fill, '#FF5500');

  // Move anchor node and check handle translation
  const origPt = doc.layers[0].paths[0].subpaths[0].points[0];
  doc = moveAnchorNode(doc, firstLayer.id, firstPath.id, 0, 0, origPt.x + 10, origPt.y + 5);
  const movedPt = doc.layers[0].paths[0].subpaths[0].points[0];
  assert.equal(movedPt.x, Math.round((origPt.x + 10) * 100) / 100);
  assert.equal(movedPt.handleOut.x, Math.round((origPt.handleOut.x + 10) * 100) / 100);

  // Insert node on path and delete node (protecting min 3 points)
  const beforeLen = doc.layers[0].paths[0].subpaths[0].points.length;
  const ins = insertAnchorOnPathAtPoint(doc, firstLayer.id, firstPath.id, {
    x: movedPt.x,
    y: movedPt.y,
  }, 50);
  assert.ok(ins.inserted !== null);
  doc = ins.doc;
  assert.equal(doc.layers[0].paths[0].subpaths[0].points.length, beforeLen + 1);

  doc = deleteAnchorPoint(doc, firstLayer.id, firstPath.id, 0, ins.inserted!.pointIndex);
  assert.equal(doc.layers[0].paths[0].subpaths[0].points.length, beforeLen);

  // Toggle node type & move handle
  doc = toggleAnchorPointType(doc, firstLayer.id, firstPath.id, 0, 0);
  doc = moveBezierHandle(doc, firstLayer.id, firstPath.id, 0, 0, 'out', 120, 45);
  assert.equal(doc.layers[0].paths[0].subpaths[0].points[0].handleOut.x, 120);

  // Merge top layer into bottom layer
  doc = mergeLayerWithBelow(doc, doc.layers[1].id);
  assert.equal(doc.layers.length, 1);
  assert.equal(doc.layers[0].paths.length, 2);
});

test('estimateOptimalColorCount detects 2-color and 4-color images automatically', () => {
  const w = 40;
  const h = 40;
  const twoColor = makeRgbaBuffer(w, h, (x, y) =>
    x > 10 && x < 30 && y > 10 && y < 30 ? [20, 20, 20, 255] : [250, 250, 250, 255]
  );
  assert.equal(estimateOptimalColorCount(twoColor, w, h), 2);

  const fourColor = makeRgbaBuffer(w, h, (x, y) => {
    if (x < 20 && y < 20) return [220, 40, 40, 255];
    if (x >= 20 && y < 20) return [40, 180, 70, 255];
    if (x < 20 && y >= 20) return [40, 90, 220, 255];
    return [245, 245, 245, 255];
  });
  assert.equal(estimateOptimalColorCount(fourColor, w, h), 4);
});

test('computeMaskOutwardOffset expands silhouette symmetrically with padding', () => {
  const w = 20;
  const h = 20;
  const mask = new Uint8Array(w * h);
  for (let y = 8; y < 12; y++) {
    for (let x = 8; x < 12; x++) {
      mask[y * w + x] = 1;
    }
  }
  const dilated = computeMaskOutwardOffset(mask, w, h, 3);
  assert.ok(dilated.pad >= 5);
  const cy = dilated.pad + 10;
  assert.equal(dilated.mask[cy * dilated.width + (dilated.pad + 5)], 1);
  assert.equal(dilated.mask[cy * dilated.width + (dilated.pad + 4)], 0);
});

test('traceRgbaToVectorDocument supports contourMode stroke-only and padded imageOutlineEnabled', () => {
  const w = 40;
  const h = 40;
  const buf = makeRgbaBuffer(w, h, (x, y) => {
    if (x >= 10 && x < 30 && y >= 10 && y < 30) return [230, 120, 30, 255];
    return [255, 255, 255, 255];
  });

  const doc = traceRgbaToVectorDocument(buf, w, h, 400, 400, {
    ...DEFAULT_TRACE_SETTINGS,
    autoColorCount: true,
    detailThreshold: 4,
    ignoreBackground: true,
    contourMode: 'stroke-only',
    contourStrokeWidth: 3.5,
    contourStrokeColor: '#111111',
    imageOutlineEnabled: true,
    imageOutlineOffset: 12,
    imageOutlineWidth: 4,
    imageOutlineColor: '#3B82F6',
  });

  assert.equal(doc.layers.length, 2);
  const shapeLayer = doc.layers[0];
  assert.equal(shapeLayer.paths[0].fill, 'none');
  assert.equal(shapeLayer.paths[0].stroke, '#111111');
  assert.equal(shapeLayer.paths[0].strokeWidth, 3.5);

  const outlineLayer = doc.layers[1];
  assert.equal(outlineLayer.id, 'layer-image-outline');
  assert.equal(outlineLayer.paths[0].fill, 'none');
  assert.equal(outlineLayer.paths[0].stroke, '#3B82F6');
  assert.equal(outlineLayer.paths[0].strokeWidth, 4);

  const svg = documentToSvgString(doc);
  assert.ok(svg.includes('id="layer-image-outline"'));
  assert.ok(svg.includes('stroke-width="3.5"'));
});

test('extractPlanarRegionLoops shares identical curved boundary vertices between adjacent color regions', () => {
  const w = 32;
  const h = 32;
  const labels = new Int16Array(w * h).fill(-1);
  // Curved quarter-circle boundary between region 0 (inner) and region 1 (outer) inside [4..28)
  for (let y = 4; y < 28; y++) {
    for (let x = 4; x < 28; x++) {
      const dx = x - 4;
      const dy = y - 4;
      labels[y * w + x] = dx * dx + dy * dy < 16 * 16 ? 0 : 1;
    }
  }

  const loopsMap = extractPlanarRegionLoops(labels, w, h, null, 2, 0.6);
  const loop0 = loopsMap.get(0)?.[0];
  const loop1 = loopsMap.get(1)?.[0];
  assert.ok(loop0 && loop0.length >= 4);
  assert.ok(loop1 && loop1.length >= 4);

  const key = (p: { x: number; y: number }) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
  const set1 = new Set(loop1.map(key));
  const sharedInterior = loop0.filter(
    (p) => p.x > 4.5 && p.x < 27.5 && p.y > 4.5 && p.y < 27.5 && set1.has(key(p))
  );
  assert.ok(
    sharedInterior.length >= 3,
    `Adjacent regions must share exact smoothed curved interior points (got ${sharedInterior.length})`
  );
});

test('historyReducer supports atomic UNDO and REDO across commits and drags', () => {
  const doc1 = { id: 'd1', name: 'v1', width: 100, height: 100, layers: [] };
  const doc2 = { id: 'd2', name: 'v2', width: 100, height: 100, layers: [] };
  const doc3 = { id: 'd3', name: 'v3', width: 100, height: 100, layers: [] };

  let s = historyReducer(INITIAL_HISTORY_STATE, { type: 'LOAD_DOC', doc: doc1 });
  assert.equal(s.present?.id, 'd1');
  assert.equal(s.past.length, 0);

  s = historyReducer(s, { type: 'COMMIT_DOC', doc: doc2 });
  assert.equal(s.present?.id, 'd2');
  assert.equal(s.past.length, 1);

  s = historyReducer(s, { type: 'BEGIN_DRAG' });
  s = historyReducer(s, { type: 'LIVE_UPDATE', doc: doc3 });
  assert.equal(s.present?.id, 'd3');
  assert.equal(s.past.length, 2);

  s = historyReducer(s, { type: 'UNDO' });
  assert.equal(s.present?.id, 'd2');
  assert.equal(s.future[0]?.id, 'd3');

  s = historyReducer(s, { type: 'UNDO' });
  assert.equal(s.present?.id, 'd1');

  s = historyReducer(s, { type: 'REDO' });
  assert.equal(s.present?.id, 'd2');
});

test('reorderLayerRelative reorders layers in visual stack order', () => {
  const mkLayer = (id: string) => ({
    id,
    name: id,
    color: '#000000',
    visible: true,
    locked: false,
    opacity: 1,
    paths: [],
  });
  // doc.layers bottom-to-top: [L1, L2, L3] -> visual list top-to-bottom: [L3, L2, L1]
  const doc = {
    id: 'd-order',
    name: 'order',
    width: 100,
    height: 100,
    layers: [mkLayer('L1'), mkLayer('L2'), mkLayer('L3')],
  };

  // Drag bottom visual layer L1 above top visual layer L3 -> visual [L1, L3, L2] -> doc [L2, L3, L1]
  const movedUp = reorderLayerRelative(doc, 'L1', 'L3', 'above');
  assert.deepEqual(
    movedUp.layers.map((l) => l.id),
    ['L2', 'L3', 'L1']
  );

  // Drag top visual layer L1 below middle visual layer L3 -> visual [L3, L1, L2] -> doc [L2, L1, L3]
  const movedDown = reorderLayerRelative(movedUp, 'L1', 'L3', 'below');
  assert.deepEqual(
    movedDown.layers.map((l) => l.id),
    ['L2', 'L1', 'L3']
  );

  // Self-drop is a no-op
  assert.equal(reorderLayerRelative(doc, 'L2', 'L2', 'above'), doc);
});

test('Schneider Bezier fitting reduces circle points dramatically and respects curveMode variants', () => {
  const w = 64;
  const h = 64;
  const buf = makeRgbaBuffer(w, h, (x, y) => {
    const dx = x - 32;
    const dy = y - 32;
    return dx * dx + dy * dy <= 22 * 22 ? [20, 40, 200, 255] : [255, 255, 255, 255];
  });

  const smoothDoc = traceRgbaToVectorDocument(buf, w, h, 320, 320, {
    ...DEFAULT_TRACE_SETTINGS,
    autoColorCount: false,
    colorCount: 2,
    curveMode: 'smooth',
    smoothing: 70,
    simplifyTolerance: 1.0,
    detailThreshold: 4,
  });
  const tightDoc = traceRgbaToVectorDocument(buf, w, h, 320, 320, {
    ...DEFAULT_TRACE_SETTINGS,
    autoColorCount: false,
    colorCount: 2,
    curveMode: 'tight',
    smoothing: 50,
    simplifyTolerance: 0.8,
    detailThreshold: 4,
  });
  const polyDoc = traceRgbaToVectorDocument(buf, w, h, 320, 320, {
    ...DEFAULT_TRACE_SETTINGS,
    autoColorCount: false,
    colorCount: 2,
    curveMode: 'poly',
    simplifyTolerance: 0.6,
    detailThreshold: 4,
  });

  const smoothPts = smoothDoc.layers[0].paths[0].subpaths[0].points;
  const tightPts = tightDoc.layers[0].paths[0].subpaths[0].points;
  const polyPts = polyDoc.layers[0].paths[0].subpaths[0].points;

  assert.ok(smoothPts.length <= 12, `Smooth circle should use <=12 Bezier nodes, got ${smoothPts.length}`);
  assert.ok(smoothPts.some((p) => p.type === 'smooth'), 'Smooth mode must emit smooth Bezier nodes');
  assert.ok(smoothPts.length <= tightPts.length, 'Smooth mode should use <= points than Tight mode');
  assert.ok(polyPts.every((p) => p.type === 'corner'), 'Poly mode must use corner points only');

  const svg = documentToSvgString(smoothDoc);
  assert.ok(svg.includes(' C '), 'SVG output must contain Cubic Bezier commands');

  // Verify direct fitClosedLoopToBezierAnchors on a sampled circle
  const circlePoly = Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2;
    return { x: 50 + Math.cos(a) * 30, y: 50 + Math.sin(a) * 30 };
  });
  const circleAnchors = fitClosedLoopToBezierAnchors(
    circlePoly,
    { curveMode: 'auto', smoothing: 60, simplifyTolerance: 0.8, cornerAngle: 55 },
    true
  );
  assert.ok(circleAnchors.length >= 4 && circleAnchors.length <= 8);
  assert.ok(circleAnchors.every((p) => p.type === 'smooth'));
});

test('extractPlanarRegionBezierLoops shares identical Cubic Bezier handles across adjacent regions', () => {
  const w = 36;
  const h = 36;
  const labels = new Int16Array(w * h).fill(-1);
  for (let y = 4; y < 32; y++) {
    for (let x = 4; x < 32; x++) {
      const dx = x - 4;
      const dy = y - 4;
      labels[y * w + x] = dx * dx + dy * dy < 18 * 18 ? 0 : 1;
    }
  }

  const bezierMap = extractPlanarRegionBezierLoops(labels, w, h, null, {
    curveMode: 'auto',
    smoothing: 60,
    simplifyTolerance: 0.8,
    cornerAngle: 55,
  });

  const loop0 = bezierMap.get(0)?.[0];
  const loop1 = bezierMap.get(1)?.[0];
  assert.ok(loop0 && loop0.length >= 3);
  assert.ok(loop1 && loop1.length >= 3);

  const key = (p: { x: number; y: number }) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
  const set1 = new Set(loop1.map(key));
  const sharedNodes = loop0.filter((p) => set1.has(key(p)));
  assert.ok(sharedNodes.length >= 2, 'Adjacent regions must share exact Bezier boundary junctions');

  // Verify the shared quarter-circle Bezier curve between junction (22, 4) and (4, 22)
  // has exact identical swapped handles on both regions
  const jTop0 = loop0.find((p) => Math.abs(p.x - 22) < 0.1 && Math.abs(p.y - 4) < 0.1);
  const jTop1 = loop1.find((p) => Math.abs(p.x - 22) < 0.1 && Math.abs(p.y - 4) < 0.1);
  assert.ok(jTop0 && jTop1);
  assert.ok(
    Math.hypot(jTop0.handleOut.x - jTop0.x, jTop0.handleOut.y - jTop0.y) > 2,
    'Shared quarter-circle arc must have non-zero Bezier handles'
  );
  assert.ok(
    Math.abs(jTop0.handleOut.x - jTop1.handleIn.x) < 0.02 &&
      Math.abs(jTop0.handleOut.y - jTop1.handleIn.y) < 0.02,
    'Shared Bezier handleOut on region 0 must match handleIn on region 1'
  );
});

test('white outer background removal preserves enclosed white eyes/teeth and detects pale turquoise accents', () => {
  const w = 64;
  const h = 64;
  // White outer background (#FFFFFF), black outline (#101216), yellow face (#F6B93B),
  // enclosed white eye (#FFFFFF) with pale turquoise shadow (#D4FAFF)
  const buf = makeRgbaBuffer(w, h, (x, y) => {
    const dx = x - 32;
    const dy = y - 32;
    const d2 = dx * dx + dy * dy;
    if (d2 > 26 * 26) return [255, 255, 255, 255]; // outer white background
    if (d2 > 21 * 21) return [16, 18, 22, 255]; // black outline ring
    // Enclosed white eye [22..42) x [22..34) with pale turquoise shading strip
    if (x >= 22 && x < 42 && y >= 22 && y < 34) {
      if (y >= 30) return [212, 250, 255, 255]; // pale turquoise shadow
      return [255, 255, 255, 255]; // enclosed interior white
    }
    return [246, 185, 59, 255]; // yellow face
  });

  const autoColors = estimateOptimalColorCount(buf, w, h, 55);
  assert.ok(autoColors >= 4, `Expected >=4 colors including pale turquoise, got ${autoColors}`);

  const docNoBg = traceRgbaToVectorDocument(buf, w, h, 640, 640, {
    ...DEFAULT_TRACE_SETTINGS,
    autoColorCount: true,
    ignoreBackground: true,
    detailThreshold: 4,
  });

  // Both enclosed white AND pale turquoise must appear as layers when outer white is removed!
  const hasWhiteLayer = docNoBg.layers.some((l) => l.color === '#FFFFFF');
  const hasTurquoiseLayer = docNoBg.layers.some((l) => {
    const r = parseInt(l.color.slice(1, 3), 16);
    const g = parseInt(l.color.slice(3, 5), 16);
    const b = parseInt(l.color.slice(5, 7), 16);
    return b >= 240 && g >= 235 && r < 235;
  });
  assert.ok(hasWhiteLayer, 'Enclosed interior white shape must survive outer background removal');
  assert.ok(hasTurquoiseLayer, 'Pale turquoise shadow must be detected as a distinct layer');

  // The enclosed white layer must cover only the inner eye, NOT the full 640x640 canvas corners
  const whiteLayer = docNoBg.layers.find((l) => l.color === '#FFFFFF')!;
  const allWhitePts = whiteLayer.paths.flatMap((p) => p.subpaths.flatMap((sp) => sp.points));
  assert.ok(
    allWhitePts.every((pt) => pt.x > 100 && pt.x < 540 && pt.y > 100 && pt.y < 540),
    'Outer white border must not appear in interior white layer'
  );

  // Turning ignoreBackground OFF restores the outer white background into the vector
  const docWithBg = traceRgbaToVectorDocument(buf, w, h, 640, 640, {
    ...DEFAULT_TRACE_SETTINGS,
    autoColorCount: true,
    ignoreBackground: false,
    detailThreshold: 4,
  });
  const whiteWithBg = docWithBg.layers.find((l) => l.color === '#FFFFFF')!;
  const bgPts = whiteWithBg.paths.flatMap((p) => p.subpaths.flatMap((sp) => sp.points));
  assert.ok(
    bgPts.some((pt) => pt.x <= 5 && pt.y <= 5),
    'When background is enabled, outer white border must be vectorized'
  );
});

test('defringing, local color sensitivity, and smooth T-junction alignment work cleanly', () => {
  const w = 48;
  const h = 48;
  // Yellow block + Black block separated by 1px anti-aliased peach/olive midpoint
  const buf = makeRgbaBuffer(w, h, (x, y) => {
    if (x < 6 || x >= 42 || y < 6 || y >= 42) return [255, 255, 255, 255];
    if (x < 23) return [20, 20, 20, 255];
    if (x === 23) return [132, 110, 40, 255]; // exact linear blend between black & yellow
    return [244, 200, 60, 255];
  });

  const q = quantizeImageData(buf, w, h, 4, {
    ignoreBackground: true,
    despeckle: true,
    customPalette: [
      { hex: '#FFFFFF', sensitivity: 50 },
      { hex: '#141414', sensitivity: 50 },
      { hex: '#F4C83C', sensitivity: 50 },
      { hex: '#846E28', sensitivity: 50 },
    ],
  });
  // Defringing snaps the 1px anti-aliased blend column into adjacent black/yellow instead of leaving a fringe sliver
  assert.equal(q.pixelCounts[3], 0, '1px anti-aliased midpoint sliver should be defringed');

  // Raising local sensitivity expands a color's captured region on a gradient bar
  const gradBuf = makeRgbaBuffer(32, 16, (x) => {
    const t = x / 31;
    return [Math.round(30 + t * 200), 60, Math.round(220 - t * 180), 255];
  });
  const qLow = quantizeImageData(gradBuf, 32, 16, 2, {
    ignoreBackground: false,
    despeckle: false,
    customPalette: [
      { hex: '#1E3CDC', sensitivity: 20 },
      { hex: '#E63C28', sensitivity: 80 },
    ],
  });
  const qHigh = quantizeImageData(gradBuf, 32, 16, 2, {
    ignoreBackground: false,
    despeckle: false,
    customPalette: [
      { hex: '#1E3CDC', sensitivity: 85 },
      { hex: '#E63C28', sensitivity: 20 },
    ],
  });
  assert.ok(
    qHigh.pixelCounts[0] > qLow.pixelCounts[0],
    'Increasing local sensitivity must expand the color cluster footprint'
  );

  // Smooth pass-through T-junction along a curved outer silhouette with 2 stacked regions
  const tw = 40;
  const th = 40;
  const tLabels = new Int16Array(tw * th).fill(-1);
  for (let y = 4; y < 36; y++) {
    for (let x = 4; x < 36; x++) {
      const dx = x - 20;
      const dy = y - 20;
      if (dx * dx + dy * dy <= 14 * 14) {
        tLabels[y * tw + x] = y < 20 ? 0 : 1;
      }
    }
  }
  const tLoops = extractPlanarRegionBezierLoops(tLabels, tw, th, null, {
    curveMode: 'smooth',
    smoothing: 70,
    simplifyTolerance: 0.8,
    cornerAngle: 55,
  });
  const topLoop = tLoops.get(0)?.[0];
  const botLoop = tLoops.get(1)?.[0];
  assert.ok(topLoop && botLoop);
  // Both regions still share exact relaxed right-side T-junction vertex around y=20, x~34
  const rightJuncTop = topLoop.find((p) => p.x > 30 && Math.abs(p.y - 20) < 1.2);
  const rightJuncBot = botLoop.find((p) => p.x > 30 && Math.abs(p.y - 20) < 1.2);
  assert.ok(rightJuncTop && rightJuncBot);
  assert.ok(
    Math.hypot(rightJuncTop.x - rightJuncBot.x, rightJuncTop.y - rightJuncBot.y) < 0.02,
    'Adjacent regions must meet at exact shared T-junction vertex'
  );
});

