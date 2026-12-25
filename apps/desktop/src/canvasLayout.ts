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

export type VariantCandidate = {
  id: string;
  index: number;
  targetScreenId: string;
  intent: string;
  screenName: string;
  note: string;
  opsCount: number;
  auditScore: number | null;
  width: number;
  height: number;
  png: string;
  svg?: string;
};

export const VARIANT_AGENT_COLORS = [
  "#a73120",
  "#1d6f5a",
  "#2563eb",
  "#9333ea",
  "#c26b11",
] as const;

export type VariantProgressItem = {
  index: number;
  phase:
    | "preparing"
    | "thinking"
    | "generating"
    | "rendering"
    | "reviewing"
    | "done"
    | "error";
  statusLabel: string;
  opsCount: number;
  screenName?: string;
  note?: string;
  error?: string;
  preview?: { width: number; height: number; png: string; svg?: string };
  liveStream?: LiveStreamState | null;
};

export const ORIGINAL_VARIANT_ID = "__original__";

export type OriginalPreview = {
  screenName: string;
  version: number;
  width: number;
  height: number;
  png: string;
  svg?: string;
};

export type VariantSessionState = {
  status: "generating" | "ready";
  batchId: string | null;
  baseRevision: number;
  prompt: string;
  images: string[];
  provider: string;
  modelName?: string;
  startedAt: number;
  durationMs?: number;
  requestedCount: number;
  failedCount: number;
  targetScreenId: string;
  isNewScreen: boolean;
  baseWidth: number;
  baseHeight: number;
  originalPreview?: OriginalPreview | null;
  progress: VariantProgressItem[];
  variants: VariantCandidate[];
  compareMode: "side-by-side" | "slider";
  visibleVariantIds: string[];
  sliderLeftId: string;
  sliderRightId: string;
  sliderPos: number;
};

export type BrowserViewportPreset = "desktop" | "tablet" | "mobile" | "custom";

export const BROWSER_PRESET_SIZES: Record<
  Exclude<BrowserViewportPreset, "custom">,
  { width: number; height: number }
> = {
  desktop: { width: 1280, height: 800 },
  tablet: { width: 834, height: 1112 },
  mobile: { width: 390, height: 844 },
};

export type BrowserAsset = {
  id: string;
  kind: "logo" | "icon" | "image";
  label: string;
  width: number;
  height: number;
  aspectRatio: number;
  sourceUrl: string;
  mimeType: string;
  dataUrl: string;
};

export type CanvasBrowserScreen = {
  id: string;
  url: string;
  title: string;
  width: number;
  height: number;
  preset: BrowserViewportPreset;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  agentOwned?: boolean;
  agentControlled?: boolean;
  actionLabel?: string;
  snapshot?: string | null;
  assets: BrowserAsset[];
  error?: string;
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
  isVirtualVariants?: boolean;
  isBrowserScreen?: boolean;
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

function measureVariantSession(vs: VariantSessionState): {
  width: number;
  height: number;
} {
  if (vs.status === "generating") {
    const count = Math.max(1, vs.progress.length || vs.requestedCount);
    const items =
      vs.progress.length > 0
        ? vs.progress
        : Array.from({ length: count }, () => ({
            preview: undefined,
            liveStream: undefined,
          }));
    const width =
      items.reduce(
        (sum, p) =>
          sum +
          (p.preview?.width ??
            (p.liveStream?.frameWidth ? p.liveStream.frameWidth : undefined) ??
            vs.baseWidth),
        0,
      ) +
      COMPARE_CARD_GAP * Math.max(0, items.length - 1);
    const height = Math.max(
      ...items.map(
        (p) =>
          p.preview?.height ??
          (p.liveStream?.frameHeight ? p.liveStream.frameHeight : undefined) ??
          vs.baseHeight,
      ),
      vs.baseHeight,
    );
    return { width, height };
  }
  const allItems: Array<{ id: string; width: number; height: number }> = [];
  if (vs.originalPreview) {
    allItems.push({
      id: ORIGINAL_VARIANT_ID,
      width: vs.originalPreview.width,
      height: vs.originalPreview.height,
    });
  }
  for (const v of vs.variants) {
    allItems.push({ id: v.id, width: v.width, height: v.height });
  }
  if (vs.compareMode === "slider" && allItems.length >= 2) {
    const left =
      allItems.find((v) => v.id === vs.sliderLeftId) ?? allItems[0];
    const right =
      allItems.find((v) => v.id === vs.sliderRightId) ?? allItems[1];
    return {
      width: Math.max(left.width, right.width),
      height: Math.max(left.height, right.height),
    };
  }
  const visible = allItems.filter((v) =>
    vs.visibleVariantIds.includes(v.id),
  );
  const list = visible.length > 0 ? visible : allItems;
  if (list.length === 0) {
    return { width: vs.baseWidth, height: vs.baseHeight };
  }
  return {
    width:
      list.reduce((sum, v) => sum + v.width, 0) +
      COMPARE_CARD_GAP * Math.max(0, list.length - 1),
    height: Math.max(...list.map((v) => v.height)),
  };
}

export function computeCanvasSlots(
  screens: CanvasScreenInfo[],
  previews: Record<string, ScreenPreview | undefined>,
  compareByScreen: Record<string, ScreenCompareState | undefined>,
  liveStream: LiveStreamState | null,
  variantSession?: VariantSessionState | null,
  browserScreens: CanvasBrowserScreen[] = [],
): CanvasLayout {
  const isEditingVariants = Boolean(
    variantSession &&
      !variantSession.isNewScreen &&
      screens.some((s) => s.id === variantSession.targetScreenId),
  );
  const isEditingExisting = Boolean(
    !isEditingVariants &&
      liveStream?.active &&
      liveStream.intent !== "new" &&
      liveStream.intent !== "variant" &&
      screens.some((s) => s.id === liveStream.screenId),
  );

  const dims = screens.map((s) => {
    const prev = previews[s.id];
    if (isEditingVariants && variantSession?.targetScreenId === s.id) {
      const m = measureVariantSession(variantSession);
      const baseWidth = prev?.width ?? variantSession.baseWidth;
      return {
        id: s.id,
        baseWidth: m.width,
        baseHeight: m.height,
        width: m.width,
        extra: m.width - baseWidth,
      };
    }
    const useLiveDims =
      isEditingExisting &&
      liveStream?.screenId === s.id &&
      liveStream.frameWidth > 0 &&
      liveStream.frameHeight > 0;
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
    !variantSession &&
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

  if (variantSession && !isEditingVariants) {
    const m = measureVariantSession(variantSession);
    const last = slots[slots.length - 1];
    const x = last ? last.x + last.width + SCREEN_GAP : 0;
    const y = 0;
    slots.push({
      id: "__variants_new__",
      isVirtualLive: false,
      isVirtualVariants: true,
      x,
      y,
      baseWidth: m.width,
      baseHeight: m.height,
      width: m.width,
      height: m.height,
      centerX: x + m.width / 2,
      centerY: y + m.height / 2,
    });
  }

  for (const bs of browserScreens) {
    const last = slots[slots.length - 1];
    const x = last ? last.x + last.width + SCREEN_GAP : 0;
    const y = 0;
    const w = Math.max(320, Math.round(bs.width || 1280));
    const h = Math.max(320, Math.round(bs.height || 800));
    slots.push({
      id: bs.id,
      isVirtualLive: false,
      isBrowserScreen: true,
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
