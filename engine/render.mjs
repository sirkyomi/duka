import {
  createCanvas,
  GlobalFonts,
  Path2D,
  loadImage,
  SvgExportFlag,
} from "@napi-rs/canvas";
import { fileURLToPath } from "node:url";
import {
  solvePageLayout,
  auditDesignDocument,
  exportNodeToSvg,
} from "@duka/schema";
import { wrapTextLines, renderNodeToContext } from "./renderer.ts";

globalThis.Path2D = Path2D;
for (const face of ["sans", "mono"]) {
  const pkg = "ibm-plex-" + face;
  for (const weight of [400, 500, 600, 700]) {
    const file = import.meta.resolve(
      "@fontsource/" +
        pkg +
        "/files/" +
        pkg +
        "-latin-" +
        weight +
        "-normal.woff",
    );
    if (
      !GlobalFonts.registerFromPath(
        fileURLToPath(file),
        face === "sans" ? "IBM Plex Sans" : "IBM Plex Mono",
      )
    )
      throw Error("Cannot register " + file);
  }
}

function drawFrame(doc, flag) {
  const root =
    doc.nodes[doc.pages.find((p) => p.id === doc.meta.activePageId).rootId];
  const [id] = root.children;
  if (root.children.length !== 1 || doc.nodes[id].type !== "frame")
    throw Error("Expected one top-level frame");
  const layout = solvePageLayout(doc, doc.meta.activePageId);
  const box = layout.get(id);
  if (
    !box ||
    !doc.nodes[id].visible ||
    !(
      box.width >= 1 &&
      box.height >= 1 &&
      box.width <= 4096 &&
      box.height <= 4096
    )
  )
    throw Error("Visible frame must be 1–4096 px per side");
  const canvas = createCanvas(
    Math.ceil(box.width),
    Math.ceil(box.height),
    flag,
  );
  const ctx = canvas.getContext("2d");
  ctx.translate(-box.x, -box.y);
  renderNodeToContext(ctx, doc, id, layout, 1);
  return { canvas, ctx, id, layout };
}

// Reuse the PNG drawing commands, including text wrapping, clipping and
// clamped quadratic corners. Outlines avoid font substitution in SVG images.
export function overviewView(doc) {
  const { canvas, id } = drawFrame(doc, SvgExportFlag.ConvertTextToPaths);
  const { width, height } = canvas;
  // Skia emits intrinsic dimensions only. A viewBox scales the drawing too.
  const svg = canvas
    .getContent()
    .toString()
    .replace("<svg ", `<svg viewBox="0 0 ${width} ${height}" `);
  return { name: doc.nodes[id].name, width, height, svg };
}

export function render(doc) {
  const { canvas, ctx, id, layout } = drawFrame(doc);
  return {
    png: canvas.toBuffer("image/png"),
    svg: exportNodeToSvg(doc, id),
    audit: {
      ...auditDesignDocument(doc, { nodeId: id }),
      geometry: geometry(doc, layout, ctx),
    },
  };
}

export async function sheet(items) {
  const canvas = createCanvas(1000, Math.ceil(items.length / 2) * 350);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#eff1f4";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const [index, item] of items.entries()) {
    const img = await loadImage(item.png);
    const scale = Math.min(460 / img.width, 274 / img.height);
    const x = 20 + (index % 2) * 500,
      y = 18 + Math.floor(index / 2) * 350;
    ctx.drawImage(
      img,
      x + (460 - img.width * scale) / 2,
      y,
      img.width * scale,
      img.height * scale,
    );
    ctx.fillStyle = "#172033";
    ctx.font = "500 17px IBM Plex Sans";
    ctx.fillText(item.caption, x, y + 307, 460);
  }
  return canvas.toBuffer("image/png");
}

// These are review hints: deliberate overlays and rotated layers need visual review.
function geometry(doc, layout, ctx) {
  const hints = [];
  for (const node of Object.values(doc.nodes)) {
    const box = layout.get(node.id);
    if (!node.visible || !box) continue;
    if (node.type === "text") {
      ctx.font =
        node.fontWeight +
        " " +
        node.fontSize +
        "px " +
        node.fontFamily +
        ", Inter, sans-serif";
      const lines = wrapTextLines(ctx, node.content, box.width, true);
      if (
        lines.length * node.lineHeight * node.fontSize > box.height + 1 ||
        lines.some((s) => ctx.measureText(s).width > box.width + 1)
      )
        hints.push({ type: "text-overflow", id: node.id });
    }
    const texts = [];
    for (const id of node.children ?? []) {
      const child = layout.get(id);
      if (!child || !doc.nodes[id].visible) continue;
      if (
        node.clipContent &&
        !doc.pages.some((p) => p.rootId === node.id) &&
        (child.x < box.x ||
          child.y < box.y ||
          child.maxX > box.maxX ||
          child.maxY > box.maxY)
      )
        hints.push({ type: "clipping", id });
      if (doc.nodes[id].type === "text") {
        const other = texts.find(
          (t) =>
            t.x < child.maxX &&
            t.maxX > child.x &&
            t.y < child.maxY &&
            t.maxY > child.y,
        );
        if (other) hints.push({ type: "text-overlap", id, other: other.id });
        texts.push({ ...child, id });
      }
    }
  }
  return hints;
}
