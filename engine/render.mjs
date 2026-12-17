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
import { decodeEmbeddedImage } from "./images.mjs";

globalThis.Path2D = Path2D;
const BUNDLED_FONTS = [
  { pkg: "ibm-plex-sans", family: "IBM Plex Sans", weights: [400, 500, 600, 700] },
  { pkg: "ibm-plex-mono", family: "IBM Plex Mono", weights: [400, 500, 600, 700] },
  { pkg: "instrument-serif", family: "Instrument Serif", weights: [400] },
  { pkg: "plus-jakarta-sans", family: "Plus Jakarta Sans", weights: [400, 500, 600, 700] },
];
for (const { pkg, family, weights } of BUNDLED_FONTS) {
  for (const weight of weights) {
    const file = import.meta.resolve(
      "@fontsource/" +
        pkg +
        "/files/" +
        pkg +
        "-latin-" +
        weight +
        "-normal.woff",
    );
    if (!GlobalFonts.registerFromPath(fileURLToPath(file), family))
      throw Error("Cannot register " + file);
  }
}

const swatch = createCanvas(1, 1).getContext("2d");
const DRAW_METHODS = new Set([
  "fill",
  "stroke",
  "fillText",
  "strokeText",
  "fillRect",
  "strokeRect",
  "drawImage",
]);

function parseColor(value) {
  const text = String(value);
  swatch.fillStyle = "#010203";
  swatch.fillStyle = text;
  if (swatch.fillStyle === "#010203") {
    swatch.fillStyle = "#040506";
    swatch.fillStyle = text;
    if (swatch.fillStyle === "#040506") return null;
  }
  const normalized = swatch.fillStyle;
  if (normalized.startsWith("#")) return { color: normalized, opacity: 1 };
  const match = normalized.match(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([^)]+)\)$/);
  return match
    ? {
        color: `rgb(${match[1]},${match[2]},${match[3]})`,
        opacity: Number(match[4]),
      }
    : null;
}

function parseBlur(value) {
  const text = String(value).trim();
  if (text === "none") return 0;
  const match = text.match(/^blur\(\s*([+-]?(?:\d+\.?\d*|\.\d+))px\s*\)$/);
  if (!match) return null;
  const radius = Number(match[1]);
  return Number.isFinite(radius) && radius >= 0 ? radius : null;
}

// Skia's SVG backend drops Canvas blur filters and emits unblurred shadows.
// Keep vector geometry intact and attach equivalent SVG filter primitives.
function svgEffects(ctx, width, height) {
  let state = {
    filter: "none",
    blur: 0,
    shadowColor: "rgba(0, 0, 0, 0)",
    shadow: null,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    shadowBlur: 0,
  };
  const stack = [];
  const defs = new Map();

  function activeFilterId() {
    const hasShadow =
      state.shadow &&
      state.shadow.opacity > 0 &&
      (state.shadowBlur > 0 ||
        state.shadowOffsetX !== 0 ||
        state.shadowOffsetY !== 0);
    const hasBlur = state.blur > 0;
    if (!hasBlur && !hasShadow) return null;

    const blur = hasBlur ? state.blur : 0;
    const sh = hasShadow
      ? {
          color: state.shadow.color,
          opacity: state.shadow.opacity,
          dx: state.shadowOffsetX,
          dy: state.shadowOffsetY,
          sigma: state.shadowBlur / 2,
        }
      : null;
    const key = JSON.stringify([blur, sh]);
    if (defs.has(key)) return defs.get(key).id;

    const id = defs.size + 1;
    const padX = Math.ceil(
      3 * (blur + (sh ? sh.sigma : 0)) + (sh ? Math.abs(sh.dx) : 0),
    );
    const padY = Math.ceil(
      3 * (blur + (sh ? sh.sigma : 0)) + (sh ? Math.abs(sh.dy) : 0),
    );
    const parts = [];
    if (blur > 0 && !sh) {
      parts.push(`<feGaussianBlur stdDeviation="${blur}"/>`);
    } else {
      let src = "SourceGraphic";
      let alphaSrc = "SourceAlpha";
      if (blur > 0) {
        parts.push(
          `<feGaussianBlur in="SourceGraphic" stdDeviation="${blur}" result="g"/>`,
        );
        src = "g";
        alphaSrc = "g";
      }
      let offsetIn = alphaSrc;
      if (sh.sigma > 0) {
        parts.push(
          `<feGaussianBlur in="${alphaSrc}" stdDeviation="${sh.sigma}" result="b"/>`,
        );
        offsetIn = "b";
      }
      parts.push(
        `<feOffset in="${offsetIn}" dx="${sh.dx}" dy="${sh.dy}" result="o"/>`,
      );
      const op = sh.opacity < 1 ? ` flood-opacity="${sh.opacity}"` : "";
      parts.push(`<feFlood flood-color="${sh.color}"${op} result="c"/>`);
      parts.push(`<feComposite in="c" in2="o" operator="in" result="s"/>`);
      parts.push(
        `<feMerge><feMergeNode in="s"/><feMergeNode in="${src}"/></feMerge>`,
      );
    }
    const xml = `<filter id="duka_fx_${id}" filterUnits="userSpaceOnUse" x="${-padX}" y="${-padY}" width="${width + 2 * padX}" height="${height + 2 * padY}" color-interpolation-filters="sRGB">${parts.join("")}</filter>`;
    defs.set(key, { id, xml });
    return id;
  }

  function mark(tag) {
    ctx.save();
    ctx.resetTransform();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#010203";
    ctx.fillRect(0, 0, width, height);
    ctx.annotateLinkUrl(0, 0, width, height, tag);
    ctx.restore();
  }

  const proxy = new Proxy(ctx, {
    get(target, prop) {
      if (prop === "filter") return state.filter;
      if (prop === "shadowColor") return state.shadowColor;
      if (prop === "shadowOffsetX") return state.shadowOffsetX;
      if (prop === "shadowOffsetY") return state.shadowOffsetY;
      if (prop === "shadowBlur") return state.shadowBlur;
      if (prop === "save") {
        return () => {
          stack.push({ ...state });
          target.save();
        };
      }
      if (prop === "restore") {
        return () => {
          if (stack.length) state = stack.pop();
          target.restore();
        };
      }
      const value = target[prop];
      if (typeof value !== "function") return value;
      if (DRAW_METHODS.has(prop)) {
        return (...args) => {
          const filterId = target.globalAlpha > 0 ? activeFilterId() : null;
          if (!filterId) return value.apply(target, args);
          mark(`duka-fx:open:${filterId}`);
          try {
            return value.apply(target, args);
          } finally {
            mark(`duka-fx:close:${filterId}`);
          }
        };
      }
      return value.bind(target);
    },
    set(target, prop, value) {
      if (prop === "filter") {
        const blur = parseBlur(value);
        if (blur !== null) {
          state.blur = blur;
          state.filter = blur > 0 ? `blur(${blur}px)` : "none";
        }
        return true;
      }
      if (prop === "shadowColor") {
        const parsed = parseColor(value);
        if (parsed) {
          state.shadow = parsed;
          state.shadowColor = String(value);
        }
        return true;
      }
      if (prop === "shadowOffsetX" || prop === "shadowOffsetY") {
        const n = Number(value);
        if (Number.isFinite(n)) state[prop] = n;
        return true;
      }
      if (prop === "shadowBlur") {
        const n = Number(value);
        if (Number.isFinite(n) && n >= 0) state.shadowBlur = n;
        return true;
      }
      target[prop] = value;
      return true;
    },
  });

  function apply(svg) {
    if (!defs.size) return svg;
    const used = new Set();
    const marker = new RegExp(
      `<rect fill="#010203" width="${width}" height="${height}"\\/>\\s*<a xlink:href="duka-fx:(open|close):(\\d+)">\\s*<[^>]+\\/>\\s*<\\/a>`,
      "g",
    );
    const wrapped = svg.replace(marker, (_, kind, id) => {
      if (kind === "open") {
        used.add(Number(id));
        return `<g filter="url(#duka_fx_${id})">`;
      }
      return "</g>";
    });
    if (wrapped.includes("duka-fx:"))
      throw Error("Unmatched SVG effect marker");
    if (!used.size) return wrapped;
    const filterDefs = `<defs>${[...defs.values()]
      .filter((d) => used.has(d.id))
      .map((d) => d.xml)
      .join("")}</defs>`;
    return wrapped.replace(/(<svg\b[^>]*[^/]>)/, `$1\n\t${filterDefs}`);
  }

  return { ctx: proxy, apply };
}

function collectImages(doc) {
  const images = new Map();
  for (const node of Object.values(doc.nodes)) {
    if (node.type === "image" && node.visible && !images.has(node.src)) {
      images.set(node.src, decodeEmbeddedImage(node.src).image);
    }
  }
  return images;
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
  const images = collectImages(doc);
  const canvas = createCanvas(
    Math.ceil(box.width),
    Math.ceil(box.height),
    flag,
  );
  const ctx = canvas.getContext("2d");
  const effects = flag ? svgEffects(ctx, canvas.width, canvas.height) : null;
  ctx.translate(-box.x, -box.y);
  renderNodeToContext(effects ? effects.ctx : ctx, doc, id, layout, 1, images);
  return { canvas, ctx, id, layout, effects };
}

function layoutBoxes(doc, rootId, layout) {
  const frameBox = layout.get(rootId);
  if (!frameBox) return [];
  const boxes = [];
  function visit(nodeId, depth) {
    const node = doc.nodes[nodeId];
    if (!node || !node.visible) return;
    const box = layout.get(nodeId);
    if (box && box.width > 0 && box.height > 0) {
      const x = box.x - frameBox.x;
      const y = box.y - frameBox.y;
      if (
        x + box.width > 0 &&
        y + box.height > 0 &&
        x < frameBox.width &&
        y < frameBox.height
      ) {
        boxes.push({
          id: node.id,
          name: node.name || node.id,
          type: node.type,
          x: Math.round(x * 100) / 100,
          y: Math.round(y * 100) / 100,
          width: Math.round(box.width * 100) / 100,
          height: Math.round(box.height * 100) / 100,
          depth,
        });
      }
    }
    for (const childId of node.children ?? []) {
      visit(childId, depth + 1);
    }
  }
  visit(rootId, 0);
  return boxes;
}

// Reuse the PNG drawing commands, including text wrapping, clipping and
// clamped quadratic corners. Outlines avoid font substitution in SVG images.
export function overviewView(doc) {
  const { canvas, id, layout, effects } = drawFrame(
    doc,
    SvgExportFlag.ConvertTextToPaths,
  );
  const { width, height } = canvas;
  // Skia emits intrinsic dimensions only. A viewBox scales the drawing too.
  const svg = effects.apply(
    canvas
      .getContent()
      .toString()
      .replace("<svg ", `<svg viewBox="0 0 ${width} ${height}" `),
  );
  return {
    name: doc.nodes[id].name,
    width,
    height,
    svg,
    boxes: layoutBoxes(doc, id, layout),
  };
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
