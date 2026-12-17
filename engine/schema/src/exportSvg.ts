import {
  isContainerNode,
  type CornerRadius,
  type DukaDocument,
  type DukaNode,
  type Fill,
  type NodeId,
} from "./schema.js";
import { solvePageLayout, type LayoutBox } from "./layout.js";
import { resolveColorToken } from "./tokens.js";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function getCornerRadiusValue(radius: CornerRadius | undefined): number {
  if (radius === undefined) return 0;
  return typeof radius === "number" ? radius : radius[0];
}

function normalizeCornerRadii(
  radius: CornerRadius | undefined,
  width: number,
  height: number,
): [number, number, number, number] {
  const maxR = Math.max(0, Math.min(width / 2, height / 2));
  if (radius === undefined) return [0, 0, 0, 0];
  const raw: [number, number, number, number] =
    typeof radius === "number" ? [radius, radius, radius, radius] : radius;
  return [
    Math.max(0, Math.min(raw[0], maxR)),
    Math.max(0, Math.min(raw[1], maxR)),
    Math.max(0, Math.min(raw[2], maxR)),
    Math.max(0, Math.min(raw[3], maxR)),
  ];
}

function buildRoundedShapeMarkup(
  x: number,
  y: number,
  w: number,
  h: number,
  radii: [number, number, number, number],
  attrs = "",
): string {
  const [tl, tr, br, bl] = radii;
  if (tl === tr && tr === br && br === bl) {
    return `<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}"${tl > 0 ? ` rx="${fmt(tl)}"` : ""}${attrs} />`;
  }
  const d = [
    `M ${fmt(x + tl)} ${fmt(y)}`,
    `L ${fmt(x + w - tr)} ${fmt(y)}`,
    tr > 0 ? `Q ${fmt(x + w)} ${fmt(y)} ${fmt(x + w)} ${fmt(y + tr)}` : "",
    `L ${fmt(x + w)} ${fmt(y + h - br)}`,
    br > 0
      ? `Q ${fmt(x + w)} ${fmt(y + h)} ${fmt(x + w - br)} ${fmt(y + h)}`
      : "",
    `L ${fmt(x + bl)} ${fmt(y + h)}`,
    bl > 0 ? `Q ${fmt(x)} ${fmt(y + h)} ${fmt(x)} ${fmt(y + h - bl)}` : "",
    `L ${fmt(x)} ${fmt(y + tl)}`,
    tl > 0 ? `Q ${fmt(x)} ${fmt(y)} ${fmt(x + tl)} ${fmt(y)}` : "",
    "Z",
  ]
    .filter(Boolean)
    .join(" ");
  return `<path d="${d}"${attrs} />`;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, "");
}

export interface ExportSvgOptions {
  pageId?: string;
  includeXmlDeclaration?: boolean;
}

export function exportNodeToSvg(
  doc: DukaDocument,
  targetNodeId: NodeId,
  options: ExportSvgOptions = {},
): string {
  const pageId = options.pageId ?? doc.meta.activePageId;
  const targetNode = doc.nodes[targetNodeId];
  if (!targetNode) {
    throw new Error(`Cannot export SVG: node "${targetNodeId}" not found`);
  }

  const layoutMap = solvePageLayout(doc, pageId);
  const rootBox = layoutMap.get(targetNodeId) ?? {
    x: targetNode.x,
    y: targetNode.y,
    width: Math.max(1, targetNode.width),
    height: Math.max(1, targetNode.height),
    minX: targetNode.x,
    minY: targetNode.y,
    maxX: targetNode.x + Math.max(1, targetNode.width),
    maxY: targetNode.y + Math.max(1, targetNode.height),
  };

  const originX = rootBox.x;
  const originY = rootBox.y;
  const defs: string[] = [];
  let defCounter = 0;

  const registerFill = (fill: Fill | undefined): { paint: string; opacity: number } => {
    if (!fill) return { paint: "none", opacity: 1 };
    if (fill.type === "solid") {
      return {
        paint: resolveColorToken(fill.color, doc.tokens),
        opacity: fill.opacity,
      };
    }

    defCounter += 1;
    const gradId = `duka_grad_${defCounter}`;
    if (fill.type === "linear-gradient") {
      const rad = ((fill.angle - 90) * Math.PI) / 180;
      const x1 = 50 - Math.cos(rad) * 50;
      const y1 = 50 - Math.sin(rad) * 50;
      const x2 = 50 + Math.cos(rad) * 50;
      const y2 = 50 + Math.sin(rad) * 50;
      const stops = fill.stops
        .map(
          (s) =>
            `<stop offset="${fmt(s.offset * 100)}%" stop-color="${escapeXml(resolveColorToken(s.color, doc.tokens))}" />`,
        )
        .join("");
      defs.push(
        `<linearGradient id="${gradId}" x1="${fmt(x1)}%" y1="${fmt(y1)}%" x2="${fmt(x2)}%" y2="${fmt(y2)}%">${stops}</linearGradient>`,
      );
      return { paint: `url(#${gradId})`, opacity: fill.opacity };
    }

    const stops = fill.stops
      .map(
        (s) =>
          `<stop offset="${fmt(s.offset * 100)}%" stop-color="${escapeXml(resolveColorToken(s.color, doc.tokens))}" />`,
      )
      .join("");
    defs.push(`<radialGradient id="${gradId}">${stops}</radialGradient>`);
    return { paint: `url(#${gradId})`, opacity: fill.opacity };
  };

  const registerEffectsFilter = (node: DukaNode): string | null => {
    const active = node.effects.filter((e) => e.visible);
    if (active.length === 0) return null;
    defCounter += 1;
    const filterId = `duka_fx_${defCounter}`;
    const primitives = active
      .map((effect) => {
        if (effect.type === "drop-shadow") {
          const color = escapeXml(resolveColorToken(effect.color, doc.tokens));
          return `<feDropShadow dx="${fmt(effect.offsetX)}" dy="${fmt(effect.offsetY)}" stdDeviation="${fmt(effect.blur / 2)}" flood-color="${color}" />`;
        }
        return `<feGaussianBlur stdDeviation="${fmt(effect.radius / 2)}" />`;
      })
      .join("");
    defs.push(`<filter id="${filterId}" x="-20%" y="-20%" width="140%" height="140%">${primitives}</filter>`);
    return filterId;
  };

  const buildStrokeAttrs = (node: DukaNode): string => {
    const stroke = node.strokes[0];
    if (!stroke || stroke.width <= 0) return "";
    const parts = [
      `stroke="${escapeXml(resolveColorToken(stroke.color, doc.tokens))}"`,
      `stroke-width="${fmt(stroke.width)}"`,
    ];
    if (stroke.opacity < 1) parts.push(`stroke-opacity="${fmt(stroke.opacity)}"`);
    if (stroke.cap !== "butt") parts.push(`stroke-linecap="${stroke.cap}"`);
    if (stroke.join !== "miter") parts.push(`stroke-linejoin="${stroke.join}"`);
    if (stroke.dashPattern && stroke.dashPattern.length > 0) {
      parts.push(`stroke-dasharray="${stroke.dashPattern.map(fmt).join(" ")}"`);
    }
    return ` ${parts.join(" ")}`;
  };

  const visited = new Set<NodeId>();

  const renderNode = (nodeId: NodeId, indent: string): string => {
    if (visited.has(nodeId)) return "";
    visited.add(nodeId);

    const node = doc.nodes[nodeId];
    if (!node || !node.visible) return "";
    const box: LayoutBox | undefined = layoutMap.get(nodeId);
    if (!box) return "";

    const rx = box.x - originX;
    const ry = box.y - originY;
    const filterId = registerEffectsFilter(node);
    const commonAttrs: string[] = [];
    if (node.opacity < 1) commonAttrs.push(`opacity="${fmt(node.opacity)}"`);
    if (filterId) commonAttrs.push(`filter="url(#${filterId})"`);
    if (node.rotation !== 0) {
      const cx = rx + box.width / 2;
      const cy = ry + box.height / 2;
      commonAttrs.push(`transform="rotate(${fmt(node.rotation)} ${fmt(cx)} ${fmt(cy)})"`);
    }
    const commonStr = commonAttrs.length > 0 ? ` ${commonAttrs.join(" ")}` : "";

    switch (node.type) {
      case "frame": {
        const radius = getCornerRadiusValue(node.cornerRadius);
        const fill = registerFill(node.fills[0]);
        const strokeAttrs = buildStrokeAttrs(node);
        const bgRect = `<rect x="${fmt(rx)}" y="${fmt(ry)}" width="${fmt(box.width)}" height="${fmt(box.height)}"${radius > 0 ? ` rx="${fmt(radius)}"` : ""} fill="${escapeXml(fill.paint)}"${fill.opacity < 1 ? ` fill-opacity="${fmt(fill.opacity)}"` : ""}${strokeAttrs} />`;

        let clipAttr = "";
        if (node.clipContent) {
          defCounter += 1;
          const clipId = `duka_clip_${defCounter}`;
          defs.push(
            `<clipPath id="${clipId}"><rect x="${fmt(rx)}" y="${fmt(ry)}" width="${fmt(box.width)}" height="${fmt(box.height)}"${radius > 0 ? ` rx="${fmt(radius)}"` : ""} /></clipPath>`,
          );
          clipAttr = ` clip-path="url(#${clipId})"`;
        }

        const childrenMarkup = node.children
          .map((cid) => renderNode(cid, `${indent}  `))
          .filter(Boolean)
          .join("\n");

        return [
          `${indent}<g id="${escapeXml(node.id)}"${commonStr}>`,
          `${indent}  ${bgRect}`,
          childrenMarkup
            ? `${indent}  <g${clipAttr}>\n${childrenMarkup}\n${indent}  </g>`
            : "",
          `${indent}</g>`,
        ]
          .filter(Boolean)
          .join("\n");
      }

      case "group": {
        const childrenMarkup = node.children
          .map((cid) => renderNode(cid, `${indent}  `))
          .filter(Boolean)
          .join("\n");
        return `${indent}<g id="${escapeXml(node.id)}"${commonStr}>\n${childrenMarkup}\n${indent}</g>`;
      }

      case "rect": {
        const radius = getCornerRadiusValue(node.cornerRadius);
        const fill = registerFill(node.fills[0]);
        const strokeAttrs = buildStrokeAttrs(node);
        return `${indent}<rect id="${escapeXml(node.id)}" x="${fmt(rx)}" y="${fmt(ry)}" width="${fmt(box.width)}" height="${fmt(box.height)}"${radius > 0 ? ` rx="${fmt(radius)}"` : ""} fill="${escapeXml(fill.paint)}"${fill.opacity < 1 ? ` fill-opacity="${fmt(fill.opacity)}"` : ""}${strokeAttrs}${commonStr} />`;
      }

      case "ellipse": {
        const fill = registerFill(node.fills[0]);
        const strokeAttrs = buildStrokeAttrs(node);
        return `${indent}<ellipse id="${escapeXml(node.id)}" cx="${fmt(rx + box.width / 2)}" cy="${fmt(ry + box.height / 2)}" rx="${fmt(box.width / 2)}" ry="${fmt(box.height / 2)}" fill="${escapeXml(fill.paint)}"${fill.opacity < 1 ? ` fill-opacity="${fmt(fill.opacity)}"` : ""}${strokeAttrs}${commonStr} />`;
      }

      case "polygon": {
        const fill = registerFill(node.fills[0]);
        const strokeAttrs = buildStrokeAttrs(node);
        const cx = rx + box.width / 2;
        const cy = ry + box.height / 2;
        const radX = box.width / 2;
        const radY = box.height / 2;
        const sides = Math.max(3, node.sides);
        const pts: string[] = [];
        for (let i = 0; i < sides; i++) {
          const angle = (i * 2 * Math.PI) / sides - Math.PI / 2;
          pts.push(
            `${fmt(cx + radX * Math.cos(angle))},${fmt(cy + radY * Math.sin(angle))}`,
          );
        }
        return `${indent}<polygon id="${escapeXml(node.id)}" points="${pts.join(" ")}" fill="${escapeXml(fill.paint)}"${fill.opacity < 1 ? ` fill-opacity="${fmt(fill.opacity)}"` : ""}${strokeAttrs}${commonStr} />`;
      }

      case "line": {
        const x1 = node.x2 >= 0 ? rx : rx + box.width;
        const y1 = node.y2 >= 0 ? ry : ry + box.height;
        const x2 = x1 + node.x2;
        const y2 = y1 + node.y2;
        const strokeAttrs =
          buildStrokeAttrs(node) || ` stroke="#E4E4E7" stroke-width="2"`;
        return `${indent}<line id="${escapeXml(node.id)}" x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}"${strokeAttrs}${commonStr} />`;
      }

      case "path": {
        const fill = registerFill(node.fills[0]);
        const strokeAttrs = buildStrokeAttrs(node);
        const translate = `translate(${fmt(rx)} ${fmt(ry)})`;
        const transformAttr = node.rotation
          ? ` transform="${translate} rotate(${fmt(node.rotation)})"`
          : ` transform="${translate}"`;
        return `${indent}<path id="${escapeXml(node.id)}" d="${escapeXml(node.d)}" fill="${escapeXml(fill.paint)}" fill-rule="${node.fillRule}"${fill.opacity < 1 ? ` fill-opacity="${fmt(fill.opacity)}"` : ""}${strokeAttrs}${transformAttr}${node.opacity < 1 ? ` opacity="${fmt(node.opacity)}"` : ""}${filterId ? ` filter="url(#${filterId})"` : ""} />`;
      }

      case "text": {
        const fillColor =
          node.fills[0]?.type === "solid"
            ? resolveColorToken(node.fills[0].color, doc.tokens)
            : "#F8FAFC";
        const anchor =
          node.textAlign === "center"
            ? "middle"
            : node.textAlign === "right"
              ? "end"
              : "start";
        const tx =
          node.textAlign === "center"
            ? rx + box.width / 2
            : node.textAlign === "right"
              ? rx + box.width
              : rx;
        const lines = node.content.split("\n");
        const lineStep = node.fontSize * node.lineHeight;
        const tspans = lines
          .map(
            (line, i) =>
              `<tspan x="${fmt(tx)}" dy="${i === 0 ? fmt(node.fontSize) : fmt(lineStep)}">${escapeXml(line)}</tspan>`,
          )
          .join("");
        const fallbackFont = /mono/i.test(node.fontFamily)
          ? "monospace"
          : /serif/i.test(node.fontFamily) && !/sans/i.test(node.fontFamily)
            ? "serif"
            : "sans-serif";
        return `${indent}<text id="${escapeXml(node.id)}" x="${fmt(tx)}" y="${fmt(ry)}" fill="${escapeXml(fillColor)}" font-family="${escapeXml(node.fontFamily)}, ${fallbackFont}" font-size="${fmt(node.fontSize)}" font-weight="${escapeXml(String(node.fontWeight))}" text-anchor="${anchor}"${commonStr}>${tspans}</text>`;
      }

      case "image": {
        const radii = normalizeCornerRadii(
          node.cornerRadius,
          box.width,
          box.height,
        );
        const hasRadius = radii.some((r) => r > 0);
        const hasFill = node.fills.length > 0;
        const strokeAttrs = buildStrokeAttrs(node);
        const preserveAspectRatio =
          node.objectFit === "contain"
            ? "xMidYMid meet"
            : node.objectFit === "fill"
              ? "none"
              : "xMidYMid slice";

        let clipAttr = "";
        if (hasRadius) {
          defCounter += 1;
          const clipId = `duka_clip_${defCounter}`;
          defs.push(
            `<clipPath id="${clipId}">${buildRoundedShapeMarkup(rx, ry, box.width, box.height, radii)}</clipPath>`,
          );
          clipAttr = ` clip-path="url(#${clipId})"`;
        }

        if (!hasRadius && !hasFill && !strokeAttrs) {
          return `${indent}<image id="${escapeXml(node.id)}" href="${escapeXml(node.src)}" x="${fmt(rx)}" y="${fmt(ry)}" width="${fmt(box.width)}" height="${fmt(box.height)}" preserveAspectRatio="${preserveAspectRatio}"${commonStr} />`;
        }

        const parts = [`${indent}<g id="${escapeXml(node.id)}"${commonStr}>`];
        if (hasFill) {
          const fill = registerFill(node.fills[0]);
          const fillAttrs = ` fill="${escapeXml(fill.paint)}"${fill.opacity < 1 ? ` fill-opacity="${fmt(fill.opacity)}"` : ""}`;
          parts.push(
            `${indent}  ${buildRoundedShapeMarkup(rx, ry, box.width, box.height, radii, fillAttrs)}`,
          );
        }
        parts.push(
          `${indent}  <image href="${escapeXml(node.src)}" x="${fmt(rx)}" y="${fmt(ry)}" width="${fmt(box.width)}" height="${fmt(box.height)}" preserveAspectRatio="${preserveAspectRatio}"${clipAttr} />`,
        );
        if (strokeAttrs) {
          parts.push(
            `${indent}  ${buildRoundedShapeMarkup(rx, ry, box.width, box.height, radii, ` fill="none"${strokeAttrs}`)}`,
          );
        }
        parts.push(`${indent}</g>`);
        return parts.join("\n");
      }
    }
  };

  // If exporting a container root with 0x0 size (e.g. page root), compute union of children
  let viewW = Math.max(1, rootBox.width);
  let viewH = Math.max(1, rootBox.height);
  if (
    isContainerNode(targetNode) &&
    targetNode.width === 0 &&
    targetNode.height === 0 &&
    targetNode.children.length > 0
  ) {
    let maxX = 1;
    let maxY = 1;
    for (const cid of targetNode.children) {
      const cb = layoutMap.get(cid);
      if (!cb) continue;
      maxX = Math.max(maxX, cb.maxX - originX);
      maxY = Math.max(maxY, cb.maxY - originY);
    }
    viewW = maxX;
    viewH = maxY;
  }

  const body = renderNode(targetNodeId, "  ");
  const defsBlock =
    defs.length > 0
      ? `  <defs>\n${defs.map((d) => `    ${d}`).join("\n")}\n  </defs>\n`
      : "";
  const header = options.includeXmlDeclaration
    ? `<?xml version="1.0" encoding="UTF-8"?>\n`
    : "";

  return `${header}<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(viewW)}" height="${fmt(viewH)}" viewBox="0 0 ${fmt(viewW)} ${fmt(viewH)}">\n${defsBlock}${body}\n</svg>\n`;
}
