import { describe, expect, it } from "vitest";
import {
  applyOperations,
  createStarterDocument,
  exportNodeToCode,
  exportNodeToSvg,
} from "../index.js";

describe("SVG & Code export engines", () => {
  it("exports a valid lossless SVG with <defs> clipPaths, gradients, filters, and escaped text", () => {
    const starter = createStarterDocument();
    const { document } = applyOperations(starter, [
      {
        op: "update",
        nodeId: "frame_cta",
        patch: {
          fills: [
            {
              type: "linear-gradient",
              angle: 90,
              opacity: 1,
              stops: [
                { offset: 0, color: "$colors.primary" },
                { offset: 1, color: "#8B5CF6" },
              ],
            },
          ],
          effects: [
            {
              type: "drop-shadow",
              color: "rgba(0,0,0,0.4)",
              offsetX: 0,
              offsetY: 6,
              blur: 16,
              spread: 0,
              visible: true,
            },
          ],
        },
      },
      {
        op: "update",
        nodeId: "text_headline",
        patch: { content: "Design <Fast> & Clean" },
      },
    ]);

    const svg = exportNodeToSvg(document, "frame_hero", {
      includeXmlDeclaration: true,
    });
    expect(svg).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(svg).toContain('viewBox="0 0 1280 720"');
    expect(svg).toContain("<defs>");
    expect(svg).toContain("<clipPath");
    expect(svg).toContain("<linearGradient");
    expect(svg).toContain("<feDropShadow");
    expect(svg).toContain("Design &lt;Fast&gt; &amp; Clean");
    expect(svg).toContain("#6366F1");
  });

  it("exports Auto-Layout frames to clean HTML+Tailwind and React JSX", () => {
    const doc = createStarterDocument();

    const html = exportNodeToCode(doc, "frame_hero", "html");
    expect(html).toContain('class="');
    expect(html).toContain("flex flex-col");
    expect(html).toContain("gap-[24px]");
    expect(html).toContain("p-[80px]");
    expect(html).toContain("bg-[#151922]");
    expect(html).toContain("<h1 ");
    expect(html).toContain("Get Started");

    const jsx = exportNodeToCode(doc, "frame_hero", "jsx");
    expect(jsx).toContain("export function DesktopHero()");
    expect(jsx).toContain('className="');
    expect(jsx).toContain("flex flex-row");
  });
});
