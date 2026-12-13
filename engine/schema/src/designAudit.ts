import {
  isContainerNode,
  type CornerRadius,
  type DukaDocument,
  type DukaNode,
  type Fill,
  type FrameNode,
  type NodeId,
  type TextNode,
} from "./schema.js";
import { resolveColorToken } from "./tokens.js";

export type AuditSeverity = "error" | "warning" | "info";

export interface DesignAuditIssue {
  id: string;
  ruleId: string;
  skill: string;
  severity: AuditSeverity;
  title: string;
  description: string;
  recommendation: string;
  nodeIds: NodeId[];
}

export interface DesignAuditMetrics {
  nodeCount: number;
  textNodeCount: number;
  frameCount: number;
  distinctFontFamilies: string[];
  distinctRadii: number[];
  colorTokenCount: number;
  autoLayoutCoveragePct: number;
  contrastChecksPassed: number;
  contrastChecksFailed: number;
}

export interface DesignAuditReport {
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  summary: string;
  scope: {
    pageId: string;
    rootNodeId: NodeId;
  };
  issueCounts: {
    error: number;
    warning: number;
    info: number;
    total: number;
  };
  metrics: DesignAuditMetrics;
  issues: DesignAuditIssue[];
}

export interface DesignAuditOptions {
  pageId?: string;
  nodeId?: NodeId;
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseColorToRgb(raw: string): RgbColor | null {
  const input = raw.trim().toLowerCase();
  if (!input || input === "transparent" || input === "none") return null;

  // Hex: #RGB, #RGBA, #RRGGBB, #RRGGBBAA
  if (input.startsWith("#")) {
    const hex = input.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = parseInt(hex[0] + hex[0], 16);
      const g = parseInt(hex[1] + hex[1], 16);
      const b = parseInt(hex[2] + hex[2], 16);
      const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
      if ([r, g, b].some(Number.isNaN)) return null;
      return { r, g, b, a };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if ([r, g, b].some(Number.isNaN)) return null;
      return { r, g, b, a };
    }
    return null;
  }

  // rgb(...) / rgba(...)
  const rgbaMatch = input.match(
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/,
  );
  if (rgbaMatch) {
    const r = Math.max(0, Math.min(255, Number(rgbaMatch[1])));
    const g = Math.max(0, Math.min(255, Number(rgbaMatch[2])));
    const b = Math.max(0, Math.min(255, Number(rgbaMatch[3])));
    const a =
      rgbaMatch[4] !== undefined
        ? Math.max(0, Math.min(1, Number(rgbaMatch[4])))
        : 1;
    if ([r, g, b, a].some(Number.isNaN)) return null;
    return { r, g, b, a };
  }

  return null;
}

function compositeOver(fg: RgbColor, bg: RgbColor): RgbColor {
  const alpha = Math.max(0, Math.min(1, fg.a));
  return {
    r: fg.r * alpha + bg.r * (1 - alpha),
    g: fg.g * alpha + bg.g * (1 - alpha),
    b: fg.b * alpha + bg.b * (1 - alpha),
    a: 1,
  };
}

function relativeLuminance(rgb: RgbColor): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * toLinear(rgb.r) +
    0.7152 * toLinear(rgb.g) +
    0.0722 * toLinear(rgb.b)
  );
}

export function computeContrastRatio(
  fgHex: string,
  bgHex: string,
): number | null {
  const fg = parseColorToRgb(fgHex);
  const bg = parseColorToRgb(bgHex);
  if (!fg || !bg) return null;
  const effectiveFg = fg.a < 1 ? compositeOver(fg, bg) : fg;
  const l1 = relativeLuminance(effectiveFg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function rgbToHsl(rgb: RgbColor): { h: number; s: number; l: number } {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
        break;
      case g:
        h = ((b - r) / d + 2) * 60;
        break;
      case b:
        h = ((r - g) / d + 4) * 60;
        break;
    }
  }
  return { h, s, l };
}

function isPurpleBlueSlopGradient(
  fill: Fill,
  doc: DukaDocument,
): boolean {
  if (fill.type !== "linear-gradient" && fill.type !== "radial-gradient") {
    return false;
  }
  const hslStops = fill.stops
    .map((stop) => {
      const resolved = resolveColorToken(stop.color, doc.tokens, stop.color);
      const rgb = parseColorToRgb(resolved);
      return rgb ? rgbToHsl(rgb) : null;
    })
    .filter((v): v is { h: number; s: number; l: number } => v !== null);

  if (hslStops.length < 2) return false;

  const hasPurpleViolet = hslStops.some(
    (c) => c.s >= 0.45 && c.h >= 245 && c.h <= 310,
  );
  const hasBlueCyanIndigo = hslStops.some(
    (c) => c.s >= 0.45 && c.h >= 185 && c.h <= 250,
  );
  const hueSpread =
    Math.max(...hslStops.map((c) => c.h)) -
    Math.min(...hslStops.map((c) => c.h));

  return hasPurpleViolet && hasBlueCyanIndigo && hueSpread >= 18;
}

function extractCornerRadii(radius: CornerRadius): number[] {
  if (typeof radius === "number") return [radius];
  return [...radius];
}

function maxCornerRadius(radius: CornerRadius): number {
  return Math.max(...extractCornerRadii(radius));
}

function resolveFirstSolidFill(
  fills: Fill[],
  doc: DukaDocument,
): { color: string; opacity: number } | null {
  for (const fill of fills) {
    if (fill.type === "solid" && fill.opacity > 0) {
      const color = resolveColorToken(fill.color, doc.tokens, fill.color);
      return { color, opacity: fill.opacity };
    }
  }
  return null;
}

function numericFontWeight(weight: number | string): number {
  if (typeof weight === "number") return weight;
  const lower = weight.toLowerCase();
  if (lower === "bold") return 700;
  if (lower === "semibold" || lower === "demibold") return 600;
  if (lower === "medium") return 500;
  if (lower === "light") return 300;
  const parsed = Number(weight);
  return Number.isFinite(parsed) ? parsed : 400;
}

const SLOP_COPY_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "Lorem ipsum", regex: /\blorem\s+ipsum\b|\bdolor\s+sit\s+amet\b/i },
  {
    label: "AI hype buzzword",
    regex:
      /\b(revolutionize your|supercharge your|unleash the power|next-gen ai|seamless experience|elevate your workflow|game[- ]changing)\b/i,
  },
  {
    label: "Generic placeholder label",
    regex:
      /^(card title|feature\s*[1-9]|subtitle goes here|your headline here|insert text|placeholder|click here|learn more)$/i,
  },
];

function computeGrade(score: number): "A" | "B" | "C" | "D" | "F" {
  if (score >= 90) return "A";
  if (score >= 75) return "B";
  if (score >= 60) return "C";
  if (score >= 45) return "D";
  return "F";
}

export function auditDesignDocument(
  doc: DukaDocument,
  options: DesignAuditOptions = {},
): DesignAuditReport {
  const pageId = options.pageId ?? doc.meta.activePageId;
  const page = doc.pages.find((p) => p.id === pageId) ?? doc.pages[0];
  if (!page) {
    throw new Error("Document has no pages");
  }

  const rootNodeId = options.nodeId ?? page.rootId;
  if (!doc.nodes[rootNodeId]) {
    throw new Error(`Node "${rootNodeId}" not found`);
  }

  // Collect visible subtree nodes and parent map
  const nodes: DukaNode[] = [];
  const parentMap = new Map<NodeId, NodeId>();
  const visited = new Set<NodeId>();

  const walk = (id: NodeId, parentId: NodeId | null) => {
    if (visited.has(id)) return;
    visited.add(id);
    const node = doc.nodes[id];
    if (!node || !node.visible) return;
    if (parentId) parentMap.set(id, parentId);
    nodes.push(node);
    if (isContainerNode(node)) {
      for (const childId of node.children) {
        walk(childId, id);
      }
    }
  };
  walk(rootNodeId, null);

  // Exclude the invisible page root itself from content node counts if auditing full page
  const contentNodes =
    rootNodeId === page.rootId
      ? nodes.filter((n) => n.id !== page.rootId)
      : nodes;

  const textNodes = contentNodes.filter(
    (n): n is TextNode => n.type === "text",
  );
  const frameNodes = contentNodes.filter(
    (n): n is FrameNode => n.type === "frame",
  );

  const issues: DesignAuditIssue[] = [];
  let issueSeq = 1;
  const addIssue = (issue: Omit<DesignAuditIssue, "id">) => {
    issues.push({ id: `audit_${issueSeq++}`, ...issue });
  };

  // 1. Color token discipline (better-colors)
  const colorTokenCount = Object.keys(doc.tokens.colors).length;
  let totalColorUsages = 0;
  let tokenizedColorUsages = 0;
  const hardcodedColorNodeIds = new Set<NodeId>();

  for (const node of contentNodes) {
    for (const fill of node.fills) {
      if (fill.type === "solid") {
        totalColorUsages++;
        if (fill.color.startsWith("$")) {
          tokenizedColorUsages++;
        } else {
          hardcodedColorNodeIds.add(node.id);
        }
      }
    }
    for (const stroke of node.strokes) {
      totalColorUsages++;
      if (stroke.color.startsWith("$")) {
        tokenizedColorUsages++;
      } else {
        hardcodedColorNodeIds.add(node.id);
      }
    }
  }

  if (contentNodes.length >= 3 && colorTokenCount < 3) {
    addIssue({
      ruleId: "tokens.missing-color-palette",
      skill: "better-colors",
      severity: "warning",
      title: "Sparse or missing semantic color tokens",
      description: `Document defines only ${colorTokenCount} color token(s) across ${contentNodes.length} nodes.`,
      recommendation:
        "Define a semantic token palette via tokens (bg, surface, border, textPrimary, textMuted, accent) and reference them as $colors.*.",
      nodeIds: [],
    });
  } else if (
    totalColorUsages >= 5 &&
    tokenizedColorUsages / totalColorUsages < 0.4
  ) {
    const pct = Math.round((tokenizedColorUsages / totalColorUsages) * 100);
    addIssue({
      ruleId: "tokens.hardcoded-colors",
      skill: "better-colors",
      severity: "info",
      title: "Most fills/strokes bypass color tokens",
      description: `Only ${pct}% of color usages (${tokenizedColorUsages}/${totalColorUsages}) reference $colors.* tokens.`,
      recommendation:
        "Replace raw hex colors with semantic $colors.* references so theme and palette changes stay consistent.",
      nodeIds: Array.from(hardcodedColorNodeIds).slice(0, 8),
    });
  }

  // 2. Anti-slop purple-blue gradients (duka-anti-slop / better-colors)
  const slopGradientNodes: NodeId[] = [];
  for (const node of contentNodes) {
    if (node.fills.some((fill) => isPurpleBlueSlopGradient(fill, doc))) {
      slopGradientNodes.push(node.id);
    }
  }
  if (slopGradientNodes.length > 0) {
    addIssue({
      ruleId: "anti-slop.purple-blue-gradient",
      skill: "duka-anti-slop",
      severity: "warning",
      title: "Generic purple-blue AI gradient detected",
      description: `${slopGradientNodes.length} node(s) use a saturated purple/indigo-to-blue gradient — a classic AI-slop visual cliché.`,
      recommendation:
        "Replace with calibrated neutral surfaces and a single restrained brand accent, or subtle tonal elevation steps.",
      nodeIds: slopGradientNodes,
    });
  }

  // 3. Typography checks (better-typography & duka-anti-slop)
  const fontFamilies = Array.from(
    new Set(textNodes.map((n) => n.fontFamily.trim()).filter(Boolean)),
  );

  if (
    textNodes.length >= 4 &&
    fontFamilies.length === 1 &&
    fontFamilies[0].toLowerCase() === "inter"
  ) {
    addIssue({
      ruleId: "anti-slop.inter-monoculture",
      skill: "better-typography",
      severity: "warning",
      title: "Inter-only font monoculture",
      description: `All ${textNodes.length} text nodes use plain "Inter" without typographic contrast.`,
      recommendation:
        "Pair an intentional display face (e.g., Instrument Serif, Plus Jakarta Sans, Space Grotesk, Geist) with a crisp body font and JetBrains Mono for data/labels.",
      nodeIds: textNodes.slice(0, 6).map((n) => n.id),
    });
  }

  if (fontFamilies.length > 3) {
    addIssue({
      ruleId: "typography.too-many-fonts",
      skill: "better-typography",
      severity: "warning",
      title: "Too many font families",
      description: `Found ${fontFamilies.length} distinct font families (${fontFamilies.join(", ")}).`,
      recommendation:
        "Consolidate to at most 2–3 intentional font families (display, body, and optional monospace).",
      nodeIds: textNodes.map((n) => n.id).slice(0, 8),
    });
  }

  if (textNodes.length >= 3) {
    const sizes = textNodes.map((n) => n.fontSize);
    const maxSize = Math.max(...sizes);
    const minSize = Math.min(...sizes);
    if (minSize > 0 && maxSize / minSize < 1.35) {
      addIssue({
        ruleId: "typography.flat-hierarchy",
        skill: "better-typography",
        severity: "warning",
        title: "Weak typographic hierarchy",
        description: `Font sizes range only from ${minSize}px to ${maxSize}px (${(maxSize / minSize).toFixed(2)}x ratio).`,
        recommendation:
          "Create at least a 1.5x–2.5x size contrast between primary headings and body text to establish clear reading order.",
        nodeIds: textNodes.slice(0, 6).map((n) => n.id),
      });
    }
  }

  const tinyTextNodes = textNodes.filter((n) => n.fontSize < 11);
  if (tinyTextNodes.length > 0) {
    addIssue({
      ruleId: "accessibility.tiny-text",
      skill: "better-accessibility",
      severity: "error",
      title: "Unreadable text below 11px",
      description: `${tinyTextNodes.length} text node(s) have fontSize < 11px.`,
      recommendation:
        "Increase micro-labels to at least 11–12px and body copy to >= 14px.",
      nodeIds: tinyTextNodes.map((n) => n.id),
    });
  }

  const crampedTextNodes = textNodes.filter(
    (n) => n.fontSize <= 18 && n.content.trim().length >= 25 && n.lineHeight < 1.15,
  );
  if (crampedTextNodes.length > 0) {
    addIssue({
      ruleId: "typography.cramped-line-height",
      skill: "better-typography",
      severity: "info",
      title: "Tight line-height on body copy",
      description: `${crampedTextNodes.length} body text node(s) use lineHeight < 1.15.`,
      recommendation:
        "Set body lineHeight to 1.45–1.65 for comfortable scanning.",
      nodeIds: crampedTextNodes.map((n) => n.id),
    });
  }

  // 4. WCAG Contrast checks (better-accessibility)
  const resolveBackgroundForNode = (nodeId: NodeId): string => {
    let curr = parentMap.get(nodeId);
    while (curr) {
      const ancestor = doc.nodes[curr];
      if (ancestor) {
        const solid = resolveFirstSolidFill(ancestor.fills, doc);
        if (solid && solid.opacity >= 0.5) {
          return solid.color;
        }
      }
      curr = parentMap.get(curr);
    }
    return resolveColorToken(
      doc.meta.canvasBackground,
      doc.tokens,
      doc.meta.canvasBackground,
    );
  };

  let contrastChecksPassed = 0;
  let contrastChecksFailed = 0;
  const lowContrastNodes: Array<{
    id: NodeId;
    name: string;
    ratio: number;
    required: number;
  }> = [];

  for (const textNode of textNodes) {
    if (!textNode.content.trim()) continue;
    const fgFill = resolveFirstSolidFill(textNode.fills, doc);
    if (!fgFill) continue;
    const bgHex = resolveBackgroundForNode(textNode.id);
    const ratio = computeContrastRatio(fgFill.color, bgHex);
    if (ratio === null) continue;

    const weight = numericFontWeight(textNode.fontWeight);
    const isLargeText =
      textNode.fontSize >= 18 || (textNode.fontSize >= 14 && weight >= 700);
    const required = isLargeText ? 3.0 : 4.5;

    if (ratio < required) {
      contrastChecksFailed++;
      lowContrastNodes.push({
        id: textNode.id,
        name: textNode.name,
        ratio,
        required,
      });
    } else {
      contrastChecksPassed++;
    }
  }

  if (lowContrastNodes.length > 0) {
    const worst = lowContrastNodes.reduce((a, b) =>
      a.ratio < b.ratio ? a : b,
    );
    addIssue({
      ruleId: "accessibility.wcag-contrast",
      skill: "better-accessibility",
      severity: "error",
      title: `WCAG AA contrast failure on ${lowContrastNodes.length} text node(s)`,
      description: `Lowest contrast is ${worst.ratio.toFixed(2)}:1 on "${worst.name}" (requires >= ${worst.required.toFixed(1)}:1).`,
      recommendation:
        "Increase foreground/background luminance separation using semantic textPrimary / textMuted tokens that pass >= 4.5:1 (or >= 3.0:1 for large headings).",
      nodeIds: lowContrastNodes.map((n) => n.id),
    });
  }

  // 5. Radii scale & concentric radii (better-ui)
  const nonZeroRadii = new Set<number>();
  const nonConcentricNodes: NodeId[] = [];

  for (const node of contentNodes) {
    if (
      node.type === "frame" ||
      node.type === "rect" ||
      node.type === "image"
    ) {
      for (const r of extractCornerRadii(node.cornerRadius)) {
        if (r > 0 && r < 999) {
          nonZeroRadii.add(Math.round(r));
        }
      }

      // Concentric radius check against direct parent frame
      const parentId = parentMap.get(node.id);
      if (parentId) {
        const parent = doc.nodes[parentId];
        if (parent && parent.type === "frame") {
          const parentR = maxCornerRadius(parent.cornerRadius);
          const childR = maxCornerRadius(node.cornerRadius);
          if (parentR > 0 && childR < 999 && childR > parentR) {
            nonConcentricNodes.push(node.id);
          }
        }
      }
    }
  }

  const distinctRadii = Array.from(nonZeroRadii).sort((a, b) => a - b);
  if (distinctRadii.length > 4) {
    addIssue({
      ruleId: "ui.inconsistent-radii",
      skill: "better-ui",
      severity: "warning",
      title: "Too many distinct corner radii",
      description: `Found ${distinctRadii.length} distinct non-zero corner radii (${distinctRadii.join("px, ")}px).`,
      recommendation:
        "Consolidate to 3–4 deliberate radius tokens (e.g. 6px, 10px, 16px, plus 999px pills).",
      nodeIds: [],
    });
  }

  if (nonConcentricNodes.length > 0) {
    addIssue({
      ruleId: "ui.non-concentric-radius",
      skill: "better-ui",
      severity: "info",
      title: "Nested corner radius exceeds parent radius",
      description: `${nonConcentricNodes.length} child element(s) have a larger cornerRadius than their parent frame.`,
      recommendation:
        "Follow the concentric radius rule: innerRadius = max(0, outerRadius - padding).",
      nodeIds: nonConcentricNodes.slice(0, 8),
    });
  }

  // 6. Auto-Layout discipline & 3-column card cliché (better-layout / duka-anti-slop)
  const multiChildFrames = frameNodes.filter((f) => f.children.length >= 2);
  const autoLayoutFrames = multiChildFrames.filter(
    (f) => f.layout.mode !== "none",
  );
  const autoLayoutCoveragePct =
    multiChildFrames.length === 0
      ? 100
      : Math.round((autoLayoutFrames.length / multiChildFrames.length) * 100);

  const manualMultiChildFrames = frameNodes.filter(
    (f) => f.children.length >= 3 && f.layout.mode === "none",
  );
  if (manualMultiChildFrames.length > 0) {
    addIssue({
      ruleId: "layout.missing-auto-layout",
      skill: "better-layout",
      severity: "warning",
      title: "Multi-child frame(s) missing Auto-Layout",
      description: `${manualMultiChildFrames.length} container frame(s) with 3+ children rely on manual positioning (layout.mode: "none").`,
      recommendation:
        "Enable horizontal or vertical Auto-Layout with a 4/8px gap and padding scale for deterministic, responsive alignment.",
      nodeIds: manualMultiChildFrames.map((f) => f.id),
    });
  }

  // Detect cookie-cutter 3-column identical feature cards
  const cookieCutterGrids: NodeId[] = [];
  for (const frame of frameNodes) {
    if (frame.layout.mode === "horizontal" && frame.children.length === 3) {
      const childFrames = frame.children
        .map((cid) => doc.nodes[cid])
        .filter((c): c is FrameNode => Boolean(c && c.type === "frame"));
      if (childFrames.length === 3) {
        const widths = childFrames.map((c) => Math.round(c.width));
        const radii = childFrames.map((c) => maxCornerRadius(c.cornerRadius));
        const allSameWidth = widths.every((w) => Math.abs(w - widths[0]) <= 2);
        const allSameRadius = radii.every((r) => r === radii[0] && r > 0);
        const genericCardNames = childFrames.every((c) =>
          /^(card|feature|box|item|tile)[\s_-]*[1-3]?$/i.test(c.name.trim()),
        );
        if (allSameWidth && allSameRadius && genericCardNames) {
          cookieCutterGrids.push(frame.id);
        }
      }
    }
  }
  if (cookieCutterGrids.length > 0) {
    addIssue({
      ruleId: "anti-slop.cookie-cutter-3col-cards",
      skill: "duka-anti-slop",
      severity: "info",
      title: "Cookie-cutter 3-column identical card row",
      description: `${cookieCutterGrids.length} horizontal frame(s) use 3 identical generically named cards.`,
      recommendation:
        "Vary visual weight with an asymmetric 60/40 split, a featured bento tile, or a hairline editorial list.",
      nodeIds: cookieCutterGrids,
    });
  }

  // 7. Placeholder / AI-slop copy check (better-writing)
  const slopCopyNodes: Array<{ id: NodeId; label: string; sample: string }> =
    [];
  for (const textNode of textNodes) {
    const trimmed = textNode.content.trim();
    if (!trimmed) continue;
    for (const pattern of SLOP_COPY_PATTERNS) {
      if (pattern.regex.test(trimmed)) {
        slopCopyNodes.push({
          id: textNode.id,
          label: pattern.label,
          sample: trimmed.slice(0, 48),
        });
        break;
      }
    }
  }
  if (slopCopyNodes.length > 0) {
    addIssue({
      ruleId: "writing.placeholder-or-slop-copy",
      skill: "better-writing",
      severity: "warning",
      title: `Placeholder or AI-slop copy in ${slopCopyNodes.length} text node(s)`,
      description: `Found generic copy such as "${slopCopyNodes[0].sample}" (${slopCopyNodes[0].label}).`,
      recommendation:
        "Replace with concrete, domain-specific copy, real numbers, and outcome-oriented CTA labels.",
      nodeIds: slopCopyNodes.map((n) => n.id),
    });
  }

  // Sort issues by severity: error -> warning -> info
  const severityRank: Record<AuditSeverity, number> = {
    error: 0,
    warning: 1,
    info: 2,
  };
  issues.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;
  const infoCount = issues.filter((i) => i.severity === "info").length;

  const rawScore = 100 - errorCount * 15 - warningCount * 7 - infoCount * 3;
  const score = Math.max(0, Math.min(100, rawScore));
  const grade = computeGrade(score);

  const summary =
    issues.length === 0
      ? `Clean craft (${score}/100, Grade ${grade}) — no anti-slop or accessibility issues detected.`
      : `Score ${score}/100 (Grade ${grade}) — ${errorCount} error(s), ${warningCount} warning(s), ${infoCount} polish note(s).`;

  return {
    score,
    grade,
    summary,
    scope: {
      pageId: page.id,
      rootNodeId,
    },
    issueCounts: {
      error: errorCount,
      warning: warningCount,
      info: infoCount,
      total: issues.length,
    },
    metrics: {
      nodeCount: contentNodes.length,
      textNodeCount: textNodes.length,
      frameCount: frameNodes.length,
      distinctFontFamilies: fontFamilies,
      distinctRadii,
      colorTokenCount,
      autoLayoutCoveragePct,
      contrastChecksPassed,
      contrastChecksFailed,
    },
    issues,
  };
}
