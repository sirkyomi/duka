import {
  type AutoLayout,
  type CornerRadius,
  type DukaDocument,
  type DukaNode,
  type NodeId,
} from "./schema.js";
import { solvePageLayout } from "./layout.js";
import { resolveColorToken } from "./tokens.js";
import { exportNodeToSvg } from "./exportSvg.js";

export type CodeExportFormat = "html" | "jsx";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function fmt(n: number): string {
  return (Math.round(n * 1000) / 1000).toString();
}

function radiusClass(radius: CornerRadius | undefined): string | null {
  if (radius === undefined) return null;
  const r = typeof radius === "number" ? radius : radius[0];
  return r > 0 ? `rounded-[${fmt(r)}px]` : null;
}

type LayoutContext = AutoLayout & { commonBasis?: number; rules?: Map<NodeId, string[]> };

// A line breaks at its original widths, while fill items share the remaining
// space equally after wrapping. Jump to the next width that changes a line.
function mixedRowRules(
  items: DukaNode[],
  gap: number,
  limit: number,
  intrinsicSizes: Map<NodeId, { width: number; height: number }>,
) {
  const isFill = (n: DukaNode) => n.sizing?.width === "fill";
  const intrinsicW = (n: DukaNode) => intrinsicSizes.get(n.id)?.width ?? n.width;
  if (
    items.length > 48 ||
    !items.some(isFill) ||
    items.some((n) => intrinsicW(n) < 0 || (isFill(n) && intrinsicW(n) <= 0))
  )
    return;
  const rules = new Map(items.filter(isFill).map((n) => [n.id, [] as string[]]));
  const active = new Map<NodeId, { from: number; basis: string }>();
  let start = 0;
  for (let pass = 0; pass < 64; pass++) {
    let next = Infinity;
    const lines: DukaNode[][] = [];
    let line: DukaNode[] = [];
    let used = 0;
    for (const item of items) {
      const w = intrinsicW(item);
      const required = used + gap + w;
      if (line.length && required > start) {
        next = Math.min(next, required);
        lines.push(line);
        line = [];
      }
      used = line.length ? required : w;
      line.push(item);
    }
    lines.push(line);
    const last = next > limit;
    // Merge adjacent intervals when a fill item keeps the same flex-basis.
    for (const row of lines) {
      const fillCount = row.filter(isFill).length;
      if (fillCount === 0) continue;
      const fixedSum = row
        .filter((n) => !isFill(n))
        .reduce((sum, n) => sum + intrinsicW(n), 0);
      const deduct = fixedSum + (row.length - 1) * gap;
      const basis =
        fillCount === 1
          ? deduct === 0
            ? "full"
            : `[calc(100%_-_${fmt(deduct)}px)]`
          : deduct === 0
            ? `[calc(100%/${fillCount})]`
            : `[calc((100%_-_${fmt(deduct)}px)/${fillCount})]`;
      for (const item of row) {
        if (!isFill(item)) continue;
        const previous = active.get(item.id);
        if (previous?.basis === basis) continue;
        if (previous) emit(item.id, previous, start);
        active.set(item.id, { from: start, basis });
      }
    }
    if (last) {
      for (const [id, range] of active) emit(id, range);
      return rules;
    }
    start = next;
  }
  // Fall back to design widths if there are too many breakpoints.
  function emit(
    id: NodeId,
    { from, basis }: { from: number; basis: string },
    end?: number,
  ) {
    const min = `(min-width:${fmt(from)}px)`;
    const query = end === undefined ? min : `${min}_and_(not_(min-width:${fmt(end)}px))`;
    rules.get(id)!.push(`[@container_${query}]:basis-${basis}`);
  }
}

function buildVisualClasses(
  node: DukaNode,
  doc: DukaDocument,
  parentLayout: LayoutContext | false,
  boxW: number,
  boxH: number,
): string[] {
  const classes: string[] = [];

  if (!parentLayout) {
    classes.push(`w-[${fmt(boxW)}px]`, `h-[${fmt(boxH)}px]`);
  } else {
    const horizontal = parentLayout.mode === "horizontal";
    const main = horizontal ? node.sizing?.width : node.sizing?.height;
    const cross = horizontal ? node.sizing?.height : node.sizing?.width;
    const axis = horizontal ? "w" : "h";
    const other = horizontal ? "h" : "w";
    if (main === "fill") {
      // Flex basis zero would let all fill items fit on the first line.
      // Equal source sizes retain their wrap threshold when the host resizes.
      // For mixed sizes preserve the engine's equal share at the design size.
      const basis = parentLayout.commonBasis ?? (horizontal ? boxW : boxH);
      classes.push(parentLayout.wrap ? `flex-[1_1_${fmt(basis)}px]` : "flex-1",
        horizontal ? "min-w-0" : "min-h-0");
      classes.push(...(parentLayout.rules?.get(node.id) ?? []));
    } else {
      classes.push("shrink-0", main === "hug" ? `${axis}-fit` :
        `${axis}-[${fmt(horizontal ? boxW : boxH)}px]`);
    }
    if (cross === "fill" || parentLayout.alignItems === "stretch") {
      classes.push("self-stretch");
      if (parentLayout.wrap)
        classes.push(`min-${other}-[${fmt(horizontal ? boxH : boxW)}px]`);
    } else {
      classes.push(cross === "hug" ? `${other}-fit` :
        `${other}-[${fmt(horizontal ? boxH : boxW)}px]`);
    }
  }

  const primaryFill = node.fills[0];
  if (primaryFill && node.type !== "text") {
    if (primaryFill.type === "solid") {
      classes.push(
        `bg-[${resolveColorToken(primaryFill.color, doc.tokens)}]`,
      );
    } else if (primaryFill.type === "linear-gradient") {
      const stops = primaryFill.stops
        .map(
          (s) =>
            `${resolveColorToken(s.color, doc.tokens)}_${Math.round(s.offset * 100)}%`,
        )
        .join(",");
      classes.push(
        `bg-[linear-gradient(${Math.round(primaryFill.angle)}deg,${stops})]`,
      );
    }
  }

  const stroke = node.strokes[0];
  if (stroke && stroke.width > 0) {
    classes.push(
      `border-[${fmt(stroke.width)}px]`,
      `border-[${resolveColorToken(stroke.color, doc.tokens)}]`,
    );
  }

  if ("cornerRadius" in node) {
    const rc = radiusClass(node.cornerRadius);
    if (rc) classes.push(rc);
  }

  if (node.opacity < 1) {
    classes.push(`opacity-[${node.opacity.toFixed(2)}]`);
  }

  return classes;
}

export function exportNodeToCode(
  doc: DukaDocument,
  targetNodeId: NodeId,
  format: CodeExportFormat = "html",
  pageId?: string,
  widthMode: "fixed" | "adaptive" = "fixed",
): string {
  const targetNode = doc.nodes[targetNodeId];
  if (!targetNode) {
    throw new Error(`Cannot export code: node "${targetNodeId}" not found`);
  }

  const activePageId = pageId ?? doc.meta.activePageId;
  const wrappedFrames = new Set<NodeId>();
  const intrinsicSizes = new Map<NodeId, { width: number; height: number }>();
  const layoutMap = solvePageLayout(
    doc,
    activePageId,
    wrappedFrames,
    intrinsicSizes,
  );
  const classAttr = format === "jsx" ? "className" : "class";
  const visited = new Set<NodeId>();
  const isAdaptiveTree =
    widthMode === "adaptive" &&
    targetNode.type === "frame" &&
    targetNode.layout.mode !== "none";

  const canFrameResize = (
    node: DukaNode,
    inLayout: LayoutContext | false,
  ): boolean =>
    node.id === targetNodeId ||
    (inLayout !== false &&
      (node.sizing?.width === "fill" ||
        (inLayout.mode === "vertical" && inLayout.alignItems === "stretch")));

  const hasAdaptiveWrap = (
    nodeId: NodeId,
    inLayout: LayoutContext | false,
  ): boolean => {
    const node = doc.nodes[nodeId];
    if (
      !isAdaptiveTree ||
      !node ||
      !node.visible ||
      node.type !== "frame" ||
      node.layout.mode === "none"
    )
      return false;
    if (!canFrameResize(node, inLayout)) return false;
    if (node.layout.mode === "horizontal" && node.layout.wrap) return true;
    return node.children.some((cid) => hasAdaptiveWrap(cid, node.layout));
  };

  const renderNode = (
    nodeId: NodeId,
    indent: string,
    inAutoLayout: LayoutContext | false,
    parentId?: NodeId,
    parentAdaptiveMaxW?: number,
  ): string => {
    if (visited.has(nodeId)) return "";
    visited.add(nodeId);

    const node = doc.nodes[nodeId];
    if (!node || !node.visible) return "";
    const box = layoutMap.get(nodeId) ?? {
      width: node.width,
      height: node.height,
    };

    const parent = parentId && layoutMap.get(parentId);
    const placed = layoutMap.get(nodeId);
    const position = parentId && !inAutoLayout ? [
      "absolute",
      `left-[${fmt(parent && placed ? placed.x - parent.x : node.x)}px]`,
      `top-[${fmt(parent && placed ? placed.y - parent.y : node.y)}px]`,
    ] : [];

    switch (node.type) {
      case "frame": {
        const classes = buildVisualClasses(
          node,
          doc,
          inAutoLayout,
          box.width,
          box.height,
        );
        const isRootAdaptive = isAdaptiveTree && nodeId === targetNodeId;
        const canAdaptive =
          isAdaptiveTree &&
          parentAdaptiveMaxW !== undefined &&
          canFrameResize(node, inAutoLayout) &&
          node.layout.mode !== "none";
        const adaptiveHorizontalWrap =
          (isRootAdaptive || canAdaptive) &&
          node.layout.mode === "horizontal" &&
          node.layout.wrap;
        if (isRootAdaptive) classes.push("max-w-full");
        if (
          adaptiveHorizontalWrap ||
          ((isRootAdaptive || canAdaptive) && hasAdaptiveWrap(nodeId, inAutoLayout))
        ) {
          const heightIdx = classes.indexOf(`h-[${fmt(box.height)}px]`);
          if (heightIdx !== -1)
            classes[heightIdx] = `min-h-[${fmt(box.height)}px]`;
        }
        if (adaptiveHorizontalWrap) classes.push("content-start");
        classes.push(...position);
        if (node.clipContent) classes.push("overflow-hidden");

        const isAuto = node.layout.mode !== "none";
        const [, pr, , pl] = node.layout.padding;
        let nextAdaptiveMaxW: number | undefined;
        if (isRootAdaptive) {
          nextAdaptiveMaxW = Math.max(0, box.width - pl - pr);
        } else if (canAdaptive && parentAdaptiveMaxW !== undefined) {
          const maxOuterW =
            inAutoLayout &&
            inAutoLayout.mode === "horizontal" &&
            inAutoLayout.wrap
              ? parentAdaptiveMaxW
              : Math.min(box.width, parentAdaptiveMaxW);
          nextAdaptiveMaxW = Math.max(0, maxOuterW - pl - pr);
        }
        if (isAuto) {
          classes.push(
            "flex",
            node.layout.mode === "vertical" ? "flex-col" : "flex-row",
          );
          if (node.layout.wrap) classes.push("flex-wrap");
          if (wrappedFrames.has(nodeId) && !classes.includes("content-start")) classes.push("content-start");
          if (node.layout.gap > 0) classes.push(`gap-[${fmt(node.layout.gap)}px]`);
          const [pt, , pb] = node.layout.padding;
          if (pt === pr && pr === pb && pb === pl) {
            if (pt > 0) classes.push(`p-[${fmt(pt)}px]`);
          } else {
            if (pt > 0) classes.push(`pt-[${fmt(pt)}px]`);
            if (pr > 0) classes.push(`pr-[${fmt(pr)}px]`);
            if (pb > 0) classes.push(`pb-[${fmt(pb)}px]`);
            if (pl > 0) classes.push(`pl-[${fmt(pl)}px]`);
          }

          const alignMap = {
            start: "items-start",
            center: "items-center",
            end: "items-end",
            stretch: "items-stretch",
          } as const;
          const justifyMap = {
            start: "justify-start",
            center: "justify-center",
            end: "justify-end",
            "space-between": "justify-between",
          } as const;
          classes.push(
            alignMap[node.layout.alignItems],
            justifyMap[node.layout.justifyContent],
          );
        } else if (!position.length) {
          classes.push("relative");
        }

        let context: LayoutContext | false = isAuto && node.layout;
        if (context && context.wrap) {
          const axis = context.mode === "horizontal" ? "width" : "height";
          const items = node.children
            .map((id) => doc.nodes[id])
            .filter((n): n is DukaNode => Boolean(n?.visible));
          const intrinsicVal = (n: DukaNode) =>
            intrinsicSizes.get(n.id)?.[axis] ?? n[axis];
          const bases = new Set(
            items
              .filter((child) => child.sizing?.[axis] === "fill")
              .map(intrinsicVal),
          );
          if (bases.size === 1) context = { ...context, commonBasis: [...bases][0] };
          if (
            adaptiveHorizontalWrap &&
            nextAdaptiveMaxW !== undefined &&
            bases.size > 1
          ) {
            const rules = mixedRowRules(
              items,
              context.gap,
              nextAdaptiveMaxW,
              intrinsicSizes,
            );
            if (rules) {
              classes.push("[container-type:inline-size]");
              context = { ...context, rules };
            }
          }
        }
        const childrenCode = node.children
          .map((cid) =>
            renderNode(cid, `${indent}  `, context, nodeId, nextAdaptiveMaxW),
          )
          .filter(Boolean)
          .join("\n");

        if (!childrenCode) {
          return `${indent}<div ${classAttr}="${escapeAttr(classes.join(" "))}"></div>`;
        }
        return `${indent}<div ${classAttr}="${escapeAttr(classes.join(" "))}">\n${childrenCode}\n${indent}</div>`;
      }

      case "group": {
        const childrenCode = node.children
          .map((cid) => renderNode(cid, `${indent}  `, false, nodeId))
          .filter(Boolean)
          .join("\n");
        const classes = [...(position.length ? position : ["relative"]), `w-[${fmt(box.width)}px]`, `h-[${fmt(box.height)}px]`];
        return `${indent}<div ${classAttr}="${classes.join(" ")}">\n${childrenCode}\n${indent}</div>`;
      }

      case "rect": {
        const classes = buildVisualClasses(
          node,
          doc,
          inAutoLayout,
          box.width,
          box.height,
        );
        classes.push(...position);
        return `${indent}<div ${classAttr}="${escapeAttr(classes.join(" "))}"></div>`;
      }

      case "ellipse": {
        const classes = [
          ...position,
          ...buildVisualClasses(node, doc, inAutoLayout, box.width, box.height),
          "rounded-full",
        ];
        return `${indent}<div ${classAttr}="${escapeAttr(classes.join(" "))}"></div>`;
      }

      case "text": {
        const color =
          node.fills[0]?.type === "solid"
            ? resolveColorToken(node.fills[0].color, doc.tokens)
            : "#F8FAFC";
        const alignMap = {
          left: "text-left",
          center: "text-center",
          right: "text-right",
          justify: "text-justify",
        } as const;
        const classes = [
          ...position,
          ...buildVisualClasses(node, doc, inAutoLayout, box.width, box.height),
          "whitespace-pre-wrap",
          ...(/^[A-Za-z][A-Za-z0-9 -]*$/.test(node.fontFamily)
            ? [`[font-family:${node.fontFamily.trim().replace(/ +/g, "_")}]`]
            : []),
          ...(node.letterSpacing ? [`tracking-[${node.letterSpacing}px]`] : []),
          `text-[${fmt(node.fontSize)}px]`,
          `font-[${String(node.fontWeight)}]`,
          `leading-[${node.lineHeight}]`,
          `text-[${color}]`,
          alignMap[node.textAlign],
        ];
        const tag = node.fontSize >= 32 ? "h1" : node.fontSize >= 22 ? "h2" : "p";
        const content = format === "jsx"
          ? "{" + JSON.stringify(node.content) + "}"
          : escapeHtml(node.content);
        return `${indent}<${tag} ${classAttr}="${escapeAttr(classes.join(" "))}">${content}</${tag}>`;
      }

      case "image": {
        const fitClass =
          node.objectFit === "contain"
            ? "object-contain"
            : node.objectFit === "fill"
              ? "object-fill"
              : "object-cover";
        const classes = [
          ...position,
          ...buildVisualClasses(node, doc, inAutoLayout, box.width, box.height),
          fitClass,
        ];
        const close = format === "jsx" ? " />" : ">";
        return `${indent}<img src="${escapeAttr(node.src)}" alt="${escapeAttr(node.name)}" ${classAttr}="${escapeAttr(classes.join(" "))}"${close}`;
      }

      case "path":
      case "line":
      case "polygon": {
        const inlineSvg = exportNodeToSvg(doc, node.id, { pageId: activePageId })
          .trim()
          .split("\n")
          .map((line) => `${indent}${line}`)
          .join("\n");
        return position.length
          ? `${indent}<div ${classAttr}="${position.join(" ")}">\n${inlineSvg}\n${indent}</div>`
          : inlineSvg;
      }
    }
  };

  const indent = format === "jsx" ? "    " : "";
  let rendered = renderNode(targetNodeId, indent, false);
  if (widthMode === "adaptive" && targetNode.type === "frame") {
    // Preserve absolute coordinates as one canvas. Typed length division keeps
    // CSS zoom working in WebKit as well as Chromium; older browsers fall back
    // to horizontal scrolling inside the wrapper.
    const fixed = targetNode.layout.mode === "none";
    const width = layoutMap.get(targetNodeId)?.width ?? targetNode.width;
    if (fixed && width > 0) {
      const zoom = `calc(min(100cqw,${fmt(width)}px)/${fmt(width)}px)`;
      const style = format === "jsx" ? `style={{zoom:"${zoom}"}}` : `style="zoom:${zoom}"`;
      rendered = rendered.replace("<div ", `<div ${style} `);
    }
    const container = fixed ? " [container-type:inline-size]" : "";
    rendered = `${indent}<div ${classAttr}="w-full min-w-0 overflow-auto${container}">\n  ${rendered}\n${indent}</div>`;
  }
  if (format === "jsx") {
    const name =
      targetNode.name
        .replace(/[^a-zA-Z0-9]+/g, " ")
        .trim()
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join("") || "DukaDesign";
    const componentName = /^\d/.test(name) ? "Duka" + name : name;
    return `export function ${componentName}() {\n  return (\n${rendered}\n  );\n}\n`;
  }

  return `${rendered}\n`;
}
