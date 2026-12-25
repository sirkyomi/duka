import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Columns2,
  Layers,
  Loader2,
  MessageSquare,
  Monitor,
  PanelLeft,
  PanelLeftClose,
  PictureInPicture2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { Box } from "./Inspector";
import {
  VARIANT_AGENT_COLORS,
  type VariantProgressItem,
  type VariantSessionState,
} from "./canvasLayout";
import { useI18n, type TranslationKey } from "./i18n";
import { ModelIcon, resolveProvider } from "./ProviderIcons";

export type HistoryEntry = {
  provider?: string;
  model?: string;
  intent?: string;
  operations?: number;
  timestamp?: number;
  prompt: string;
  note: string;
  screen: string;
  revision: number;
};

export type AgentPhase =
  | "preparing"
  | "browsing"
  | "thinking"
  | "generating"
  | "rendering"
  | "reviewing";

export type LiveTurn = {
  prompt: string;
  images: string[];
  provider: string;
  modelName?: string;
  startedAt: number;
  phase: AgentPhase;
  statusLabel: string;
  thinking: string;
  opsCount: number;
  version?: number;
  variantCount?: number;
  variantProgress?: VariantProgressItem[];
};

export type TurnDetail = {
  thinking: string;
  durationMs: number;
  opsCount: number;
  modelName?: string;
};

export type FailedTurn = {
  prompt: string;
  images: string[];
  error: string;
  provider: string;
};

type ScreenRef = {
  id: string;
  name: string;
  version: number;
  approved: number | null;
};

type LayerPreviewRef = {
  boxes: Box[];
  width: number;
  height: number;
};

const layerTypeLabel: Record<string, string> = {
  text: "T",
  frame: "F",
  rect: "R",
  group: "G",
  image: "B",
  ellipse: "E",
  line: "L",
  polygon: "P",
  path: "P",
};

type Props = {
  activeTab: "chat" | "layers";
  onTabChange: (tab: "chat" | "layers") => void;
  history: HistoryEntry[];
  historyError?: string;
  screens: ScreenRef[];
  screenPreviews: Record<string, LayerPreviewRef | undefined>;
  currentScreenId: string;
  selectedBoxId?: string;
  contextBoxIds: Set<string>;
  liveTurn: LiveTurn | null;
  failedTurn: FailedTurn | null;
  turnDetails: Map<number, TurnDetail>;
  pendingVariants?: VariantSessionState | null;
  applyingVariantId?: string | null;
  onFocusVariants?: () => void;
  onSetVariantCompareMode?: (mode: "side-by-side" | "slider") => void;
  onAdoptVariant?: (variantId: string) => void;
  onDiscardVariants?: () => void;
  busy: boolean;
  onClearHistory: () => void;
  onSelectScreen: (screenId: string) => void;
  onFocusScreen: (screenId: string) => void;
  onSelectLayer: (screenId: string, box: Box) => void;
  onOpenVersions: (screenId: string) => void;
  onRetry: () => void;
  onDismissError: () => void;
  onCollapse?: () => void;
  onUseStarterPrompt?: (prompt: string) => void;
  children: ReactNode;
};

const CHAT_RECT_KEY = "duka.chatRect.v1";
const PANEL_MODE_KEY = "duka.panelMode.v1";
const PANEL_WIDTH_KEY = "duka.panelWidth.v1";
const DEFAULT_CHAT_RECT = { x: 16, y: 16, width: 410, height: 680 };
const DEFAULT_DOCKED_WIDTH = 392;
const MIN_DOCKED_WIDTH = 320;
const MAX_DOCKED_WIDTH = 560;
const DRAG_PADDING = 12;
const MIN_WIDTH = 340;
const MIN_HEIGHT = 280;

const starterPromptKeys: TranslationKey[] = [
  "chat.starter1",
  "chat.starter2",
  "chat.starter3",
];

type PanelMode = "docked" | "floating";

function loadPanelMode(): PanelMode {
  try {
    const raw = localStorage.getItem(PANEL_MODE_KEY);
    return raw === "floating" ? "floating" : "docked";
  } catch {
    return "docked";
  }
}

function savePanelMode(mode: PanelMode) {
  try {
    localStorage.setItem(PANEL_MODE_KEY, mode);
  } catch {}
}

function loadDockedWidth(): number {
  try {
    const raw = Number(localStorage.getItem(PANEL_WIDTH_KEY));
    if (Number.isFinite(raw) && raw >= MIN_DOCKED_WIDTH && raw <= MAX_DOCKED_WIDTH) {
      return raw;
    }
  } catch {}
  return DEFAULT_DOCKED_WIDTH;
}

function saveDockedWidth(width: number) {
  try {
    localStorage.setItem(PANEL_WIDTH_KEY, String(Math.round(width)));
  } catch {}
}

type ChatRect = { x: number; y: number; width: number; height: number };
type ResizeDir = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const resizeDirs: ResizeDir[] = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];

function loadChatRect(): ChatRect {
  try {
    const raw = localStorage.getItem(CHAT_RECT_KEY);
    if (!raw) return DEFAULT_CHAT_RECT;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.x === "number" &&
      Number.isFinite(parsed.x) &&
      typeof parsed.y === "number" &&
      Number.isFinite(parsed.y) &&
      typeof parsed.width === "number" &&
      Number.isFinite(parsed.width) &&
      typeof parsed.height === "number" &&
      Number.isFinite(parsed.height)
    ) {
      return {
        x: parsed.x,
        y: parsed.y,
        width: Math.max(MIN_WIDTH, parsed.width),
        height: Math.max(MIN_HEIGHT, parsed.height),
      };
    }
  } catch {}
  return DEFAULT_CHAT_RECT;
}

function saveChatRect(rect: ChatRect) {
  try {
    localStorage.setItem(CHAT_RECT_KEY, JSON.stringify(rect));
  } catch {}
}

const phaseOrder: AgentPhase[] = [
  "preparing",
  "browsing",
  "thinking",
  "generating",
  "rendering",
  "reviewing",
];

const phaseLabels: { key: AgentPhase; labelKey: TranslationKey }[] = [
  { key: "preparing", labelKey: "chat.phase.preparing" },
  { key: "browsing", labelKey: "chat.phase.browsing" },
  { key: "thinking", labelKey: "chat.phase.thinking" },
  { key: "generating", labelKey: "chat.phase.generating" },
  { key: "rendering", labelKey: "chat.phase.rendering" },
  { key: "reviewing", labelKey: "chat.phase.reviewing" },
];

function formatDuration(ms: number) {
  const sec = Math.max(1, Math.round(ms / 1000));
  if (sec < 60) return `${sec} s`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem ? `${min} min ${rem} s` : `${min} min`;
}

function renderPrompt(text: string): ReactNode {
  const parts = text.split(
    /(\[(?:(?:Referenzbild|Reference image) \d+|(?:Bereich|Region) \d+ \| [^\]]+|[^\]#]+#[A-Za-z0-9_-]+)\])/g,
  );
  return parts.map((part, i) => {
    if (
      (part.startsWith("[Referenzbild ") ||
        part.startsWith("[Reference image ")) &&
      part.endsWith("]")
    ) {
      return (
        <span key={i} className="chat-token ref">
          {part.slice(1, -1)}
        </span>
      );
    }
    const regionMatch = /^\[((?:Bereich|Region) \d+) \| ([^\]]+)\]$/.exec(part);
    if (regionMatch) {
      return (
        <span key={i} className="chat-token region" title={regionMatch[2]}>
          {regionMatch[1]}
        </span>
      );
    }
    const match = /^\[([^\]#]+)#[A-Za-z0-9_-]+\]$/.exec(part);
    if (match) {
      return (
        <span key={i} className="chat-token">
          {match[1].trim()}
        </span>
      );
    }
    return part;
  });
}

function ElapsedTimer({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, []);
  const sec = Math.max(0, Math.floor((now - startedAt) / 1000));
  return <span className="agent-timer">{sec} s</span>;
}

function ThoughtAccordion({
  thinking,
  durationMs,
  defaultOpen = false,
  live = false,
}: {
  thinking: string;
  durationMs?: number;
  defaultOpen?: boolean;
  live?: boolean;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(defaultOpen);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (live) setOpen(defaultOpen);
  }, [defaultOpen, live]);

  useEffect(() => {
    if (open && live && boxRef.current) {
      boxRef.current.scrollTop = boxRef.current.scrollHeight;
    }
  }, [thinking, open, live]);

  const title = live
    ? t("chat.thinkingLive")
    : durationMs
      ? t("chat.thoughtFor", { duration: formatDuration(durationMs) })
      : t("chat.thinkingLive");

  return (
    <div className="thinking-box">
      <button
        type="button"
        className="thinking-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <ChevronDown /> : <ChevronRight />}
        <Sparkles className="thinking-icon" />
        <span>{title}</span>
      </button>
      {open && (
        <div className="thinking-content" ref={boxRef}>
          {thinking}
        </div>
      )}
    </div>
  );
}

export function ChatPanel({
  activeTab,
  onTabChange,
  history,
  historyError,
  screens,
  screenPreviews,
  currentScreenId,
  selectedBoxId,
  contextBoxIds,
  liveTurn,
  failedTurn,
  turnDetails,
  pendingVariants,
  applyingVariantId,
  onFocusVariants,
  onSetVariantCompareMode,
  onAdoptVariant,
  onDiscardVariants,
  busy,
  onClearHistory,
  onSelectScreen,
  onFocusScreen,
  onSelectLayer,
  onOpenVersions,
  onRetry,
  onDismissError,
  onCollapse,
  onUseStarterPrompt,
  children,
}: Props) {
  const { t } = useI18n();
  const [panelMode, setPanelMode] = useState<PanelMode>(loadPanelMode);
  const [dockedWidth, setDockedWidth] = useState<number>(loadDockedWidth);
  const dockedWidthRef = useRef(dockedWidth);
  dockedWidthRef.current = dockedWidth;
  const dockResizeOrigin = useRef<{ startX: number; origW: number } | null>(null);
  const [layerQuery, setLayerQuery] = useState("");
  const [collapsedScreens, setCollapsedScreens] = useState<Set<string>>(
    () => new Set(),
  );
  const totalLayerCount = screens.reduce(
    (sum, s) => sum + (screenPreviews[s.id]?.boxes.length ?? 0),
    0,
  );
  const normalizedQuery = layerQuery.trim().toLowerCase();
  const isDocked = panelMode === "docked";

  function togglePanelMode() {
    const next: PanelMode = panelMode === "docked" ? "floating" : "docked";
    setPanelMode(next);
    savePanelMode(next);
  }

  function startDockResize(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.stopPropagation();
    dockResizeOrigin.current = {
      startX: e.clientX,
      origW: dockedWidthRef.current,
    };
    setResizing(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function moveDockResize(e: React.PointerEvent<HTMLDivElement>) {
    const origin = dockResizeOrigin.current;
    if (!origin) return;
    const next = Math.min(
      MAX_DOCKED_WIDTH,
      Math.max(MIN_DOCKED_WIDTH, origin.origW + (e.clientX - origin.startX)),
    );
    setDockedWidth(next);
  }

  function endDockResize() {
    if (!dockResizeOrigin.current) return;
    dockResizeOrigin.current = null;
    setResizing(false);
    saveDockedWidth(dockedWidthRef.current);
  }

  function handleTabKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      onTabChange(activeTab === "chat" ? "layers" : "chat");
    }
  }
  useEffect(() => {
    if (!currentScreenId) return;
    setCollapsedScreens((prev) => {
      if (!prev.has(currentScreenId)) return prev;
      const next = new Set(prev);
      next.delete(currentScreenId);
      return next;
    });
  }, [currentScreenId]);
  const toggleScreenCollapsed = (screenId: string) => {
    setCollapsedScreens((prev) => {
      const next = new Set(prev);
      if (next.has(screenId)) next.delete(screenId);
      else next.add(screenId);
      return next;
    });
  };
  const activeLayerCount = screenPreviews[currentScreenId]?.boxes.length ?? 0;
  const panelRef = useRef<HTMLElement>(null);
  const [rect, setRect] = useState<ChatRect>(loadChatRect);
  const rectRef = useRef(rect);
  rectRef.current = rect;
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState(false);
  const dragOrigin = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const resizeOrigin = useRef<{
    dir: ResizeDir;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const chronological = [...history].reverse();

  function clampRect(r: ChatRect): ChatRect {
    const panel = panelRef.current;
    const parent = panel?.parentElement;
    if (!panel || !parent) return r;
    const parentRect = parent.getBoundingClientRect();
    const maxAvailW = Math.max(MIN_WIDTH, parentRect.width - DRAG_PADDING * 2);
    const maxAvailH = Math.max(
      MIN_HEIGHT,
      parentRect.height - DRAG_PADDING * 2,
    );
    const width = Math.min(maxAvailW, Math.max(MIN_WIDTH, r.width));
    const height = Math.min(maxAvailH, Math.max(MIN_HEIGHT, r.height));
    const maxX = Math.max(DRAG_PADDING, parentRect.width - width - DRAG_PADDING);
    const maxY = Math.max(
      DRAG_PADDING,
      parentRect.height - height - DRAG_PADDING,
    );
    return {
      x: Math.min(maxX, Math.max(DRAG_PADDING, r.x)),
      y: Math.min(maxY, Math.max(DRAG_PADDING, r.y)),
      width,
      height,
    };
  }

  useEffect(() => {
    function handleResize() {
      setRect((prev) => {
        const next = clampRect(prev);
        if (
          next.x === prev.x &&
          next.y === prev.y &&
          next.width === prev.width &&
          next.height === prev.height
        )
          return prev;
        saveChatRect(next);
        return next;
      });
    }
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  function startDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    if ((e.target as Element).closest("button")) return;
    dragOrigin.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rectRef.current.x,
      origY: rectRef.current.y,
    };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function moveDrag(e: React.PointerEvent<HTMLDivElement>) {
    const origin = dragOrigin.current;
    if (!origin) return;
    const next = clampRect({
      ...rectRef.current,
      x: origin.origX + (e.clientX - origin.startX),
      y: origin.origY + (e.clientY - origin.startY),
    });
    setRect(next);
  }

  function endDrag() {
    if (!dragOrigin.current) return;
    dragOrigin.current = null;
    setDragging(false);
    const clamped = clampRect(rectRef.current);
    setRect(clamped);
    saveChatRect(clamped);
  }

  function startResize(dir: ResizeDir, e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.stopPropagation();
    const cur = rectRef.current;
    resizeOrigin.current = {
      dir,
      startX: e.clientX,
      startY: e.clientY,
      origX: cur.x,
      origY: cur.y,
      origW: cur.width,
      origH: cur.height,
    };
    setResizing(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function moveResize(e: React.PointerEvent<HTMLDivElement>) {
    const origin = resizeOrigin.current;
    const parent = panelRef.current?.parentElement;
    if (!origin || !parent) return;
    const parentRect = parent.getBoundingClientRect();
    const dx = e.clientX - origin.startX;
    const dy = e.clientY - origin.startY;
    let x = origin.origX;
    let y = origin.origY;
    let width = origin.origW;
    let height = origin.origH;

    if (origin.dir.includes("e")) {
      const maxW = Math.max(
        MIN_WIDTH,
        parentRect.width - origin.origX - DRAG_PADDING,
      );
      width = Math.min(maxW, Math.max(MIN_WIDTH, origin.origW + dx));
    }
    if (origin.dir.includes("s")) {
      const maxH = Math.max(
        MIN_HEIGHT,
        parentRect.height - origin.origY - DRAG_PADDING,
      );
      height = Math.min(maxH, Math.max(MIN_HEIGHT, origin.origH + dy));
    }
    if (origin.dir.includes("w")) {
      const right = origin.origX + origin.origW;
      const newX = Math.min(
        right - MIN_WIDTH,
        Math.max(DRAG_PADDING, origin.origX + dx),
      );
      x = newX;
      width = right - newX;
    }
    if (origin.dir.includes("n")) {
      const bottom = origin.origY + origin.origH;
      const newY = Math.min(
        bottom - MIN_HEIGHT,
        Math.max(DRAG_PADDING, origin.origY + dy),
      );
      y = newY;
      height = bottom - newY;
    }

    setRect({ x, y, width, height });
  }

  function endResize() {
    if (!resizeOrigin.current) return;
    resizeOrigin.current = null;
    setResizing(false);
    const clamped = clampRect(rectRef.current);
    setRect(clamped);
    saveChatRect(clamped);
  }

  useEffect(() => {
    const el = scroller.current;
    if (el && stickToBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [
    history.length,
    liveTurn?.phase,
    liveTurn?.opsCount,
    liveTurn?.thinking.length,
    liveTurn?.variantProgress,
    pendingVariants?.batchId,
    pendingVariants?.status,
    failedTurn,
  ]);

  function handleScroll() {
    const el = scroller.current;
    if (!el) return;
    stickToBottom.current =
      el.scrollHeight - el.scrollTop - el.clientHeight < 64;
  }

  const activePhaseIndex = liveTurn ? phaseOrder.indexOf(liveTurn.phase) : -1;

  return (
    <section
      ref={panelRef}
      className={
        "chat-panel" +
        (isDocked ? " is-docked" : " is-floating") +
        (dragging ? " dragging" : "") +
        (resizing ? " resizing" : "")
      }
      style={
        isDocked
          ? { width: dockedWidth }
          : {
              left: rect.x,
              top: rect.y,
              width: rect.width,
              height: rect.height,
            }
      }
      aria-label={t("panel.aria")}
    >
      {isDocked ? (
        <div
          className="dock-resize-handle"
          role="separator"
          aria-orientation="vertical"
          aria-label={t("panel.resizeAria")}
          aria-valuemin={MIN_DOCKED_WIDTH}
          aria-valuemax={MAX_DOCKED_WIDTH}
          aria-valuenow={Math.round(dockedWidth)}
          tabIndex={0}
          onPointerDown={startDockResize}
          onPointerMove={moveDockResize}
          onPointerUp={endDockResize}
          onPointerCancel={endDockResize}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") {
              e.preventDefault();
              const next = Math.min(MAX_DOCKED_WIDTH, dockedWidth + 16);
              setDockedWidth(next);
              saveDockedWidth(next);
            } else if (e.key === "ArrowLeft") {
              e.preventDefault();
              const next = Math.max(MIN_DOCKED_WIDTH, dockedWidth - 16);
              setDockedWidth(next);
              saveDockedWidth(next);
            }
          }}
        />
      ) : (
        <>
          {resizeDirs.map((dir) => (
            <div
              key={dir}
              className={`chat-resize resize-${dir}`}
              aria-hidden="true"
              onPointerDown={(e) => startResize(dir, e)}
              onPointerMove={moveResize}
              onPointerUp={endResize}
              onPointerCancel={endResize}
            >
              {dir === "se" && (
                <svg
                  className="resize-se-icon"
                  width="12"
                  height="12"
                  viewBox="0 0 12 12"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M9.5 3.5L3.5 9.5M10 7.2L7.2 10"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              )}
            </div>
          ))}
          <div
            className="chat-drag-bar"
            title={t("panel.dragTitle")}
            onPointerDown={startDrag}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <span className="chat-drag-pill" aria-hidden="true" />
          </div>
        </>
      )}

      <div
        className="panel-tabs-bar"
        onPointerDown={isDocked ? undefined : startDrag}
        onPointerMove={isDocked ? undefined : moveDrag}
        onPointerUp={isDocked ? undefined : endDrag}
        onPointerCancel={isDocked ? undefined : endDrag}
      >
        <div
          className="panel-tabs"
          role="tablist"
          aria-label={t("panel.tabsAria")}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={handleTabKeyDown}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "chat"}
            tabIndex={activeTab === "chat" ? 0 : -1}
            className={activeTab === "chat" ? "is-active" : ""}
            onClick={() => onTabChange("chat")}
          >
            <MessageSquare />
            <span>{t("panel.tab.chat")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "layers"}
            tabIndex={activeTab === "layers" ? 0 : -1}
            className={activeTab === "layers" ? "is-active" : ""}
            onClick={() => onTabChange("layers")}
          >
            <Layers />
            <span>{t("panel.tab.layers")}</span>
            {activeLayerCount > 0 && (
              <small className="panel-tab-count">{activeLayerCount}</small>
            )}
          </button>
        </div>
        <div
          className="panel-bar-actions"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {activeTab === "chat" && (history.length > 0 || historyError) && (
            <button
              type="button"
              className="chat-clear-btn"
              disabled={busy}
              title={t("panel.clearHistory")}
              aria-label={t("panel.clearHistory")}
              onClick={onClearHistory}
            >
              <Trash2 />
            </button>
          )}
          <button
            type="button"
            className="panel-icon-btn"
            title={isDocked ? t("panel.undockTitle") : t("panel.dockTitle")}
            aria-label={isDocked ? t("panel.undockAria") : t("panel.dockAria")}
            onClick={togglePanelMode}
          >
            {isDocked ? <PictureInPicture2 /> : <PanelLeft />}
          </button>
          {onCollapse && (
            <button
              type="button"
              className="panel-icon-btn"
              title={t("panel.collapseTitle")}
              aria-label={t("panel.collapseAria")}
              onClick={onCollapse}
            >
              <PanelLeftClose />
            </button>
          )}
        </div>
      </div>

      {activeTab === "layers" && (
        <div className="panel-layers" aria-label={t("layers.aria")}>
          {totalLayerCount > 8 && (
            <div className="layer-filter-bar">
              <Search className="layer-filter-icon" aria-hidden="true" />
              <input
                type="search"
                value={layerQuery}
                aria-label={t("layers.filterAria")}
                placeholder={t("layers.filterPlaceholder")}
                onChange={(e) => setLayerQuery(e.target.value)}
              />
              {layerQuery && (
                <button
                  type="button"
                  aria-label={t("layers.resetFilter")}
                  onClick={() => setLayerQuery("")}
                >
                  <X />
                </button>
              )}
            </div>
          )}
          {screens.length === 0 ? (
            <div className="chat-empty">
              <Layers />
              <b>{t("layers.emptyTitle")}</b>
              <p>{t("layers.emptyDesc")}</p>
            </div>
          ) : (() => {
            let totalMatches = 0;
            const rendered = screens.map((screen) => {
              const isCurrent = screen.id === currentScreenId;
              const isExpanded = normalizedQuery
                ? true
                : !collapsedScreens.has(screen.id);
              const allBoxes = screenPreviews[screen.id]?.boxes ?? [];
              const boxes = normalizedQuery
                ? allBoxes.filter(
                    (box) =>
                      box.name.toLowerCase().includes(normalizedQuery) ||
                      box.type.toLowerCase().includes(normalizedQuery),
                  )
                : allBoxes;
              totalMatches += boxes.length;
              if (normalizedQuery && boxes.length === 0) return null;
              return (
                <div
                  key={screen.id}
                  className={
                    "layer-screen-group" + (isCurrent ? " is-current" : "")
                  }
                >
                  <div className="layer-screen-head">
                    <button
                      type="button"
                      className="layer-chevron-btn"
                      aria-expanded={isExpanded}
                      aria-label={
                        isExpanded
                          ? t("layers.collapseScreen", { name: screen.name })
                          : t("layers.expandScreen", { name: screen.name })
                      }
                      onClick={() => toggleScreenCollapsed(screen.id)}
                    >
                      {isExpanded ? <ChevronDown /> : <ChevronRight />}
                    </button>
                    <button
                      type="button"
                      className="layer-screen-btn"
                      onClick={() => onFocusScreen(screen.id)}
                      title={t("layers.focusScreen", { name: screen.name })}
                    >
                      <Monitor />
                      <span className="layer-screen-name">{screen.name}</span>
                      <small className="layer-screen-ver">
                        {t("common.versionShort", { version: screen.version })}
                      </small>
                    </button>
                  </div>
                  {isExpanded && (
                    <div className="layer-screen-items">
                      {boxes.length === 0 ? (
                        <p className="layer-empty-hint">
                          {t("layers.noneAvailable")}
                        </p>
                      ) : (
                        boxes.map((box) => {
                          const isSelected =
                            isCurrent && selectedBoxId === box.id;
                          const inContext =
                            isCurrent && contextBoxIds.has(box.id);
                          return (
                            <button
                              key={box.id}
                              type="button"
                              className={
                                "layer-row" +
                                (isSelected ? " is-selected" : "") +
                                (inContext ? " in-context" : "")
                              }
                              style={{
                                paddingLeft: 16 + Math.min(box.depth, 8) * 14,
                              }}
                              onClick={() => onSelectLayer(screen.id, box)}
                            >
                              <span
                                className={`layer-type-badge type-${box.type}`}
                              >
                                {layerTypeLabel[box.type] ?? "·"}
                              </span>
                              <span className="layer-row-name">{box.name}</span>
                              {inContext && (
                                <span
                                  className="layer-context-dot"
                                  title={t("layers.inContext")}
                                />
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            });
            if (normalizedQuery && totalMatches === 0) {
              return (
                <div className="chat-empty">
                  <Search />
                  <b>{t("layers.noMatchTitle")}</b>
                  <p>{t("layers.noMatchDesc", { query: layerQuery })}</p>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => setLayerQuery("")}
                  >
                    {t("layers.resetFilter")}
                  </button>
                </div>
              );
            }
            return rendered;
          })()}
        </div>
      )}

      <div
        className={
          "chat-messages" + (activeTab !== "chat" ? " is-hidden" : "")
        }
        ref={scroller}
        onScroll={handleScroll}
        aria-live="polite"
      >
        {historyError && (
          <div className="chat-notice" role="alert">
            {historyError}
          </div>
        )}

        {chronological.length === 0 &&
          !liveTurn &&
          !failedTurn &&
          !pendingVariants && (
          <div className="chat-empty">
            <Sparkles />
            <b>{t("chat.emptyTitle")}</b>
            <p>{t("chat.emptyDesc")}</p>
            {onUseStarterPrompt && (
              <div
                className="starter-prompts"
                aria-label={t("chat.starterAria")}
              >
                {starterPromptKeys.map((key) => {
                  const prompt = t(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={busy}
                      onClick={() => onUseStarterPrompt(prompt)}
                    >
                      {prompt}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {chronological.map((entry) => {
          const detail = turnDetails.get(entry.revision);
          const screenName =
            screens.find((s) => s.id === entry.screen)?.name || entry.screen;
          const isCurrent = entry.screen === currentScreenId;
          const opCount = entry.operations ?? detail?.opsCount ?? 0;

          return (
            <article key={entry.revision} className="chat-turn">
              <div className="chat-msg user">
                <div className="chat-bubble">{renderPrompt(entry.prompt)}</div>
              </div>
              <div className="chat-msg assistant">
                <div className="chat-meta">
                  <ModelIcon
                    provider={resolveProvider(entry.provider)}
                    modelId={entry.model}
                    modelName={detail?.modelName || entry.model}
                  />
                  <b>{entry.provider ?? "Codex"}</b>
                  {(detail?.modelName || entry.model) && (
                    <span className="chat-model-tag">
                      {(detail?.modelName || entry.model || "").replace(
                        /^OpenCode \/ /,
                        "",
                      )}
                    </span>
                  )}
                  <button
                    type="button"
                    className="chat-screen-pill"
                    onClick={() =>
                      isCurrent
                        ? onOpenVersions(entry.screen)
                        : onSelectScreen(entry.screen)
                    }
                    title={
                      isCurrent
                        ? t("chat.showVersions")
                        : t("chat.switchToScreen", { name: screenName })
                    }
                  >
                    {screenName} · {t("chat.revShort", { rev: entry.revision })}
                  </button>
                </div>

                {detail?.thinking && (
                  <ThoughtAccordion
                    thinking={detail.thinking}
                    durationMs={detail.durationMs}
                    defaultOpen={false}
                  />
                )}

                <p className="chat-note">{entry.note}</p>

                <div className="chat-done-badge">
                  <Check />
                  <span>
                    {t("chat.draftUpdated")}
                    {opCount > 0
                      ? ` · ${
                          opCount === 1
                            ? t("chat.changeOne")
                            : t("chat.changeMany", { count: opCount })
                        }`
                      : ""}
                  </span>
                </div>
              </div>
            </article>
          );
        })}

        {!liveTurn &&
          pendingVariants?.status === "ready" &&
          pendingVariants.variants.length > 0 && (
            <article className="chat-turn variants-pending">
              <div className="chat-msg user">
                <div className="chat-bubble">
                  {pendingVariants.images.length > 0 && (
                    <div className="chat-thumbs">
                      {pendingVariants.images.map((src, idx) => (
                        <img
                          key={idx}
                          src={src}
                          alt={t("chat.referenceAlt", { index: idx + 1 })}
                        />
                      ))}
                    </div>
                  )}
                  {renderPrompt(pendingVariants.prompt)}
                </div>
              </div>
              <div className="chat-msg assistant">
                <div className="chat-meta">
                  <ModelIcon
                    provider={resolveProvider(pendingVariants.provider)}
                    modelName={pendingVariants.modelName}
                  />
                  <b>{pendingVariants.provider}</b>
                  {pendingVariants.modelName && (
                    <span className="chat-model-tag">
                      {pendingVariants.modelName.replace(/^OpenCode \/ /, "")}
                    </span>
                  )}
                </div>
                <div className="chat-variants-card">
                  <div className="chat-variants-head">
                    <Sparkles className="chat-variants-icon" />
                    <span>
                      {pendingVariants.failedCount > 0
                        ? t("variants.readyPartial", {
                            ready: pendingVariants.variants.length,
                            total: pendingVariants.requestedCount,
                          })
                        : t("variants.readyCount", {
                            count: pendingVariants.variants.length,
                          })}
                    </span>
                    <div className="spacer" />
                    {onDiscardVariants && (
                      <button
                        type="button"
                        className="chat-variant-link-btn is-muted"
                        disabled={Boolean(applyingVariantId)}
                        onClick={onDiscardVariants}
                      >
                        {t("variants.discard")}
                      </button>
                    )}
                  </div>
                  <div className="chat-variants-controls">
                    <div className="compare-mode-toggle" role="tablist">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={
                          pendingVariants.compareMode === "side-by-side"
                        }
                        onClick={() =>
                          onSetVariantCompareMode?.("side-by-side")
                        }
                      >
                        <Columns2 />
                        <span>{t("compare.sideBySideShort")}</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={pendingVariants.compareMode === "slider"}
                        disabled={
                          (pendingVariants.originalPreview ? 1 : 0) +
                            pendingVariants.variants.length <
                          2
                        }
                        onClick={() => onSetVariantCompareMode?.("slider")}
                      >
                        <SlidersHorizontal />
                        <span>{t("compare.sliderShort")}</span>
                      </button>
                    </div>
                    <div className="spacer" />
                    {onFocusVariants && (
                      <button
                        type="button"
                        className="chat-variant-link-btn"
                        onClick={onFocusVariants}
                      >
                        {t("variants.focusCanvas")}
                      </button>
                    )}
                  </div>
                  <ul className="chat-variants-list">
                    {pendingVariants.variants.map((v) => {
                      const isApplying = applyingVariantId === v.id;
                      return (
                        <li key={v.id} className="chat-variant-row">
                          <div className="chat-variant-row-info">
                            <b>{t("variants.label", { index: v.index })}</b>
                            {v.note && <span>{v.note}</span>}
                          </div>
                          <button
                            type="button"
                            className="variant-adopt-btn"
                            disabled={Boolean(applyingVariantId)}
                            onClick={() => onAdoptVariant?.(v.id)}
                          >
                            {isApplying ? (
                              <Loader2 className="spin" />
                            ) : (
                              <Check />
                            )}
                            <span>
                              {isApplying
                                ? t("variants.adopting")
                                : t("variants.adopt")}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            </article>
          )}

        {liveTurn && (
          <article className="chat-turn live">
            <div className="chat-msg user">
              <div className="chat-bubble">
                {liveTurn.images.length > 0 && (
                  <div className="chat-thumbs">
                    {liveTurn.images.map((src, idx) => (
                      <img
                        key={idx}
                        src={src}
                        alt={t("chat.referenceAlt", { index: idx + 1 })}
                      />
                    ))}
                  </div>
                )}
                {renderPrompt(liveTurn.prompt)}
              </div>
            </div>

            <div className="chat-msg assistant">
              <div className="chat-meta">
                <ModelIcon
                  provider={resolveProvider(liveTurn.provider)}
                  modelName={liveTurn.modelName}
                />
                <b>{liveTurn.provider}</b>
                {liveTurn.modelName && (
                  <span className="chat-model-tag">
                    {liveTurn.modelName.replace(/^OpenCode \/ /, "")}
                  </span>
                )}
                <ElapsedTimer startedAt={liveTurn.startedAt} />
              </div>

              <div className="agent-activity">
                <div className="agent-activity-head">
                  <span className="agent-pulse" aria-hidden="true" />
                  <span>{liveTurn.statusLabel}</span>
                </div>

                {liveTurn.variantProgress &&
                liveTurn.variantProgress.length > 0 ? (
                  <ol className="agent-steps variant-progress-list">
                    {liveTurn.variantProgress.map((item) => {
                      const state =
                        item.phase === "done"
                          ? "done"
                          : item.phase === "error"
                            ? "error"
                            : "active";
                      return (
                        <li key={item.index} className="variant-progress-row">
                          <span
                            className="variant-color-dot"
                            style={{
                              background:
                                VARIANT_AGENT_COLORS[
                                  (item.index - 1) % VARIANT_AGENT_COLORS.length
                                ],
                            }}
                            aria-hidden="true"
                          />
                          <b>{t("variants.label", { index: item.index })}</b>
                          <span className="variant-progress-status">
                            {item.phase === "done" ? (
                              <span className="is-done">
                                <Check />
                                {t("common.ready")}
                              </span>
                            ) : item.phase === "error" ? (
                              <span className="is-error">
                                <AlertTriangle />
                                {t("variants.failedBadge")}
                              </span>
                            ) : item.opsCount > 0 ? (
                              <>
                                <Loader2 className="spin" />
                                {item.opsCount === 1
                                  ? t("chat.changeOne")
                                  : t("chat.changeMany", {
                                      count: item.opsCount,
                                    })}
                              </>
                            ) : (
                              <>
                                <Loader2 className="spin" />
                                {item.phase === "rendering"
                                  ? t("variants.statusRendering")
                                  : item.phase === "reviewing"
                                    ? t("variants.statusReviewing")
                                    : item.phase === "generating"
                                      ? t("variants.statusGenerating")
                                      : t("variants.statusThinking")}
                              </>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <ol className="agent-steps">
                    {phaseLabels.map((step, idx) => {
                      const state =
                        idx < activePhaseIndex
                          ? "done"
                          : idx === activePhaseIndex
                            ? "active"
                            : "pending";
                      return (
                        <li key={step.key} className={`step-${state}`}>
                          <span className="step-icon" aria-hidden="true">
                            {state === "done" ? (
                              <Check />
                            ) : state === "active" ? (
                              <Loader2 className="spin" />
                            ) : (
                              <span className="step-dot" />
                            )}
                          </span>
                          <span>
                            {t(step.labelKey)}
                            {step.key === "generating" && liveTurn.opsCount > 0 && (
                              <small>
                                {" "}
                                ·{" "}
                                {liveTurn.opsCount === 1
                                  ? t("chat.changeOne")
                                  : t("chat.changeMany", {
                                      count: liveTurn.opsCount,
                                    })}
                              </small>
                            )}
                            {step.key === "reviewing" &&
                              liveTurn.version !== undefined && (
                                <small>
                                  {" "}
                                  ·{" "}
                                  {t("common.version", {
                                    version: liveTurn.version,
                                  })}
                                </small>
                              )}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                )}

                {liveTurn.thinking && (
                  <ThoughtAccordion
                    thinking={liveTurn.thinking}
                    defaultOpen={liveTurn.phase === "thinking"}
                    live
                  />
                )}
              </div>
            </div>
          </article>
        )}

        {failedTurn && (
          <article className="chat-turn failed">
            <div className="chat-msg user">
              <div className="chat-bubble">
                {failedTurn.images.length > 0 && (
                  <div className="chat-thumbs">
                    {failedTurn.images.map((src, idx) => (
                      <img
                        key={idx}
                        src={src}
                        alt={t("chat.referenceAlt", { index: idx + 1 })}
                      />
                    ))}
                  </div>
                )}
                {renderPrompt(failedTurn.prompt)}
              </div>
            </div>
            <div className="chat-error" role="alert">
              <p>{failedTurn.error}</p>
              <div>
                <button type="button" disabled={busy} onClick={onRetry}>
                  <RotateCcw />
                  {t("common.retry")}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={onDismissError}
                >
                  <X />
                  {t("common.dismiss")}
                </button>
              </div>
            </div>
          </article>
        )}
      </div>

      <div
        className={
          "chat-composer-wrap" + (activeTab !== "chat" ? " is-hidden" : "")
        }
      >
        {children}
      </div>
    </section>
  );
}
