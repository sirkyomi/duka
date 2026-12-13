import { describe, expect, it } from "vitest";
import {
  applyOperations,
  createEmptyDocument,
  solvePageLayout,
} from "../index.js";

function makeRect(
  id: string,
  width: number,
  height: number,
  sizing?: { width: "fixed" | "hug" | "fill"; height: "fixed" | "hug" | "fill" },
) {
  return {
    id,
    type: "rect" as const,
    name: id,
    x: 0,
    y: 0,
    width,
    height,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    sizing,
    cornerRadius: 0,
    fills: [],
    strokes: [],
    effects: [],
  };
}

describe("deterministic Auto-Layout solver", () => {
  it("computes horizontal fill distribution, padding, gap, and stretch", () => {
    const base = createEmptyDocument();
    const rootId = base.pages[0].rootId;
    const { document } = applyOperations(base, [
      {
        op: "insert",
        parentId: rootId,
        node: {
          id: "row",
          type: "frame",
          name: "Row",
          x: 50,
          y: 20,
          width: 400,
          height: 100,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          clipContent: true,
          cornerRadius: 0,
          fills: [],
          strokes: [],
          effects: [],
          layout: {
            mode: "horizontal",
            gap: 20,
            padding: [10, 10, 10, 10],
            alignItems: "stretch",
            justifyContent: "start",
            wrap: false,
          },
          children: [],
        },
      },
      { op: "insert", parentId: "row", node: makeRect("fixed_a", 100, 40) },
      {
        op: "insert",
        parentId: "row",
        node: makeRect("fill_b", 50, 40, { width: "fill", height: "fixed" }),
      },
      {
        op: "insert",
        parentId: "row",
        node: makeRect("fill_c", 50, 40, { width: "fill", height: "fixed" }),
      },
    ]);

    const boxes = solvePageLayout(document, document.pages[0].id);
    // Inner width = 400 - 20 = 380; gaps = 40; fixed = 100 -> remaining 240 / 2 = 120 each
    expect(boxes.get("fixed_a")).toMatchObject({
      x: 60,
      y: 30,
      width: 100,
      height: 80,
    });
    expect(boxes.get("fill_b")).toMatchObject({
      x: 180,
      y: 30,
      width: 120,
      height: 80,
    });
    expect(boxes.get("fill_c")).toMatchObject({
      x: 320,
      y: 30,
      width: 120,
      height: 80,
    });
  });

  it("supports hug sizing on frames around visible children", () => {
    const base = createEmptyDocument();
    const rootId = base.pages[0].rootId;
    const { document } = applyOperations(base, [
      {
        op: "insert",
        parentId: rootId,
        node: {
          id: "pill",
          type: "frame",
          name: "Pill",
          x: 0,
          y: 0,
          width: 10,
          height: 10,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          sizing: { width: "hug", height: "hug" },
          clipContent: false,
          cornerRadius: 8,
          fills: [],
          strokes: [],
          effects: [],
          layout: {
            mode: "horizontal",
            gap: 8,
            padding: [12, 16, 12, 16],
            alignItems: "center",
            justifyContent: "start",
            wrap: false,
          },
          children: [],
        },
      },
      { op: "insert", parentId: "pill", node: makeRect("icon", 20, 20) },
      { op: "insert", parentId: "pill", node: makeRect("label", 80, 16) },
    ]);

    const boxes = solvePageLayout(document, document.pages[0].id);
    // Width = 16 + 20 + 8 + 80 + 16 = 140; Height = 12 + 20 + 12 = 44
    expect(boxes.get("pill")).toMatchObject({ width: 140, height: 44 });
    // Label centered vertically inside 20px inner height -> y = 12 + (20-16)/2 = 14
    expect(boxes.get("label")).toMatchObject({ x: 44, y: 14 });
  });

  it("wraps children onto multiple lines when wrap is enabled", () => {
    const base = createEmptyDocument();
    const rootId = base.pages[0].rootId;
    const { document } = applyOperations(base, [
      {
        op: "insert",
        parentId: rootId,
        node: {
          id: "grid",
          type: "frame",
          name: "WrapGrid",
          x: 0,
          y: 0,
          width: 220,
          height: 300,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          clipContent: false,
          cornerRadius: 0,
          fills: [],
          strokes: [],
          effects: [],
          layout: {
            mode: "horizontal",
            gap: 10,
            padding: [0, 0, 0, 0],
            alignItems: "start",
            justifyContent: "start",
            wrap: true,
          },
          children: [],
        },
      },
      { op: "insert", parentId: "grid", node: makeRect("c1", 100, 50) },
      { op: "insert", parentId: "grid", node: makeRect("c2", 100, 50) },
      { op: "insert", parentId: "grid", node: makeRect("c3", 100, 50) },
    ]);

    const boxes = solvePageLayout(document, document.pages[0].id);
    expect(boxes.get("c1")).toMatchObject({ x: 0, y: 0 });
    expect(boxes.get("c2")).toMatchObject({ x: 110, y: 0 });
    // c3 overflows 220px -> wraps to y = 50 + 10 = 60
    expect(boxes.get("c3")).toMatchObject({ x: 0, y: 60 });
  });
});
