import { z } from "zod";

export const DUKA_SCHEMA_VERSION = "1.0" as const;

export const NodeIdSchema = z.string().min(1);
export type NodeId = z.infer<typeof NodeIdSchema>;

export const ColorValueSchema = z.string().min(1);

export const GradientStopSchema = z.object({
  offset: z.number().min(0).max(1),
  color: ColorValueSchema,
});

export const FillSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("solid"),
    color: ColorValueSchema,
    opacity: z.number().min(0).max(1).default(1),
  }),
  z.object({
    type: z.literal("linear-gradient"),
    angle: z.number().default(180),
    stops: z.array(GradientStopSchema).min(2),
    opacity: z.number().min(0).max(1).default(1),
  }),
  z.object({
    type: z.literal("radial-gradient"),
    stops: z.array(GradientStopSchema).min(2),
    opacity: z.number().min(0).max(1).default(1),
  }),
]);
export type Fill = z.infer<typeof FillSchema>;

export const StrokeSchema = z.object({
  color: ColorValueSchema,
  width: z.number().min(0).default(1),
  opacity: z.number().min(0).max(1).default(1),
  align: z.enum(["inside", "center", "outside"]).default("inside"),
  cap: z.enum(["butt", "round", "square"]).default("butt"),
  join: z.enum(["miter", "round", "bevel"]).default("miter"),
  dashPattern: z.array(z.number().nonnegative()).optional(),
});
export type Stroke = z.infer<typeof StrokeSchema>;

export const EffectSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("drop-shadow"),
    color: ColorValueSchema,
    offsetX: z.number().default(0),
    offsetY: z.number().default(4),
    blur: z.number().min(0).default(12),
    spread: z.number().default(0),
    visible: z.boolean().default(true),
  }),
  z.object({
    type: z.literal("layer-blur"),
    radius: z.number().min(0).default(4),
    visible: z.boolean().default(true),
  }),
]);
export type Effect = z.infer<typeof EffectSchema>;

export const CornerRadiusSchema = z.union([
  z.number().min(0),
  z.tuple([
    z.number().min(0),
    z.number().min(0),
    z.number().min(0),
    z.number().min(0),
  ]),
]);
export type CornerRadius = z.infer<typeof CornerRadiusSchema>;

export const SizingModeSchema = z.enum(["fixed", "hug", "fill"]);
export type SizingMode = z.infer<typeof SizingModeSchema>;

export const NodeSizingSchema = z.object({
  width: SizingModeSchema.default("fixed"),
  height: SizingModeSchema.default("fixed"),
});
export type NodeSizing = z.infer<typeof NodeSizingSchema>;

export const PaddingSchema = z.tuple([
  z.number().min(0),
  z.number().min(0),
  z.number().min(0),
  z.number().min(0),
]);
export type Padding = z.infer<typeof PaddingSchema>;

export const AutoLayoutSchema = z.object({
  mode: z.enum(["none", "horizontal", "vertical"]).default("none"),
  gap: z.number().min(0).default(0),
  padding: PaddingSchema.default([0, 0, 0, 0]),
  alignItems: z.enum(["start", "center", "end", "stretch"]).default("start"),
  justifyContent: z
    .enum(["start", "center", "end", "space-between"])
    .default("start"),
  wrap: z.boolean().default(false),
});
export type AutoLayout = z.infer<typeof AutoLayoutSchema>;

const BaseNodeSchema = z.object({
  id: NodeIdSchema,
  name: z.string().min(1),
  x: z.number().default(0),
  y: z.number().default(0),
  width: z.number().min(0).default(100),
  height: z.number().min(0).default(100),
  rotation: z.number().default(0),
  opacity: z.number().min(0).max(1).default(1),
  visible: z.boolean().default(true),
  locked: z.boolean().default(false),
  sizing: NodeSizingSchema.optional(),
  fills: z.array(FillSchema).default([]),
  strokes: z.array(StrokeSchema).default([]),
  effects: z.array(EffectSchema).default([]),
});

export const FrameNodeSchema = BaseNodeSchema.extend({
  type: z.literal("frame"),
  clipContent: z.boolean().default(true),
  cornerRadius: CornerRadiusSchema.default(0),
  layout: AutoLayoutSchema.default({
    mode: "none",
    gap: 0,
    padding: [0, 0, 0, 0],
    alignItems: "start",
    justifyContent: "start",
    wrap: false,
  }),
  children: z.array(NodeIdSchema).default([]),
});

export const GroupNodeSchema = BaseNodeSchema.extend({
  type: z.literal("group"),
  children: z.array(NodeIdSchema).default([]),
});

export const RectNodeSchema = BaseNodeSchema.extend({
  type: z.literal("rect"),
  cornerRadius: CornerRadiusSchema.default(0),
});

export const EllipseNodeSchema = BaseNodeSchema.extend({
  type: z.literal("ellipse"),
});

export const PolygonNodeSchema = BaseNodeSchema.extend({
  type: z.literal("polygon"),
  sides: z.number().int().min(3).default(3),
  cornerRadius: z.number().min(0).default(0),
});

export const LineNodeSchema = BaseNodeSchema.extend({
  type: z.literal("line"),
  x2: z.number().default(100),
  y2: z.number().default(0),
});

export const PathNodeSchema = BaseNodeSchema.extend({
  type: z.literal("path"),
  d: z.string().default(""),
  fillRule: z.enum(["nonzero", "evenodd"]).default("nonzero"),
});

export const TextNodeSchema = BaseNodeSchema.extend({
  type: z.literal("text"),
  content: z.string().default(""),
  fontFamily: z.string().default("Inter"),
  fontSize: z.number().positive().default(16),
  fontWeight: z.union([z.number().int().min(100).max(900), z.string()]).default(400),
  lineHeight: z.number().positive().default(1.4),
  letterSpacing: z.number().default(0),
  textAlign: z.enum(["left", "center", "right", "justify"]).default("left"),
  textSizing: z.enum(["auto", "fixed"]).default("auto"),
});

export const ImageNodeSchema = BaseNodeSchema.extend({
  type: z.literal("image"),
  src: z.string().default(""),
  objectFit: z.enum(["cover", "contain", "fill"]).default("cover"),
  cornerRadius: CornerRadiusSchema.default(0),
});

export const DukaNodeSchema = z.discriminatedUnion("type", [
  FrameNodeSchema,
  GroupNodeSchema,
  RectNodeSchema,
  EllipseNodeSchema,
  PolygonNodeSchema,
  LineNodeSchema,
  PathNodeSchema,
  TextNodeSchema,
  ImageNodeSchema,
]);
export type DukaNode = z.infer<typeof DukaNodeSchema>;
export type FrameNode = z.infer<typeof FrameNodeSchema>;
export type GroupNode = z.infer<typeof GroupNodeSchema>;
export type RectNode = z.infer<typeof RectNodeSchema>;
export type EllipseNode = z.infer<typeof EllipseNodeSchema>;
export type PolygonNode = z.infer<typeof PolygonNodeSchema>;
export type LineNode = z.infer<typeof LineNodeSchema>;
export type PathNode = z.infer<typeof PathNodeSchema>;
export type TextNode = z.infer<typeof TextNodeSchema>;
export type ImageNode = z.infer<typeof ImageNodeSchema>;

export const TypographyTokenSchema = z.object({
  fontFamily: z.string(),
  fontSize: z.number().positive(),
  fontWeight: z.union([z.number().int().min(100).max(900), z.string()]),
  lineHeight: z.number().positive(),
  letterSpacing: z.number().default(0),
});
export type TypographyToken = z.infer<typeof TypographyTokenSchema>;

export const DukaTokensSchema = z.object({
  colors: z.record(z.string(), ColorValueSchema).default({}),
  typography: z.record(z.string(), TypographyTokenSchema).default({}),
  radii: z.record(z.string(), z.number().min(0)).default({}),
  spacing: z.record(z.string(), z.number().min(0)).default({}),
  shadows: z.record(z.string(), EffectSchema).default({}),
});
export type DukaTokens = z.infer<typeof DukaTokensSchema>;

export const ViewportSchema = z.object({
  x: z.number().default(0),
  y: z.number().default(0),
  zoom: z.number().positive().default(1),
});
export type Viewport = z.infer<typeof ViewportSchema>;

export const DukaPageSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  rootId: NodeIdSchema,
  viewport: ViewportSchema.default({ x: 0, y: 0, zoom: 1 }),
});
export type DukaPage = z.infer<typeof DukaPageSchema>;

export const DukaMetaSchema = z.object({
  name: z.string().min(1).default("Untitled"),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
  canvasBackground: ColorValueSchema.default("#111215"),
  activePageId: z.string().min(1),
});
export type DukaMeta = z.infer<typeof DukaMetaSchema>;

export const DukaDocumentSchema = z
  .object({
    schemaVersion: z.literal(DUKA_SCHEMA_VERSION),
    meta: DukaMetaSchema,
    tokens: DukaTokensSchema.default({
      colors: {},
      typography: {},
      radii: {},
      spacing: {},
      shadows: {},
    }),
    pages: z.array(DukaPageSchema).min(1),
    nodes: z.record(NodeIdSchema, DukaNodeSchema),
  })
  .superRefine((doc, ctx) => {
    const pageIds = new Set(doc.pages.map((p) => p.id));
    if (!pageIds.has(doc.meta.activePageId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["meta", "activePageId"],
        message: `activePageId "${doc.meta.activePageId}" does not match any page`,
      });
    }

    for (const page of doc.pages) {
      const rootNode = doc.nodes[page.rootId];
      if (!rootNode) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["pages"],
          message: `Page "${page.id}" references missing rootId "${page.rootId}"`,
        });
      } else if (rootNode.type !== "frame") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["pages"],
          message: `Page "${page.id}" rootId "${page.rootId}" must be a frame node`,
        });
      }
    }

    for (const [key, node] of Object.entries(doc.nodes)) {
      if (key !== node.id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["nodes", key],
          message: `Node map key "${key}" does not match node.id "${node.id}"`,
        });
      }
      if ("children" in node) {
        for (const childId of node.children) {
          if (!doc.nodes[childId]) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["nodes", key, "children"],
              message: `Node "${key}" references missing child "${childId}"`,
            });
          }
        }
      }
    }
  });

export type DukaDocument = z.infer<typeof DukaDocumentSchema>;

export function isContainerNode(
  node: DukaNode,
): node is FrameNode | GroupNode {
  return node.type === "frame" || node.type === "group";
}
