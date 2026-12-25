import {
  isContainerNode,
  type DukaDocument,
  type DukaNode,
  type NodeId,
} from "./schema.js";

export interface LayoutBox {
  x: number;
  y: number;
  width: number;
  height: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function makeLayoutBox(
  x: number,
  y: number,
  width: number,
  height: number,
): LayoutBox {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  return {
    x,
    y,
    width: w,
    height: h,
    minX: x,
    minY: y,
    maxX: x + w,
    maxY: y + h,
  };
}

function measureIntrinsicSize(
  doc: DukaDocument,
  nodeId: NodeId,
  memo: Map<NodeId, { width: number; height: number }>,
  visiting: Set<NodeId>,
): { width: number; height: number } {
  const cached = memo.get(nodeId);
  if (cached) return cached;

  const node = doc.nodes[nodeId];
  if (!node) return { width: 0, height: 0 };
  if (visiting.has(nodeId)) {
    return { width: node.width, height: node.height };
  }
  visiting.add(nodeId);

  let width = node.width;
  let height = node.height;

  if (node.type === "frame" && node.layout.mode !== "none") {
    const hugW = node.sizing?.width === "hug";
    const hugH = node.sizing?.height === "hug";

    if (hugW || hugH) {
      const [padTop, padRight, padBottom, padLeft] = node.layout.padding;
      const gap = node.layout.gap;
      const visibleChildren = node.children
        .map((cid) => doc.nodes[cid])
        .filter((c): c is DukaNode => Boolean(c && c.visible));

      if (visibleChildren.length === 0) {
        if (hugW) width = padLeft + padRight;
        if (hugH) height = padTop + padBottom;
      } else {
        const childSizes = visibleChildren.map((child) =>
          measureIntrinsicSize(doc, child.id, memo, visiting),
        );

        if (node.layout.mode === "horizontal") {
          const sumW =
            childSizes.reduce((s, sz) => s + sz.width, 0) +
            Math.max(0, childSizes.length - 1) * gap;
          const maxH = childSizes.reduce((m, sz) => Math.max(m, sz.height), 0);
          if (hugW) width = padLeft + sumW + padRight;
          if (hugH) height = padTop + maxH + padBottom;
        } else {
          const maxW = childSizes.reduce((m, sz) => Math.max(m, sz.width), 0);
          const sumH =
            childSizes.reduce((s, sz) => s + sz.height, 0) +
            Math.max(0, childSizes.length - 1) * gap;
          if (hugW) width = padLeft + maxW + padRight;
          if (hugH) height = padTop + sumH + padBottom;
        }
      }
    }
  }

  visiting.delete(nodeId);
  const result = { width: Math.max(0, width), height: Math.max(0, height) };
  memo.set(nodeId, result);
  return result;
}

interface PlacedItem {
  node: DukaNode;
  width: number;
  height: number;
}

export function solvePageLayout(
  doc: DukaDocument,
  pageId: string,
  wrappedFrames?: Set<NodeId>,
  intrinsicSizes?: Map<NodeId, { width: number; height: number }>,
): Map<NodeId, LayoutBox> {
  const result = new Map<NodeId, LayoutBox>();
  const page = doc.pages.find((p) => p.id === pageId);
  if (!page) return result;

  const intrinsicMemo =
    intrinsicSizes ?? new Map<NodeId, { width: number; height: number }>();
  const visited = new Set<NodeId>();

  const placeNode = (
    nodeId: NodeId,
    absX: number,
    absY: number,
    assignedWidth?: number,
    assignedHeight?: number,
  ) => {
    if (visited.has(nodeId)) return;
    visited.add(nodeId);

    const node = doc.nodes[nodeId];
    if (!node || !node.visible) return;

    if (node.type === "line") {
      const x1 = absX;
      const y1 = absY;
      const x2 = absX + node.x2;
      const y2 = absY + node.y2;
      result.set(
        nodeId,
        makeLayoutBox(
          Math.min(x1, x2),
          Math.min(y1, y2),
          Math.max(1, Math.abs(x2 - x1)),
          Math.max(1, Math.abs(y2 - y1)),
        ),
      );
      return;
    }

    const intrinsic = measureIntrinsicSize(
      doc,
      nodeId,
      intrinsicMemo,
      new Set(),
    );
    const finalW = assignedWidth ?? intrinsic.width;
    const finalH = assignedHeight ?? intrinsic.height;
    result.set(nodeId, makeLayoutBox(absX, absY, finalW, finalH));

    if (!isContainerNode(node)) return;

    if (node.type === "frame" && node.layout.mode !== "none") {
      const { mode, gap, padding, alignItems, justifyContent, wrap } =
        node.layout;
      const [padTop, padRight, padBottom, padLeft] = padding;
      const innerW = Math.max(0, finalW - padLeft - padRight);
      const innerH = Math.max(0, finalH - padTop - padBottom);

      const visibleChildren = node.children
        .map((cid) => doc.nodes[cid])
        .filter((c): c is DukaNode => Boolean(c && c.visible));

      if (visibleChildren.length === 0) return;

      const isHorizontal = mode === "horizontal";
      const mainLimit = isHorizontal ? innerW : innerH;

      // Measure base sizes for all visible children
      const baseItems: PlacedItem[] = visibleChildren.map((child) => {
        const sz = measureIntrinsicSize(doc, child.id, intrinsicMemo, new Set());
        return { node: child, width: sz.width, height: sz.height };
      });

      // Partition into flex lines (single line when wrap is false)
      const lines: PlacedItem[][] = [];
      if (!wrap || mainLimit <= 0) {
        lines.push(baseItems);
      } else {
        let currentLine: PlacedItem[] = [];
        let lineMain = 0;
        for (const item of baseItems) {
          const itemMain = isHorizontal ? item.width : item.height;
          const nextMain =
            currentLine.length === 0 ? itemMain : lineMain + gap + itemMain;
          if (currentLine.length > 0 && nextMain > mainLimit) {
            lines.push(currentLine);
            currentLine = [item];
            lineMain = itemMain;
          } else {
            currentLine.push(item);
            lineMain = nextMain;
          }
        }
        if (currentLine.length > 0) lines.push(currentLine);
      }

      if (lines.length > 1) wrappedFrames?.add(nodeId);
      let crossCursor = isHorizontal ? absY + padTop : absX + padLeft;

      for (const line of lines) {
        // 1. Distribute main-axis "fill" sizing
        const fillItems = line.filter((item) =>
          isHorizontal
            ? item.node.sizing?.width === "fill"
            : item.node.sizing?.height === "fill",
        );
        const fixedMainSum = line
          .filter((item) => !fillItems.includes(item))
          .reduce(
            (sum, item) => sum + (isHorizontal ? item.width : item.height),
            0,
          );
        const totalGap = Math.max(0, line.length - 1) * gap;
        if (fillItems.length > 0) {
          const share = Math.max(
            0,
            (mainLimit - fixedMainSum - totalGap) / fillItems.length,
          );
          for (const item of fillItems) {
            if (isHorizontal) item.width = share;
            else item.height = share;
          }
        }

        // 2. Determine line cross-axis thickness
        const lineCrossSize =
          lines.length === 1
            ? isHorizontal
              ? innerH
              : innerW
            : line.reduce(
                (max, item) =>
                  Math.max(max, isHorizontal ? item.height : item.width),
                0,
              );

        // 3. Apply cross-axis "fill" or alignItems === "stretch"
        for (const item of line) {
          const crossSizing = isHorizontal
            ? item.node.sizing?.height
            : item.node.sizing?.width;
          if (crossSizing === "fill" || alignItems === "stretch") {
            if (isHorizontal) item.height = lineCrossSize;
            else item.width = lineCrossSize;
          }
        }

        // 4. Compute main-axis start offset and effective gap (justifyContent)
        const usedMain =
          line.reduce(
            (sum, item) => sum + (isHorizontal ? item.width : item.height),
            0,
          ) + totalGap;

        let mainCursor = isHorizontal ? absX + padLeft : absY + padTop;
        let effectiveGap = gap;

        if (justifyContent === "center") {
          mainCursor += Math.max(0, (mainLimit - usedMain) / 2);
        } else if (justifyContent === "end") {
          mainCursor += Math.max(0, mainLimit - usedMain);
        } else if (justifyContent === "space-between" && line.length > 1) {
          const itemsMain = line.reduce(
            (sum, item) => sum + (isHorizontal ? item.width : item.height),
            0,
          );
          effectiveGap = Math.max(
            0,
            (mainLimit - itemsMain) / (line.length - 1),
          );
        }

        // 5. Place each child in this line
        for (const item of line) {
          const itemCross = isHorizontal ? item.height : item.width;
          let crossOffset = 0;
          if (alignItems === "center") {
            crossOffset = Math.max(0, (lineCrossSize - itemCross) / 2);
          } else if (alignItems === "end") {
            crossOffset = Math.max(0, lineCrossSize - itemCross);
          }

          const childX = isHorizontal ? mainCursor : crossCursor + crossOffset;
          const childY = isHorizontal ? crossCursor + crossOffset : mainCursor;

          placeNode(item.node.id, childX, childY, item.width, item.height);
          mainCursor += (isHorizontal ? item.width : item.height) + effectiveGap;
        }

        crossCursor += lineCrossSize + gap;
      }

      return;
    }

    // Standard absolute positioning inside non-auto-layout containers
    for (const childId of node.children) {
      const child = doc.nodes[childId];
      if (!child || !child.visible) continue;
      placeNode(childId, absX + child.x, absY + child.y);
    }
  };

  placeNode(page.rootId, 0, 0);
  return result;
}
