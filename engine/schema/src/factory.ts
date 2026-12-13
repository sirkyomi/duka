import {
  DUKA_SCHEMA_VERSION,
  DukaDocumentSchema,
  type DukaDocument,
} from "./schema.js";

let idCounter = 0;

export function generateNodeId(prefix = "node"): string {
  idCounter += 1;
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${idCounter}_${randomPart}`;
}

export function createEmptyDocument(name = "Untitled"): DukaDocument {
  const now = new Date().toISOString();
  const pageId = "page_main";
  const rootId = "root_main";

  return DukaDocumentSchema.parse({
    schemaVersion: DUKA_SCHEMA_VERSION,
    meta: {
      name,
      createdAt: now,
      updatedAt: now,
      canvasBackground: "#111215",
      activePageId: pageId,
    },
    tokens: {
      colors: {
        background: "#0B0D12",
        surface: "#151922",
        primary: "#6366F1",
        text: "#F8FAFC",
        muted: "#94A3B8",
      },
      typography: {
        heading: {
          fontFamily: "Inter",
          fontSize: 40,
          fontWeight: 700,
          lineHeight: 1.15,
          letterSpacing: -0.5,
        },
        body: {
          fontFamily: "Inter",
          fontSize: 16,
          fontWeight: 400,
          lineHeight: 1.5,
          letterSpacing: 0,
        },
      },
      radii: {
        sm: 6,
        md: 12,
        lg: 20,
      },
      spacing: {
        sm: 8,
        md: 16,
        lg: 24,
        xl: 40,
      },
      shadows: {},
    },
    pages: [
      {
        id: pageId,
        name: "Page 1",
        rootId,
        viewport: { x: 0, y: 0, zoom: 1 },
      },
    ],
    nodes: {
      [rootId]: {
        id: rootId,
        type: "frame",
        name: "Canvas Root",
        x: 0,
        y: 0,
        width: 0,
        height: 0,
        clipContent: false,
        children: [],
      },
    },
  });
}

export function createStarterDocument(name = "duka. Starter"): DukaDocument {
  const doc = createEmptyDocument(name);
  const rootId = doc.pages[0].rootId;

  doc.nodes["frame_hero"] = {
    id: "frame_hero",
    type: "frame",
    name: "Desktop Hero",
    x: 120,
    y: 80,
    width: 1280,
    height: 720,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    clipContent: true,
    cornerRadius: 16,
    fills: [{ type: "solid", color: "$colors.surface", opacity: 1 }],
    strokes: [{ color: "#262C3A", width: 1, opacity: 1, align: "inside", cap: "butt", join: "miter" }],
    effects: [],
    layout: {
      mode: "vertical",
      gap: 24,
      padding: [80, 80, 80, 80],
      alignItems: "start",
      justifyContent: "center",
      wrap: false,
    },
    children: ["text_headline", "text_subline", "frame_cta"],
  };

  doc.nodes["text_headline"] = {
    id: "text_headline",
    type: "text",
    name: "Headline",
    x: 0,
    y: 0,
    width: 840,
    height: 56,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    fills: [{ type: "solid", color: "$colors.text", opacity: 1 }],
    strokes: [],
    effects: [],
    content: "Design vectors together with AI.",
    fontFamily: "Inter",
    fontSize: 48,
    fontWeight: 700,
    lineHeight: 1.15,
    letterSpacing: -0.8,
    textAlign: "left",
    textSizing: "auto",
  };

  doc.nodes["text_subline"] = {
    id: "text_subline",
    type: "text",
    name: "Subline",
    x: 0,
    y: 0,
    width: 560,
    height: 48,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    fills: [{ type: "solid", color: "$colors.muted", opacity: 1 }],
    strokes: [],
    effects: [],
    content: "Structured designs for local projects.",
    fontFamily: "Inter",
    fontSize: 18,
    fontWeight: 400,
    lineHeight: 1.5,
    letterSpacing: 0,
    textAlign: "left",
    textSizing: "auto",
  };

  doc.nodes["frame_cta"] = {
    id: "frame_cta",
    type: "frame",
    name: "Primary CTA",
    x: 0,
    y: 0,
    width: 180,
    height: 48,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    clipContent: true,
    cornerRadius: 10,
    fills: [{ type: "solid", color: "$colors.primary", opacity: 1 }],
    strokes: [],
    effects: [],
    layout: {
      mode: "horizontal",
      gap: 8,
      padding: [12, 24, 12, 24],
      alignItems: "center",
      justifyContent: "center",
      wrap: false,
    },
    children: ["text_cta_label"],
  };

  doc.nodes["text_cta_label"] = {
    id: "text_cta_label",
    type: "text",
    name: "CTA Label",
    x: 0,
    y: 0,
    width: 120,
    height: 24,
    rotation: 0,
    opacity: 1,
    visible: true,
    locked: false,
    fills: [{ type: "solid", color: "#FFFFFF", opacity: 1 }],
    strokes: [],
    effects: [],
    content: "Get Started",
    fontFamily: "Inter",
    fontSize: 15,
    fontWeight: 600,
    lineHeight: 1.4,
    letterSpacing: 0,
    textAlign: "center",
    textSizing: "auto",
  };

  const root = doc.nodes[rootId];
  if (root.type === "frame") {
    root.children.push("frame_hero");
  }

  return DukaDocumentSchema.parse(doc);
}
