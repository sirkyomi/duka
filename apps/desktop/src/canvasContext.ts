import type { Box } from "./Inspector";

export type ArtRegion = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type ElementContextItem = {
  kind: "element";
  tokenId: string;
  boxId: string;
  label: string;
};

export type RegionContextItem = {
  kind: "region";
  tokenId: string;
  number: number;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  thumbnailUrl: string;
  overlappingIds: string[];
};

export type CanvasContextItem = ElementContextItem | RegionContextItem;

export type BadgePlacement = {
  left: number;
  top: number;
  inside: boolean;
};

export function findOverlappingBoxes(boxes: Box[], region: ArtRegion): Box[] {
  const right = region.x + region.width;
  const bottom = region.y + region.height;
  const hits = boxes.filter(
    (b) =>
      b.x < right &&
      b.x + b.width > region.x &&
      b.y < bottom &&
      b.y + b.height > region.y,
  );
  const nonRoot = hits.some((b) => b.depth > 0)
    ? hits.filter((b) => b.depth > 0)
    : hits;
  return nonRoot
    .sort((a, b) => {
      if (b.depth !== a.depth) return b.depth - a.depth;
      return a.width * a.height - b.width * b.height;
    })
    .slice(0, 10);
}

export function nextRegionNumber(items: CanvasContextItem[]): number {
  let max = 0;
  for (const item of items) {
    if (item.kind === "region" && item.number > max) {
      max = item.number;
    }
  }
  return max + 1;
}

export function formatRegionPromptToken(
  region: RegionContextItem,
  imageNumber?: number,
  labels?: { elementsLabel?: string; imageLabel?: string },
): string {
  const elementsLabel = labels?.elementsLabel ?? "Elemente";
  const imageLabel = labels?.imageLabel ?? "Bild";
  const parts = [
    region.label,
    `x=${Math.round(region.x)} y=${Math.round(region.y)} w=${Math.round(region.width)} h=${Math.round(region.height)}`,
  ];
  if (region.overlappingIds.length > 0) {
    parts.push(
      `${elementsLabel}: ${region.overlappingIds.map((id) => "#" + id).join(", ")}`,
    );
  }
  if (imageNumber !== undefined) {
    parts.push(`${imageLabel} ${imageNumber}`);
  }
  return `[${parts.join(" | ")}]`;
}

function drawCrop(
  img: HTMLImageElement,
  viewWidth: number,
  viewHeight: number,
  region: ArtRegion,
  cropScale: number,
  mime: "image/png" | "image/jpeg",
  quality?: number,
): string {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(region.width * cropScale));
  canvas.height = Math.max(1, Math.round(region.height * cropScale));
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  if (mime === "image/jpeg") {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.scale(cropScale, cropScale);
  ctx.translate(-region.x, -region.y);
  ctx.drawImage(img, 0, 0, viewWidth, viewHeight);
  return canvas.toDataURL(mime, quality);
}

export async function captureRegionCrop(
  sourceImg: HTMLImageElement | null,
  fallbackPngBase64: string,
  viewWidth: number,
  viewHeight: number,
  region: ArtRegion,
): Promise<string> {
  if (region.width < 1 || region.height < 1 || viewWidth < 1 || viewHeight < 1) {
    return "";
  }
  const initialScale = Math.max(
    0.25,
    Math.min(2, 1600 / Math.max(1, region.width, region.height)),
  );

  const encode = (img: HTMLImageElement): string => {
    let dataUrl = drawCrop(
      img,
      viewWidth,
      viewHeight,
      region,
      initialScale,
      "image/png",
    );
    if (dataUrl.length > 1_250_000) {
      dataUrl = drawCrop(
        img,
        viewWidth,
        viewHeight,
        region,
        Math.min(1, initialScale * 0.6),
        "image/png",
      );
    }
    if (dataUrl.length > 1_250_000) {
      dataUrl = drawCrop(
        img,
        viewWidth,
        viewHeight,
        region,
        Math.min(1, initialScale * 0.6),
        "image/jpeg",
        0.86,
      );
    }
    return dataUrl;
  };

  if (sourceImg && sourceImg.complete && sourceImg.naturalWidth > 0) {
    try {
      const result = encode(sourceImg);
      if (result.startsWith("data:image/")) return result;
    } catch {
      // Fall back to raster PNG below if SVG canvas draw fails or taints.
    }
  }

  if (!fallbackPngBase64) return "";
  try {
    const img = new Image();
    img.src = "data:image/png;base64," + fallbackPngBase64;
    await img.decode();
    const result = encode(img);
    return result.startsWith("data:image/") ? result : "";
  } catch {
    return "";
  }
}

export function layoutBadgePositions(
  entries: Array<{
    key: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }>,
  scale: number,
): Map<string, BadgePlacement> {
  const result = new Map<string, BadgePlacement>();
  const placed: Array<{ left: number; top: number }> = [];

  for (const entry of entries) {
    let left = Math.max(0, entry.x * scale);
    let top = entry.y * scale - 26;
    let inside = false;
    if (top < 4) {
      left = entry.x * scale + 6;
      top = entry.y * scale + 6;
      inside = true;
    }
    for (let i = 0; i < 6; i++) {
      const collides = placed.some(
        (p) => Math.abs(p.left - left) < 110 && Math.abs(p.top - top) < 24,
      );
      if (!collides) break;
      top += inside ? 26 : -26;
      if (top < 4) {
        inside = true;
        top = entry.y * scale + 6 + (i + 1) * 26;
      }
    }
    placed.push({ left, top });
    result.set(entry.key, { left, top, inside });
  }

  return result;
}
