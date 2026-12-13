import { describe, expect, it } from "vitest";
import {
  DESIGN_SKILLS_CATALOG,
  auditDesignDocument,
  computeContrastRatio,
  createEmptyDocument,
  getDesignSkills,
  type DukaDocument,
} from "../index.js";

function buildCleanCraftDocument(): DukaDocument {
  const doc = createEmptyDocument("Clean Craft");
  doc.tokens = {
    colors: {
      bg: "#0C0E12",
      surface: "#151922",
      border: "#262C3A",
      textPrimary: "#F4F6FA",
      textMuted: "#B4BCD0",
      accent: "#BE123C",
    },
    typography: {},
    radii: { sm: 6, md: 12, lg: 16 },
    spacing: { sm: 8, md: 16, lg: 32 },
    shadows: {},
  };

  doc.nodes["frame_hero"] = {
    id: "frame_hero",
    type: "frame",
    name: "Editorial Hero",
    x: 0,
    y: 0,
    width: 960,
    height: 480,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    fills: [{ type: "solid", color: "$colors.surface", opacity: 1 }],
    strokes: [{ color: "$colors.border", width: 1, opacity: 1, align: "inside", cap: "butt", join: "miter" }],
    effects: [],
    clipContent: true,
    cornerRadius: 16,
    layout: {
      mode: "vertical",
      gap: 20,
      padding: [48, 48, 48, 48],
      alignItems: "start",
      justifyContent: "start",
      wrap: false,
    },
    children: ["text_kicker", "text_headline", "text_body", "cta_btn"],
  };

  doc.nodes["text_kicker"] = {
    id: "text_kicker",
    type: "text",
    name: "Kicker",
    x: 0,
    y: 0,
    width: 240,
    height: 20,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    fills: [{ type: "solid", color: "$colors.textMuted", opacity: 1 }],
    strokes: [],
    effects: [],
    content: "RELEASE 2.4 · VECTOR UI",
    fontFamily: "JetBrains Mono",
    fontSize: 12,
    fontWeight: 500,
    lineHeight: 1.3,
    letterSpacing: 0.8,
    textAlign: "left",
    textSizing: "auto",
  };

  doc.nodes["text_headline"] = {
    id: "text_headline",
    type: "text",
    name: "Headline",
    x: 0,
    y: 0,
    width: 680,
    height: 64,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    fills: [{ type: "solid", color: "$colors.textPrimary", opacity: 1 }],
    strokes: [],
    effects: [],
    content: "Precision vector design built for local AI agents",
    fontFamily: "Instrument Serif",
    fontSize: 48,
    fontWeight: 600,
    lineHeight: 1.1,
    letterSpacing: -0.8,
    textAlign: "left",
    textSizing: "auto",
  };

  doc.nodes["text_body"] = {
    id: "text_body",
    type: "text",
    name: "Body Copy",
    x: 0,
    y: 0,
    width: 560,
    height: 48,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    fills: [{ type: "solid", color: "$colors.textMuted", opacity: 1 }],
    strokes: [],
    effects: [],
    content: "Inspect layouts, export clean React and SVG, and verify WCAG contrast in real time.",
    fontFamily: "Plus Jakarta Sans",
    fontSize: 16,
    fontWeight: 400,
    lineHeight: 1.55,
    letterSpacing: 0,
    textAlign: "left",
    textSizing: "auto",
  };

  doc.nodes["cta_btn"] = {
    id: "cta_btn",
    type: "frame",
    name: "Primary CTA",
    x: 0,
    y: 0,
    width: 180,
    height: 44,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    fills: [{ type: "solid", color: "$colors.accent", opacity: 1 }],
    strokes: [],
    effects: [],
    clipContent: true,
    cornerRadius: 8,
    layout: {
      mode: "horizontal",
      gap: 8,
      padding: [10, 20, 10, 20],
      alignItems: "center",
      justifyContent: "center",
      wrap: false,
    },
    children: ["cta_label"],
  };

  doc.nodes["cta_label"] = {
    id: "cta_label",
    type: "text",
    name: "CTA Label",
    x: 0,
    y: 0,
    width: 120,
    height: 20,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    fills: [{ type: "solid", color: "$colors.textPrimary", opacity: 1 }],
    strokes: [],
    effects: [],
    content: "Download Windows App",
    fontFamily: "Plus Jakarta Sans",
    fontSize: 14,
    fontWeight: 600,
    lineHeight: 1.2,
    letterSpacing: 0,
    textAlign: "center",
    textSizing: "auto",
  };

  const root = doc.nodes["root_main"];
  if (root && root.type === "frame") {
    root.children = ["frame_hero"];
  }
  return doc;
}

describe("getDesignSkills", () => {
  it("returns all 9 curated Anti-Slop & jakub.kr skills by default", () => {
    const res = getDesignSkills();
    expect(res.totalSkills).toBe(DESIGN_SKILLS_CATALOG.length);
    expect(res.totalSkills).toBe(9);
    const ids = res.skills.map((s) => s.id);
    expect(ids).toContain("duka-anti-slop");
    expect(ids).toContain("better-interface");
    expect(ids).toContain("better-ui");
    expect(ids).toContain("better-typography");
    expect(ids).toContain("better-colors");
    expect(ids).toContain("better-layout");
    expect(ids).toContain("better-accessibility");
    expect(ids).toContain("better-writing");
    expect(ids).toContain("interface-review");
    expect(res.skills[0].checklist?.length).toBeGreaterThan(0);
  });

  it("filters by skillIds, category, and includeChecklist=false", () => {
    const byId = getDesignSkills({
      skillIds: ["duka-anti-slop", "better-typography"],
      includeChecklist: false,
    });
    expect(byId.totalSkills).toBe(2);
    expect(byId.skills[0].checklist).toBeUndefined();

    const byCat = getDesignSkills({ category: "accessibility" });
    expect(byCat.totalSkills).toBe(1);
    expect(byCat.skills[0].id).toBe("better-accessibility");
  });
});

describe("computeContrastRatio", () => {
  it("computes accurate WCAG 2.1 contrast ratios", () => {
    expect(computeContrastRatio("#FFFFFF", "#000000")).toBeCloseTo(21, 1);
    expect(computeContrastRatio("#111111", "#111111")).toBeCloseTo(1, 2);
    const low = computeContrastRatio("#4B5563", "#1F2937");
    expect(low).not.toBeNull();
    expect(low!).toBeLessThan(4.5);
  });
});

describe("auditDesignDocument", () => {
  it("scores a well-crafted, tokenized, accessible design as Grade A with 0 issues", () => {
    const doc = buildCleanCraftDocument();
    const report = auditDesignDocument(doc);
    expect(report.score).toBe(100);
    expect(report.grade).toBe("A");
    expect(report.issues).toHaveLength(0);
    expect(report.metrics.contrastChecksFailed).toBe(0);
    expect(report.metrics.contrastChecksPassed).toBe(4);
    expect(report.metrics.autoLayoutCoveragePct).toBe(100);
  });

  it("detects AI-slop patterns, WCAG failures, missing tokens, and manual layouts", () => {
    const doc = createEmptyDocument("Slop Page");
    doc.tokens = {
      colors: {},
      typography: {},
      radii: {},
      spacing: {},
      shadows: {},
    };

    doc.nodes["slop_hero"] = {
      id: "slop_hero",
      type: "frame",
      name: "Slop Hero",
      x: 0,
      y: 0,
      width: 1200,
      height: 700,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fills: [
        {
          type: "linear-gradient",
          angle: 135,
          opacity: 1,
          stops: [
            { offset: 0, color: "#3B82F6" },
            { offset: 1, color: "#9333EA" },
          ],
        },
      ],
      strokes: [],
      effects: [],
      clipContent: true,
      cornerRadius: 8,
      layout: {
        mode: "none",
        gap: 0,
        padding: [0, 0, 0, 0],
        alignItems: "start",
        justifyContent: "start",
        wrap: false,
      },
      children: ["t1", "t2", "t3", "t4", "r1", "r2", "r3", "r4", "r5"],
    };

    // 4 Inter text nodes with flat hierarchy, low contrast, tiny text, and slop copy
    doc.nodes["t1"] = {
      id: "t1",
      type: "text",
      name: "H1",
      x: 20,
      y: 20,
      width: 400,
      height: 30,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fills: [{ type: "solid", color: "#22252E", opacity: 1 }],
      strokes: [],
      effects: [],
      content: "Revolutionize your workflow with next-gen AI",
      fontFamily: "Inter",
      fontSize: 16,
      fontWeight: 500,
      lineHeight: 1.4,
      letterSpacing: 0,
      textAlign: "left",
      textSizing: "auto",
    };

    doc.nodes["t2"] = {
      id: "t2",
      type: "text",
      name: "Sub",
      x: 20,
      y: 60,
      width: 400,
      height: 30,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fills: [{ type: "solid", color: "#FFFFFF", opacity: 1 }],
      strokes: [],
      effects: [],
      content: "Lorem ipsum dolor sit amet",
      fontFamily: "Inter",
      fontSize: 15,
      fontWeight: 400,
      lineHeight: 1.4,
      letterSpacing: 0,
      textAlign: "left",
      textSizing: "auto",
    };

    doc.nodes["t3"] = {
      id: "t3",
      type: "text",
      name: "Tiny",
      x: 20,
      y: 100,
      width: 200,
      height: 20,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fills: [{ type: "solid", color: "#FFFFFF", opacity: 1 }],
      strokes: [],
      effects: [],
      content: "Card Title",
      fontFamily: "Inter",
      fontSize: 9,
      fontWeight: 400,
      lineHeight: 1.2,
      letterSpacing: 0,
      textAlign: "left",
      textSizing: "auto",
    };

    doc.nodes["t4"] = {
      id: "t4",
      type: "text",
      name: "CTA",
      x: 20,
      y: 130,
      width: 120,
      height: 20,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fills: [{ type: "solid", color: "#FFFFFF", opacity: 1 }],
      strokes: [],
      effects: [],
      content: "Learn more",
      fontFamily: "Inter",
      fontSize: 14,
      fontWeight: 400,
      lineHeight: 1.2,
      letterSpacing: 0,
      textAlign: "left",
      textSizing: "auto",
    };

    // 5 rects with 5 distinct radii (and > parent radius 8 -> non-concentric)
    const radii = [4, 10, 14, 20, 28];
    radii.forEach((radius, idx) => {
      doc.nodes[`r${idx + 1}`] = {
        id: `r${idx + 1}`,
        type: "rect",
        name: `Box ${idx + 1}`,
        x: idx * 50,
        y: 200,
        width: 40,
        height: 40,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        fills: [{ type: "solid", color: "#1E293B", opacity: 1 }],
        strokes: [],
        effects: [],
        cornerRadius: radius,
      };
    });

    const root = doc.nodes["root_main"];
    if (root && root.type === "frame") {
      root.children = ["slop_hero"];
    }

    const report = auditDesignDocument(doc);
    const ruleIds = report.issues.map((i) => i.ruleId);

    expect(report.score).toBeLessThan(50);
    expect(ruleIds).toContain("tokens.missing-color-palette");
    expect(ruleIds).toContain("anti-slop.purple-blue-gradient");
    expect(ruleIds).toContain("anti-slop.inter-monoculture");
    expect(ruleIds).toContain("accessibility.tiny-text");
    expect(ruleIds).toContain("accessibility.wcag-contrast");
    expect(ruleIds).toContain("ui.inconsistent-radii");
    expect(ruleIds).toContain("ui.non-concentric-radius");
    expect(ruleIds).toContain("layout.missing-auto-layout");
    expect(ruleIds).toContain("writing.placeholder-or-slop-copy");

    // Verify severity ordering: errors first, then warnings, then info
    const severities = report.issues.map((i) => i.severity);
    const firstWarning = severities.indexOf("warning");
    const lastError = severities.lastIndexOf("error");
    expect(lastError).toBeLessThan(firstWarning);
  });
});
