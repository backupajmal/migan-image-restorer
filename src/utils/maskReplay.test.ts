import { describe, expect, it } from "vitest";
import { MAX_MASK_COMMANDS, type MaskCommand } from "../types/document";
import type { Rect } from "./maskRoi";
import {
  drawCommand,
  drawStrokePath,
  MAX_STROKE_SEGMENT_STEPS,
  MAX_STROKE_TOTAL_STEPS,
  replayMaskCommands,
  scanMaskBoundsFromCanvas,
  stepMaskCommand
} from "./maskReplay";
import { computeMaskBoundsFromRgba, computeMorphDirtyRect } from "./maskSelection";

interface RecordedCanvas {
  width: number;
  height: number;
  data: Uint8ClampedArray;
  getImageDataCalls: Rect[];
  ctx: CanvasRenderingContext2D;
}

function createMockMaskCanvas(width: number, height: number): RecordedCanvas {
  const data = new Uint8ClampedArray(width * height * 4);
  data.fill(255);
  const getImageDataCalls: Rect[] = [];

  const fillColor = (style: string): number => (style === "black" || style.startsWith("rgba(0,0,0") ? 0 : 255);

  let currentFillStyle = "white";
  let pathPoints: Array<{ x: number; y: number }> = [];

  const pointInPolygon = (px: number, py: number, pts: Array<{ x: number; y: number }>): boolean => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x;
      const yi = pts[i].y;
      const xj = pts[j].x;
      const yj = pts[j].y;
      const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  };

  const ctx = {
    get fillStyle() {
      return currentFillStyle;
    },
    set fillStyle(val: string) {
      currentFillStyle = val;
    },
    beginPath() {
      pathPoints = [];
    },
    moveTo(x: number, y: number) {
      pathPoints = [{ x, y }];
    },
    lineTo(x: number, y: number) {
      pathPoints.push({ x, y });
    },
    closePath() {
      // No-op; pointInPolygon closes implicitly from last to first vertex.
    },
    fill() {
      if (pathPoints.length < 3) return;
      const val = fillColor(currentFillStyle);
      let minX = pathPoints[0].x;
      let minY = pathPoints[0].y;
      let maxX = pathPoints[0].x;
      let maxY = pathPoints[0].y;
      for (let i = 1; i < pathPoints.length; i++) {
        if (pathPoints[i].x < minX) minX = pathPoints[i].x;
        if (pathPoints[i].x > maxX) maxX = pathPoints[i].x;
        if (pathPoints[i].y < minY) minY = pathPoints[i].y;
        if (pathPoints[i].y > maxY) maxY = pathPoints[i].y;
      }
      const x0 = Math.max(0, Math.floor(minX));
      const y0 = Math.max(0, Math.floor(minY));
      const x1 = Math.min(width, Math.ceil(maxX));
      const y1 = Math.min(height, Math.ceil(maxY));
      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          if (pointInPolygon(px + 0.5, py + 0.5, pathPoints)) {
            const off = (py * width + px) * 4;
            data[off] = val;
            data[off + 1] = val;
            data[off + 2] = val;
            data[off + 3] = 255;
          }
        }
      }
    },
    fillRect(x: number, y: number, w: number, h: number) {
      const val = fillColor(currentFillStyle);
      const x0 = Math.max(0, Math.floor(x));
      const y0 = Math.max(0, Math.floor(y));
      const x1 = Math.min(width, Math.ceil(x + w));
      const y1 = Math.min(height, Math.ceil(y + h));
      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          const off = (py * width + px) * 4;
          data[off] = val;
          data[off + 1] = val;
          data[off + 2] = val;
          data[off + 3] = 255;
        }
      }
    },
    drawImage(src: { data?: Uint8ClampedArray }, dx: number, dy: number) {
      if (src.data && dx === 0 && dy === 0) {
        data.set(src.data);
      }
    },
    getImageData(x: number, y: number, w: number, h: number) {
      getImageDataCalls.push({ x, y, w, h });
      const out = new Uint8ClampedArray(w * h * 4);
      const rowBytes = w * 4;
      for (let py = 0; py < h; py++) {
        const start = ((y + py) * width + x) * 4;
        out.set(data.subarray(start, start + rowBytes), py * rowBytes);
      }
      return { data: out, width: w, height: h };
    },
    putImageData(
      img: { data: Uint8ClampedArray; width: number; height: number },
      dx: number,
      dy: number,
      dirtyX?: number,
      dirtyY?: number,
      dirtyW?: number,
      dirtyH?: number
    ) {
      const sx = dirtyX ?? 0;
      const sy = dirtyY ?? 0;
      const sw = dirtyW ?? img.width;
      const sh = dirtyH ?? img.height;
      const rowBytes = sw * 4;
      for (let py = 0; py < sh; py++) {
        const srcStart = ((sy + py) * img.width + sx) * 4;
        const dstStart = ((dy + sy + py) * width + (dx + sx)) * 4;
        data.set(img.data.subarray(srcStart, srcStart + rowBytes), dstStart);
      }
    }
  } as unknown as CanvasRenderingContext2D;

  return { width, height, data, getImageDataCalls, ctx };
}

describe("replayMaskCommands and drawCommand bounds tracking", () => {
  it("passes tracked knownBounds into morph commands and avoids full-canvas scans", () => {
    const width = 1024;
    const height = 768;
    const canvas = createMockMaskCanvas(width, height);
    const boxRect: Rect = { x: 300, y: 200, w: 60, h: 50 };

    const commands: MaskCommand[] = [
      { kind: "box", rect: boxRect },
      { kind: "morph", op: "grow", radius: 4 }
    ];

    const replayedBounds = replayMaskCommands(canvas.ctx, width, height, commands);
    const fullScanBounds = computeMaskBoundsFromRgba(canvas.data, width, height);

    expect(replayedBounds).toEqual(fullScanBounds);
    expect(replayedBounds).toEqual({ x: 296, y: 196, w: 68, h: 58 });

    const expectedDirty = computeMorphDirtyRect(boxRect, width, height, "grow", 4)!;
    // Only the morph dirtyRect should have been read — zero full-canvas getImageData calls
    expect(canvas.getImageDataCalls).toEqual([expectedDirty]);
  });

  it("chains multiple morph commands using updated tight nextBounds without full-canvas scans", () => {
    const width = 800;
    const height = 600;
    const canvas = createMockMaskCanvas(width, height);
    const boxRect: Rect = { x: 100, y: 100, w: 40, h: 40 };

    const commands: MaskCommand[] = [
      { kind: "box", rect: boxRect },
      { kind: "morph", op: "grow", radius: 5 },
      { kind: "morph", op: "shrink", radius: 2 }
    ];

    const replayedBounds = replayMaskCommands(canvas.ctx, width, height, commands);
    const fullScanBounds = computeMaskBoundsFromRgba(canvas.data, width, height);

    expect(replayedBounds).toEqual(fullScanBounds);
    expect(canvas.getImageDataCalls).toHaveLength(2);
    for (const call of canvas.getImageDataCalls) {
      expect(call.w).toBeLessThan(width);
      expect(call.h).toBeLessThan(height);
    }
  });

  it("bounds the final scan after destructive subtract patch commands instead of scanning full canvas", () => {
    const width = 1000;
    const height = 800;
    const canvas = createMockMaskCanvas(width, height);
    const boxRect: Rect = { x: 200, y: 150, w: 80, h: 60 };
    const subRect: Rect = { x: 200, y: 150, w: 30, h: 60 };
    const subData = new Uint8Array(subRect.w * subRect.h).fill(1);

    const commands: MaskCommand[] = [
      { kind: "box", rect: boxRect },
      { kind: "patch", rect: subRect, data: subData, mode: "subtract" }
    ];

    const replayedBounds = replayMaskCommands(canvas.ctx, width, height, commands);
    const fullScanBounds = computeMaskBoundsFromRgba(canvas.data, width, height);

    expect(replayedBounds).toEqual(fullScanBounds);
    expect(replayedBounds).toEqual({ x: 230, y: 150, w: 50, h: 60 });
    // First getImageData is from applyMaskPatchToCanvas(subRect); second is bounded final scan(boxRect)
    expect(canvas.getImageDataCalls).toEqual([subRect, boxRect]);
  });

  it("uses checkpointBounds when replaying commands on top of a checkpoint mask", () => {
    const width = 640;
    const height = 480;
    const checkpoint = createMockMaskCanvas(width, height);
    const cpBox: Rect = { x: 120, y: 90, w: 32, h: 32 };
    const cpState = stepMaskCommand(
      checkpoint.ctx,
      { kind: "box", rect: cpBox },
      width,
      height,
      { bounds: null, known: true, needsRescan: false }
    );
    expect(cpState.bounds).toEqual(cpBox);

    const mask = createMockMaskCanvas(width, height);
    const replayedBounds = replayMaskCommands(
      mask.ctx,
      width,
      height,
      [{ kind: "morph", op: "grow", radius: 3 }],
      {
        checkpointMask: checkpoint as unknown as HTMLCanvasElement,
        checkpointBounds: cpState.bounds
      }
    );

    const fullScanBounds = computeMaskBoundsFromRgba(mask.data, width, height);
    expect(replayedBounds).toEqual(fullScanBounds);
    expect(mask.getImageDataCalls).toEqual([computeMorphDirtyRect(cpBox, width, height, "grow", 3)!]);
  });

  it("drawCommand passes knownBounds to morph and returns nextBounds", () => {
    const width = 400;
    const height = 300;
    const canvas = createMockMaskCanvas(width, height);
    const boxRect: Rect = { x: 50, y: 60, w: 20, h: 20 };
    drawCommand(canvas.ctx, { kind: "box", rect: boxRect }, width, height);

    const morphRes = drawCommand(canvas.ctx, { kind: "morph", op: "shrink", radius: 2 }, width, height, boxRect);
    expect(morphRes.nextBounds).toEqual(computeMaskBoundsFromRgba(canvas.data, width, height));
    expect(morphRes.nextBounds).toEqual({ x: 52, y: 62, w: 16, h: 16 });
    expect(canvas.getImageDataCalls).toEqual([computeMorphDirtyRect(boxRect, width, height, "shrink", 2)!]);
  });

  it("scanMaskBoundsFromCanvas skips readback when searchRect is null and clamps when searchRect is provided", () => {
    const width = 500;
    const height = 400;
    const canvas = createMockMaskCanvas(width, height);
    drawCommand(canvas.ctx, { kind: "box", rect: { x: 40, y: 50, w: 20, h: 10 } }, width, height);

    expect(scanMaskBoundsFromCanvas(canvas.ctx, width, height, null)).toBeNull();
    expect(canvas.getImageDataCalls).toHaveLength(0);

    const bounded = scanMaskBoundsFromCanvas(canvas.ctx, width, height, { x: 30, y: 40, w: 50, h: 40 });
    expect(bounded).toEqual({ x: 40, y: 50, w: 20, h: 10 });
    expect(canvas.getImageDataCalls).toEqual([{ x: 30, y: 40, w: 50, h: 40 }]);
  });

  it("replays box subtract commands and tightens bounds via bounded rescan without full-canvas readback", () => {
    const width = 1000;
    const height = 800;
    const canvas = createMockMaskCanvas(width, height);
    const addBox: Rect = { x: 200, y: 150, w: 80, h: 60 };
    const subBox: Rect = { x: 200, y: 150, w: 30, h: 60 };

    const commands: MaskCommand[] = [
      { kind: "box", rect: addBox, mode: "add" },
      { kind: "box", rect: subBox, mode: "subtract" }
    ];

    const replayedBounds = replayMaskCommands(canvas.ctx, width, height, commands);
    const fullScanBounds = computeMaskBoundsFromRgba(canvas.data, width, height);

    expect(replayedBounds).toEqual(fullScanBounds);
    expect(replayedBounds).toEqual({ x: 230, y: 150, w: 50, h: 60 });
    expect(canvas.getImageDataCalls).toEqual([addBox]);
  });

  it("replays lasso add and lasso subtract commands with bounded rescan tightening", () => {
    const width = 800;
    const height = 600;
    const canvas = createMockMaskCanvas(width, height);
    const addPoly = [
      { x: 100, y: 100 },
      { x: 180, y: 100 },
      { x: 180, y: 160 },
      { x: 100, y: 160 }
    ];
    const subPoly = [
      { x: 100, y: 100 },
      { x: 130, y: 100 },
      { x: 130, y: 160 },
      { x: 100, y: 160 }
    ];

    const commands: MaskCommand[] = [
      { kind: "lasso", points: addPoly, mode: "add" },
      { kind: "lasso", points: subPoly, mode: "subtract" }
    ];

    const replayedBounds = replayMaskCommands(canvas.ctx, width, height, commands);
    const fullScanBounds = computeMaskBoundsFromRgba(canvas.data, width, height);

    expect(replayedBounds).toEqual(fullScanBounds);
    expect(replayedBounds).toEqual({ x: 130, y: 100, w: 50, h: 60 });
    expect(canvas.getImageDataCalls).toHaveLength(1);
    expect(canvas.getImageDataCalls[0].w).toBeLessThan(width);
    expect(canvas.getImageDataCalls[0].h).toBeLessThan(height);
  });

  it("treats box and lasso subtract on an empty mask as a no-op with zero pixel readbacks", () => {
    const width = 640;
    const height = 480;
    const canvas = createMockMaskCanvas(width, height);

    const commands: MaskCommand[] = [
      { kind: "box", rect: { x: 20, y: 20, w: 60, h: 40 }, mode: "subtract" },
      {
        kind: "lasso",
        points: [
          { x: 100, y: 100 },
          { x: 150, y: 100 },
          { x: 125, y: 150 }
        ],
        mode: "subtract"
      }
    ];

    const replayedBounds = replayMaskCommands(canvas.ctx, width, height, commands);
    expect(replayedBounds).toBeNull();
    expect(canvas.getImageDataCalls).toHaveLength(0);
    expect(computeMaskBoundsFromRgba(canvas.data, width, height)).toBeNull();
  });

  it("returns null when box subtract completely clears an existing mask", () => {
    const width = 500;
    const height = 400;
    const canvas = createMockMaskCanvas(width, height);
    const addBox: Rect = { x: 50, y: 60, w: 40, h: 30 };

    const replayedBounds = replayMaskCommands(canvas.ctx, width, height, [
      { kind: "box", rect: addBox },
      { kind: "box", rect: { x: 40, y: 50, w: 60, h: 50 }, mode: "subtract" }
    ]);

    expect(replayedBounds).toBeNull();
    expect(computeMaskBoundsFromRgba(canvas.data, width, height)).toBeNull();
    expect(canvas.getImageDataCalls).toEqual([addBox]);
  });

  it("replays legacy box and lasso commands without mode as additive", () => {
    const width = 400;
    const height = 300;
    const canvas = createMockMaskCanvas(width, height);
    const legacyCommands: MaskCommand[] = [
      { kind: "box", rect: { x: 20, y: 30, w: 40, h: 20 } },
      {
        kind: "lasso",
        points: [
          { x: 100, y: 100 },
          { x: 140, y: 100 },
          { x: 140, y: 130 },
          { x: 100, y: 130 }
        ]
      }
    ];

    const replayedBounds = replayMaskCommands(canvas.ctx, width, height, legacyCommands);
    const fullScanBounds = computeMaskBoundsFromRgba(canvas.data, width, height);

    expect(replayedBounds).toEqual(fullScanBounds);
    expect(replayedBounds).toEqual({ x: 20, y: 30, w: 120, h: 100 });
  });

  it("caps per-segment and total soft-stroke dab iterations in drawStrokePath", () => {
    let gradientCalls = 0;
    const mockCtx = {
      fillStyle: "",
      createRadialGradient() {
        gradientCalls += 1;
        return { addColorStop() {} };
      },
      beginPath() {},
      arc() {},
      fill() {}
    } as unknown as CanvasRenderingContext2D;

    // Single extreme segment: 1 initial dab + MAX_STROKE_SEGMENT_STEPS interpolated dabs
    drawStrokePath(
      mockCtx,
      [
        { x: 0, y: 0 },
        { x: 200_000, y: 0 }
      ],
      2,
      false,
      50,
      100
    );
    expect(gradientCalls).toBe(1 + MAX_STROKE_SEGMENT_STEPS);

    // Multi-segment extreme stroke: capped at 1 initial dab + MAX_STROKE_TOTAL_STEPS
    gradientCalls = 0;
    const extremePoints = Array.from({ length: 10 }, (_, idx) => ({
      x: idx % 2 === 0 ? 0 : 200_000,
      y: 0
    }));
    drawStrokePath(mockCtx, extremePoints, 2, false, 50, 100);
    expect(gradientCalls).toBe(1 + MAX_STROKE_TOTAL_STEPS);
  });

  it("ignores non-finite coordinates and invalid brush parameters in drawStrokePath", () => {
    let gradientCalls = 0;
    const mockCtx = {
      fillStyle: "",
      createRadialGradient() {
        gradientCalls += 1;
        return { addColorStop() {} };
      },
      beginPath() {},
      arc() {},
      fill() {}
    } as unknown as CanvasRenderingContext2D;

    drawStrokePath(
      mockCtx,
      [
        { x: Number.NaN, y: 0 },
        { x: Number.POSITIVE_INFINITY, y: 0 }
      ],
      2,
      false,
      50,
      100
    );
    expect(gradientCalls).toBe(0);

    drawStrokePath(mockCtx, [{ x: 0, y: 0 }], Number.NaN, false, 50, 100);
    expect(gradientCalls).toBe(0);
  });

  it("caps replayed commands at MAX_MASK_COMMANDS in replayMaskCommands", () => {
    const width = 32;
    const height = 32;
    const canvas = createMockMaskCanvas(width, height);
    const commands: MaskCommand[] = Array.from({ length: MAX_MASK_COMMANDS + 25 }, (_, idx) =>
      idx < MAX_MASK_COMMANDS ? { kind: "clear" } : { kind: "selectAll" }
    );

    const bounds = replayMaskCommands(canvas.ctx, width, height, commands);
    // The trailing selectAll commands beyond MAX_MASK_COMMANDS must not be executed
    expect(bounds).toBeNull();
  });
});
