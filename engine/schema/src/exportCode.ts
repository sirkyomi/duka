import {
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
  return Math.round(n).toString();
}

function radiusClass(radius: CornerRadius | undefined): string | null {
  if (radius === undefined) return null;
  const r = typeof radius === "number" ? radius : radius[0];
  return r > 0 ? `rounded-[${fmt(r)}px]` : null;
}

function buildVisualClasses(
  node: DukaNode,
  doc: DukaDocument,
  isInAutoLayout: boolean,
  boxW: number,
  boxH: number,
): string[] {
  const classes: string[] = [];

  if (!isInAutoLayout) {
    classes.push(`w-[${fmt(boxW)}px]`, `h-[${fmt(boxH)}px]`);
  } else {
    const wMode = node.sizing?.width ?? "fixed";
    const hMode = node.sizing?.height ?? "fixed";
    if (wMode === "fill") classes.push("w-full", "flex-1");
    else if (wMode === "hug") classes.push("w-fit");
    else classes.push(`w-[${fmt(boxW)}px]`);

    if (hMode === "fill") classes.push("h-full");
    else if (hMode === "hug") classes.push("h-fit");
    else classes.push(`h-[${fmt(boxH)}px]`);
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
): string {
  const targetNode = doc.nodes[targetNodeId];
  if (!targetNode) {
    throw new Error(`Cannot export code: node "${targetNodeId}" not found`);
  }

  const activePageId = pageId ?? doc.meta.activePageId;
  const layoutMap = solvePageLayout(doc, activePageId);
  const classAttr = format === "jsx" ? "className" : "class";
  const visited = new Set<NodeId>();

  const renderNode = (
    nodeId: NodeId,
    indent: string,
    inAutoLayout: boolean,
  ): string => {
    if (visited.has(nodeId)) return "";
    visited.add(nodeId);

    const node = doc.nodes[nodeId];
    if (!node || !node.visible) return "";
    const box = layoutMap.get(nodeId) ?? {
      width: node.width,
      height: node.height,
    };

    switch (node.type) {
      case "frame": {
        const classes = buildVisualClasses(
          node,
          doc,
          inAutoLayout,
          box.width,
          box.height,
        );
        if (node.clipContent) classes.push("overflow-hidden");

        const isAuto = node.layout.mode !== "none";
        if (isAuto) {
          classes.push(
            "flex",
            node.layout.mode === "vertical" ? "flex-col" : "flex-row",
          );
          if (node.layout.wrap) classes.push("flex-wrap");
          if (node.layout.gap > 0) classes.push(`gap-[${fmt(node.layout.gap)}px]`);
          const [pt, pr, pb, pl] = node.layout.padding;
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
        } else {
          classes.push("relative");
        }

        const childrenCode = node.children
          .map((cid) => renderNode(cid, `${indent}  `, isAuto))
          .filter(Boolean)
          .join("\n");

        if (!childrenCode) {
          return `${indent}<div ${classAttr}="${classes.join(" ")}"></div>`;
        }
        return `${indent}<div ${classAttr}="${classes.join(" ")}">\n${childrenCode}\n${indent}</div>`;
      }

      case "group": {
        const childrenCode = node.children
          .map((cid) => renderNode(cid, `${indent}  `, false))
          .filter(Boolean)
          .join("\n");
        return `${indent}<div ${classAttr}="relative">\n${childrenCode}\n${indent}</div>`;
      }

      case "rect": {
        const classes = buildVisualClasses(
          node,
          doc,
          inAutoLayout,
          box.width,
          box.height,
        );
        return `${indent}<div ${classAttr}="${classes.join(" ")}"></div>`;
      }

      case "ellipse": {
        const classes = [
          ...buildVisualClasses(node, doc, inAutoLayout, box.width, box.height),
          "rounded-full",
        ];
        return `${indent}<div ${classAttr}="${classes.join(" ")}"></div>`;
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
          `text-[${fmt(node.fontSize)}px]`,
          `font-[${String(node.fontWeight)}]`,
          `leading-[${node.lineHeight}]`,
          `text-[${color}]`,
          alignMap[node.textAlign],
        ];
        const tag = node.fontSize >= 32 ? "h1" : node.fontSize >= 22 ? "h2" : "p";
        return `${indent}<${tag} ${classAttr}="${classes.join(" ")}">${escapeHtml(node.content)}</${tag}>`;
      }

      case "image": {
        const fitClass =
          node.objectFit === "contain"
            ? "object-contain"
            : node.objectFit === "fill"
              ? "object-fill"
              : "object-cover";
        const classes = [
          ...buildVisualClasses(node, doc, inAutoLayout, box.width, box.height),
          fitClass,
        ];
        const close = format === "jsx" ? " />" : ">";
        return `${indent}<img src="${escapeAttr(node.src)}" alt="${escapeAttr(node.name)}" ${classAttr}="${classes.join(" ")}"${close}`;
      }

      case "path":
      case "line":
      case "polygon": {
        const inlineSvg = exportNodeToSvg(doc, node.id, { pageId: activePageId })
          .trim()
          .split("\n")
          .map((line) => `${indent}${line}`)
          .join("\n");
        return inlineSvg;
      }
    }
  };

  const rendered = renderNode(targetNodeId, format === "jsx" ? "    " : "", false);
  if (format === "jsx") {
    const componentName =
      targetNode.name
        .replace(/[^a-zA-Z0-9]+/g, " ")
        .trim()
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join("") || "DukaDesign";
    return `export function ${componentName}() {\n  return (\n${rendered}\n  );\n}\n`;
  }

  return `${rendered}\n`;
}
