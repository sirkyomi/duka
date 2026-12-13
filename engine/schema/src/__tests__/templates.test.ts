import { describe, expect, it } from "vitest";
import {
  DUKA_TEMPLATES,
  createTemplateDocument,
  exportNodeToCode,
  exportNodeToSvg,
  solvePageLayout,
} from "../index.js";

describe("Curated .duka starter templates", () => {
  it("builds valid documents with deterministic layout and clean SVG/Code export", () => {
    expect(DUKA_TEMPLATES.length).toBeGreaterThanOrEqual(2);

    for (const meta of DUKA_TEMPLATES) {
      const doc = createTemplateDocument(meta.id);
      const page = doc.pages[0];
      const layout = solvePageLayout(doc, page.id);
      expect(layout.size).toBeGreaterThan(5);

      const root = doc.nodes[page.rootId];
      expect(root.type).toBe("frame");
      const primaryFrameId = root.type === "frame" ? root.children[0] : page.rootId;

      const svg = exportNodeToSvg(doc, primaryFrameId, { pageId: page.id });
      expect(svg).toContain("<svg");

      const jsx = exportNodeToCode(doc, primaryFrameId, "jsx", page.id);
      expect(jsx).toContain("export function");
    }
  });
});
