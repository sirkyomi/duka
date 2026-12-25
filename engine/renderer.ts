import {
  resolveColorToken,
  type CornerRadius,
  type DukaDocument,
  type DukaNode,
  type DukaTokens,
  type Fill,
  type NodeId,
  type Viewport,
} from "@duka/schema";
import type { LayoutBox as WorldBounds } from "@duka/schema";
export type RenderImage = CanvasImageSource & {
  readonly width: number;
  readonly height: number;
};
const makeBounds = (x: number, y: number, width: number, height: number) => ({
  x,
  y,
  width,
  height,
  minX: x,
  minY: y,
  maxX: x + width,
  maxY: y + height,
});
export function resolveColor(color: string, tokens: DukaTokens): string {
  return resolveColorToken(color, tokens);
}

export function normalizeCornerRadius(
  radius: CornerRadius | undefined,
): [number, number, number, number] {
  if (radius === undefined) return [0, 0, 0, 0];
  if (typeof radius === "number") return [radius, radius, radius, radius];
  return radius;
}

type Outline = Pick<Path2D, "moveTo" | "lineTo" | "quadraticCurveTo" | "closePath"> & { beginPath?(): void };
export function traceRoundedRect(
  ctx: Outline,
  x: number,
  y: number,
  w: number,
  h: number,
  radii: [number, number, number, number],
): void {
  const maxR = Math.min(w / 2, h / 2);
  const [tl, tr, br, bl] = radii.map((r) => Math.max(0, Math.min(r, maxR)));
  ctx.beginPath?.();
  ctx.moveTo(x + tl, y);
  ctx.lineTo(x + w - tr, y);
  if (tr > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
  ctx.lineTo(x + w, y + h - br);
  if (br > 0) ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  ctx.lineTo(x + bl, y + h);
  if (bl > 0) ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
  ctx.lineTo(x, y + tl);
  if (tl > 0) ctx.quadraticCurveTo(x, y, x + tl, y);
  ctx.closePath();
}

export function tracePolygon(ctx: Outline, bounds: Pick<WorldBounds, "x" | "y" | "width" | "height">, count: number) {
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  const rx = bounds.width / 2;
  const ry = bounds.height / 2;
  const sides = Math.max(3, count);
  ctx.beginPath?.();
  for (let i = 0; i < sides; i++) {
    const angle = (i * 2 * Math.PI) / sides - Math.PI / 2;
    const px = cx + rx * Math.cos(angle);
    const py = cy + ry * Math.sin(angle);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function createFillStyle(
  ctx: CanvasRenderingContext2D,
  fill: Fill,
  tokens: DukaTokens,
  bounds: WorldBounds,
): string | CanvasGradient {
  if (fill.type === "solid") {
    return resolveColor(fill.color, tokens);
  }
  if (fill.type === "linear-gradient") {
    const rad = ((fill.angle - 90) * Math.PI) / 180;
    const cx = bounds.x + bounds.width / 2;
    const cy = bounds.y + bounds.height / 2;
    const halfDiag = Math.hypot(bounds.width, bounds.height) / 2;
    const grad = ctx.createLinearGradient(
      cx - Math.cos(rad) * halfDiag,
      cy - Math.sin(rad) * halfDiag,
      cx + Math.cos(rad) * halfDiag,
      cy + Math.sin(rad) * halfDiag,
    );
    for (const stop of fill.stops) {
      grad.addColorStop(stop.offset, resolveColor(stop.color, tokens));
    }
    return grad;
  }
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  const r = Math.max(bounds.width, bounds.height) / 2;
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, r));
  for (const stop of fill.stops) {
    grad.addColorStop(stop.offset, resolveColor(stop.color, tokens));
  }
  return grad;
}

function applyEffects(
  ctx: CanvasRenderingContext2D,
  node: DukaNode,
  tokens: DukaTokens,
): void {
  for (const effect of node.effects) {
    if (!effect.visible) continue;
    if (effect.type === "drop-shadow") {
      ctx.shadowColor = resolveColor(effect.color, tokens);
      ctx.shadowOffsetX = effect.offsetX;
      ctx.shadowOffsetY = effect.offsetY;
      ctx.shadowBlur = effect.blur;
    } else if (effect.type === "layer-blur") {
      ctx.filter = `blur(${effect.radius}px)`;
    }
  }
}

export const bundledFonts = [
  { pkg: "ibm-plex-sans", family: "IBM Plex Sans", weights: [400, 500, 600, 700] },
  { pkg: "ibm-plex-mono", family: "IBM Plex Mono", weights: [400, 500, 600, 700] },
  { pkg: "instrument-serif", family: "Instrument Serif", weights: [400] },
  { pkg: "plus-jakarta-sans", family: "Plus Jakarta Sans", weights: [400, 500, 600, 700] },
];

export function bundledFontName(family: string, weight: number): string {
  return `Duka ${family} ${weight}`;
}

export function canvasTextFont(size: number, family: string, weight: number | string): string {
  const first = family.split(",")[0].trim().replace(/^["']|["']$/g, "");
  const bundled = bundledFonts.find((font) => font.family.toLowerCase() === first.toLowerCase());
  if (!bundled) return `${weight} ${size}px ${family}, Inter, sans-serif`;

  const requested = weight === "bold" ? 700 : Number(weight) || 400;
  const available = bundled.weights.reduce((nearest, option) =>
    Math.abs(option - requested) < Math.abs(nearest - requested) ? option : nearest,
  );
  // Each static face has its own alias in @napi-rs/canvas. Registering them under
  // one alias can make the canvas use the last registered face for all four CSS
  // weights. In the browser, @fontsource CSS registers real font weights.
  const isBrowser =
    typeof window !== "undefined" && typeof document !== "undefined";
  if (isBrowser) {
    return `${available} ${size}px "${bundled.family}", Inter, sans-serif`;
  }
  return `400 ${size}px "${bundledFontName(bundled.family, available)}", Inter, sans-serif`;
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  wrap: boolean,
): string[] {
  const paragraphs = text.split("\n");
  if (!wrap || maxWidth <= 0) return paragraphs;

  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(" ");
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) {
        lines.push(current);
        current = "";
      }
      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
        continue;
      }
      // Long identifiers and URLs still need to fit. Keep accents and emoji
      // together so breaks never split a visible character.
      for (const { segment } of graphemes.segment(word)) {
        if (current && ctx.measureText(current + segment).width > maxWidth) {
          lines.push(current);
          current = "";
        }
        current += segment;
      }
    }
    lines.push(current);
  }
  return lines;
}

function drawNode(
  ctx: CanvasRenderingContext2D,
  doc: DukaDocument,
  nodeId: NodeId,
  boundsMap: Map<NodeId, WorldBounds>,
  viewport: Viewport,
  isTopLevel: boolean,
  visited: Set<NodeId>,
  captionColor = "#adb8b7",
  images?: ReadonlyMap<string, RenderImage>,
): void {
  if (visited.has(nodeId)) return;
  visited.add(nodeId);

  const node = doc.nodes[nodeId];
  if (!node || !node.visible) return;
  const bounds = boundsMap.get(nodeId);
  if (!bounds) return;

  ctx.save();
  ctx.globalAlpha *= node.opacity;

  if (node.rotation !== 0) {
    const cx = bounds.x + bounds.width / 2;
    const cy = bounds.y + bounds.height / 2;
    ctx.translate(cx, cy);
    ctx.rotate((node.rotation * Math.PI) / 180);
    ctx.translate(-cx, -cy);
  }

  applyEffects(ctx, node, doc.tokens);

  switch (node.type) {
    case "frame": {
      const radii = normalizeCornerRadius(node.cornerRadius);
      traceRoundedRect(
        ctx,
        bounds.x,
        bounds.y,
        bounds.width,
        bounds.height,
        radii,
      );
      for (const fill of node.fills) {
        ctx.save();
        ctx.globalAlpha *= fill.opacity;
        ctx.fillStyle = createFillStyle(ctx, fill, doc.tokens, bounds);
        ctx.fill();
        ctx.restore();
      }
      ctx.shadowColor = "transparent";
      ctx.filter = "none";
      for (const stroke of node.strokes) {
        if (stroke.width <= 0) continue;
        ctx.save();
        ctx.globalAlpha *= stroke.opacity;
        ctx.strokeStyle = resolveColor(stroke.color, doc.tokens);
        ctx.lineWidth = stroke.width;
        if (stroke.dashPattern) ctx.setLineDash(stroke.dashPattern);
        ctx.stroke();
        ctx.restore();
      }

      if (isTopLevel) {
        ctx.save();
        ctx.fillStyle = captionColor;
        ctx.font = canvasTextFont(Math.max(10, 12 / viewport.zoom), "IBM Plex Sans", 500);
        ctx.textBaseline = "bottom";
        ctx.fillText(node.name, bounds.x, bounds.y - 6 / viewport.zoom);
        ctx.restore();
      }

      if (node.clipContent) {
        ctx.save();
        traceRoundedRect(
          ctx,
          bounds.x,
          bounds.y,
          bounds.width,
          bounds.height,
          radii,
        );
        ctx.clip();
        for (const childId of node.children) {
          drawNode(
            ctx,
            doc,
            childId,
            boundsMap,
            viewport,
            false,
            visited,
            captionColor,
            images,
          );
        }
        ctx.restore();
      } else {
        for (const childId of node.children) {
          drawNode(
            ctx,
            doc,
            childId,
            boundsMap,
            viewport,
            false,
            visited,
            captionColor,
            images,
          );
        }
      }
      break;
    }

    case "group": {
      for (const childId of node.children) {
        drawNode(
          ctx,
          doc,
          childId,
          boundsMap,
          viewport,
          false,
          visited,
          captionColor,
          images,
        );
      }
      break;
    }

    case "rect": {
      const radii = normalizeCornerRadius(node.cornerRadius);
      traceRoundedRect(
        ctx,
        bounds.x,
        bounds.y,
        bounds.width,
        bounds.height,
        radii,
      );
      for (const fill of node.fills) {
        ctx.save();
        ctx.globalAlpha *= fill.opacity;
        ctx.fillStyle = createFillStyle(ctx, fill, doc.tokens, bounds);
        ctx.fill();
        ctx.restore();
      }
      ctx.shadowColor = "transparent";
      ctx.filter = "none";
      for (const stroke of node.strokes) {
        if (stroke.width <= 0) continue;
        ctx.save();
        ctx.globalAlpha *= stroke.opacity;
        ctx.strokeStyle = resolveColor(stroke.color, doc.tokens);
        ctx.lineWidth = stroke.width;
        if (stroke.dashPattern) ctx.setLineDash(stroke.dashPattern);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }

    case "ellipse": {
      ctx.beginPath();
      ctx.ellipse(
        bounds.x + bounds.width / 2,
        bounds.y + bounds.height / 2,
        Math.max(0.5, bounds.width / 2),
        Math.max(0.5, bounds.height / 2),
        0,
        0,
        Math.PI * 2,
      );
      for (const fill of node.fills) {
        ctx.save();
        ctx.globalAlpha *= fill.opacity;
        ctx.fillStyle = createFillStyle(ctx, fill, doc.tokens, bounds);
        ctx.fill();
        ctx.restore();
      }
      ctx.shadowColor = "transparent";
      ctx.filter = "none";
      for (const stroke of node.strokes) {
        if (stroke.width <= 0) continue;
        ctx.save();
        ctx.globalAlpha *= stroke.opacity;
        ctx.strokeStyle = resolveColor(stroke.color, doc.tokens);
        ctx.lineWidth = stroke.width;
        if (stroke.dashPattern) ctx.setLineDash(stroke.dashPattern);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }

    case "polygon": {
      tracePolygon(ctx, bounds, node.sides);
      for (const fill of node.fills) {
        ctx.save();
        ctx.globalAlpha *= fill.opacity;
        ctx.fillStyle = createFillStyle(ctx, fill, doc.tokens, bounds);
        ctx.fill();
        ctx.restore();
      }
      for (const stroke of node.strokes) {
        if (stroke.width <= 0) continue;
        ctx.save();
        ctx.globalAlpha *= stroke.opacity;
        ctx.strokeStyle = resolveColor(stroke.color, doc.tokens);
        ctx.lineWidth = stroke.width;
        if (stroke.dashPattern) ctx.setLineDash(stroke.dashPattern);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }

    case "line": {
      const x1 = node.x2 >= 0 ? bounds.x : bounds.maxX;
      const y1 = node.y2 >= 0 ? bounds.y : bounds.maxY;
      const x2 = x1 + node.x2;
      const y2 = y1 + node.y2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      const strokes =
        node.strokes.length > 0
          ? node.strokes
          : [
              {
                color: "#E4E4E7",
                width: 2,
                opacity: 1,
                cap: "round" as const,
                join: "round" as const,
              },
            ];
      for (const stroke of strokes) {
        ctx.save();
        ctx.globalAlpha *= stroke.opacity;
        ctx.strokeStyle = resolveColor(stroke.color, doc.tokens);
        ctx.lineWidth = Math.max(1, stroke.width);
        ctx.lineCap = stroke.cap;
        ctx.lineJoin = stroke.join;
        if ("dashPattern" in stroke && stroke.dashPattern) {
          ctx.setLineDash(stroke.dashPattern);
        }
        ctx.stroke();
        ctx.restore();
      }
      break;
    }

    case "path": {
      if (node.d.trim()) {
        ctx.save();
        ctx.translate(bounds.x, bounds.y);
        const localBounds = makeBounds(0, 0, bounds.width, bounds.height);
        const p2d = new Path2D(node.d);
        for (const fill of node.fills) {
          ctx.save();
          ctx.globalAlpha *= fill.opacity;
          ctx.fillStyle = createFillStyle(ctx, fill, doc.tokens, localBounds);
          ctx.fill(p2d, node.fillRule);
          ctx.restore();
        }
        for (const stroke of node.strokes) {
          if (stroke.width <= 0) continue;
          ctx.save();
          ctx.globalAlpha *= stroke.opacity;
          ctx.strokeStyle = resolveColor(stroke.color, doc.tokens);
          ctx.lineWidth = stroke.width;
          ctx.lineCap = stroke.cap;
          ctx.lineJoin = stroke.join;
          if (stroke.dashPattern) ctx.setLineDash(stroke.dashPattern);
          ctx.stroke(p2d);
          ctx.restore();
        }
        ctx.restore();
      }
      break;
    }

    case "text": {
      const fillColor =
        node.fills[0]?.type === "solid"
          ? resolveColor(node.fills[0].color, doc.tokens)
          : "#F8FAFC";
      ctx.fillStyle = fillColor;
      ctx.font = canvasTextFont(node.fontSize, node.fontFamily, node.fontWeight);
      // SVG places its first tspan one em below y on the alphabetic baseline.
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = node.textAlign === "justify" ? "left" : node.textAlign;

      const lines = wrapTextLines(
        ctx,
        node.content,
        bounds.width,
        node.textSizing === "fixed" || bounds.width > 0,
      );
      const lineStep = node.fontSize * node.lineHeight;
      let textX = bounds.x;
      if (node.textAlign === "center") textX = bounds.x + bounds.width / 2;
      else if (node.textAlign === "right") textX = bounds.maxX;

      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], textX, bounds.y + node.fontSize + i * lineStep);
      }
      break;
    }

    case "image": {
      const radii = normalizeCornerRadius(node.cornerRadius);
      const hasRadius = radii.some((r) => r > 0);
      const hasFills = node.fills.length > 0;
      if (hasFills) {
        traceRoundedRect(
          ctx,
          bounds.x,
          bounds.y,
          bounds.width,
          bounds.height,
          radii,
        );
        for (const fill of node.fills) {
          ctx.save();
          ctx.globalAlpha *= fill.opacity;
          ctx.fillStyle = createFillStyle(ctx, fill, doc.tokens, bounds);
          ctx.fill();
          ctx.restore();
        }
      }

      const img = images?.get(node.src);
      if (
        img &&
        img.width > 0 &&
        img.height > 0 &&
        bounds.width > 0 &&
        bounds.height > 0
      ) {
        const iw = img.width;
        const ih = img.height;
        const bw = bounds.width;
        const bh = bounds.height;
        let sx = 0;
        let sy = 0;
        let sw = iw;
        let sh = ih;
        let dx = bounds.x;
        let dy = bounds.y;
        let dw = bw;
        let dh = bh;

        if (node.objectFit === "contain") {
          const fitScale = Math.min(bw / iw, bh / ih);
          dw = iw * fitScale;
          dh = ih * fitScale;
          dx = bounds.x + (bw - dw) / 2;
          dy = bounds.y + (bh - dh) / 2;
        } else if (node.objectFit === "cover") {
          const coverScale = Math.max(bw / iw, bh / ih);
          sw = bw / coverScale;
          sh = bh / coverScale;
          sx = (iw - sw) / 2;
          sy = (ih - sh) / 2;
        }

        ctx.save();
        if (hasFills) {
          ctx.shadowColor = "transparent";
        }
        if (hasRadius) {
          traceRoundedRect(
            ctx,
            bounds.x,
            bounds.y,
            bounds.width,
            bounds.height,
            radii,
          );
          ctx.clip();
        }
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
        ctx.restore();
      }

      ctx.shadowColor = "transparent";
      ctx.filter = "none";
      if (node.strokes.length > 0) {
        traceRoundedRect(
          ctx,
          bounds.x,
          bounds.y,
          bounds.width,
          bounds.height,
          radii,
        );
        for (const stroke of node.strokes) {
          if (stroke.width <= 0) continue;
          ctx.save();
          ctx.globalAlpha *= stroke.opacity;
          ctx.strokeStyle = resolveColor(stroke.color, doc.tokens);
          ctx.lineWidth = stroke.width;
          if (stroke.dashPattern) ctx.setLineDash(stroke.dashPattern);
          ctx.stroke();
          ctx.restore();
        }
      }
      break;
    }
  }

  ctx.restore();
}

export function renderNodeToContext(
  ctx: CanvasRenderingContext2D,
  doc: DukaDocument,
  nodeId: NodeId,
  boundsMap: Map<NodeId, WorldBounds>,
  scale: number,
  images?: ReadonlyMap<string, RenderImage>,
): void {
  const visited = new Set<NodeId>();
  drawNode(
    ctx,
    doc,
    nodeId,
    boundsMap,
    { x: 0, y: 0, zoom: scale },
    false,
    visited,
    "#adb8b7",
    images,
  );
}
