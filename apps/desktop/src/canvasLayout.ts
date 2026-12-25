import type { Box } from "./Inspector";
import type { LiveStreamState } from "./liveStream";

export type ScreenPreview = {
  id?: string;
  width: number;
  height: number;
  boxes: Box[];
  png: string;
  svg?: string;
  version: number;
};

export type VersionPreviewData = {
  version: number;
  png: string;
  svg?: string;
  sha256: string;
};

export type ScreenCompareState =
  | {
      mode: "slider";
      leftVersion: number;
      rightVersion: number;
      sliderPos: number;
    }
  | {
      mode: "side-by-side";
      versions: number[];
    };

export type CanvasScreenInfo = {
  id: string;
  name: string;
  version: number;
  approved: number | null;
};

export const SCREEN_GAP = 80;
export const COMPARE_CARD_GAP = 32;

export type CanvasSlot = {
  id: string;
  isVirtualLive: boolean;
  x: number;
  y: number;
  baseWidth: number;
  baseHeight: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
};

export type CanvasLayout = {
  slots: CanvasSlot[];
  byId: Map<string, CanvasSlot>;
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
    centerX: number;
    centerY: number;
  };
};

export function computeCanvasSlots(
  screens: CanvasScreenInfo[],
  previews: Record<string, ScreenPreview | undefined>,
  compareByScreen: Record<string, ScreenCompareState | undefined>,
  liveStream: LiveStreamState | null,
): CanvasLayout {
  const isEditingExisting = Boolean(
    liveStream?.active &&
      liveStream.intent !== "new" &&
      liveStream.intent !== "variant" &&
      screens.some((s) => s.id === liveStream.screenId),
  );

  const dims = screens.map((s) => {
    const useLiveDims =
      isEditingExisting &&
      liveStream?.screenId === s.id &&
      liveStream.frameWidth > 0 &&
      liveStream.frameHeight > 0;
    const prev = previews[s.id];
    const baseWidth = useLiveDims
      ? liveStream!.frameWidth
      : (prev?.width ?? 900);
    const baseHeight = useLiveDims
      ? liveStream!.frameHeight
      : (prev?.height ?? 600);
    const cmp = compareByScreen[s.id];
    const isSbs = cmp?.mode === "side-by-side";
    const count = isSbs ? Math.max(2, cmp.versions.length) : 1;
    const width = isSbs
      ? baseWidth * count + COMPARE_CARD_GAP * (count - 1)
      : baseWidth;
    const extra = width - baseWidth;
    return { id: s.id, baseWidth, baseHeight, width, extra };
  });

  const baseX: number[] = [];
  for (let i = 0; i < dims.length; i++) {
    baseX.push(
      i === 0 ? 0 : baseX[i - 1] + dims[i - 1].baseWidth + SCREEN_GAP,
    );
  }

  const slots: CanvasSlot[] = dims.map((d, i) => {
    let shift = -d.extra / 2;
    for (let j = 0; j < i; j++) shift += dims[j].extra / 2;
    for (let j = i + 1; j < dims.length; j++) shift -= dims[j].extra / 2;
    const x = baseX[i] + shift;
    const y = 0;
    return {
      id: d.id,
      isVirtualLive: false,
      x,
      y,
      baseWidth: d.baseWidth,
      baseHeight: d.baseHeight,
      width: d.width,
      height: d.baseHeight,
      centerX: x + d.width / 2,
      centerY: y + d.baseHeight / 2,
    };
  });

  const showVirtualLive = Boolean(
    liveStream?.active &&
      (!screens.some((s) => s.id === liveStream.screenId) ||
        liveStream.intent === "new" ||
        liveStream.intent === "variant"),
  );

  if (showVirtualLive && liveStream) {
    const last = slots[slots.length - 1];
    const x = last ? last.x + last.width + SCREEN_GAP : 0;
    const y = 0;
    const w =
      liveStream.frameWidth > 0
        ? liveStream.frameWidth
        : (liveStream.committedFallback?.width ?? 420);
    const h =
      liveStream.frameHeight > 0
        ? liveStream.frameHeight
        : (liveStream.committedFallback?.height ?? 260);
    slots.push({
      id: "__live_new__",
      isVirtualLive: true,
      x,
      y,
      baseWidth: w,
      baseHeight: h,
      width: w,
      height: h,
      centerX: x + w / 2,
      centerY: y + h / 2,
    });
  }

  const byId = new Map<string, CanvasSlot>();
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const slot of slots) {
    byId.set(slot.id, slot);
    if (slot.x < minX) minX = slot.x;
    if (slot.y < minY) minY = slot.y;
    if (slot.x + slot.width > maxX) maxX = slot.x + slot.width;
    if (slot.y + slot.height > maxY) maxY = slot.y + slot.height;
  }

  if (slots.length === 0) {
    return {
      slots,
      byId,
      bounds: {
        minX: 0,
        minY: 0,
        maxX: 0,
        maxY: 0,
        width: 0,
        height: 0,
        centerX: 0,
        centerY: 0,
      },
    };
  }

  return {
    slots,
    byId,
    bounds: {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(0, maxX - minX),
      height: Math.max(0, maxY - minY),
      centerX: (minX + maxX) / 2,
      centerY: (minY + maxY) / 2,
    },
  };
}
