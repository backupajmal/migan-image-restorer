import type { Point } from "../types/document";

export type StrokeAnchorTool =
  | "brush"
  | "eraser"
  | "clone"
  | "heal"
  | "cutout-keep"
  | "cutout-remove";

export type StrokeAnchorMap = Partial<Record<StrokeAnchorTool, Point>>;

export function createStrokeAnchorState(): StrokeAnchorMap {
  return {};
}

export function getCutoutAnchorTool(mode: "keep" | "remove"): "cutout-keep" | "cutout-remove" {
  return mode === "keep" ? "cutout-keep" : "cutout-remove";
}

export function getStrokeAnchor(state: StrokeAnchorMap, tool: StrokeAnchorTool): Point | null {
  const anchor = state[tool];
  return anchor ? { x: anchor.x, y: anchor.y } : null;
}

export function setStrokeAnchor(state: StrokeAnchorMap, tool: StrokeAnchorTool, point: Point): StrokeAnchorMap {
  return {
    ...state,
    [tool]: { x: point.x, y: point.y }
  };
}

export function clearStrokeAnchor(state: StrokeAnchorMap, tool: StrokeAnchorTool): StrokeAnchorMap {
  if (!(tool in state)) return state;
  const next = { ...state };
  delete next[tool];
  return next;
}

export function clearStrokeAnchors(
  state: StrokeAnchorMap,
  tools?: readonly StrokeAnchorTool[]
): StrokeAnchorMap {
  if (!tools) return createStrokeAnchorState();
  let changed = false;
  const next = { ...state };
  for (const tool of tools) {
    if (tool in next) {
      delete next[tool];
      changed = true;
    }
  }
  return changed ? next : state;
}

/**
 * Resolves the initial points of a stroke on pointer-down.
 * When `shiftKey` is held and a prior committed anchor exists for `tool`,
 * returns `[anchor, point]` so the caller can render a straight segment.
 * Otherwise falls back to a single-point dab `[point]`.
 */
export function resolveShiftClickSegment(
  state: StrokeAnchorMap,
  tool: StrokeAnchorTool,
  point: Point,
  shiftKey: boolean
): Point[] {
  const target: Point = { x: point.x, y: point.y };
  if (!shiftKey) return [target];
  const anchor = state[tool];
  if (!anchor) return [target];
  return [{ x: anchor.x, y: anchor.y }, target];
}
