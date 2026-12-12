import { describe, expect, it } from "vitest";
import {
  clearStrokeAnchor,
  clearStrokeAnchors,
  createStrokeAnchorState,
  getCutoutAnchorTool,
  getStrokeAnchor,
  resolveShiftClickSegment,
  setStrokeAnchor
} from "./strokeAnchor";

describe("strokeAnchor", () => {
  it("falls back to a single-point dab when no prior anchor exists or Shift is not held", () => {
    const empty = createStrokeAnchorState();
    expect(getStrokeAnchor(empty, "brush")).toBeNull();
    expect(resolveShiftClickSegment(empty, "brush", { x: 40, y: 50 }, true)).toEqual([{ x: 40, y: 50 }]);
    expect(resolveShiftClickSegment(empty, "brush", { x: 40, y: 50 }, false)).toEqual([{ x: 40, y: 50 }]);

    const withAnchor = setStrokeAnchor(empty, "brush", { x: 10, y: 20 });
    expect(resolveShiftClickSegment(withAnchor, "brush", { x: 40, y: 50 }, false)).toEqual([{ x: 40, y: 50 }]);
  });

  it("connects Shift-click from the last committed anchor and supports chained Shift-clicks", () => {
    let state = createStrokeAnchorState();

    // First click commits at (10, 20)
    const first = resolveShiftClickSegment(state, "brush", { x: 10, y: 20 }, false);
    expect(first).toEqual([{ x: 10, y: 20 }]);
    state = setStrokeAnchor(state, "brush", first[first.length - 1]);

    // Shift-click at (110, 20) connects (10, 20) -> (110, 20)
    const second = resolveShiftClickSegment(state, "brush", { x: 110, y: 20 }, true);
    expect(second).toEqual([
      { x: 10, y: 20 },
      { x: 110, y: 20 }
    ]);
    state = setStrokeAnchor(state, "brush", second[second.length - 1]);

    // Chained Shift-click at (110, 90) connects (110, 20) -> (110, 90)
    const third = resolveShiftClickSegment(state, "brush", { x: 110, y: 90 }, true);
    expect(third).toEqual([
      { x: 110, y: 20 },
      { x: 110, y: 90 }
    ]);
    // Dragging after a Shift-click stores the final dragged point as the next anchor
    state = setStrokeAnchor(state, "brush", { x: 150, y: 120 });

    const fourth = resolveShiftClickSegment(state, "brush", { x: 200, y: 120 }, true);
    expect(fourth).toEqual([
      { x: 150, y: 120 },
      { x: 200, y: 120 }
    ]);
  });

  it("isolates anchors per tool key including cutout keep/remove and clone/heal", () => {
    let state = createStrokeAnchorState();
    state = setStrokeAnchor(state, "brush", { x: 10, y: 10 });
    state = setStrokeAnchor(state, "clone", { x: 30, y: 40 });
    state = setStrokeAnchor(state, getCutoutAnchorTool("keep"), { x: 50, y: 60 });

    expect(resolveShiftClickSegment(state, "eraser", { x: 80, y: 90 }, true)).toEqual([{ x: 80, y: 90 }]);
    expect(resolveShiftClickSegment(state, "heal", { x: 80, y: 90 }, true)).toEqual([{ x: 80, y: 90 }]);
    expect(resolveShiftClickSegment(state, getCutoutAnchorTool("remove"), { x: 80, y: 90 }, true)).toEqual([
      { x: 80, y: 90 }
    ]);

    expect(resolveShiftClickSegment(state, "brush", { x: 80, y: 90 }, true)).toEqual([
      { x: 10, y: 10 },
      { x: 80, y: 90 }
    ]);
    expect(resolveShiftClickSegment(state, "clone", { x: 80, y: 90 }, true)).toEqual([
      { x: 30, y: 40 },
      { x: 80, y: 90 }
    ]);
    expect(resolveShiftClickSegment(state, getCutoutAnchorTool("keep"), { x: 80, y: 90 }, true)).toEqual([
      { x: 50, y: 60 },
      { x: 80, y: 90 }
    ]);
  });

  it("returns cloned points so mutating segment points cannot corrupt stored anchors", () => {
    const input = { x: 15, y: 25 };
    const state = setStrokeAnchor(createStrokeAnchorState(), "heal", input);
    input.x = 999;

    const segment = resolveShiftClickSegment(state, "heal", { x: 50, y: 60 }, true);
    segment[0].x = 777;

    expect(getStrokeAnchor(state, "heal")).toEqual({ x: 15, y: 25 });
  });

  it("clears individual, subset, and all anchors across reset transitions", () => {
    let state = createStrokeAnchorState();
    state = setStrokeAnchor(state, "brush", { x: 1, y: 2 });
    state = setStrokeAnchor(state, "eraser", { x: 3, y: 4 });
    state = setStrokeAnchor(state, "clone", { x: 5, y: 6 });
    state = setStrokeAnchor(state, "heal", { x: 7, y: 8 });
    state = setStrokeAnchor(state, "cutout-keep", { x: 9, y: 10 });

    // Single tool clear
    const withoutBrush = clearStrokeAnchor(state, "brush");
    expect(getStrokeAnchor(withoutBrush, "brush")).toBeNull();
    expect(getStrokeAnchor(withoutBrush, "eraser")).toEqual({ x: 3, y: 4 });

    // Subset clear (e.g., retouch source re-pick)
    const withoutRetouch = clearStrokeAnchors(withoutBrush, ["clone", "heal"]);
    expect(getStrokeAnchor(withoutRetouch, "clone")).toBeNull();
    expect(getStrokeAnchor(withoutRetouch, "heal")).toBeNull();
    expect(getStrokeAnchor(withoutRetouch, "cutout-keep")).toEqual({ x: 9, y: 10 });

    // Full clear (tool switch, workspace switch, image load, undo/redo, clear)
    const cleared = clearStrokeAnchors(withoutRetouch);
    expect(cleared).toEqual({});
    expect(resolveShiftClickSegment(cleared, "cutout-keep", { x: 20, y: 30 }, true)).toEqual([{ x: 20, y: 30 }]);
  });
});
