import { describe, expect, it } from "vitest";
import {
  applyOperations,
  createEmptyDocument,
  createStarterDocument,
  type DukaOperation,
} from "../index.js";

describe("duka-schema applyOperations", () => {
  it("inserts, updates, moves, duplicates, and deletes nodes atomically", () => {
    const initial = createEmptyDocument("Ops Test");
    const rootId = initial.pages[0].rootId;

    const insertOps: DukaOperation[] = [
      {
        op: "insert",
        parentId: rootId,
        node: {
          id: "frame_card",
          type: "frame",
          name: "Card",
          x: 40,
          y: 40,
          width: 320,
          height: 200,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          clipContent: true,
          cornerRadius: 12,
          fills: [{ type: "solid", color: "#1E293B", opacity: 1 }],
          strokes: [],
          effects: [],
          layout: {
            mode: "vertical",
            gap: 12,
            padding: [16, 16, 16, 16],
            alignItems: "start",
            justifyContent: "start",
            wrap: false,
          },
          children: [],
        },
      },
      {
        op: "insert",
        parentId: "frame_card",
        node: {
          id: "rect_badge",
          type: "rect",
          name: "Badge",
          x: 0,
          y: 0,
          width: 80,
          height: 24,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          cornerRadius: 6,
          fills: [{ type: "solid", color: "$colors.primary", opacity: 1 }],
          strokes: [],
          effects: [],
        },
      },
      {
        op: "update",
        nodeId: "rect_badge",
        patch: { name: "Status Badge", width: 96 },
      },
      {
        op: "duplicate",
        nodeId: "rect_badge",
        newId: "rect_badge_2",
        offsetX: 16,
        offsetY: 16,
      },
    ];

    const res1 = applyOperations(initial, insertOps);
    expect(res1.appliedCount).toBe(4);
    expect(res1.createdIds).toEqual([
      "frame_card",
      "rect_badge",
      "rect_badge_2",
    ]);
    expect(res1.document.nodes["rect_badge"]?.name).toBe("Status Badge");
    expect(res1.document.nodes["rect_badge"]?.width).toBe(96);
    expect(res1.document.nodes["rect_badge_2"]?.x).toBe(16);

    // Move duplicated badge to root and delete original card subtree
    const res2 = applyOperations(res1.document, [
      { op: "move", nodeId: "rect_badge_2", newParentId: rootId, index: 0 },
      { op: "delete", nodeId: "frame_card" },
    ]);

    expect(res2.deletedIds).toContain("frame_card");
    expect(res2.deletedIds).toContain("rect_badge");
    expect(res2.document.nodes["frame_card"]).toBeUndefined();
    expect(res2.document.nodes["rect_badge"]).toBeUndefined();
    expect(res2.document.nodes["rect_badge_2"]).toBeDefined();
  });

  it("updates auto-layout and merges design tokens", () => {
    const doc = createStarterDocument();
    const res = applyOperations(doc, [
      {
        op: "set_auto_layout",
        nodeId: "frame_hero",
        layout: {
          mode: "horizontal",
          gap: 32,
          padding: [40, 40, 40, 40],
          alignItems: "center",
          justifyContent: "space-between",
          wrap: false,
        },
      },
      {
        op: "set_tokens",
        merge: true,
        tokens: {
          colors: { accent: "#10B981" },
        },
      },
    ]);

    const hero = res.document.nodes["frame_hero"];
    expect(hero?.type === "frame" && hero.layout.mode).toBe("horizontal");
    expect(res.document.tokens.colors["accent"]).toBe("#10B981");
    expect(res.document.tokens.colors["primary"]).toBe("#6366F1");
  });

  it("prevents deleting or moving a page root and rejects cyclic moves", () => {
    const doc = createStarterDocument();
    const rootId = doc.pages[0].rootId;

    expect(() =>
      applyOperations(doc, [{ op: "delete", nodeId: rootId }]),
    ).toThrow(/page root/i);

    expect(() =>
      applyOperations(doc, [
        { op: "move", nodeId: rootId, newParentId: "frame_hero" },
      ]),
    ).toThrow(/page root/i);

    expect(() =>
      applyOperations(doc, [
        { op: "move", nodeId: "frame_hero", newParentId: "frame_cta" },
      ]),
    ).toThrow(/descendant/i);
  });

  it("handles cyclic node references safely when deleting a corrupted subtree", () => {
    const doc = createStarterDocument();
    const corrupted = structuredClone(doc);
    const cta = corrupted.nodes["frame_cta"];
    if (cta?.type === "frame") {
      cta.children.push("frame_hero");
    }

    const res = applyOperations(corrupted, [
      { op: "delete", nodeId: "frame_hero" },
    ]);
    expect(res.deletedIds).toContain("frame_hero");
    expect(res.deletedIds).toContain("frame_cta");
    expect(res.document.nodes["frame_hero"]).toBeUndefined();
  });
});
