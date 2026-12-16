export type DesignSkillCategory =
  | "anti-slop"
  | "orchestrator"
  | "ui-polish"
  | "typography"
  | "colors"
  | "layout"
  | "accessibility"
  | "writing"
  | "review";

export interface DesignSkill {
  id: string;
  name: string;
  source: "duka-anti-slop" | "jakub.kr";
  category: DesignSkillCategory;
  summary: string;
  rules: string[];
  antiPatterns: string[];
  checklist: string[];
}

export interface DesignSkillsQuery {
  skillIds?: string[];
  category?: DesignSkillCategory;
  includeChecklist?: boolean;
}

export interface DesignSkillsResponse {
  version: string;
  sources: string[];
  workflow: string[];
  totalSkills: number;
  skills: Array<Omit<DesignSkill, "checklist"> & { checklist?: string[] }>;
}

export const DESIGN_SKILLS_CATALOG: readonly DesignSkill[] = [
  {
    id: "duka-anti-slop",
    name: "duka. Anti-Slop Core",
    source: "duka-anti-slop",
    category: "anti-slop",
    summary:
      "Hard anti-slop guardrails (including second-generation 'anti-slop slop' bans) and the mandatory duka. design workflow combining jakub.kr craft rules with vector-canvas discipline.",
    rules: [
      "Never default to purple-blue gradients (#6366F1 -> #A855F7), dark-navy + electric-blue (#0B0E14 + #3B82F6), or warm cream + terracotta (#F5F4ED + #C96442) unless brand-mandated.",
      "No box-in-box ('card soup'): keep visible bordered/elevated container nesting to at most 2 levels; separate regions with whitespace, typography, alignment, and hairlines first.",
      "Avoid mechanical symmetry grids (3-column feature cards, uniform 2x3 grids, 01-04 step strips), fake macOS traffic-light chrome, leading-zero numbering (01, 02), middot metadata chains (·), uppercase monospace eyebrows, left-border accent stripes, and decorative status dots.",
      "Do not default blindly to Inter, Space Grotesk, or Geist, and avoid single-word italic serif gimmicks; use the bundled engine fonts (Instrument Serif, Plus Jakarta Sans, IBM Plex Sans, IBM Plex Mono) with decisive scale contrast.",
      "Define semantic design tokens with tokens before drawing and reference them as $colors.* instead of hardcoded hex values.",
      "Always run the audit and inspect the 100% PNG preview against the 6-point Anti-Slop Gate before considering a design complete.",
    ],
    antiPatterns: [
      "Purple-to-blue, dark-navy + electric-blue, or warm cream + terracotta default palettes",
      "Card soup (> 2 visible container nesting levels) or three identical rounded feature cards",
      "Leading-zero prefixes (01/02/03), middot (·) chains, uppercase monospace eyebrows, border-l-4 stripes, and decorative status dots",
      "Reflex Inter/Space Grotesk/Geist monoculture or empty 3-row demo filler copy",
    ],
    checklist: [
      "5-line Art Direction brief committed before first edit",
      "Tokens defined via tokens before edit",
      "Structural frames use deterministic Auto-Layout and <= 2 container levels",
      "Audit score >= 85 with zero error findings and all 6 Anti-Slop Gate checks pass",
    ],
  },
  {
    id: "better-interface",
    name: "Better Interface",
    source: "jakub.kr",
    category: "orchestrator",
    summary:
      "Overarching interface orchestrator from jakub.kr (jakubkrehel/skills) aligning hierarchy, restraint, and system consistency across an entire screen.",
    rules: [
      "Every viewport or section must have one clear primary focal element and one unmistakable primary action.",
      "Establish reading order through size, weight, spacing, and contrast before adding decorative borders or shadows.",
      "Remove redundant visual separators: if a surface tint already defines a region, omit a heavy outline.",
      "Keep control heights (32px, 36px, 44px), spacing steps, and elevation levels consistent across the frame.",
    ],
    antiPatterns: [
      "Competing primary buttons with equal visual weight in the same section",
      "Double-bordered cards on noisy tinted backgrounds",
      "Inconsistent button heights and padding across sibling components",
    ],
    checklist: [
      "One clear primary CTA per viewport",
      "Clear visual reading order from top to bottom",
      "No decorative clutter competing with content",
    ],
  },
  {
    id: "better-ui",
    name: "Better UI",
    source: "jakub.kr",
    category: "ui-polish",
    summary:
      "Last-5% tactile craft rules covering light physics, 1px top inner highlights, layered ambient shadows, micro-contrast surface ladders, bespoke 1.5px vector affordances, concentric radii, and optical alignment.",
    rules: [
      "Apply light physics & 1px top inner highlights on raised surfaces, primary buttons, and dark stages so edges feel milled rather than flat.",
      "Use soft layered ambient shadows (blur 16-24, alpha 0.08-0.16) paired with tight 1px hairline borders on floating elements only.",
      "Step surfaces along a micro-contrast surface ladder (e.g., #FAFAFB canvas -> #F3F4F6 rail -> #FFFFFF elevated inputs/keycaps).",
      "Use crisp 1.5px-stroke vector affordances and recessed keycaps instead of bare placeholder circles or squares.",
      "Enforce concentric radii for nested elements (innerRadius = max(0, outerRadius - padding)) and limit a document to 3-4 deliberate radius values.",
    ],
    antiPatterns: [
      "Flat wireframes with stark #000000 on #FFFFFF and bare placeholder shapes",
      "Child cards with larger cornerRadius than their parent container",
      "More than 4 arbitrary corner radius values or heavy muddy drop shadows",
    ],
    checklist: [
      "Raised surfaces use 1px top inner highlights and micro-contrast surface stepping",
      "Nested radii are concentric (childRadius <= parentRadius) with <= 4 distinct values",
      "Vector icons and keycaps use crisp 1.5px strokes and optical alignment",
    ],
  },
  {
    id: "better-typography",
    name: "Better Typography",
    source: "jakub.kr",
    category: "typography",
    summary:
      "Type scale, pairing, tracking, line-height, and readability rules from jakub.kr.",
    rules: [
      "Maintain a decisive typographic hierarchy: 2x-3.5x jump on marketing heroes and 1.5x-2x in apps.",
      "Use the bundled local engine fonts intentionally: Instrument Serif (400, editorial display), Plus Jakarta Sans (400-700, display grotesk & UI), IBM Plex Sans (400-700, crisp UI/body), and IBM Plex Mono (400-700, code/CLI/tabular figures). Avoid reflex Inter, Space Grotesk, or Geist defaults.",
      "Reserve monospace strictly for real code, CLI commands, keyboard shortcuts, and aligned tabular figures — never for uppercase eyebrow labels.",
      "Set tighter line-height (1.04-1.15) and negative letterSpacing (-0.025em to -0.04em) on display headings (>= 28px), and comfortable line-height (1.45-1.65) on body copy (>= 14px).",
    ],
    antiPatterns: [
      "Flat typography where headings and body differ by less than 1.35x",
      "Reflex Inter/Space Grotesk/Geist monoculture or single-word italic serif gimmicks",
      "Uppercase monospace eyebrow labels or middot (·) metadata chains",
      "Cramped body line-height (< 1.1) or unreadable micro-text (< 11px)",
    ],
    checklist: [
      "Headline-to-body ratio >= 1.5x (2x-3.5x on marketing heroes)",
      "Uses bundled engine fonts intentionally with strict monospace restraint",
      "All body text >= 14px with lineHeight >= 1.45 and no middot chains",
    ],
  },
  {
    id: "better-colors",
    name: "Better Colors",
    source: "jakub.kr",
    category: "colors",
    summary:
      "Neutral-first color systems, semantic token naming, and restrained accent usage from jakub.kr.",
    rules: [
      "Define semantic color tokens in doc.tokens.colors (bg, surface, border, textPrimary, textMuted, accent) and reference them via $colors.*.",
      "Follow a 90/8/2 ratio: ~90% calibrated neutrals, ~8% secondary surfaces/borders, ~2% purposeful accent.",
      "Use subtly tinted architectural neutrals rather than harsh pure #000000 or flat #808080.",
      "Reserve red/amber/green strictly for semantic error, warning, and success states.",
    ],
    antiPatterns: [
      "Hardcoding raw hex colors everywhere instead of semantic $colors.* tokens",
      "Saturated purple-blue gradients across backgrounds and buttons",
      "Multiple competing accent hues fighting for attention",
    ],
    checklist: [
      "At least 3 semantic color tokens defined",
      "Majority of fills/strokes reference $colors.* tokens",
      "No generic purple-blue AI gradients",
    ],
  },
  {
    id: "better-layout",
    name: "Better Layout",
    source: "jakub.kr",
    category: "layout",
    summary:
      "Deterministic Auto-Layout, 4/8px spacing scale, proximity grouping, and intentional composition from jakub.kr.",
    rules: [
      "Use Auto-Layout (horizontal or vertical) on every container frame with 2+ structured children.",
      "Stick to a 4px/8px spacing rhythm (4, 8, 12, 16, 24, 32, 48, 64) with tighter gaps inside groups and wider gaps between sections.",
      "Apply the Law of Proximity: group related labels and values closer together than sibling items.",
      "Replace generic 3-column equal card grids with asymmetric splits, bento ratios, or structured lists.",
    ],
    antiPatterns: [
      "Container frames with 3+ children positioned manually (layout.mode: 'none')",
      "Cramped outer artboards with zero breathing room",
      "Cookie-cutter 3-column identical feature cards",
    ],
    checklist: [
      "Multi-child frames use Auto-Layout",
      "Consistent 4/8px gap and padding scale",
      "Layout composition avoids repetitive 3-card clichés",
    ],
  },
  {
    id: "better-accessibility",
    name: "Better Accessibility",
    source: "jakub.kr",
    category: "accessibility",
    summary:
      "WCAG 2.1 contrast ratios, readable font sizes, target heights, and logical layer order from jakub.kr.",
    rules: [
      "Ensure normal text (< 18px regular, or < 14px bold) achieves >= 4.5:1 WCAG AA contrast against its surface fill.",
      "Ensure large text (>= 18px regular, or >= 14px bold) achieves >= 3.0:1 WCAG AA contrast.",
      "Keep muted/secondary text legible (>= 4.5:1) rather than fading it into the background.",
      "Order layers top-to-bottom and left-to-right so exported HTML/JSX preserves logical reading order.",
    ],
    antiPatterns: [
      "Low-contrast gray text on dark or light surfaces (< 4.5:1)",
      "Tiny text under 11px",
      "Status conveyed by color alone without text or icon cue",
    ],
    checklist: [
      "All visible text nodes pass WCAG AA contrast",
      "Interactive controls are >= 32px tall",
      "Layer order matches visual reading order",
    ],
  },
  {
    id: "better-writing",
    name: "Better Writing",
    source: "jakub.kr",
    category: "writing",
    summary:
      "Concrete, product-specific UI microcopy rules from jakub.kr that ban Lorem ipsum and AI marketing clichés.",
    rules: [
      "Use real, domain-specific copy with concrete verbs, product names, and realistic metrics.",
      "Ban Lorem ipsum, 'Card Title', 'Feature 1', 'Click here', and AI buzzwords ('Revolutionize', 'Supercharge', 'Unleash', 'Seamless experience').",
      "Write outcome-oriented button labels ('Export SVG', 'Run Audit') instead of vague 'Submit' or 'Learn more'.",
      "Keep headlines concise (<= 10 words) and scannable.",
    ],
    antiPatterns: [
      "Lorem ipsum or placeholder text left in frames",
      "Generic AI hype copy ('Revolutionize your workflow with next-gen AI')",
      "Vague CTA labels like 'Click here' or 'Learn more'",
    ],
    checklist: [
      "Zero Lorem ipsum or placeholder strings",
      "Zero AI buzzword clichés",
      "Buttons describe concrete user outcomes",
    ],
  },
  {
    id: "interface-review",
    name: "Interface Review",
    source: "jakub.kr",
    category: "review",
    summary:
      "Evidence-based design review rubric from jakub.kr prioritizing contrast, structure, tokens, typography, and polish.",
    rules: [
      "Audit in strict impact order: (1) Contrast & Readability, (2) Layout & Structure, (3) Tokens & Color, (4) Typography & Copy, (5) UI Micro-Polish.",
      "Fix all error-level issues first, then high-impact warnings, before fine-tuning aesthetics.",
      "Re-run the audit after each edit refinement and verify with the preview.",
    ],
    antiPatterns: [
      "Shipping a design without running the audit",
      "Polishing decorative details while contrast or layout hierarchy is broken",
    ],
    checklist: [
      "the audit executed on target frame",
      "All error findings resolved",
      "Final screenshot inspected for optical balance",
    ],
  },
];

export function getDesignSkills(
  query: DesignSkillsQuery = {},
): DesignSkillsResponse {
  const includeChecklist = query.includeChecklist ?? true;
  let filtered = [...DESIGN_SKILLS_CATALOG];

  if (query.skillIds && query.skillIds.length > 0) {
    const wanted = new Set(query.skillIds.map((s) => s.trim().toLowerCase()));
    filtered = filtered.filter((skill) => wanted.has(skill.id.toLowerCase()));
  }

  if (query.category) {
    filtered = filtered.filter((skill) => skill.category === query.category);
  }

  return {
    version: "1.0",
    sources: ["duka-anti-slop", "jakub.kr (jakubkrehel/skills)"],
    workflow: [
      "1. Load active guidelines via the duka references",
      "2. Define semantic color, typography, spacing, and radius tokens via tokens",
      "3. Build frames with deterministic Auto-Layout via edit & set_auto_layout",
      "4. Run the audit to detect contrast, token, typography, layout, and anti-slop issues",
      "5. Inspect visually with the preview and iterate until score >= 85",
    ],
    totalSkills: filtered.length,
    skills: filtered.map((skill) =>
      includeChecklist
        ? { ...skill }
        : {
            id: skill.id,
            name: skill.name,
            source: skill.source,
            category: skill.category,
            summary: skill.summary,
            rules: skill.rules,
            antiPatterns: skill.antiPatterns,
          },
    ),
  };
}
