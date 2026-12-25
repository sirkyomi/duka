import {
  createCanvas,
  GlobalFonts,
  Path2D, PathOp, FillType, StrokeCap, StrokeJoin,
  loadImage,
  SvgExportFlag,
} from "@napi-rs/canvas";
import { fileURLToPath } from "node:url";
import {
  solvePageLayout,
  auditDesignDocument,
  exportNodeToSvg,
} from "@duka/schema";
import {
  tracePolygon, traceRoundedRect, normalizeCornerRadius,
  bundledFontName, bundledFonts, canvasTextFont, wrapTextLines, renderNodeToContext,
} from "./renderer.ts";
import { decodeEmbeddedImage } from "./images.mjs";

globalThis.Path2D = Path2D;
for (const { pkg, family, weights } of bundledFonts) {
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
    if (!GlobalFonts.registerFromPath(fileURLToPath(file), bundledFontName(family, weight)))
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

function frameLayout(doc) {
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
  return { id, layout, box };
}

// Use the same layout as rendering without building an unused vector image.
export function previewGeometry(doc, opaqueImages = false) {
  const { id, layout, box } = frameLayout(doc);
  return {
    width: Math.ceil(box.width),
    height: Math.ceil(box.height),
    boxes: layoutBoxes(doc, id, layout, opaqueImages),
  };
}

function drawFrame(doc, flag) {
  const { id, layout, box } = frameLayout(doc);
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
  return { canvas, ctx, id, layout, effects, images };
}

// Intersect a convex selection polygon with the visible part of its parent.
function crop(points, boundary) {
  if (!boundary.length) return [];
  for (let i=0; i<boundary.length && points.length; i++) {
    const [x,y]=boundary[i], [u,v]=boundary[(i+1)%boundary.length];
    const side=([a,b])=>(u-x)*(b-y)-(v-y)*(a-x);
    const out=[];
    let prev=points.at(-1), before=side(prev);
    for(const point of points) {
      const after=side(point);
      if ((before<0)!==(after<0)) {
        const ratio=before/(before-after);
        out.push(prev.map((n,j)=>n+ratio*(point[j]-n)));
      }
      if(after>=0) out.push(point);
      prev=point;
      before=after;
    }
    points=out;
  }
  return points;
}

// Curved hit areas use the same local paths as the renderer. Rectangular
// layers retain the compact polygon representation unless clipped by a curve.
function localOutline(node, w, h) {
  const shape = new Path2D();
  switch (node.type) {
    case "ellipse":
      shape.ellipse(w/2, h/2, Math.max(.5,w/2), Math.max(.5,h/2), 0, 0, 2*Math.PI);
      break;
    case "polygon":
      tracePolygon(shape, {x:0, y:0, width:w, height:h}, node.sides);
      break;
    case "line": {
      const x=node.x2<0?w:0, y=node.y2<0?h:0;
      const line=new Path2D();
      line.moveTo(x,y);
      line.lineTo(x+node.x2,y+node.y2);
      const strokes=node.strokes.length ? node.strokes : [{width:2,cap:"round",join:"round"}];
      for(const stroke of strokes) {
        const key=value=>value[0].toUpperCase()+value.slice(1);
        shape.op(new Path2D(line).stroke({
          width:Math.max(1,stroke.width),cap:StrokeCap[key(stroke.cap)],join:StrokeJoin[key(stroke.join)]
        }),PathOp.Union);
      }
      break;
    }
    case "path": {
      if (!node.d.trim()) return null;
      const path = new Path2D(node.d);
      if (node.fillRule === "evenodd") path.setFillType(FillType.EvenOdd);
      const result = node.fills.length ? new Path2D(path) : new Path2D();
      for (const stroke of node.strokes) {
        if (!stroke.width) continue;
        const key = value => value[0].toUpperCase()+value.slice(1);
        result.op(new Path2D(path).stroke({
          width: stroke.width, cap: StrokeCap[key(stroke.cap)], join: StrokeJoin[key(stroke.join)]
        }), PathOp.Union);
      }
      return result;
    }
    default: {
      if (!node.cornerRadius) return null;
      const radii = normalizeCornerRadius(node.cornerRadius);
      if (!radii.some(r=>r>0)) return null;
      traceRoundedRect(shape, 0, 0, w, h, radii);
    }
  }
  return shape;
}

function boundary(points) {
  const path = new Path2D();
  path.moveTo(...points[0]);
  for (const point of points.slice(1)) path.lineTo(...point);
  path.closePath();
  return path;
}

// A compact optional alpha plane supplements the vector outline. Reuse the
// renderer for image fitting, inherited rotations and arbitrary dash patterns.
function pixelCoverage(doc, layout, frame, opaqueImages) {
  let remaining = 4096 * 4096;
  return (node, parent, path, polygon) => {
    const image = node.type === "image";
    if (image && opaqueImages === true && node.objectFit !== "contain" && node.opacity > 0) return;
    if (!image && !(["line","path","rect","ellipse","polygon"].includes(node.type)
        && node.strokes.some(s => s.dashPattern?.some(n => n > 0)))) return;
    const [left, top, right, bottom] = (path ?? boundary(polygon)).getBounds();
    const x = Math.max(0, Math.floor(left)), y = Math.max(0, Math.floor(top));
    const width = Math.ceil(Math.min(right, frame.width)) - x;
    const height = Math.ceil(Math.min(bottom, frame.height)) - y;
    const count = width * height;
    if (!(width > 0 && height > 0 && count <= remaining)) return;
    remaining -= count;
    const ctx = createCanvas(width, height).getContext("2d");
    const [e,f] = parent([0,0]), [a,b] = parent([1,0]), [c,d] = parent([0,1]);
    ctx.transform(a-e, b-f, c-e, d-f, e-x, f-y);
    ctx.translate(-frame.x, -frame.y);
    const images = image ? new Map([[node.src, decodeEmbeddedImage(node.src).image]]) : undefined;
    renderNodeToContext(ctx, doc, node.id, layout, 1, images);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    const bits = Buffer.alloc(Math.ceil(count / 8));
    let visible = 0;
    for (let i=0; i<count; i++) {
      if (!pixels[i*4+3]) continue;
      bits[i>>3] |= 1 << (i & 7);
      visible++;
    }
    if (visible !== count) return { x, y, width, height, bits: bits.toString("base64") };
  };
}

function layoutBoxes(doc, rootId, layout, opaqueImages) {
  const frameBox = layout.get(rootId);
  if (!frameBox) return [];
  const boxes = [];
  const coverage = pixelCoverage(doc, layout, frameBox, opaqueImages);
  function visit(nodeId, depth, parent, clip, curvedClip) {
    const node = doc.nodes[nodeId];
    const box = layout.get(nodeId);
    if (!node?.visible || !box || !clip.length) return;
    const x = box.x - frameBox.x, y = box.y - frameBox.y;
    const w=box.width,h=box.height;
    const cx=x+w/2,cy=y+h/2;
    const angle=node.rotation*Math.PI/180;
    const c=Math.cos(angle), s=Math.sin(angle);
    const transform=angle ? ([a,b])=>parent([cx+c*(a-cx)-s*(b-cy),cy+s*(a-cx)+c*(b-cy)]) : parent;
    const polygon=crop([[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(transform),clip);
    const area=polygon.reduce((sum,[a,b],i)=>{const [u,v]=polygon[(i+1)%polygon.length];return sum+a*v-b*u},0);
    let childClip = curvedClip;
    if (w>0 && h>0 && area>0.00001) {
      const shape = localOutline(node,w,h);
      let hit, path;
      if (shape || curvedClip) {
        if (shape) {
          const [e,f]=transform([x,y]), [u,v]=transform([x+1,y]), [r,t]=transform([x,y+1]);
          path=shape.transform({a:u-e,b:v-f,c:r-e,d:t-f,e,f});
          path.op(curvedClip ?? boundary(clip),PathOp.Intersect);
        } else {
          path=boundary(polygon).op(curvedClip,PathOp.Intersect);
        }
        hit={d:path.toSVGString(),rule:path.getFillType()===FillType.EvenOdd?"evenodd":"nonzero"};
        if(node.clipContent) childClip=path;
      }
      if (!hit || hit.d) boxes.push({
        hit,
        coverage: coverage(node, parent, path, polygon),
        id:node.id,name:node.name||node.id,type:node.type,
        x:Math.round(x*100)/100,y:Math.round(y*100)/100,
        width:Math.round(w*100)/100,height:Math.round(h*100)/100,depth,
        polygon:polygon.map(point=>point.map(n=>Math.round(n*100)/100)),
      });
    }
    for (const childId of node.children ?? [])
      visit(childId,depth+1,transform,node.clipContent?polygon:clip,childClip);
  }
  const {width:w,height:h}=frameBox;
  visit(rootId,0,p=>p,[[0,0],[w,0],[w,h],[0,h]]);
  return boxes;
}

// Reuse the PNG drawing commands, including text wrapping, clipping and
// clamped quadratic corners. Outlines avoid font substitution in SVG images.
export function renderPreviewSvg(doc) {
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
  return { id, layout, width, height, svg };
}

export function overviewView(doc) {
  const { id, layout, width, height, svg } = renderPreviewSvg(doc);
  return {
    name: doc.nodes[id].name,
    width,
    height,
    svg,
    boxes: layoutBoxes(doc, id, layout),
  };
}

// Inspect decoded sources only at save time. A single optional revision hint
// keeps ordinary photo projects from decoding every image on each open.
function opaqueSources(images) {
  if (!images.size) return;
  let budget = 4_194_304;
  for (const image of images.values()) {
    const { width, height } = image;
    budget -= width * height;
    if (budget < 0) return;
    const ctx = createCanvas(width, height).getContext("2d");
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    for (let i=3; i<pixels.length; i+=4) if (pixels[i] !== 255) return;
  }
  return true;
}

export function render(doc, inspectImages = false) {
  const { canvas, ctx, id, layout, images } = drawFrame(doc);
  return {
    opaqueImages: inspectImages ? opaqueSources(images) : undefined,
    png: canvas.toBuffer("image/png"),
    svg: exportNodeToSvg(doc, id),
    audit: {
      ...auditDesignDocument(doc, { nodeId: id }),
      geometry: geometry(doc, layout, ctx),
    },
  };
}

export async function thumbnail(png) {
  const img = await loadImage(png);
  const scale = Math.min(1, 480 / img.width, 420 / img.height);
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));
  const canvas = createCanvas(width, height);
  canvas.getContext("2d").drawImage(img, 0, 0, width, height);
  return canvas.toBuffer("image/png").toString("base64");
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
      ctx.font = canvasTextFont(node.fontSize, node.fontFamily, node.fontWeight);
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
