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

  it("exports embedded image layers with objectFit, cornerRadius, fills, strokes, and escaped attributes", () => {
    const sampleDataUrl =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const starter = createStarterDocument();
    const { document } = applyOperations(starter, [
      {
        op: "insert",
        parentId: "frame_hero",
        node: {
          id: "img_cover",
          type: "image",
          name: 'Hero "Cover" & Art',
          src: sampleDataUrl,
          objectFit: "cover",
          cornerRadius: 12,
          width: 320,
          height: 180,
          fills: [{ type: "solid", color: "$colors.surface", opacity: 1 }],
          strokes: [
            {
              color: "$colors.primary",
              width: 2,
              opacity: 1,
              align: "inside",
              cap: "butt",
              join: "miter",
            },
          ],
          effects: [],
          x: 0,
          y: 0,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
        },
      },
      {
        op: "insert",
        parentId: "frame_hero",
        node: {
          id: "img_contain",
          type: "image",
          name: "Logo Mark",
          src: sampleDataUrl,
          objectFit: "contain",
          cornerRadius: [8, 4, 8, 4],
          width: 120,
          height: 80,
          fills: [],
          strokes: [],
          effects: [],
          x: 0,
          y: 0,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
        },
      },
      {
        op: "insert",
        parentId: "frame_hero",
        node: {
          id: "img_fill",
          type: "image",
          name: "Stretch Banner",
          src: sampleDataUrl,
          objectFit: "fill",
          cornerRadius: 0,
          width: 200,
          height: 60,
          fills: [],
          strokes: [],
          effects: [],
          x: 0,
          y: 0,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
        },
      },
    ]);

    const svg = exportNodeToSvg(document, "frame_hero");
    expect(svg).toContain(`href="${sampleDataUrl}"`);
    expect(svg).toContain('preserveAspectRatio="xMidYMid slice"');
    expect(svg).toContain('preserveAspectRatio="xMidYMid meet"');
    expect(svg).toContain('preserveAspectRatio="none"');
    expect(svg).toContain('<clipPath id="duka_clip_');
    expect(svg).toContain('stroke="#6366F1"');
    expect(svg).toContain('<path d="M 88 508 L 196 508');

    const html = exportNodeToCode(document, "frame_hero", "html");
    expect(html).toContain(`<img src="${sampleDataUrl}"`);
    expect(html).toContain('alt="Hero &quot;Cover&quot; &amp; Art"');
    expect(html).toContain("object-cover");
    expect(html).toContain("object-contain");
    expect(html).toContain("object-fill");
    expect(html).toContain("rounded-[12px]");

    const jsx = exportNodeToCode(document, "frame_hero", "jsx");
    expect(jsx).toContain(`src="${sampleDataUrl}"`);
    expect(jsx).toContain("object-fill");
    expect(jsx).toContain(" />");
  });
});
