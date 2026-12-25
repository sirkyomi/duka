import { describe, expect, it } from "vitest";
import {
  applyOperations,
  createEmptyDocument,
  exportNodeToCode,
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

    const wrapped = new Set<string>();
    solvePageLayout(document, document.pages[0].id, wrapped);
    expect([...wrapped]).toEqual(["grid"]);
    const html = exportNodeToCode(document, "grid", "html");
    expect(html).toContain("flex-wrap content-start");

    // Different intrinsic sizes still receive equal shares on each line.
    const mixed = structuredClone(document);
    mixed.nodes.grid.width = 221;
    mixed.nodes.c1.width = 80;
    for (const id of ["c1", "c2", "c3"])
      mixed.nodes[id].sizing = { width: "fill", height: "fixed" };
    const jsx = exportNodeToCode(mixed, "grid", "jsx");
    expect(jsx.split("flex-[1_1_105.5px]")).toHaveLength(3);
    expect(jsx).toContain("flex-[1_1_221px]");
    expect(jsx).not.toContain("@container");
    mixed.nodes.grid.width = 300;
    for (const format of ["html", "jsx"] as const) {
      const adaptive = exportNodeToCode(mixed, "grid", format, undefined, "adaptive");
      expect(adaptive).toContain("(min-width:190px)");
      expect(adaptive).toContain("(min-width:300px)");
      expect(adaptive).toContain("basis-[calc((100%_-_20px)/3)]");
      expect(adaptive).not.toContain("(min-width:210px)");
    }
    expect(exportNodeToCode(mixed, "grid", "html")).not.toContain("content-start");
  });

  it("emits container queries for rows mixing fixed and fill items and nested wraps", () => {
    const base = createEmptyDocument();
    const rootId = base.pages[0].rootId;
    const { document } = applyOperations(base, [
      {
        op: "insert",
        parentId: rootId,
        node: {
          id: "outer",
          type: "frame",
          name: "Outer",
          x: 0,
          y: 0,
          width: 300,
          height: 120,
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
            mode: "vertical",
            gap: 10,
            padding: [10, 12, 10, 12],
            alignItems: "stretch",
            justifyContent: "start",
            wrap: false,
          },
          children: [],
        },
      },
      {
        op: "insert",
        parentId: "outer",
        node: {
          id: "mixedRow",
          type: "frame",
          name: "MixedRow",
          x: 0,
          y: 0,
          width: 276,
          height: 25,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          sizing: { width: "fill", height: "fixed" },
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
      {
        op: "insert",
        parentId: "mixedRow",
        node: makeRect("fill_a", 80, 25, { width: "fill", height: "fixed" }),
      },
      {
        op: "insert",
        parentId: "mixedRow",
        node: makeRect("fixed_mid", 60, 25, { width: "fixed", height: "fixed" }),
      },
      {
        op: "insert",
        parentId: "mixedRow",
        node: makeRect("fill_b", 100, 25, { width: "fill", height: "fixed" }),
      },
      {
        op: "insert",
        parentId: rootId,
        node: {
          id: "outerWrap",
          type: "frame",
          name: "OuterWrap",
          x: 0,
          y: 200,
          width: 300,
          height: 60,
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
      {
        op: "insert",
        parentId: "outerWrap",
        node: {
          id: "innerWrap",
          type: "frame",
          name: "InnerWrap",
          x: 0,
          y: 0,
          width: 120,
          height: 25,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          sizing: { width: "fill", height: "fixed" },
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
      {
        op: "insert",
        parentId: "innerWrap",
        node: makeRect("in_a", 60, 25, { width: "fill", height: "fixed" }),
      },
      {
        op: "insert",
        parentId: "innerWrap",
        node: makeRect("in_b", 100, 25, { width: "fill", height: "fixed" }),
      },
      {
        op: "insert",
        parentId: "outerWrap",
        node: makeRect("sibling", 120, 25, { width: "fill", height: "fixed" }),
      },
    ]);

    for (const format of ["html", "jsx"] as const) {
      const code = exportNodeToCode(document, "outer", format, undefined, "adaptive");
      expect(code).toContain("min-h-[120px]");
      expect(code).toContain("min-h-[25px]");
      expect(code).toContain("content-start");
      // 80 + 10 + 60 = 150 -> single fill_a gets calc(100% - 70px)
      expect(code).toContain("(min-width:150px)");
      expect(code).toContain("basis-[calc(100%_-_70px)]");
      // 80 + 10 + 60 + 10 + 100 = 260 -> fill_a and fill_b share remaining width
      expect(code).toContain("(min-width:260px)");
      expect(code).toContain("basis-[calc((100%_-_80px)/2)]");
      // Fixed item keeps shrink-0 w-[60px] with no container query override
      expect(code).toMatch(/shrink-0 w-\[60px\]/);

      // Nested wrapping frame inside a wrapping parent still gets breakpoint 170px
      // even though its width at design size is only 145px.
      const nested = exportNodeToCode(document, "outerWrap", format, undefined, "adaptive");
      expect(nested).toContain("(min-width:170px)");
      expect(nested).toContain("basis-[calc((100%_-_10px)/2)]");
      expect(nested.match(/\[container-type:inline-size\]/g)).toHaveLength(1);
    }

    // Fixed export keeps original rigid dimensions without container queries.
    const fixed = exportNodeToCode(document, "outer", "html", undefined, "fixed");
    expect(fixed).not.toContain("@container");
    expect(fixed).toContain("h-[120px]");
  });
});
