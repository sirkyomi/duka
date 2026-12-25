import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import {
  AlertTriangle,
  ArchiveRestore,
  ArrowUp,
  Undo2,
  Redo2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns2,
  Crop,
  FolderOpen,
  Globe,
  Download,
  Hand,
  ImagePlus,
  Info,
  Layers,
  LayoutGrid,
  Loader2,
  Maximize2,
  Minus,
  MousePointer2,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Monitor,
  RefreshCw,
  Settings,
  Wand2,
  X,
  Focus,
} from "lucide-react";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-sans/latin-700.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-700.css";
import "@fontsource/instrument-serif/latin-400.css";
import "@fontsource/plus-jakarta-sans/latin-400.css";
import "@fontsource/plus-jakarta-sans/latin-500.css";
import "@fontsource/plus-jakarta-sans/latin-600.css";
import "@fontsource/plus-jakarta-sans/latin-700.css";
import type { DukaDocument, DukaOperation, DukaTokens } from "@duka/schema";
import mark from "../mark.svg";
import "./style.css";

import {
  I18nProvider,
  useI18n,
  type TranslationKey,
} from "./i18n";
import { Inspector, type Box } from "./Inspector";
import { LiveCanvas, StreamDraftPlaceholder } from "./LiveCanvas";
import {
  captureRegionCrop,
  findOverlappingBoxes,
  formatRegionPromptToken,
  layoutBadgePositions,
  nextRegionNumber,
  type ArtRegion,
  type CanvasContextItem,
  type RegionContextItem,
} from "./canvasContext";
import {
  applyLiveStreamOpsBatch,
  computeBatchDrainSize,
  computeFrameLayout,
  createLiveBaseDoc,
  type CommittedRoundPreview,
  type LiveStreamState,
  type StreamHighlight,
} from "./liveStream";
import {
  BROWSER_PRESET_SIZES,
  COMPARE_CARD_GAP,
  computeCanvasSlots,
  ORIGINAL_VARIANT_ID,
  type BrowserAsset,
  type BrowserViewportPreset,
  type CanvasBrowserScreen,
  type OriginalPreview,
  type ScreenCompareState,
  type ScreenPreview,
  type VariantCandidate,
  type VariantProgressItem,
  type VariantSessionState,
  type VersionPreviewData,
} from "./canvasLayout";
import {
  SideBySideCompareArt,
  SliderCompareArt,
  VersionPopover,
} from "./ScreenCompare";
import {
  VariantGeneratingStage,
  VariantSideBySideArt,
  VariantSliderArt,
} from "./VariantCompare";
import {
  ChatPanel,
  type AgentPhase,
  type FailedTurn,
  type HistoryEntry,
  type LiveTurn,
  type TurnDetail,
} from "./ChatPanel";
import {
  ModelIcon,
  providers,
  type Model,
  type Provider,
} from "./ProviderIcons";
import { ModelPicker } from "./ModelPicker";
import { SettingsDialog, type ProviderState } from "./SettingsDialog";
import { SetupWizard } from "./SetupWizard";
import { CanvasBrowserCard } from "./CanvasBrowserCard";
import type { SettingsTab, SystemStatus, ToastMessage } from "./types";
type Intent = "auto" | "edit" | "new" | "variant";
type Project = {
  componentWarning?: string;
  recent?: string[];
  openedPath?: string;
  recentError?: string;
  name: string;
  id: string;
  screens: {
    id: string;
    name: string;
    version: number;
    approved: number | null;
    undo: boolean;
    redo: boolean;
    sha256: string;
  }[];
  revision: number;
  preview: null | ScreenPreview;
  previews?: Record<string, ScreenPreview>;
  history: HistoryEntry[];
  historyError?: string;
};
const ENABLED_PROVIDERS_KEY = "duka.enabledProviders.v1";
const SELECTED_MODEL_KEY = "duka.selectedModel.v1";
const SETUP_DONE_KEY = "duka.setupCompleted.v1";
const ADAPTIVE_EXPORT_KEY = "duka.adaptiveExport.v1";
const FULL_AGENT_ACCESS_KEY = "duka.fullAgentAccess.v1";
const PANEL_COLLAPSED_KEY = "duka.panelCollapsed.v1";
const VARIANTS_ENABLED_KEY = "duka.variantsEnabled.v1";
const VARIANT_COUNT_KEY = "duka.variantCount.v1";
const CANVAS_BROWSERS_PREFIX = "duka.canvasBrowsers.v1:";

type SavedCanvasBrowser = {
  id: string;
  url: string;
  title: string;
  width: number;
  height: number;
  preset: BrowserViewportPreset;
};

function loadSavedBrowserScreens(projectKey: string): CanvasBrowserScreen[] {
  if (!projectKey) return [];
  try {
    const raw = localStorage.getItem(CANVAS_BROWSERS_PREFIX + projectKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => x && typeof x.id === "string" && typeof x.url === "string")
      .slice(0, 8)
      .map((x: SavedCanvasBrowser) => ({
        id: x.id,
        url: x.url,
        title: typeof x.title === "string" ? x.title : x.url,
        width: Number.isFinite(x.width) ? Math.max(320, Math.min(2200, x.width)) : 1280,
        height: Number.isFinite(x.height) ? Math.max(320, Math.min(1600, x.height)) : 800,
        preset:
          x.preset === "desktop" ||
          x.preset === "tablet" ||
          x.preset === "mobile" ||
          x.preset === "custom"
            ? x.preset
            : "desktop",
        loading: false,
        canGoBack: false,
        canGoForward: false,
        snapshot: null,
        assets: [],
      }));
  } catch {
    return [];
  }
}

function saveSavedBrowserScreens(
  projectKey: string,
  list: CanvasBrowserScreen[],
) {
  if (!projectKey) return;
  try {
    const slim: SavedCanvasBrowser[] = list.slice(0, 8).map((s) => ({
      id: s.id,
      url: s.url,
      title: s.title,
      width: s.width,
      height: s.height,
      preset: s.preset,
    }));
    if (slim.length === 0) {
      localStorage.removeItem(CANVAS_BROWSERS_PREFIX + projectKey);
    } else {
      localStorage.setItem(
        CANVAS_BROWSERS_PREFIX + projectKey,
        JSON.stringify(slim),
      );
    }
  } catch {}
}

function loadVariantCount(): number {
  try {
    const raw = Number(localStorage.getItem(VARIANT_COUNT_KEY));
    if (Number.isInteger(raw) && raw >= 1 && raw <= 5) return raw;
  } catch {}
  return 3;
}

function saveVariantCount(count: number) {
  try {
    localStorage.setItem(
      VARIANT_COUNT_KEY,
      String(Math.max(1, Math.min(5, Math.round(count)))),
    );
  } catch {}
}

function loadSetupDone(): boolean {
  try {
    return localStorage.getItem(SETUP_DONE_KEY) === "1";
  } catch {
    return false;
  }
}

function saveSetupDone(done: boolean) {
  try {
    if (done) localStorage.setItem(SETUP_DONE_KEY, "1");
    else localStorage.removeItem(SETUP_DONE_KEY);
  } catch {}
}

function loadBoolPref(key: string, fallback = false): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === "1") return true;
    if (raw === "0") return false;
  } catch {}
  return fallback;
}

function saveBoolPref(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? "1" : "0");
  } catch {}
}

function loadEnabledProviders(): Provider[] {
  try {
    const raw = localStorage.getItem(ENABLED_PROVIDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((p): p is Provider =>
      (providers as readonly string[]).includes(p),
    );
  } catch {
    return [];
  }
}

function saveEnabledProviders(list: Provider[]) {
  try {
    localStorage.setItem(ENABLED_PROVIDERS_KEY, JSON.stringify(list));
  } catch {}
}

type SavedModel = { provider: Provider; modelId: string; effort: string };

function loadSavedModel(): SavedModel | null {
  try {
    const raw = localStorage.getItem(SELECTED_MODEL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      (providers as readonly string[]).includes(parsed.provider) &&
      typeof parsed.modelId === "string"
    ) {
      return {
        provider: parsed.provider,
        modelId: parsed.modelId,
        effort: typeof parsed.effort === "string" ? parsed.effort : "",
      };
    }
    return null;
  } catch {
    return null;
  }
}

function saveSelectedModel(value: SavedModel | null) {
  try {
    if (value) localStorage.setItem(SELECTED_MODEL_KEY, JSON.stringify(value));
    else localStorage.removeItem(SELECTED_MODEL_KEY);
  } catch {}
}

function createInitialProviderStates(): Record<Provider, ProviderState> {
  const enabled = new Set(loadEnabledProviders());
  return {
    Codex: { enabled: enabled.has("Codex"), status: "idle", models: [] },
    OpenCode: { enabled: enabled.has("OpenCode"), status: "idle", models: [] },
    "Claude Code": {
      enabled: enabled.has("Claude Code"),
      status: "idle",
      models: [],
    },
    Google: { enabled: enabled.has("Google"), status: "idle", models: [] },
  };
}

type Menu = "models" | "project" | "context" | "export" | "screens" | "variants" | null;
const effortLabelKeys: Record<string, TranslationKey> = {
  auto: "effort.auto",
  minimal: "effort.minimal",
  low: "effort.low",
  medium: "effort.medium",
  high: "effort.high",
  xhigh: "effort.xhigh",
  none: "effort.none",
};
function invokeRequest<T>(
  action: string,
  data: object = {},
  status = (s: string) => {},
  desktopError = "Please launch Duka as a desktop app.",
) {
  if (!isTauri()) return Promise.reject(new Error(desktopError));
  const progress = new Channel<string>();
  progress.onmessage = status;
  return invoke<T>("request", { action, data, progress });
}
const hitContext = document.createElement("canvas").getContext("2d");
const outlines = new WeakMap<Box, Path2D>();
const masks = new WeakMap<Box, string>();
function containsPoint(b: Box, x: number, y: number) {
  const mask = b.coverage;
  if (mask) {
    const col = Math.floor(x) - mask.x,
      row = Math.floor(y) - mask.y;
    if (col < 0 || row < 0 || col >= mask.width || row >= mask.height)
      return false;
    let bytes = masks.get(b);
    if (bytes === undefined) {
      bytes = atob(mask.bits);
      masks.set(b, bytes);
    }
    const index = row * mask.width + col;
    if (!(bytes.charCodeAt(index >> 3) & (1 << (index & 7)))) return false;
  }
  if (b.hit && hitContext) {
    let shape = outlines.get(b);
    if (!shape) {
      shape = new Path2D(b.hit.d);
      outlines.set(b, shape);
    }
    return hitContext.isPointInPath(shape, x, y, b.hit.rule);
  }
  if (!b.polygon)
    return x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;
  return b.polygon.every(([a, c], i, points) => {
    const [u, v] = points[(i + 1) % points.length];
  return (u - a) * (y - c) - (v - c) * (x - a) >= -0.01;
  });
}
function App() {
  const { t, meta, localizeStatus } = useI18n();
  const effortLabel = (e: string) =>
    effortLabelKeys[e] ? t(effortLabelKeys[e]) : e;
  const request = <T,>(
    action: string,
    data: object = {},
    status = (s: string) => {},
  ) =>
    invokeRequest<T>(
      action,
      { ...data, locale: meta.code, languageName: meta.llmLanguageName },
      (raw) => status(raw.startsWith("\u001e") ? raw : localizeStatus(raw)),
      t("error.desktopRequired"),
    );
  const [project, setProject] = useState<Project>();
  const [adaptive, setAdaptive] = useState<boolean>(() =>
    loadBoolPref(ADAPTIVE_EXPORT_KEY, false),
  );
  const [fullAgentAccess, setFullAgentAccess] = useState<boolean>(() =>
    loadBoolPref(FULL_AGENT_ACCESS_KEY, false),
  );
  const [browserScreens, setBrowserScreens] = useState<CanvasBrowserScreen[]>([]);
  const browserScreensRef = useRef<CanvasBrowserScreen[]>(browserScreens);
  browserScreensRef.current = browserScreens;
  const [liveBrowserIds, setLiveBrowserIds] = useState<Set<string>>(() => new Set());
  const [browserAssetsPopoverId, setBrowserAssetsPopoverId] = useState<string | null>(null);
  const [browserSyncTick, setBrowserSyncTick] = useState(0);
  const [isPanning, setIsPanning] = useState(false);
  const [isResizingBrowser, setIsResizingBrowser] = useState(false);
  const [anyDialogOpen, setAnyDialogOpen] = useState(false);
  const browserViewportRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const pendingFocusBrowserIdRef = useRef<string | null>(null);
  const loadedBrowserProjectKeyRef = useRef<string>("");

  useEffect(() => {
    const update = () =>
      setAnyDialogOpen(Boolean(document.querySelector("dialog[open]")));
    update();
    const mo = new MutationObserver(update);
    mo.observe(document.body, {
      attributes: true,
      attributeFilter: ["open"],
      subtree: true,
    });
    return () => mo.disconnect();
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    const ch = new Channel<Record<string, unknown>>();
    ch.onmessage = (msg) => {
      const ev = msg?.event;
      if (ev === "browser_created" && msg.screen && typeof msg.screen === "object") {
        const s = msg.screen as Record<string, unknown>;
        const id = typeof s.id === "string" ? s.id : "";
        if (!id) return;
        const next: CanvasBrowserScreen = {
          id,
          url: typeof s.url === "string" ? s.url : "",
          title: typeof s.title === "string" ? s.title : "Browser",
          width: typeof s.width === "number" ? s.width : 1280,
          height: typeof s.height === "number" ? s.height : 800,
          preset:
            s.preset === "tablet" || s.preset === "mobile" || s.preset === "custom"
              ? s.preset
              : "desktop",
          loading: Boolean(s.loading),
          canGoBack: Boolean(s.canGoBack),
          canGoForward: Boolean(s.canGoForward),
          agentOwned: Boolean(s.agentOwned),
          agentControlled: Boolean(s.agentControlled),
          actionLabel: typeof s.actionLabel === "string" ? s.actionLabel : "",
          snapshot: null,
          assets: Array.isArray(s.assets) ? (s.assets as BrowserAsset[]) : [],
        };
        pendingFocusBrowserIdRef.current = id;
        setBrowserScreens((prev) =>
          prev.some((item) => item.id === id)
            ? prev.map((item) => (item.id === id ? { ...item, ...next } : item))
            : [...prev, next],
        );
      } else if (ev === "browser_state" && typeof msg.id === "string") {
        const id = msg.id;
        setBrowserScreens((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  url: typeof msg.url === "string" && msg.url ? msg.url : item.url,
                  title:
                    typeof msg.title === "string" && msg.title
                      ? msg.title
                      : item.title,
                  loading:
                    typeof msg.loading === "boolean" ? msg.loading : item.loading,
                  canGoBack:
                    typeof msg.canGoBack === "boolean"
                      ? msg.canGoBack
                      : item.canGoBack,
                  canGoForward:
                    typeof msg.canGoForward === "boolean"
                      ? msg.canGoForward
                      : item.canGoForward,
                  agentControlled:
                    typeof msg.agentControlled === "boolean"
                      ? msg.agentControlled
                      : item.agentControlled,
                  actionLabel:
                    typeof msg.actionLabel === "string"
                      ? msg.actionLabel
                      : item.actionLabel,
                }
              : item,
          ),
        );
      } else if (
        ev === "browser_snapshot" &&
        typeof msg.id === "string" &&
        typeof msg.screenshot === "string"
      ) {
        const id = msg.id;
        const shot = msg.screenshot;
        setBrowserScreens((prev) =>
          prev.map((item) =>
            item.id === id
              ? {
                  ...item,
                  snapshot: shot,
                  url:
                    typeof msg.url === "string" && msg.url ? msg.url : item.url,
                  title:
                    typeof msg.title === "string" && msg.title
                      ? msg.title
                      : item.title,
                }
              : item,
          ),
        );
      } else if (
        ev === "browser_assets" &&
        typeof msg.id === "string" &&
        Array.isArray(msg.assets)
      ) {
        const id = msg.id;
        const assets = msg.assets as BrowserAsset[];
        setBrowserScreens((prev) =>
          prev.map((item) => (item.id === id ? { ...item, assets } : item)),
        );
      } else if (ev === "browser_ready" && typeof msg.id === "string") {
        setBrowserSyncTick((n) => n + 1);
      } else if (ev === "browser_closed" && typeof msg.id === "string") {
        const id = msg.id;
        setBrowserScreens((prev) => prev.filter((item) => item.id !== id));
      }
    };
    void invoke("canvas_browser_subscribe", { events: ch }).catch(() => {});
  }, []);
  const [exportTarget, setExportTarget] = useState<"current" | "approved">(
    "current",
  );
  const [menu, setMenu] = useState<Menu>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [systemLoading, setSystemLoading] = useState(false);
  const [installingSystem, setInstallingSystem] = useState(false);
  const [systemError, setSystemError] = useState("");
  const [wizardOpen, setWizardOpen] = useState<boolean>(() => !loadSetupDone());
  const [wizardMode, setWizardMode] = useState<"page" | "modal">("page");
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("providers");
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() =>
    loadBoolPref(PANEL_COLLAPSED_KEY, false),
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastSeqRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const canvasAreaRef = useRef<HTMLDivElement>(null);
  const [canvasDims, setCanvasDims] = useState({
    width: Math.max(320, innerWidth - 392),
    height: Math.max(240, innerHeight - 56),
  });
  const showToast = (kind: ToastMessage["kind"], message: string) => {
    if (!message) return;
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    const id = ++toastSeqRef.current;
    setToast({ id, kind, message });
    if (kind === "success") {
      toastTimerRef.current = window.setTimeout(() => {
        toastTimerRef.current = null;
        setToast((prev) => (prev?.id === id ? null : prev));
      }, 4500);
    }
  };
  const clearToast = () => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  };
  const setError = (msg: string) => {
    if (!msg) clearToast();
    else showToast("error", msg);
  };
  const updateAdaptiveDefault = (value: boolean) => {
    setAdaptive(value);
    saveBoolPref(ADAPTIVE_EXPORT_KEY, value);
  };
  const updateFullAgentAccess = (value: boolean) => {
    setFullAgentAccess(value);
    saveBoolPref(FULL_AGENT_ACCESS_KEY, value);
  };
  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      saveBoolPref(PANEL_COLLAPSED_KEY, next);
      return next;
    });
  };
  const openSettings = (tab: SettingsTab = "providers") => {
    setMenu(null);
    setSettingsTab(tab);
    settingsDialog.current?.showModal();
    if (
      tab === "system" &&
      isTauri() &&
      !systemLoading &&
      !installingSystem &&
      !active.current
    ) {
      void refreshSystemStatus();
    }
  };
  const launchWizard = () => {
    setMenu(null);
    setWizardMode(project ? "modal" : "page");
    setWizardOpen(true);
    if (isTauri() && !systemStatus && !systemLoading) {
      void refreshSystemStatus();
    }
  };
  const rescueDialog = useRef<HTMLDialogElement>(null);
  const [backup, setBackup] = useState<{
    name: string;
    fingerprint: string;
    screens: { id: string; latest: number }[];
  }>();
  const [screenIndex, setScreenIndex] = useState(0);
  const [rescueVersion, setRescueVersion] = useState("");
  const [rescueError, setRescueError] = useState("");
  const chosen = backup?.screens[screenIndex];
  async function pickBackup() {
    if (active.current) return;
    active.current = true;
    setBusy(t("busy.readingBackup"));
    setRescueError("");
    try {
      const result = await request<typeof backup | null>("recoveryList");
      if (!result) return;
      setBackup(result);
      setScreenIndex(0);
      setRescueVersion(String(result.screens[0].latest));
    } catch (e) {
      setRescueError(String(e));
    } finally {
      active.current = false;
      setBusy("");
    }
  }
  const setup = useRef<HTMLDialogElement>(null);
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const [installAgent, setInstallAgent] = useState(false);
  const [loginTarget, setLoginTarget] = useState<Provider | null>(null);
  const [providerStates, setProviderStates] = useState<
    Record<Provider, ProviderState>
  >(() => createInitialProviderStates());
  const providerStatesRef = useRef(providerStates);
  providerStatesRef.current = providerStates;
  const [refreshingProviders, setRefreshingProviders] = useState(false);
  const [provider, setProvider] = useState<Provider>("Codex");
  const [model, setModel] = useState<Model>();
  const modelRef = useRef<Model | undefined>(model);
  modelRef.current = model;
  const [effort, setEffort] = useState("");
  const [busy, setBusy] = useState("");
  const approval = useRef<HTMLDialogElement>(null);
  const [approving, setApproving] = useState(false);
  const restoreDialog = useRef<HTMLDialogElement>(null);
  const [restoring, setRestoring] = useState(false);
  const [panelTab, setPanelTab] = useState<"chat" | "layers">("chat");
  const [camera, setCamera] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const cameraInitializedRef = useRef(false);
  const [isLayoutAnimating, setIsLayoutAnimating] = useState(false);
  const layoutAnimTimerRef = useRef<number | null>(null);
  const [isCameraGliding, setIsCameraGliding] = useState(false);
  const cameraGlideTimerRef = useRef<number | null>(null);
  const [compareByScreen, setCompareByScreen] = useState<
    Record<string, ScreenCompareState>
  >({});
  const [inspectedVersionByScreen, setInspectedVersionByScreen] = useState<
    Record<string, number>
  >({});
  const [versionPopoverScreenId, setVersionPopoverScreenId] = useState<
    string | null
  >(null);
  const [versionCache, setVersionCache] = useState<
    Record<string, VersionPreviewData>
  >({});
  const versionCacheRef = useRef(versionCache);
  versionCacheRef.current = versionCache;
  const [loadingVersions, setLoadingVersions] = useState<Set<string>>(
    () => new Set(),
  );
  const versionFetchQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [versionActionTarget, setVersionActionTarget] = useState<{
    screenId: string;
    version: number;
    sha256: string;
  } | null>(null);
  const actionScreen = project?.screens.find(
    (s) => s.id === versionActionTarget?.screenId,
  );
  const [spacePan, setSpacePan] = useState(false);
  const clarify = useRef<HTMLDialogElement>(null);
  const [newScreen, setNewScreen] = useState(false);
  const [variantsEnabled, setVariantsEnabled] = useState<boolean>(() =>
    loadBoolPref(VARIANTS_ENABLED_KEY, false),
  );
  const [variantCount, setVariantCount] = useState<number>(() =>
    loadVariantCount(),
  );
  const effectiveVariantCount = variantsEnabled ? variantCount : 1;
  const [variantSession, setVariantSession] =
    useState<VariantSessionState | null>(null);
  const variantSessionRef = useRef<VariantSessionState | null>(null);
  variantSessionRef.current = variantSession;
  const [applyingVariantId, setApplyingVariantId] = useState<string | null>(
    null,
  );
  const [working, setWorking] = useState(false);
  const [liveTurn, setLiveTurn] = useState<LiveTurn | null>(null);
  const [liveStream, setLiveStream] = useState<LiveStreamState | null>(null);
  const liveDocRef = useRef<DukaDocument | null>(null);
  const liveTokensRef = useRef<Partial<DukaTokens> | null>(null);
  const liveMetaRef = useRef<{
    round: number;
    screenId: string;
    screenName: string;
    intent: string;
    opCount: number;
    committedFallback: CommittedRoundPreview | null;
    renderTick: number;
    pulseKey: number;
  }>({
    round: 1,
    screenId: "",
    screenName: "",
    intent: "auto",
    opCount: 0,
    committedFallback: null,
    renderTick: 0,
    pulseKey: 0,
  });
  const opQueueRef = useRef<DukaOperation[]>([]);
  const rafIdRef = useRef<number | null>(null);
  const highlightSeqRef = useRef(0);
  const highlightTimersRef = useRef<Map<number, number>>(new Map());
  const activeHighlightsRef = useRef<StreamHighlight[]>([]);
  const flushingRef = useRef(false);
  type VariantStreamRuntime = {
    index: number;
    round: number;
    screenId: string;
    screenName: string;
    intent: string;
    opCount: number;
    doc: DukaDocument | null;
    tokens: Partial<DukaTokens> | null;
    committedFallback: CommittedRoundPreview | null;
    opQueue: DukaOperation[];
    highlights: StreamHighlight[];
    cursor: LiveStreamState["cursor"];
    renderTick: number;
    pulseKey: number;
  };
  const variantStreamsRef = useRef<Map<number, VariantStreamRuntime>>(new Map());
  const variantRafIdRef = useRef<number | null>(null);
  const variantHighlightTimersRef = useRef<Map<string, number>>(new Map());
  const clearVariantStreams = () => {
    if (variantRafIdRef.current !== null) {
      window.cancelAnimationFrame(variantRafIdRef.current);
      variantRafIdRef.current = null;
    }
    for (const timer of variantHighlightTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    variantHighlightTimersRef.current.clear();
    variantStreamsRef.current.clear();
  };
  const buildVariantLiveState = (rt: VariantStreamRuntime): LiveStreamState => {
    const frame = rt.doc ? computeFrameLayout(rt.doc) : null;
    return {
      active: true,
      round: rt.round,
      screenId: rt.screenId,
      screenName: frame?.name ?? rt.screenName,
      intent: rt.intent,
      opCount: rt.opCount,
      doc: rt.doc,
      frameId: frame?.frameId ?? null,
      frameWidth: frame?.width ?? (rt.committedFallback?.width ?? 0),
      frameHeight: frame?.height ?? (rt.committedFallback?.height ?? 0),
      frameOffsetX: frame?.frameBox.x ?? 0,
      frameOffsetY: frame?.frameBox.y ?? 0,
      layout: frame?.layout ?? null,
      committedFallback: rt.committedFallback,
      cursor: rt.cursor,
      highlights: rt.highlights,
      renderTick: rt.renderTick,
    };
  };
  const applyVariantStreamBatch = (rt: VariantStreamRuntime, drainAll: boolean) => {
    if (rt.opQueue.length === 0) return false;
    const batchSize = drainAll
      ? rt.opQueue.length
      : computeBatchDrainSize(rt.opQueue.length, false);
    const batch = rt.opQueue.splice(0, batchSize);
    const baseDoc =
      rt.doc ?? createLiveBaseDoc(rt.screenId || "screen", rt.tokens, null);
    const res = applyLiveStreamOpsBatch(baseDoc, batch, rt.tokens);
    rt.doc = res.doc;
    if (res.appliedCount <= 0) return false;
    rt.opCount += res.appliedCount;
    if (res.didResetForNewScreen) {
      rt.committedFallback = null;
    }
    const frame = res.frame ?? computeFrameLayout(res.doc);
    if (frame) rt.screenName = frame.name;
    for (const target of res.targets) {
      const key = ++highlightSeqRef.current;
      const timerKey = `${rt.index}:${key}`;
      const hl: StreamHighlight = { ...target, key, createdAt: Date.now() };
      rt.highlights = [...rt.highlights, hl].slice(-4);
      const timer = window.setTimeout(() => {
        variantHighlightTimersRef.current.delete(timerKey);
        const curRt = variantStreamsRef.current.get(rt.index);
        if (!curRt) return;
        curRt.highlights = curRt.highlights.filter((item) => item.key !== key);
        const snap = buildVariantLiveState(curRt);
        setVariantSession((prev) =>
          prev
            ? {
                ...prev,
                progress: prev.progress.map((p) =>
                  p.index === rt.index ? { ...p, liveStream: snap } : p,
                ),
              }
            : prev,
        );
      }, 550);
      variantHighlightTimersRef.current.set(timerKey, timer);
    }
    const lastTarget =
      res.targets.length > 0 ? res.targets[res.targets.length - 1] : null;
    rt.renderTick += 1;
    if (res.cursorAnchor && lastTarget) {
      rt.pulseKey += 1;
      rt.cursor = {
        x: res.cursorAnchor.x,
        y: res.cursorAnchor.y,
        label: lastTarget.name,
        action: lastTarget.action,
        visible: true,
        pulseKey: rt.pulseKey,
        flipLeft: res.cursorAnchor.flipLeft,
      };
    }
    return true;
  };
  const drainVariantStreamsFrame = (drainAll = false) => {
    const updated = new Map<number, LiveStreamState>();
    let hasMore = false;
    for (const rt of variantStreamsRef.current.values()) {
      if (applyVariantStreamBatch(rt, drainAll)) {
        updated.set(rt.index, buildVariantLiveState(rt));
      }
      if (rt.opQueue.length > 0) hasMore = true;
    }
    if (updated.size > 0) {
      setVariantSession((prev) =>
        prev
          ? {
              ...prev,
              progress: prev.progress.map((p) => {
                const nextLive = updated.get(p.index);
                return nextLive
                  ? {
                      ...p,
                      liveStream: nextLive,
                      opsCount: Math.max(p.opsCount, nextLive.opCount),
                    }
                  : p;
              }),
            }
          : prev,
      );
    }
    if (hasMore && !drainAll) {
      scheduleVariantDrain();
    }
  };
  const scheduleVariantDrain = () => {
    if (variantRafIdRef.current !== null) return;
    variantRafIdRef.current = window.requestAnimationFrame(() => {
      variantRafIdRef.current = null;
      drainVariantStreamsFrame(false);
    });
  };
  const clearLiveStream = () => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    for (const timer of highlightTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    highlightTimersRef.current.clear();
    activeHighlightsRef.current = [];
    opQueueRef.current = [];
    flushingRef.current = false;
    liveDocRef.current = null;
    liveTokensRef.current = null;
    liveMetaRef.current = {
      round: 1,
      screenId: "",
      screenName: "",
      intent: "auto",
      opCount: 0,
      committedFallback: null,
      renderTick: 0,
      pulseKey: 0,
    };
    setLiveStream(null);
  };
  const drainQueuedOpsFrame = (drainAll = false) => {
    if (opQueueRef.current.length === 0) return;
    const batchSize = drainAll
      ? opQueueRef.current.length
      : computeBatchDrainSize(opQueueRef.current.length, flushingRef.current);
    const batch = opQueueRef.current.splice(0, batchSize);
    const baseDoc =
      liveDocRef.current ??
      createLiveBaseDoc(
        liveMetaRef.current.screenId || "screen",
        liveTokensRef.current,
        null,
      );
    const res = applyLiveStreamOpsBatch(baseDoc, batch, liveTokensRef.current);
    liveDocRef.current = res.doc;

    if (res.appliedCount > 0) {
      liveMetaRef.current.opCount += res.appliedCount;
      if (res.didResetForNewScreen) {
        liveMetaRef.current.committedFallback = null;
      }
      if (res.frame) {
        liveMetaRef.current.screenName = res.frame.name;
      }
      for (const target of res.targets) {
        const key = ++highlightSeqRef.current;
        const hl: StreamHighlight = {
          ...target,
          key,
          createdAt: Date.now(),
        };
        activeHighlightsRef.current = [
          ...activeHighlightsRef.current,
          hl,
        ].slice(-5);
        const timer = window.setTimeout(() => {
          highlightTimersRef.current.delete(key);
          activeHighlightsRef.current = activeHighlightsRef.current.filter(
            (item) => item.key !== key,
          );
          setLiveStream((prev) =>
            prev ? { ...prev, highlights: activeHighlightsRef.current } : prev,
          );
        }, 550);
        highlightTimersRef.current.set(key, timer);
      }
      const lastTarget =
        res.targets.length > 0 ? res.targets[res.targets.length - 1] : null;
      const frame = res.frame ?? computeFrameLayout(res.doc);
      liveMetaRef.current.renderTick += 1;
      if (res.cursorAnchor && lastTarget) {
        liveMetaRef.current.pulseKey += 1;
      }
      const meta = liveMetaRef.current;
      setLiveStream((prev) => ({
        active: true,
        round: meta.round,
        screenId: meta.screenId,
        screenName: frame?.name ?? meta.screenName,
        intent: meta.intent,
        opCount: meta.opCount,
        doc: res.doc,
        frameId: frame?.frameId ?? null,
        frameWidth: frame?.width ?? (meta.committedFallback?.width ?? 0),
        frameHeight: frame?.height ?? (meta.committedFallback?.height ?? 0),
        frameOffsetX: frame?.frameBox.x ?? 0,
        frameOffsetY: frame?.frameBox.y ?? 0,
        layout: frame?.layout ?? null,
        committedFallback: meta.committedFallback,
        cursor:
          res.cursorAnchor && lastTarget
            ? {
                x: res.cursorAnchor.x,
                y: res.cursorAnchor.y,
                label: lastTarget.name,
                action: lastTarget.action,
                visible: true,
                pulseKey: meta.pulseKey,
                flipLeft: res.cursorAnchor.flipLeft,
              }
            : (prev?.cursor ?? null),
        highlights: activeHighlightsRef.current,
        renderTick: meta.renderTick,
      }));
    }

    if (opQueueRef.current.length > 0) {
      scheduleDrain();
    }
  };
  const scheduleDrain = () => {
    if (rafIdRef.current !== null || opQueueRef.current.length === 0) return;
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null;
      drainQueuedOpsFrame(false);
    });
  };
  const flushQueuedOps = () => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (opQueueRef.current.length > 0) {
      flushingRef.current = true;
      drainQueuedOpsFrame(true);
      flushingRef.current = false;
    }
    return Promise.resolve();
  };
  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
      }
      if (layoutAnimTimerRef.current !== null) {
        window.clearTimeout(layoutAnimTimerRef.current);
      }
      if (cameraGlideTimerRef.current !== null) {
        window.clearTimeout(cameraGlideTimerRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      for (const timer of highlightTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      highlightTimersRef.current.clear();
      clearVariantStreams();
    };
  }, []);
  const [failedTurn, setFailedTurn] = useState<FailedTurn | null>(null);
  const [turnDetails, setTurnDetails] = useState<Map<number, TurnDetail>>(
    () => new Map(),
  );
  const liveSnapshot = useRef<{
    startedAt: number;
    thinking: string;
    opsCount: number;
    modelName?: string;
  }>({ startedAt: 0, thinking: "", opsCount: 0 });
  const pendingSubmission = useRef<{ prompt: string; images: string[] } | null>(
    null,
  );
  const clearDialog = useRef<HTMLDialogElement>(null);
  async function clearHistory() {
    if (active.current) return;
    active.current = true;
    try {
      await request("clearHistory");
      setTurnDetails(new Map());
      setFailedTurn(null);
      setProject(
        (old) => old && { ...old, history: [], historyError: undefined },
      );
      setError("");
    } catch (e) {
      setError(String(e));
    } finally {
      active.current = false;
      clearDialog.current?.close();
    }
  }
  const [inspecting, setInspecting] = useState(false);
  const [selection, setSelection] = useState<Box>();
  const [contextItems, setContextItems] = useState<CanvasContextItem[]>([]);
  const contextItemsRef = useRef<CanvasContextItem[]>(contextItems);
  contextItemsRef.current = contextItems;
  const [hoveredBox, setHoveredBox] = useState<Box | null>(null);
  const [draftRegion, setDraftRegion] = useState<ArtRegion | null>(null);
  const artRef = useRef<HTMLDivElement>(null);
  const artImgRef = useRef<HTMLImageElement>(null);
  const regionSeqRef = useRef(0);
  const regionDragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    active: boolean;
  } | null>(null);
  const projectRef = useRef<Project | undefined>(project);
  projectRef.current = project;
  const [pan, setPan] = useState(false);
  const [zoom, setZoom] = useState(1);
  const picker = useRef<HTMLInputElement>(null);
  const [dropping, setDropping] = useState(false);
  const editor = useRef<HTMLDivElement>(null);
  const dragging = useRef<{
    startX: number;
    startY: number;
    origCamX: number;
    origCamY: number;
    scale: number;
  } | null>(null);
  const active = useRef(false);
  const [recent, setRecent] = useState<string[]>([]);
  const openedPath = useRef("");
  const recentChanged = useRef(false);
  useEffect(() => {
    if (!isTauri()) return;
    request<string[]>("recent")
      .then((paths) => {
        if (!recentChanged.current && Array.isArray(paths)) setRecent(paths);
      })
      .catch(() => setError(t("error.recentLoadFailed")));
  }, []);
  async function forget(recentPath: string) {
    if (active.current) return;
    active.current = true;
    try {
      const paths = await request<string[]>("forgetRecent", { recentPath });
      recentChanged.current = true;
      setRecent(paths);
      setError("");
    } catch (e) {
      setError(String(e));
    } finally {
      active.current = false;
    }
  }
  const stamp = useRef("");
  const view = project?.preview;
  const screenPreviews: Record<string, ScreenPreview | undefined> =
    project?.previews ??
    (project && view ? { [project.id]: view } : {});
  const current = project?.screens.find((s) => s.id === project.id);
  const canvasW = Math.max(320, canvasDims.width);
  const canvasH = Math.max(240, canvasDims.height);
  const canvasLayout = computeCanvasSlots(
    project?.screens ?? [],
    screenPreviews,
    compareByScreen,
    liveStream,
    variantSession,
    browserScreens,
  );
  const firstBrowser = browserScreens[0];
  const activeArtWidth =
    liveStream?.active && liveStream.frameWidth > 0
      ? liveStream.frameWidth
      : liveStream?.active && liveStream.committedFallback
        ? liveStream.committedFallback.width
        : (view?.width ?? variantSession?.baseWidth ?? firstBrowser?.width ?? 0);
  const activeArtHeight =
    liveStream?.active && liveStream.frameHeight > 0
      ? liveStream.frameHeight
      : liveStream?.active && liveStream.committedFallback
        ? liveStream.committedFallback.height
        : (view?.height ?? variantSession?.baseHeight ?? firstBrowser?.height ?? 0);
  const fit =
    activeArtWidth > 0 && activeArtHeight > 0
      ? Math.min(
          1,
          (canvasW - 140) / activeArtWidth,
          (canvasH - 140) / activeArtHeight,
        )
      : 1;
  const viewScale = fit * zoom;
  const triggerLayoutAnimation = () => {
    setIsLayoutAnimating(true);
    if (layoutAnimTimerRef.current !== null) {
      window.clearTimeout(layoutAnimTimerRef.current);
    }
    layoutAnimTimerRef.current = window.setTimeout(() => {
      layoutAnimTimerRef.current = null;
      setIsLayoutAnimating(false);
    }, 420);
  };
  const glideCameraTo = (target: { x: number; y: number }, animate = true) => {
    if (animate) {
      setIsCameraGliding(true);
      if (cameraGlideTimerRef.current !== null) {
        window.clearTimeout(cameraGlideTimerRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      cameraGlideTimerRef.current = window.setTimeout(() => {
        cameraGlideTimerRef.current = null;
        setIsCameraGliding(false);
      }, 320);
    }
    setCamera(target);
  };
  const focusScreen = (screenId: string, animate = true) => {
    const slot = canvasLayout.byId.get(screenId);
    if (!slot) return;
    glideCameraTo({ x: slot.centerX, y: slot.centerY }, animate);
  };
  const fitAllScreens = () => {
    const { bounds } = canvasLayout;
    if (bounds.width <= 0 || bounds.height <= 0) return;
    const availW = Math.max(240, canvasW - 140);
    const availH = Math.max(200, canvasH - 140);
    const targetScale = Math.min(1, availW / bounds.width, availH / bounds.height);
    const nextZoom = Math.max(0.05, Math.min(12, targetScale / Math.max(fit, 0.01)));
    setZoom(nextZoom);
    glideCameraTo({ x: bounds.centerX, y: bounds.centerY }, true);
  };
  const activateBrowserScreen = (id: string) => {
    setMenu(null);
    setInspecting(false);
    setVersionPopoverScreenId(null);
    setBrowserAssetsPopoverId(null);
    setIsPanning(false);
    setIsResizingBrowser(false);
    const slot = canvasLayout.byId.get(id);
    if (!slot) {
      setBrowserSyncTick((n) => n + 1);
      return;
    }
    const chromePx = 86;
    const availW = Math.max(240, canvasW - 88);
    const availH = Math.max(200, canvasH - 120 - chromePx);
    const targetScale = Math.min(1, availW / slot.width, availH / slot.height);
    const nextZoom = Math.max(0.25, Math.min(12, targetScale / Math.max(fit, 0.01)));
    setZoom(nextZoom);
    glideCameraTo(
      {
        x: slot.centerX,
        y: slot.centerY + chromePx / (2 * Math.max(targetScale, 0.25)),
      },
      true,
    );
    window.setTimeout(() => setBrowserSyncTick((n) => n + 1), 380);
  };
  const focusBrowser100 = (id: string) => {
    const slot = canvasLayout.byId.get(id);
    if (!slot) return;
    setZoom(1 / Math.max(fit, 0.01));
    glideCameraTo({ x: slot.centerX, y: slot.centerY }, true);
  };
  const addBrowserScreen = (initialUrl = "https://duckduckgo.com") => {
    const id =
      "browser-" +
      Date.now().toString(36) +
      "-" +
      Math.random().toString(36).slice(2, 5);
    const dims = BROWSER_PRESET_SIZES.desktop;
    const screen: CanvasBrowserScreen = {
      id,
      url: initialUrl,
      title: "Browser",
      width: dims.width,
      height: dims.height,
      preset: "desktop",
      loading: true,
      canGoBack: false,
      canGoForward: false,
      snapshot: null,
      assets: [],
    };
    pendingFocusBrowserIdRef.current = id;
    triggerLayoutAnimation();
    setBrowserScreens((prev) => [...prev, screen]);
    if (isTauri()) {
      void invoke("canvas_browser_create", {
        id,
        url: initialUrl,
        x: 420,
        y: 120,
        width: dims.width,
        height: dims.height,
        zoom: 1,
        visible: false,
        preset: "desktop",
        agentOwned: false,
      })
        .then(() => setBrowserSyncTick((n) => n + 1))
        .catch((err) => setError(String(err)));
    }
  };
  const closeBrowserScreen = (id: string) => {
    setBrowserScreens((prev) => prev.filter((item) => item.id !== id));
    setBrowserAssetsPopoverId((prev) => (prev === id ? null : prev));
    browserViewportRefs.current.delete(id);
    if (isTauri()) {
      void invoke("canvas_browser_close", { id }).catch(() => {});
    }
  };
  const projectBrowserKey = project ? openedPath.current || project.name : "";
  useEffect(() => {
    if (loadedBrowserProjectKeyRef.current === projectBrowserKey) return;
    loadedBrowserProjectKeyRef.current = projectBrowserKey;
    setBrowserAssetsPopoverId(null);
    if (isTauri()) {
      void invoke("canvas_browser_close_all").catch(() => {});
    }
    if (!projectBrowserKey) {
      setBrowserScreens([]);
      return;
    }
    const restored = loadSavedBrowserScreens(projectBrowserKey);
    setBrowserScreens(restored);
    if (isTauri()) {
      for (const s of restored) {
        void invoke("canvas_browser_create", {
          id: s.id,
          url: s.url,
          x: 420,
          y: 120,
          width: s.width,
          height: s.height,
          zoom: 1,
          visible: false,
          preset: s.preset,
          agentOwned: false,
        })
          .then(() => setBrowserSyncTick((n) => n + 1))
          .catch(() => {});
      }
    }
  }, [projectBrowserKey]);
  useEffect(() => {
    if (!projectBrowserKey || loadedBrowserProjectKeyRef.current !== projectBrowserKey) return;
    saveSavedBrowserScreens(projectBrowserKey, browserScreens);
  }, [projectBrowserKey, browserScreens]);
  useEffect(() => {
    const targetId = pendingFocusBrowserIdRef.current;
    if (!targetId) return;
    const slot = canvasLayout.byId.get(targetId);
    if (!slot) return;
    pendingFocusBrowserIdRef.current = null;
    activateBrowserScreen(targetId);
  }, [canvasLayout]);
  useEffect(() => {
    const resetDrag = () => {
      dragging.current = null;
      setIsPanning(false);
      setIsResizingBrowser(false);
    };
    window.addEventListener("pointerup", resetDrag);
    window.addEventListener("blur", resetDrag);
    return () => {
      window.removeEventListener("pointerup", resetDrag);
      window.removeEventListener("blur", resetDrag);
    };
  }, []);
  const browserGloballyParked = Boolean(
    menu ||
      (wizardOpen && wizardMode === "modal") ||
      (inspecting && selection && view) ||
      versionPopoverScreenId ||
      isPanning ||
      isResizingBrowser ||
      isCameraGliding ||
      isLayoutAnimating ||
      browserAssetsPopoverId ||
      anyDialogOpen,
  );
  useEffect(() => {
    if (!isCameraGliding && !isLayoutAnimating && browserScreens.length > 0) {
      const t = window.setTimeout(() => setBrowserSyncTick((n) => n + 1), 60);
      return () => window.clearTimeout(t);
    }
  }, [isCameraGliding, isLayoutAnimating, browserScreens.length]);
  useEffect(() => {
    if (!isTauri() || browserScreens.length === 0) {
      setLiveBrowserIds((prev) => (prev.size > 0 ? new Set() : prev));
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      const areaEl = canvasAreaRef.current;
      if (!areaEl) return;
      const areaRect = areaEl.getBoundingClientRect();
      const nextLive = new Set<string>();
      for (const bs of browserScreensRef.current) {
        const vpEl = browserViewportRefs.current.get(bs.id);
        if (!vpEl) {
          void invoke("canvas_browser_sync", {
            id: bs.id,
            x: 420,
            y: 120,
            width: bs.width,
            height: bs.height,
            zoom: viewScale,
            visible: false,
          }).catch(() => {});
          continue;
        }
        const r = vpEl.getBoundingClientRect();
        const topLeftInside =
          r.left >= areaRect.left - 8 && r.top >= areaRect.top - 8;
        const clippedW = Math.min(r.right, areaRect.right) - r.left;
        const clippedH = Math.min(r.bottom, areaRect.bottom) - r.top;
        const fits =
          topLeftInside &&
          clippedW >= 80 &&
          clippedH >= 80 &&
          viewScale >= 0.2;
        const shouldLive = !browserGloballyParked && fits;
        if (shouldLive) nextLive.add(bs.id);
        void invoke("canvas_browser_sync", {
          id: bs.id,
          x: Math.max(areaRect.left, r.left),
          y: Math.max(areaRect.top, r.top),
          width: Math.max(60, clippedW),
          height: Math.max(60, clippedH),
          zoom: viewScale,
          visible: shouldLive,
        }).catch(() => {});
      }
      setLiveBrowserIds((prev) => {
        if (prev.size === nextLive.size && [...prev].every((k) => nextLive.has(k))) {
          return prev;
        }
        return nextLive;
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [
    browserScreens,
    camera,
    viewScale,
    canvasDims,
    browserGloballyParked,
    sidebarCollapsed,
    browserSyncTick,
  ]);
  useEffect(() => {
    const el = canvasAreaRef.current;
    if (!el) return;
    const update = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        setCanvasDims({ width: el.clientWidth, height: el.clientHeight });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [Boolean(project), sidebarCollapsed]);
  useEffect(() => {
    if (!project || cameraInitializedRef.current) return;
    const slot =
      canvasLayout.byId.get(project.id) ?? canvasLayout.slots[0];
    if (slot) {
      cameraInitializedRef.current = true;
      setCamera({ x: slot.centerX, y: slot.centerY });
    }
  }, [project, canvasLayout.slots.length]);
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (
        e.code === "Space" &&
        !e.repeat &&
        !document.querySelector("dialog[open]") &&
        !(
          e.target instanceof Element &&
          e.target.closest("input,textarea,select,[contenteditable]")
        )
      ) {
        e.preventDefault();
        setSpacePan(true);
      }
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.code === "Space") setSpacePan(false);
    }
    function onBlur() {
      setSpacePan(false);
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);
  const getVersionMedia = (
    screenId: string,
    version: number,
  ): VersionPreviewData | null => {
    const screen = projectRef.current?.screens.find((s) => s.id === screenId);
    const latestPrev =
      projectRef.current?.previews?.[screenId] ??
      (projectRef.current?.id === screenId
        ? projectRef.current.preview
        : undefined);
    if (screen && version === screen.version && latestPrev) {
      return {
        version,
        png: latestPrev.png,
        svg: latestPrev.svg,
        sha256: screen.sha256,
      };
    }
    return versionCacheRef.current[`${screenId}:${version}`] ?? null;
  };
  const ensureVersionsLoaded = (screenId: string, versionNumbers: number[]) => {
    const proj = projectRef.current;
    if (!proj) return;
    const screen = proj.screens.find((s) => s.id === screenId);
    if (!screen) return;
    const missing = versionNumbers.filter((v) => {
      if (v < 1 || v > screen.version) return false;
      if (v === screen.version && (proj.previews?.[screenId] || proj.id === screenId))
        return false;
      return !versionCacheRef.current[`${screenId}:${v}`];
    });
    if (missing.length === 0) return;
    const targetRev = proj.revision;
    const targetProjId = proj.id;
    setLoadingVersions((prev) => {
      const next = new Set(prev);
      for (const v of missing) next.add(`${screenId}:${v}`);
      return next;
    });
    for (const v of missing) {
      const key = `${screenId}:${v}`;
      versionFetchQueueRef.current = versionFetchQueueRef.current.then(
        async () => {
          if (versionCacheRef.current[key]) {
            setLoadingVersions((prev) => {
              if (!prev.has(key)) return prev;
              const next = new Set(prev);
              next.delete(key);
              return next;
            });
            return;
          }
          // Wait briefly if another request is holding the serial host lock.
          let waited = 0;
          while (active.current && waited < 4000) {
            await new Promise((r) => window.setTimeout(r, 120));
            waited += 120;
          }
          const latestProj = projectRef.current;
          if (
            !latestProj ||
            latestProj.revision !== targetRev ||
            latestProj.id !== targetProjId
          ) {
            setLoadingVersions((prev) => {
              if (!prev.has(key)) return prev;
              const next = new Set(prev);
              next.delete(key);
              return next;
            });
            return;
          }
          active.current = true;
          try {
            const res = await request<VersionPreviewData>("versionPreview", {
              id: screenId,
              revision: targetRev,
              version: v,
            });
            setVersionCache((prev) => ({ ...prev, [key]: res }));
          } catch (e) {
            setError(String(e));
          } finally {
            active.current = false;
            setLoadingVersions((prev) => {
              if (!prev.has(key)) return prev;
              const next = new Set(prev);
              next.delete(key);
              return next;
            });
          }
        },
      );
    }
  };
  const startSliderCompare = (screenId: string) => {
    const screen = project?.screens.find((s) => s.id === screenId);
    if (!screen || screen.version < 2) return;
    setVersionPopoverScreenId(null);
    const left = screen.version - 1;
    const right = screen.version;
    triggerLayoutAnimation();
    setCompareByScreen((prev) => ({
      ...prev,
      [screenId]: {
        mode: "slider",
        leftVersion: left,
        rightVersion: right,
        sliderPos: 50,
      },
    }));
    ensureVersionsLoaded(screenId, [left, right]);
    focusScreen(screenId, true);
  };
  const startSideBySideCompare = (screenId: string) => {
    const screen = project?.screens.find((s) => s.id === screenId);
    if (!screen || screen.version < 2) return;
    setVersionPopoverScreenId(null);
    const existing = compareByScreen[screenId];
    const versions =
      existing?.mode === "slider"
        ? Array.from(new Set([existing.leftVersion, existing.rightVersion])).sort(
            (a, b) => a - b,
          )
        : [screen.version - 1, screen.version];
    const finalVersions =
      versions.length >= 2 ? versions : [screen.version - 1, screen.version];
    triggerLayoutAnimation();
    setCompareByScreen((prev) => ({
      ...prev,
      [screenId]: {
        mode: "side-by-side",
        versions: finalVersions,
      },
    }));
    ensureVersionsLoaded(screenId, finalVersions);
    // Center on the screen's midpoint after expansion.
    const nextLayout = computeCanvasSlots(
      project?.screens ?? [],
      screenPreviews,
      {
        ...compareByScreen,
        [screenId]: { mode: "side-by-side", versions: finalVersions },
      },
      liveStream,
    );
    const nextSlot = nextLayout.byId.get(screenId);
    if (nextSlot) {
      glideCameraTo({ x: nextSlot.centerX, y: nextSlot.centerY }, true);
    }
  };
  const closeCompare = (screenId: string) => {
    triggerLayoutAnimation();
    setCompareByScreen((prev) => {
      if (!prev[screenId]) return prev;
      const next = { ...prev };
      delete next[screenId];
      return next;
    });
  };
  const openVersionAction = (
    kind: "approve" | "restore",
    screenId: string,
    version: number,
  ) => {
    setVersionPopoverScreenId(null);
    const media = getVersionMedia(screenId, version);
    if (media) {
      setVersionActionTarget({ screenId, version, sha256: media.sha256 });
      if (kind === "approve") approval.current?.showModal();
      else restoreDialog.current?.showModal();
      return;
    }
    const proj = projectRef.current;
    if (!proj || active.current) return;
    active.current = true;
    setBusy(t("busy.loadingVersion"));
    void request<VersionPreviewData>("versionPreview", {
      id: screenId,
      revision: proj.revision,
      version,
    })
      .then((res) => {
        setVersionCache((prev) => ({
          ...prev,
          [`${screenId}:${version}`]: res,
        }));
        setVersionActionTarget({ screenId, version, sha256: res.sha256 });
        if (kind === "approve") approval.current?.showModal();
        else restoreDialog.current?.showModal();
      })
      .catch((e) => setError(String(e)))
      .finally(() => {
        active.current = false;
        setBusy("");
      });
  };
  async function travel(action: "undo" | "redo") {
    if (active.current || !view || !project || !current?.[action]) return;
    active.current = true;
    setBusy(t("busy.loadingVersion"));
    setError("");
    setMenu(null);
    setVersionPopoverScreenId(null);
    try {
      const next = await request<Project>(action, {
        id: project.id,
        revision: project.revision,
        version: view.version,
      });
      setProject(next);
      setSelection(next.preview?.boxes.find((box) => box.id === selection?.id));
      syncReferences(next);
    } catch (e) {
      setError(String(e));
    } finally {
      active.current = false;
      setBusy("");
    }
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.isComposing || e.defaultPrevented) return;
      const inEditable =
        e.target instanceof Element &&
        Boolean(e.target.closest("input,textarea,select,[contenteditable]"));
      const hasDialog = Boolean(document.querySelector("dialog[open]"));
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && !e.altKey && e.key === ",") {
        e.preventDefault();
        openSettings("providers");
        return;
      }
      if (hasDialog || inEditable) return;

      if (mod && !e.altKey && (key === "z" || key === "y")) {
        e.preventDefault();
        void travel(key === "y" || e.shiftKey ? "redo" : "undo");
        return;
      }
      if (mod && !e.altKey && key === "b" && project) {
        e.preventDefault();
        toggleSidebarCollapsed();
        return;
      }
      if (mod && !e.altKey && e.key === "0" && project) {
        e.preventDefault();
        fitAllScreens();
        return;
      }
      if (mod && !e.altKey && (e.key === "=" || e.key === "+") && project) {
        e.preventDefault();
        setZoom((z) => Math.min(12, z * 1.2));
        return;
      }
      if (mod && !e.altKey && e.key === "-" && project) {
        e.preventDefault();
        setZoom((z) => Math.max(0.05, z / 1.2));
        return;
      }
      if (!mod && !e.altKey && !e.shiftKey && project) {
        if (key === "v") {
          setPan(false);
        } else if (key === "h") {
          setPan(true);
        }
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  async function changeStyle(changes: Record<string, string | number>) {
    if (!project || !view || !selection || active.current) return;
    active.current = true;
    setBusy(t("busy.savingChanges"));
    setError("");
    try {
      const updated = await request<Project>("changeStyle", {
        id: project.id,
        revision: project.revision,
        version: view.version,
        nodeId: selection.id,
        changes,
      });
      setProject(updated);
      syncReferences(updated);
      setSelection(
        updated.preview?.boxes.find((box) => box.id === selection.id),
      );
    } catch (error) {
      setError(String(error));
    } finally {
      active.current = false;
      setBusy("");
    }
  }
  async function approveVersion() {
    if (!project || !versionActionTarget || active.current) return;
    active.current = true;
    setApproving(true);
    try {
      const updated = await request<Project>("approve", {
        id: versionActionTarget.screenId,
        revision: project.revision,
        version: versionActionTarget.version,
        sha256: versionActionTarget.sha256,
        confirmed: true,
      });
      setProject(updated);
      setError("");
    } catch (error) {
      setError(String(error));
    } finally {
      active.current = false;
      setApproving(false);
      approval.current?.close();
    }
  }
  async function restoreVersion() {
    if (
      !project ||
      !versionActionTarget ||
      !actionScreen ||
      versionActionTarget.version >= actionScreen.version ||
      active.current
    )
      return;
    active.current = true;
    setRestoring(true);
    try {
      const restored = await request<Project>("restore", {
        id: versionActionTarget.screenId,
        revision: project.revision,
        version: versionActionTarget.version,
      });
      setProject(restored);
      setSelection(undefined);
      clearContext();
      setCompareByScreen((prev) => {
        if (!prev[versionActionTarget.screenId]) return prev;
        const next = { ...prev };
        delete next[versionActionTarget.screenId];
        return next;
      });
      setInspectedVersionByScreen((prev) => {
        if (!(versionActionTarget.screenId in prev)) return prev;
        const next = { ...prev };
        delete next[versionActionTarget.screenId];
        return next;
      });
      setError("");
      restoreDialog.current?.close();
    } catch (e) {
      restoreDialog.current?.close();
      setError(String(e));
    } finally {
      active.current = false;
      setRestoring(false);
    }
  }
  function toggle(name: Menu) {
    setMenu(menu === name ? null : name);
  }
  function selectModel(
    nextProvider: Provider,
    nextModel: Model,
    nextEffort?: string,
  ) {
    const resolvedEffort =
      nextEffort && nextModel.efforts.includes(nextEffort)
        ? nextEffort
        : nextModel.efforts.includes(nextModel.standard)
          ? nextModel.standard
          : nextModel.efforts[0] || "";
    setProvider(nextProvider);
    setModel(nextModel);
    modelRef.current = nextModel;
    setEffort(resolvedEffort);
    setMenu(null);
    saveSelectedModel({
      provider: nextProvider,
      modelId: nextModel.id,
      effort: resolvedEffort,
    });
  }

  function autoSelectFromProvider(target: Provider, list: Model[]) {
    if (modelRef.current || !list.length) return;
    const saved = loadSavedModel();
    const savedMatch =
      saved && saved.provider === target
        ? list.find((m) => m.id === saved.modelId)
        : undefined;
    const chosen =
      savedMatch ||
      list.find((m) => m.preferred) ||
      list.find((m) => m.id === "gpt-5.4") ||
      list[0];
    const resolvedEffort =
      savedMatch && chosen.efforts.includes(saved!.effort)
        ? saved!.effort
        : chosen.efforts.includes(chosen.standard)
          ? chosen.standard
          : chosen.efforts[0] || "";
    setProvider(target);
    setModel(chosen);
    modelRef.current = chosen;
    setEffort(resolvedEffort);
  }

  async function checkProvider(
    target: Provider,
    opts?: { silent?: boolean },
  ) {
    if (!isTauri()) {
      if (opts?.silent) return;
      setProviderStates((prev) => ({
        ...prev,
        [target]: {
          ...prev[target],
          status: "error",
          models: [],
          error: t("error.desktopRequired"),
        },
      }));
      return;
    }
    setProviderStates((prev) => ({
      ...prev,
      [target]: {
        ...prev[target],
        status: "checking",
        error: undefined,
      },
    }));
    try {
      const list = await request<Model[]>(
        "models",
        { provider: target, confirmed: false, install: false },
        opts?.silent ? () => {} : setBusy,
      );
      if (!list.length) throw Error(t("error.noModelsFound"));
      setProviderStates((prev) => ({
        ...prev,
        [target]: {
          ...prev[target],
          status: "connected",
          models: list,
          error: undefined,
          needsInstall: false,
        },
      }));
      autoSelectFromProvider(target, list);
    } catch (e) {
      const message = String(e);
      if (target === "Codex" && /Codex CLI fehlt|codex login/.test(message)) {
        setProviderStates((prev) => ({
          ...prev,
          [target]: {
            ...prev[target],
            status: "needs-login",
            models: [],
            needsInstall: message.includes("CLI fehlt"),
            error: undefined,
          },
        }));
      } else if (
        target === "Claude Code" &&
        /claude auth login/.test(message)
      ) {
        setProviderStates((prev) => ({
          ...prev,
          [target]: {
            ...prev[target],
            status: "needs-login",
            models: [],
            needsInstall: false,
            error: undefined,
          },
        }));
      } else if (target === "Google" && /agy acp --login/.test(message)) {
        setProviderStates((prev) => ({
          ...prev,
          [target]: {
            ...prev[target],
            status: "needs-login",
            models: [],
            needsInstall: false,
            error: undefined,
          },
        }));
      } else {
        setProviderStates((prev) => ({
          ...prev,
          [target]: {
            ...prev[target],
            status: "error",
            models: [],
            error: message,
            needsInstall: false,
          },
        }));
      }
    }
  }

  async function loginProviderAction(target: Provider, install = false) {
    if (active.current) return;
    active.current = true;
    setBusy(t("busy.signingIn", { provider: target }));
    setError("");
    setProviderStates((prev) => ({
      ...prev,
      [target]: {
        ...prev[target],
        enabled: true,
        status: "checking",
        error: undefined,
      },
    }));
    try {
      const list = await request<Model[]>(
        target === "Codex" ? "setupCodex" : "loginProvider",
        { provider: target, confirmed: true, install },
        setBusy,
      );
      if (!list.length) throw Error(t("error.noModelsFound"));
      setProviderStates((prev) => {
        const next = {
          ...prev,
          [target]: {
            enabled: true,
            status: "connected" as const,
            models: list,
            error: undefined,
            needsInstall: false,
          },
        };
        saveEnabledProviders(providers.filter((p) => next[p].enabled));
        return next;
      });
      if (!modelRef.current) {
        autoSelectFromProvider(target, list);
      }
    } catch (e) {
      const message = String(e);
      setProviderStates((prev) => ({
        ...prev,
        [target]: {
          ...prev[target],
          status: "error",
          models: [],
          error: message,
        },
      }));
      setError(message);
    } finally {
      active.current = false;
      setBusy("");
    }
  }

  function openLoginDialog(target: Provider) {
    setLoginTarget(target);
    setInstallAgent(
      target === "Codex" && Boolean(providerStatesRef.current[target].needsInstall),
    );
    setup.current?.showModal();
  }

  function toggleProvider(target: Provider, enabled: boolean) {
    const currentStates = providerStatesRef.current;
    const nextStates: Record<Provider, ProviderState> = {
      ...currentStates,
      [target]: enabled
        ? { ...currentStates[target], enabled: true }
        : {
            enabled: false,
            status: "idle",
            models: [],
            error: undefined,
            needsInstall: false,
          },
    };
    setProviderStates(nextStates);
    saveEnabledProviders(providers.filter((p) => nextStates[p].enabled));

    if (enabled) {
      if (!active.current) {
        void (async () => {
          active.current = true;
          try {
            await checkProvider(target, { silent: true });
          } finally {
            active.current = false;
          }
        })();
      } else {
        void checkProvider(target, { silent: true });
      }
    } else if (provider === target) {
      const fallback = providers.find(
        (p) =>
          p !== target &&
          nextStates[p].enabled &&
          nextStates[p].status === "connected" &&
          nextStates[p].models.length > 0,
      );
      if (fallback) {
        const list = nextStates[fallback].models;
        const chosen =
          list.find((m) => m.preferred) ||
          list.find((m) => m.id === "gpt-5.4") ||
          list[0];
        selectModel(fallback, chosen);
      } else {
        setModel(undefined);
        modelRef.current = undefined;
        setEffort("");
        saveSelectedModel(null);
      }
    }
  }

  async function refreshSingleProvider(target: Provider) {
    if (active.current) return;
    active.current = true;
    try {
      await checkProvider(target, { silent: true });
    } finally {
      active.current = false;
    }
  }

  async function refreshEnabledProviders() {
    if (active.current || refreshingProviders) return;
    const enabledList = providers.filter(
      (p) => providerStatesRef.current[p].enabled,
    );
    if (!enabledList.length) return;
    active.current = true;
    setRefreshingProviders(true);
    try {
      for (const p of enabledList) {
        await checkProvider(p, { silent: true });
      }
    } finally {
      setRefreshingProviders(false);
      active.current = false;
    }
  }

  async function refreshSystemStatus() {
    if (!isTauri() || active.current) return;
    active.current = true;
    setSystemLoading(true);
    setSystemError("");
    try {
      const status = await request<SystemStatus>("systemStatus");
      setSystemStatus(status);
    } catch (e) {
      setSystemError(String(e));
    } finally {
      setSystemLoading(false);
      active.current = false;
    }
  }

  async function installSystemComponents(installGlobalSkill: boolean) {
    if (!isTauri() || active.current) return false;
    active.current = true;
    setInstallingSystem(true);
    setSystemError("");
    try {
      const status = await request<SystemStatus>("installSystem", {
        installGlobalSkill,
      });
      setSystemStatus(status);
      if (status.warning) showToast("info", status.warning);
      else
        showToast(
          "success",
          installGlobalSkill
            ? t("toast.systemReadyGlobal")
            : t("toast.systemReady"),
        );
      return true;
    } catch (e) {
      const msg = String(e);
      setSystemError(msg);
      showToast("error", msg);
      return false;
    } finally {
      setInstallingSystem(false);
      active.current = false;
    }
  }

  function completeWizard(action?: "new" | "open" | "home") {
    saveSetupDone(true);
    setWizardOpen(false);
    if (action === "new") void load("create");
    else if (action === "open") void load("open");
  }

  function dismissWizard() {
    saveSetupDone(true);
    setWizardOpen(false);
  }

  useEffect(() => {
    if (!isTauri()) return;
    const enabledList = loadEnabledProviders();
    let cancelled = false;
    void (async () => {
      if (active.current) return;
      active.current = true;
      setSystemLoading(true);
      try {
        const status = await request<SystemStatus>("systemStatus");
        if (!cancelled) setSystemStatus(status);
      } catch (e) {
        if (!cancelled) setSystemError(String(e));
      } finally {
        if (!cancelled) setSystemLoading(false);
      }
      if (enabledList.length && !cancelled) {
        setRefreshingProviders(true);
        try {
          for (const p of enabledList) {
            if (cancelled) break;
            await checkProvider(p, { silent: true });
          }
        } finally {
          if (!cancelled) setRefreshingProviders(false);
        }
      }
      active.current = false;
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const connectedProviders = providers.filter(
    (p) =>
      providerStates[p].enabled &&
      providerStates[p].status === "connected" &&
      providerStates[p].models.length > 0,
  );
  const hasConnectedProvider = connectedProviders.length > 0;
  async function load(
    action: string,
    id = project?.id,
    prompt = "",
    background = false,
    images: string[] = [],
    recentPath?: string,
    intent: Intent = "auto",
  ) {
    if (active.current) return;
    active.current = true;
    if (!background) {
      setMenu(null);
      setBusy(
        action === "generate"
          ? t("busy.startingProvider", { provider })
          : t("busy.loadingProject"),
      );
      setError("");
    }
    setWorking(action === "generate");
    const isGenerate = action === "generate";
    const isMultiVariant = isGenerate && effectiveVariantCount > 1;
    const prevBatchId = isGenerate ? variantSessionRef.current?.batchId : null;
    if (isGenerate) {
      clearLiveStream();
      if (prevBatchId) {
        setVariantSession(null);
      }
      if (isMultiVariant) {
        clearVariantStreams();
        const baseW = view?.width ?? 900;
        const baseH = view?.height ?? 600;
        const isNewVar =
          !view || newScreen || intent === "new" || intent === "variant";
        const initialFallback: CommittedRoundPreview | null =
          !isNewVar && view
            ? {
                width: view.width,
                height: view.height,
                png: view.png,
                svg: view.svg,
                version: view.version,
                screenId: project?.id ?? "",
              }
            : null;
        const origPrev: OriginalPreview | null =
          !isNewVar && view
            ? {
                screenName: current?.name ?? "",
                version: view.version,
                width: view.width,
                height: view.height,
                png: view.png,
                svg: view.svg,
              }
            : null;
        const initialProgress: VariantProgressItem[] = Array.from(
          { length: effectiveVariantCount },
          (_, idx) => {
            const vIdx = idx + 1;
            const rt: VariantStreamRuntime = {
              index: vIdx,
              round: 1,
              screenId: id ?? "startseite",
              screenName: current?.name ?? "",
              intent: newScreen ? "new" : intent,
              opCount: 0,
              doc: null,
              tokens: null,
              committedFallback: initialFallback,
              opQueue: [],
              highlights: [],
              cursor: null,
              renderTick: 0,
              pulseKey: 0,
            };
            variantStreamsRef.current.set(vIdx, rt);
            return {
              index: vIdx,
              phase: "preparing",
              statusLabel: t("busy.startingProvider", { provider }),
              opsCount: 0,
              liveStream: initialFallback ? buildVariantLiveState(rt) : null,
            };
          },
        );
        const nextSession: VariantSessionState = {
          status: "generating",
          batchId: null,
          baseRevision: project?.revision ?? 0,
          prompt,
          images,
          provider,
          modelName: model?.name,
          startedAt: Date.now(),
          requestedCount: effectiveVariantCount,
          failedCount: 0,
          targetScreenId: id ?? "startseite",
          isNewScreen: isNewVar,
          baseWidth: baseW,
          baseHeight: baseH,
          originalPreview: origPrev,
          progress: initialProgress,
          variants: [],
          compareMode: "side-by-side",
          visibleVariantIds: [],
          sliderLeftId: "",
          sliderRightId: "",
          sliderPos: 50,
        };
        triggerLayoutAnimation();
        setVariantSession(nextSession);
        setLiveTurn((prev) =>
          prev
            ? {
                ...prev,
                variantCount: effectiveVariantCount,
                variantProgress: initialProgress,
              }
            : prev,
        );
        const nextLayout = computeCanvasSlots(
          project?.screens ?? [],
          screenPreviews,
          compareByScreen,
          null,
          nextSession,
        );
        const slot = nextLayout.slots[nextLayout.slots.length - 1];
        if (slot && nextLayout.bounds.width > 0) {
          const availW = Math.max(240, canvasW - 140);
          const availH = Math.max(200, canvasH - 140);
          const targetScale = Math.min(
            1,
            availW / slot.width,
            availH / slot.height,
          );
          const nextZoom = Math.max(
            0.05,
            Math.min(12, targetScale / Math.max(fit || 1, 0.01)),
          );
          setZoom(nextZoom);
          glideCameraTo({ x: slot.centerX, y: slot.centerY }, true);
        }
      } else {
        setVariantSession(null);
        const effectiveNew =
          newScreen || intent === "new" || intent === "variant";
        const fallback =
          view && !effectiveNew
            ? {
                width: view.width,
                height: view.height,
                png: view.png,
                version: view.version,
                screenId: project?.id ?? "",
              }
            : null;
        liveMetaRef.current = {
          round: 1,
          screenId: id ?? "",
          screenName: current?.name ?? "",
          intent: newScreen ? "new" : intent,
          opCount: 0,
          committedFallback: fallback,
          renderTick: 0,
          pulseKey: 0,
        };
        setLiveStream({
          active: true,
          round: 1,
          screenId: id ?? "",
          screenName: current?.name ?? "",
          intent: newScreen ? "new" : intent,
          opCount: 0,
          doc: null,
          frameId: null,
          frameWidth: fallback?.width ?? 0,
          frameHeight: fallback?.height ?? 0,
          frameOffsetX: 0,
          frameOffsetY: 0,
          layout: null,
          committedFallback: fallback,
          cursor: null,
          highlights: [],
          renderTick: 0,
        });
        if (effectiveNew) {
          const lastSlot = canvasLayout.slots[canvasLayout.slots.length - 1];
          if (lastSlot) {
            glideCameraTo(
              {
                x: lastSlot.x + lastSlot.width + 80 + 210,
                y: lastSlot.centerY,
              },
              true,
            );
          }
        }
      }
    }
    const handleProgress = (raw: string) => {
      if (!isGenerate) {
        setBusy(raw);
        return;
      }
      if (raw.startsWith("\u001e")) {
        try {
          const ev = JSON.parse(raw.slice(1));
          if (ev?.type === "variant_start" && Number.isFinite(ev.count)) {
            const count = ev.count as number;
            const isNewVar = Boolean(ev.isNewScreen);
            const fallback: CommittedRoundPreview | null =
              !isNewVar && view
                ? {
                    width: view.width,
                    height: view.height,
                    png: view.png,
                    svg: view.svg,
                    version: view.version,
                    screenId: project?.id ?? "",
                  }
                : null;
            const tokens = (ev.tokens ?? null) as Partial<DukaTokens> | null;
            const baseDoc = (ev.document ?? null) as DukaDocument | null;
            const targetId =
              typeof ev.targetScreenId === "string"
                ? ev.targetScreenId
                : (id ?? "startseite");
            const nextProgress: VariantProgressItem[] = Array.from(
              { length: count },
              (_, idx) => {
                const vIdx = idx + 1;
                const doc = baseDoc
                  ? createLiveBaseDoc(targetId, tokens, baseDoc)
                  : null;
                const frame = doc ? computeFrameLayout(doc) : null;
                const rt: VariantStreamRuntime = {
                  index: vIdx,
                  round: 1,
                  screenId: targetId,
                  screenName: frame?.name ?? current?.name ?? "",
                  intent: isNewVar ? "new" : intent,
                  opCount: 0,
                  doc,
                  tokens,
                  committedFallback: fallback,
                  opQueue: [],
                  highlights: [],
                  cursor: null,
                  renderTick: doc ? 1 : 0,
                  pulseKey: 0,
                };
                variantStreamsRef.current.set(vIdx, rt);
                return {
                  index: vIdx,
                  phase: "preparing",
                  statusLabel: t("busy.startingProvider", { provider }),
                  opsCount: 0,
                  liveStream:
                    doc || fallback ? buildVariantLiveState(rt) : null,
                };
              },
            );
            setVariantSession((prev) =>
              prev
                ? {
                    ...prev,
                    requestedCount: count,
                    targetScreenId: targetId,
                    isNewScreen: isNewVar,
                    baseWidth: Number.isFinite(ev.baseWidth)
                      ? ev.baseWidth
                      : prev.baseWidth,
                    baseHeight: Number.isFinite(ev.baseHeight)
                      ? ev.baseHeight
                      : prev.baseHeight,
                    progress: nextProgress,
                  }
                : prev,
            );
            setLiveTurn((prev) =>
              prev
                ? {
                    ...prev,
                    variantCount: count,
                    variantProgress: nextProgress,
                  }
                : prev,
            );
          } else if (
            ev?.type === "variant_stream_init" &&
            Number.isFinite(ev.index)
          ) {
            const vIndex = ev.index as number;
            const rt = variantStreamsRef.current.get(vIndex);
            if (rt) {
              rt.opQueue = [];
              rt.round = Number.isFinite(ev.round) ? ev.round : rt.round + 1;
              rt.tokens = (ev.tokens ?? rt.tokens) as Partial<DukaTokens> | null;
              rt.screenId =
                typeof ev.screenId === "string" ? ev.screenId : rt.screenId;
              rt.intent =
                typeof ev.requestedIntent === "string"
                  ? ev.requestedIntent
                  : rt.intent;
              rt.doc = createLiveBaseDoc(
                rt.screenId,
                rt.tokens,
                (ev.document ?? null) as DukaDocument | null,
              );
              rt.renderTick += 1;
              const snap = buildVariantLiveState(rt);
              setVariantSession((prev) =>
                prev
                  ? {
                      ...prev,
                      progress: prev.progress.map((p) =>
                        p.index === vIndex ? { ...p, liveStream: snap } : p,
                      ),
                    }
                  : prev,
              );
            }
          } else if (
            ev?.type === "variant_stream_intent" &&
            Number.isFinite(ev.index) &&
            typeof ev.intent === "string"
          ) {
            const vIndex = ev.index as number;
            const rt = variantStreamsRef.current.get(vIndex);
            if (rt) {
              rt.intent = ev.intent;
              if (
                (ev.intent === "new" || ev.intent === "variant") &&
                rt.opCount === 0
              ) {
                rt.doc = createLiveBaseDoc(rt.screenId, rt.tokens, null);
                rt.committedFallback = null;
                rt.renderTick += 1;
                const snap = buildVariantLiveState(rt);
                setVariantSession((prev) =>
                  prev
                    ? {
                        ...prev,
                        progress: prev.progress.map((p) =>
                          p.index === vIndex ? { ...p, liveStream: snap } : p,
                        ),
                      }
                    : prev,
                );
              }
            }
          } else if (
            ev?.type === "variant_stream_op" &&
            Number.isFinite(ev.index) &&
            ev.op
          ) {
            const vIndex = ev.index as number;
            const rt = variantStreamsRef.current.get(vIndex);
            if (rt) {
              rt.opQueue.push(ev.op as DukaOperation);
              scheduleVariantDrain();
            }
          } else if (
            ev?.type === "variant_round_commit" &&
            Number.isFinite(ev.index) &&
            typeof ev.png === "string"
          ) {
            const vIndex = ev.index as number;
            const rt = variantStreamsRef.current.get(vIndex);
            if (rt) {
              if (rt.opQueue.length > 0) {
                applyVariantStreamBatch(rt, true);
              }
              rt.committedFallback = {
                width: ev.width,
                height: ev.height,
                png: ev.png,
                svg: typeof ev.svg === "string" ? ev.svg : undefined,
                version: ev.version,
                screenId: ev.screenId,
              };
              const snap = buildVariantLiveState(rt);
              setVariantSession((prev) =>
                prev
                  ? {
                      ...prev,
                      progress: prev.progress.map((p) =>
                        p.index === vIndex ? { ...p, liveStream: snap } : p,
                      ),
                    }
                  : prev,
              );
            }
          } else if (
            ev?.type === "variant_update" &&
            Number.isFinite(ev.index)
          ) {
            const vIndex = ev.index as number;
            const rt = variantStreamsRef.current.get(vIndex);
            if (rt && ev.phase === "done" && rt.opQueue.length > 0) {
              applyVariantStreamBatch(rt, true);
            }
            const nextLiveSnap = rt ? buildVariantLiveState(rt) : undefined;
            const patchItem = (
              list: VariantProgressItem[],
            ): VariantProgressItem[] =>
              list.map((item) => {
                if (item.index !== vIndex) return item;
                return {
                  ...item,
                  phase: ev.phase ?? item.phase,
                  statusLabel:
                    typeof ev.statusLabel === "string"
                      ? localizeStatus(ev.statusLabel)
                      : item.statusLabel,
                  opsCount: Number.isFinite(ev.opsCount)
                    ? ev.opsCount
                    : item.opsCount,
                  screenName:
                    typeof ev.screenName === "string"
                      ? ev.screenName
                      : item.screenName,
                  note:
                    typeof ev.note === "string" ? ev.note : item.note,
                  error:
                    typeof ev.error === "string" ? ev.error : item.error,
                  preview: ev.preview ?? item.preview,
                  ...(nextLiveSnap ? { liveStream: nextLiveSnap } : {}),
                };
              });
            setVariantSession((prev) =>
              prev ? { ...prev, progress: patchItem(prev.progress) } : prev,
            );
            setLiveTurn((prev) =>
              prev && prev.variantProgress
                ? {
                    ...prev,
                    variantProgress: patchItem(prev.variantProgress),
                  }
                : prev,
            );
          } else if (ev?.type === "phase" && ev.phase) {
            setLiveTurn((prev) =>
              prev
                ? {
                    ...prev,
                    phase: ev.phase as AgentPhase,
                    statusLabel:
                      typeof ev.label === "string"
                        ? ev.label
                        : prev.statusLabel,
                  }
                : prev,
            );
            if (typeof ev.label === "string") setBusy(ev.label);
          } else if (ev?.type === "thought" && typeof ev.text === "string") {
            const nextThought = (
              liveSnapshot.current.thinking + ev.text
            ).slice(0, 40000);
            liveSnapshot.current.thinking = nextThought;
            setLiveTurn((prev) =>
              prev ? { ...prev, thinking: nextThought } : prev,
            );
          } else if (
            ev?.type === "ops" &&
            Number.isFinite(ev.count) &&
            ev.count > liveSnapshot.current.opsCount
          ) {
            liveSnapshot.current.opsCount = ev.count;
            setLiveTurn((prev) =>
              prev ? { ...prev, opsCount: ev.count } : prev,
            );
          } else if (ev?.type === "round" && Number.isFinite(ev.version)) {
            setLiveTurn((prev) =>
              prev ? { ...prev, version: ev.version } : prev,
            );
          } else if (ev?.type === "stream_init") {
            if (rafIdRef.current !== null) {
              window.cancelAnimationFrame(rafIdRef.current);
              rafIdRef.current = null;
            }
            opQueueRef.current = [];
            liveTokensRef.current = ev.tokens ?? null;
            const roundNum = Number.isFinite(ev.round) ? ev.round : 1;
            const nextDoc = createLiveBaseDoc(
              typeof ev.screenId === "string" ? ev.screenId : id ?? "screen",
              ev.tokens ?? null,
              ev.document ?? null,
            );
            liveDocRef.current = nextDoc;
            const frame = ev.document ? computeFrameLayout(nextDoc) : null;
            const keepFallback =
              roundNum >= 2
                ? liveMetaRef.current.committedFallback
                : ev.document
                  ? liveMetaRef.current.committedFallback
                  : null;
            liveMetaRef.current = {
              ...liveMetaRef.current,
              round: roundNum,
              screenId:
                typeof ev.screenId === "string"
                  ? ev.screenId
                  : liveMetaRef.current.screenId,
              screenName: frame?.name ?? liveMetaRef.current.screenName,
              intent:
                typeof ev.requestedIntent === "string"
                  ? ev.requestedIntent
                  : liveMetaRef.current.intent,
              committedFallback: keepFallback,
              renderTick: liveMetaRef.current.renderTick + 1,
            };
            const meta = liveMetaRef.current;
            setLiveStream((prev) => ({
              active: true,
              round: meta.round,
              screenId: meta.screenId,
              screenName: frame?.name ?? meta.screenName,
              intent: meta.intent,
              opCount: meta.opCount,
              doc: ev.document ? nextDoc : null,
              frameId: frame?.frameId ?? null,
              frameWidth: frame?.width ?? (meta.committedFallback?.width ?? 0),
              frameHeight: frame?.height ?? (meta.committedFallback?.height ?? 0),
              frameOffsetX: frame?.frameBox.x ?? 0,
              frameOffsetY: frame?.frameBox.y ?? 0,
              layout: frame?.layout ?? null,
              committedFallback: meta.committedFallback,
              cursor: prev?.cursor ?? null,
              highlights: activeHighlightsRef.current,
              renderTick: meta.renderTick,
            }));
          } else if (
            ev?.type === "stream_intent" &&
            typeof ev.intent === "string"
          ) {
            liveMetaRef.current.intent = ev.intent;
            if (
              (ev.intent === "new" || ev.intent === "variant") &&
              liveMetaRef.current.opCount === 0
            ) {
              liveDocRef.current = createLiveBaseDoc(
                liveMetaRef.current.screenId || "screen",
                liveTokensRef.current,
                null,
              );
              liveMetaRef.current.committedFallback = null;
              setLiveStream((prev) =>
                prev
                  ? {
                      ...prev,
                      intent: ev.intent,
                      doc: null,
                      frameId: null,
                      frameWidth: 0,
                      frameHeight: 0,
                      layout: null,
                      committedFallback: null,
                    }
                  : prev,
              );
            }
          } else if (ev?.type === "stream_op" && ev.op) {
            opQueueRef.current.push(ev.op as DukaOperation);
            scheduleDrain();
          } else if (
            ev?.type === "round_commit" &&
            typeof ev.png === "string" &&
            Number.isFinite(ev.width) &&
            Number.isFinite(ev.height)
          ) {
            const committed: CommittedRoundPreview = {
              width: ev.width,
              height: ev.height,
              png: ev.png,
              version: ev.version,
              screenId: ev.screenId,
            };
            liveMetaRef.current.committedFallback = committed;
            if (opQueueRef.current.length > 0) {
              void flushQueuedOps();
            }
          }
        } catch {}
        return;
      }
      setBusy(raw);
      setLiveTurn((prev) => (prev ? { ...prev, statusLabel: raw } : prev));
    };
    try {
      const next = await request<
        | Project
        | { clarify: true }
        | {
            variantsResult: {
              batchId: string;
              baseRevision: number;
              sourceScreenId: string;
              targetScreenId: string;
              isNewScreen: boolean;
              requestedCount: number;
              failedCount: number;
              variants: VariantCandidate[];
            };
          }
        | null
      >(
        action,
        {
          id:
            action === "refresh" ||
            action === "generate" ||
            action === "recover"
              ? id
              : undefined,
          ...(action === "recover"
            ? {
                version: Number(rescueVersion),
                fingerprint: backup?.fingerprint,
              }
            : {}),
          recentPath,
          revision: project?.revision,
          prompt,
          images,
          includeHistory: true,
          intent: newScreen ? "new" : intent,
          provider,
          sharePreview: true,
          fullAccess: fullAgentAccess,
          maxRounds: isMultiVariant ? 2 : 4,
          ...(isMultiVariant ? { variantCount: effectiveVariantCount } : {}),
          model: model?.id,
          effort,
        },
        handleProgress,
      );
      if (!next) {
        if (isGenerate) {
          clearLiveStream();
          clearVariantStreams();
          setVariantSession(null);
        }
        return;
      }
      if ("clarify" in next) {
        clearLiveStream();
        clearVariantStreams();
        setVariantSession(null);
        setLiveTurn(null);
        clarify.current?.showModal();
        return;
      }
      if ("variantsResult" in next) {
        clearVariantStreams();
        const vr = next.variantsResult;
        const durationMs = Math.max(
          0,
          Date.now() - liveSnapshot.current.startedAt,
        );
        const origPrev: OriginalPreview | null =
          !vr.isNewScreen && view
            ? {
                screenName: current?.name ?? "",
                version: view.version,
                width: view.width,
                height: view.height,
                png: view.png,
                svg: view.svg,
              }
            : null;
        const readySession: VariantSessionState = {
          status: "ready",
          batchId: vr.batchId,
          baseRevision: vr.baseRevision,
          prompt,
          images,
          provider,
          modelName: model?.name,
          startedAt: liveSnapshot.current.startedAt,
          durationMs,
          requestedCount: vr.requestedCount,
          failedCount: vr.failedCount,
          targetScreenId: vr.targetScreenId,
          isNewScreen: vr.isNewScreen,
          baseWidth: vr.variants[0]?.width ?? view?.width ?? 900,
          baseHeight: vr.variants[0]?.height ?? view?.height ?? 600,
          originalPreview: origPrev,
          progress: [],
          variants: vr.variants,
          compareMode: "side-by-side",
          visibleVariantIds: origPrev
            ? [ORIGINAL_VARIANT_ID, ...vr.variants.map((v) => v.id)]
            : vr.variants.map((v) => v.id),
          sliderLeftId: origPrev
            ? ORIGINAL_VARIANT_ID
            : (vr.variants[0]?.id ?? ""),
          sliderRightId: origPrev
            ? (vr.variants[0]?.id ?? ORIGINAL_VARIANT_ID)
            : (vr.variants[1]?.id ?? vr.variants[0]?.id ?? ""),
          sliderPos: 50,
        };
        triggerLayoutAnimation();
        setVariantSession(readySession);
        setLiveTurn(null);
        setFailedTurn(null);
        pendingSubmission.current = null;
        setNewScreen(false);
        clearContext();
        const nextLayout = computeCanvasSlots(
          project?.screens ?? [],
          screenPreviews,
          compareByScreen,
          null,
          readySession,
        );
        const slot = nextLayout.slots.find(
          (s) =>
            s.isVirtualVariants ||
            (!vr.isNewScreen && s.id === vr.targetScreenId),
        );
        if (slot) {
          const availW = Math.max(240, canvasW - 140);
          const availH = Math.max(200, canvasH - 140);
          const targetScale = Math.min(
            1,
            availW / slot.width,
            availH / slot.height,
          );
          const nextZoom = Math.max(
            0.05,
            Math.min(12, targetScale / Math.max(fit || 1, 0.01)),
          );
          setZoom(nextZoom);
          glideCameraTo({ x: slot.centerX, y: slot.centerY }, true);
        }
        return true;
      }
      if (
        background &&
        next.revision !== project?.revision &&
        document.querySelector(".style-form")
      ) {
        setError(t("error.externalChange"));
        return;
      }
      const changed = ["open", "create", "reopen", "recover"].includes(action);
      const reset = changed || next.id !== project?.id;
      if (changed) {
        openedPath.current = next.openedPath || "";
        if (next.recent) {
          recentChanged.current = true;
          setRecent(next.recent);
        }
        if (next.recentError) setError(next.recentError);
        setTurnDetails(new Map());
        setFailedTurn(null);
        setLiveTurn(null);
        pendingSubmission.current = null;
        stamp.current = "";
        setCompareByScreen({});
        setInspectedVersionByScreen({});
        setVersionPopoverScreenId(null);
        setVersionCache({});
        setVariantSession(null);
        cameraInitializedRef.current = false;
      }
      if (
        action === "refresh" &&
        variantSessionRef.current?.status === "ready" &&
        next.revision !== variantSessionRef.current.baseRevision
      ) {
        setVariantSession(null);
      }
      if (isGenerate) {
        if (opQueueRef.current.length > 0) {
          await flushQueuedOps();
        }
        clearLiveStream();
        const snap = liveSnapshot.current;
        const durationMs = Math.max(0, Date.now() - snap.startedAt);
        setTurnDetails((prev) => {
          const copy = new Map(prev);
          copy.set(next.revision, {
            thinking: snap.thinking,
            durationMs,
            opsCount: snap.opsCount,
            modelName: snap.modelName,
          });
          return copy;
        });
        setLiveTurn(null);
        setFailedTurn(null);
        pendingSubmission.current = null;
      }
      if (reset || isGenerate) {
        setNewScreen(false);
        clearContext();
      }
      if (
        !reset &&
        action === "refresh" &&
        next.preview?.version !== view?.version
      )
        syncReferences(next);
      if (reset || next.preview?.version !== view?.version)
        setSelection(undefined);
      if (next.componentWarning && !background) setError(next.componentWarning);
      if (next.historyError && !background) setError(next.historyError);
      if (changed || !view) {
        setZoom(1);
      }
      setProject(next);
      if (action === "recover") rescueDialog.current?.close();
      return true;
    } catch (e) {
      if (action === "recover") setRescueError(String(e));
      else if (isGenerate) {
        clearLiveStream();
        clearVariantStreams();
        setVariantSession((prev) =>
          prev?.status === "generating" ? null : prev,
        );
        setLiveTurn(null);
        setFailedTurn({
          prompt,
          images,
          error: String(e),
          provider,
        });
      } else setError(String(e));
    } finally {
      setWorking(false);
      active.current = false;
      setBusy("");
    }
  }
  useEffect(() => {
    function close(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenu(null);
        setVersionPopoverScreenId(null);
      }
    }
    window.addEventListener("keydown", close);
  return () => {
      window.removeEventListener("keydown", close);
    };
  }, []);
  useEffect(() => {
    if (!project) return;
    let alive = true;
    const tick = async () => {
      if (
        !alive ||
        active.current ||
        rescueDialog.current?.open ||
        clarify.current?.open ||
        document.hidden
      )
        return;
      try {
        const s = await invoke<string | null>("stamp");
        if (s && alive && !active.current && s !== stamp.current) {
          if (await load("refresh", project.id, "", true)) stamp.current = s;
        }
      } catch {}
    };
    const timer = setInterval(tick, 2300);
  return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [project]);
  useEffect(() => {
    if (pan || spacePan || liveStream?.active || !view) {
      setHoveredBox(null);
      setDraftRegion(null);
      regionDragRef.current = null;
    }
  }, [pan, spacePan, liveStream?.active, view?.version, project?.id]);
  function clearContext() {
    editor.current?.replaceChildren();
    setContextItems([]);
  }
  function removeContextItem(tokenId: string) {
    const el = editor.current;
    if (el) {
      if (!el.isContentEditable) return;
      el.querySelector(`.token[data-token-id="${CSS.escape(tokenId)}"]`)?.remove();
    }
    setContextItems((prev) => prev.filter((item) => item.tokenId !== tokenId));
    if (tokenId.startsWith("el:")) {
      const boxId = tokenId.slice(3);
      setSelection((old) => (old?.id === boxId ? undefined : old));
    }
  }
  function syncContextFromEditor() {
    const present = new Set(
      Array.from(
        editor.current?.querySelectorAll<HTMLElement>(".token[data-token-id]") ??
          [],
      ).map((el) => el.dataset.tokenId!),
    );
    setContextItems((prev) => {
      const next = prev.filter((item) => present.has(item.tokenId));
      return next.length === prev.length ? prev : next;
    });
    if (selection && !present.has("el:" + selection.id)) {
      setSelection(undefined);
    }
  }
  function syncReferences(next: Project) {
    const boxesList = next.preview?.boxes ?? [];
    const boxes = new Map(boxesList.map((box) => [box.id, box]));
    const nextW = next.preview?.width ?? 0;
    const nextH = next.preview?.height ?? 0;
    editor.current
      ?.querySelectorAll<HTMLElement>(".token[data-id]")
      .forEach((token) => {
        const match = boxes.get(token.dataset.id!);
        if (!match) token.remove();
        else if (token.textContent !== match.name)
          token.textContent = match.name;
      });
    setContextItems((prev) => {
      const updated: CanvasContextItem[] = [];
      for (const item of prev) {
        if (item.kind === "element") {
          const match = boxes.get(item.boxId);
          if (!match) continue;
          updated.push(
            match.name === item.label ? item : { ...item, label: match.name },
          );
        } else {
          if (nextW <= 0 || nextH <= 0) {
            editor.current
              ?.querySelector(
                `.token[data-token-id="${CSS.escape(item.tokenId)}"]`,
              )
              ?.remove();
            continue;
          }
          const x = Math.max(0, Math.min(item.x, nextW - 1));
          const y = Math.max(0, Math.min(item.y, nextH - 1));
          const width = Math.min(item.width, nextW - x);
          const height = Math.min(item.height, nextH - y);
          if (width < 4 || height < 4) {
            editor.current
              ?.querySelector(
                `.token[data-token-id="${CSS.escape(item.tokenId)}"]`,
              )
              ?.remove();
            continue;
          }
          const overlappingIds = findOverlappingBoxes(boxesList, {
            x,
            y,
            width,
            height,
          }).map((b) => b.id);
          updated.push({ ...item, x, y, width, height, overlappingIds });
        }
      }
      return updated;
    });
  }
  function hasContext(id: string) {
    return Array.from(
      editor.current?.querySelectorAll<HTMLElement>(".token[data-id]") ?? [],
    ).some((el) => el.dataset.id === id);
  }
  function select(b: Box) {
    setMenu(null);
    if (busy) return;
    setSelection(b);
    setInspecting(true);
    if (!hasContext(b.id)) insertContext(b.name, b.id);
  }
  function insertTokenNode(token: HTMLSpanElement) {
    const el = editor.current;
    if (!el) return;
    const sel = window.getSelection();
    const range =
      sel?.rangeCount && el.contains(sel.anchorNode)
        ? sel.getRangeAt(0)
        : document.createRange();
    if (!el.contains(range.startContainer)) {
      range.selectNodeContents(el);
      range.collapse(false);
    }
    range.deleteContents();
    const space = document.createTextNode("\u00a0");
    range.insertNode(space);
    range.insertNode(token);
    range.setStartAfter(space);
    range.collapse(true);
    el.focus();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }
  async function addRegionToContext(region: ArtRegion) {
    if (!project || !view || busy) return;
    const targetProjectId = project.id;
    const targetVersion = view.version;
    const overlappingIds = findOverlappingBoxes(view.boxes, region).map(
      (b) => b.id,
    );
    const thumbnailUrl = await captureRegionCrop(
      artImgRef.current,
      view.png,
      view.width,
      view.height,
      region,
    );
    const curProject = projectRef.current;
    if (
      !curProject ||
      curProject.id !== targetProjectId ||
      curProject.preview?.version !== targetVersion
    ) {
      return;
    }
    const number = nextRegionNumber(contextItemsRef.current);
    const tokenId = `reg:${++regionSeqRef.current}`;
    const label = t("canvas.regionLabel", { number });
    const item: RegionContextItem = {
      kind: "region",
      tokenId,
      number,
      label,
      x: Math.round(region.x * 100) / 100,
      y: Math.round(region.y * 100) / 100,
      width: Math.round(region.width * 100) / 100,
      height: Math.round(region.height * 100) / 100,
      thumbnailUrl,
      overlappingIds,
    };
    setContextItems((prev) => [...prev, item]);
    const token = document.createElement("span");
    token.className = "token region";
    token.contentEditable = "false";
    token.dataset.tokenId = tokenId;
    if (thumbnailUrl) {
      const thumb = new Image();
      thumb.src = thumbnailUrl;
      thumb.alt = "";
      thumb.draggable = false;
      token.append(thumb);
    }
    const text = document.createElement("span");
    text.textContent = label;
    token.append(text);
    token.title = `${label} (${Math.round(region.width)} × ${Math.round(region.height)} px) – ${t("canvas.removeContextTitle")}`;
    token.onclick = () => removeContextItem(tokenId);
    insertTokenNode(token);
  }
  async function attach(files: File[]) {
    if (!files.length || active.current || !editor.current) return;
    setMenu(null);
    setError("");
    if (
      files.length + editor.current.querySelectorAll(".reference").length >
      4
    ) {
      setError(t("error.maxReferences"));
      return;
    }
    active.current = true;
    setBusy(t("busy.checkingImages"));
    try {
      const sources = await Promise.all(
        files.map(async (file) => {
          if (
            !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
            file.size > 1024 * 1024
          )
            throw Error(t("error.invalidImage"));
          const url = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = () => reject(Error(t("error.imageLoadFailed")));
            reader.readAsDataURL(file);
          });
          const image = new Image();
          image.src = url;
          await image.decode();
          if (Math.max(image.naturalWidth, image.naturalHeight) > 4096)
            throw Error(t("error.imageTooLarge"));
          return url;
        }),
      );
      sources.forEach((url, i) => insertContext(files[i].name, undefined, url));
    } catch (e) {
      setError(String(e));
    } finally {
      active.current = false;
      setBusy("");
      requestAnimationFrame(() => editor.current?.focus());
    }
  }
  function insertContext(name: string, id?: string, url?: string) {
    const el = editor.current;
    if (!el) return;
    const token = document.createElement("span");
    token.className = "token";
    token.contentEditable = "false";
    if (url) {
      token.classList.add("reference");
      const thumb = new Image();
      thumb.src = url;
      thumb.alt = "";
      thumb.draggable = false;
      const label = document.createElement("span");
      label.textContent = name;
      token.append(thumb, label);
      token.onclick = () => {
        if (!el.isContentEditable) return;
        token.remove();
      };
    } else if (id) {
      const tokenId = "el:" + id;
      token.textContent = name;
      token.dataset.id = id;
      token.dataset.tokenId = tokenId;
      token.onclick = () => removeContextItem(tokenId);
      setContextItems((prev) =>
        prev.some((item) => item.tokenId === tokenId)
          ? prev
          : [...prev, { kind: "element", tokenId, boxId: id, label: name }],
      );
    }
    token.title = t("canvas.removeContextTitle");
    insertTokenNode(token);
  }
  async function adoptVariant(variantId: string) {
    const vs = variantSessionRef.current;
    if (!project || !vs || !vs.batchId || active.current) return;
    active.current = true;
    setApplyingVariantId(variantId);
    setBusy(t("busy.applyingVariant"));
    setError("");
    try {
      const next = await request<Project>("applyVariant", {
        id: project.id,
        revision: project.revision,
        batchId: vs.batchId,
        variantId,
      });
      const chosen = vs.variants.find((v) => v.id === variantId);
      setTurnDetails((prev) => {
        const copy = new Map(prev);
        copy.set(next.revision, {
          thinking: "",
          durationMs: vs.durationMs ?? 0,
          opsCount: chosen?.opsCount ?? 0,
          modelName: vs.modelName,
        });
        return copy;
      });
      triggerLayoutAnimation();
      setVariantSession(null);
      setSelection(undefined);
      clearContext();
      setZoom(1);
      setProject(next);
      const nextPreviews: Record<string, ScreenPreview | undefined> =
        next.previews ?? (next.preview ? { [next.id]: next.preview } : {});
      const nextLayout = computeCanvasSlots(
        next.screens,
        nextPreviews,
        {},
        null,
        null,
      );
      const slot = nextLayout.byId.get(next.id);
      if (slot) {
        glideCameraTo({ x: slot.centerX, y: slot.centerY }, true);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      active.current = false;
      setApplyingVariantId(null);
      setBusy("");
    }
  }
  function discardVariants() {
    const vs = variantSessionRef.current;
    if (!vs) return;
    triggerLayoutAnimation();
    setVariantSession(null);
    if (vs.batchId && project && !active.current) {
      void request("discardVariants", { batchId: vs.batchId }).catch(() => {});
    }
  }
  function setVariantCompareMode(mode: "side-by-side" | "slider") {
    const prev = variantSessionRef.current;
    if (!prev || prev.status !== "ready") return;
    const defaultLeft = prev.originalPreview
      ? ORIGINAL_VARIANT_ID
      : (prev.variants[0]?.id ?? "");
    const defaultRight = prev.originalPreview
      ? (prev.variants[0]?.id ?? ORIGINAL_VARIANT_ID)
      : (prev.variants[1]?.id ?? prev.variants[0]?.id ?? "");
    const nextSession: VariantSessionState = {
      ...prev,
      compareMode: mode,
      sliderLeftId: prev.sliderLeftId || defaultLeft,
      sliderRightId: prev.sliderRightId || defaultRight,
    };
    triggerLayoutAnimation();
    setVariantSession(nextSession);
    const nextLayout = computeCanvasSlots(
      project?.screens ?? [],
      screenPreviews,
      compareByScreen,
      null,
      nextSession,
    );
    const slot = nextLayout.slots.find(
      (s) =>
        s.isVirtualVariants ||
        (!nextSession.isNewScreen && s.id === nextSession.targetScreenId),
    );
    if (slot) {
      const availW = Math.max(240, canvasW - 140);
      const availH = Math.max(200, canvasH - 160);
      const targetScale = Math.min(1, availW / slot.width, availH / slot.height);
      const nextZoom = Math.max(
        0.05,
        Math.min(12, targetScale / Math.max(fit || 1, 0.01)),
      );
      setZoom(nextZoom);
      glideCameraTo({ x: slot.centerX, y: slot.centerY }, true);
    }
  }
  function focusVariantsSlot() {
    const slot = canvasLayout.slots.find(
      (s) =>
        s.isVirtualVariants ||
        (variantSession &&
          !variantSession.isNewScreen &&
          s.id === variantSession.targetScreenId),
    );
    if (!slot) return;
    const availW = Math.max(240, canvasW - 140);
    const availH = Math.max(200, canvasH - 140);
    const targetScale = Math.min(1, availW / slot.width, availH / slot.height);
    const nextZoom = Math.max(
      0.05,
      Math.min(12, targetScale / Math.max(fit || 1, 0.01)),
    );
    setZoom(nextZoom);
    glideCameraTo({ x: slot.centerX, y: slot.centerY }, true);
  }
  function dispatchGeneration(
    prompt: string,
    images: string[],
    intent: Intent = "auto",
  ) {
    const startedAt = Date.now();
    liveSnapshot.current = {
      startedAt,
      thinking: "",
      opsCount: 0,
      modelName: model?.name,
    };
    pendingSubmission.current = { prompt, images };
    setFailedTurn(null);
    setLiveTurn({
      prompt,
      images,
      provider,
      modelName: model?.name,
      startedAt,
      phase: "preparing",
      statusLabel: t("busy.startingProvider", { provider }),
      thinking: "",
      opsCount: 0,
    });
    void load(
      "generate",
      project?.id,
      prompt,
      false,
      images,
      undefined,
      intent,
    );
  }
  function submit(intent: Intent = "auto", replay?: { prompt: string; images: string[] }) {
    if (!model) {
      if (!hasConnectedProvider) settingsDialog.current?.showModal();
      else setMenu("models");
      return;
    }
    let prompt = replay?.prompt;
    let images = replay?.images ?? [];
    if (!prompt) {
      const copy = editor.current?.cloneNode(true) as HTMLDivElement;
      const extractedImages: string[] = [];
      const refTotal = copy.querySelectorAll(".token.reference").length;
      let regionImageSlots = Math.max(0, 4 - refTotal);
      for (const tokenEl of copy.querySelectorAll<HTMLElement>(".token")) {
        if (tokenEl.classList.contains("region")) {
          const tokenId = tokenEl.dataset.tokenId;
          const reg = contextItemsRef.current.find(
            (item): item is RegionContextItem =>
              item.kind === "region" && item.tokenId === tokenId,
          );
          if (!reg) {
            tokenEl.remove();
            continue;
          }
          let imageNumber: number | undefined;
          if (reg.thumbnailUrl && regionImageSlots > 0) {
            extractedImages.push(reg.thumbnailUrl);
            imageNumber = extractedImages.length;
            regionImageSlots -= 1;
          }
          tokenEl.replaceWith(
            formatRegionPromptToken(reg, imageNumber, {
              elementsLabel: t("canvas.regionTokenElements"),
              imageLabel: t("canvas.regionTokenImage"),
            }),
          );
          continue;
        }
        const image = tokenEl.querySelector("img");
        if (image) {
          extractedImages.push(image.src);
          tokenEl.replaceWith(
            `[${t("canvas.referenceToken", { index: extractedImages.length })}]`,
          );
          continue;
        }
        if (!view?.boxes.some((b) => b.id === tokenEl.dataset.id)) {
          setError(t("error.staleSelection"));
          return;
        }
        tokenEl.replaceWith("[" + tokenEl.textContent + " #" + tokenEl.dataset.id + "]");
      }
      copy.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
      prompt = copy.textContent?.trim();
      images = extractedImages;
    }
    if (!prompt) {
      editor.current?.focus();
      return;
    }
    if (!replay) {
      clearContext();
      setNewScreen(false);
    }
    dispatchGeneration(prompt, images, intent);
  }
  const newScreenAction = view && !newScreen && (
    <button
      disabled={!!busy}
      onClick={() => {
        setNewScreen(true);
        setMenu(null);
        editor.current?.focus();
      }}
    >
      <Plus />
      {t("composer.newScreenBtn")}
    </button>
  );
  async function exportScreen(
    format: string,
    version: number,
    approved: boolean,
  ) {
    if (!project || !view || active.current) return;
    active.current = true;
    setMenu(null);
    setBusy(t("busy.preparingExport"));
    setError("");
    try {
      const name = await request<string | null>("export", {
        format,
        ...(adaptive && (format === "html" || format === "jsx")
          ? { widthMode: "adaptive" } : {}),
        id: project.id,
        revision: project.revision,
        version,
        approved,
      });
      if (name) showToast("success", t("toast.savedAs", { name }));
    } catch (e) {
      setError(String(e));
    } finally {
      active.current = false;
      setBusy("");
    }
  }
  const projects = (
    <>
      <button onClick={() => load("open")}>
        <FolderOpen />
        {t("welcome.openProject")}
      </button>
      <button onClick={() => load("create")}>
        <Plus />
        {t("welcome.newProject")}
      </button>
    </>
  );
  function recentList(limit: number) {
    const rows = recent
      .filter((path) => path !== openedPath.current)
      .slice(0, limit);
    if (!rows.length) return null;
  return (
      <section className="recents" aria-label={t("recents.title")}>
        <h3>{t("recents.title")}</h3>
        {rows.map((path) => {
          const parts = path.split(/[\\/]/);
          const name = parts.pop() || path;
  return (
            <div key={path}>
              <button
                title={path}
                disabled={!!busy}
                onClick={() => load("reopen", undefined, "", false, [], path)}
              >
                <FolderOpen />
                <span>
                  {name}
                  <small dir="rtl">
                    <bdi>{path.slice(0, -name.length)}</bdi>
                  </small>
                </span>
              </button>
              <button
                title={t("recents.removeTitle")}
                aria-label={t("recents.removeAria", { name })}
                disabled={!!busy}
                onClick={() => forget(path)}
              >
                <X />
              </button>
            </div>
          );
        })}
      </section>
    );
  }
  const layers = view?.boxes.map((b) => (
    <button
      key={b.id}
      style={{ paddingLeft: 12 + Math.min(b.depth, 8) * 12 }}
      onClick={() => select(b)}
    >
      {b.name}
    </button>
  ));
  const composerElement = project && (
    <div className="composer">
      {newScreen && (
        <button
          className="new-screen"
          title={t("composer.newScreenCancel")}
          disabled={!!busy}
          onClick={() => {
            setNewScreen(false);
            editor.current?.focus();
          }}
        >
          <Monitor />
          <span>
            {t("composer.newScreenBanner", { name: current?.name ?? "" })}
          </span>
          <X />
        </button>
      )}
      <div
        role="textbox"
        spellCheck={false}
        aria-label={t("composer.promptAria")}
        ref={editor}
        contentEditable={!busy}
        className="editor"
        data-placeholder={
          newScreen ? t("composer.placeholderNew") : t("composer.placeholder")
        }
        onPaste={(e) => {
          e.preventDefault();
          if (e.clipboardData.files.length) {
            void attach(Array.from(e.clipboardData.files));
            return;
          }
          document.execCommand(
            "insertText",
            false,
            e.clipboardData.getData("text/plain"),
          );
        }}
        onInput={syncContextFromEditor}
        onDrop={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            submit();
          }
        }}
      />
      <footer>
        <button
          className="trigger"
          title={t("composer.addContext")}
          aria-label={t("composer.addContext")}
          onClick={() => toggle("context")}
        >
          <Plus />
        </button>
        <button
          title={t("composer.addReference")}
          aria-label={t("composer.addReference")}
          disabled={!!busy}
          onClick={() => picker.current?.click()}
        >
          <ImagePlus />
        </button>
        <button
          type="button"
          className={
            "trigger variants-trigger" +
            (effectiveVariantCount > 1 ? " is-active" : "")
          }
          title={t("variants.title")}
          aria-label={t("variants.triggerAria")}
          aria-expanded={menu === "variants"}
          disabled={!!busy}
          onClick={() => toggle("variants")}
        >
          <LayoutGrid />
          {effectiveVariantCount > 1 && (
            <span className="variants-badge">{effectiveVariantCount}×</span>
          )}
        </button>
        <i />
      <button
        type="button"
        className="trigger model"
        onClick={() => {
          if (!model && !hasConnectedProvider) {
            openSettings("providers");
          } else {
            toggle("models");
          }
        }}
      >
          {model ? (
            <>
              <ModelIcon
                provider={provider}
                modelId={model.id}
                modelName={model.name}
              />
              <b title={model.name}>
                {model.name.replace(/^OpenCode \/ /, "")}
              </b>
              {effort && <span>{effortLabel(effort)}</span>}
              {menu === "models" ? (
                <ChevronUp className="chevron" />
              ) : (
                <ChevronDown className="chevron" />
              )}
            </>
          ) : (
            <>
              <Settings className="chevron" />
              <span>{t("header.setupProviders")}</span>
            </>
          )}
        </button>
        <div className="spacer" />
        <button
          className="send"
          disabled={!!busy && !working}
          aria-label={working ? t("composer.stop") : t("composer.send")}
          onClick={() => (working ? invoke("cancel") : submit())}
        >
          {working ? <Square /> : <ArrowUp />}
        </button>
      </footer>
      {menu === "context" && (
        <section className="popup context">
          {newScreenAction}
          <button disabled={!!busy} onClick={() => picker.current?.click()}>
            <ImagePlus />
            {t("composer.addReference")}
          </button>
          <b>
            <Focus /> {t("composer.insertElement")}
          </b>
          {layers || <p>{t("composer.noElements")}</p>}
        </section>
      )}
      {menu === "variants" && (
        <section
          className="popup variants-popover"
          aria-label={t("variants.title")}
        >
          <div className="variants-popover-head">
            <b>{t("variants.title")}</b>
            <label className="switch">
              <input
                type="checkbox"
                role="switch"
                aria-label={t("variants.toggleAria")}
                checked={variantsEnabled}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setVariantsEnabled(checked);
                  saveBoolPref(VARIANTS_ENABLED_KEY, checked);
                  if (checked && variantCount < 2) {
                    setVariantCount(3);
                    saveVariantCount(3);
                  }
                }}
              />
              <span />
            </label>
          </div>
          <div
            className="variants-count-grid"
            role="group"
            aria-label={t("variants.countAria")}
          >
            {[1, 2, 3, 4, 5].map((n) => {
              const isSelected = effectiveVariantCount === n;
              return (
                <button
                  key={n}
                  type="button"
                  className={
                    "variants-count-btn" + (isSelected ? " is-selected" : "")
                  }
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (n === 1) {
                      setVariantsEnabled(false);
                      saveBoolPref(VARIANTS_ENABLED_KEY, false);
                      setVariantCount(1);
                      saveVariantCount(1);
                    } else {
                      setVariantsEnabled(true);
                      saveBoolPref(VARIANTS_ENABLED_KEY, true);
                      setVariantCount(n);
                      saveVariantCount(n);
                    }
                  }}
                >
                  {n}
                </button>
              );
            })}
          </div>
          <p className="variants-popover-hint">
            {effectiveVariantCount > 1
              ? t("variants.hintMulti", { count: effectiveVariantCount })
              : t("variants.hintSingle")}
          </p>
        </section>
      )}
      {menu === "models" && (
        <ModelPicker
          providerStates={providerStates}
          activeProvider={provider}
          activeModel={model}
          activeEffort={effort}
          effortLabel={effortLabel}
          busy={!!busy}
          refreshing={refreshingProviders}
          onSelect={(p, m, e) => selectModel(p, m, e)}
          onRefresh={() => void refreshEnabledProviders()}
          onOpenSettings={() => {
            openSettings("providers");
          }}
        />
      )}
    </div>
  );
  const isWizardPage = !project && wizardOpen && wizardMode === "page";
  const exportVersion =
    exportTarget === "approved" && current?.approved
      ? current.approved
      : (view?.version ?? 1);
  const exportIsApproved = Boolean(
    current?.approved && exportVersion === current.approved,
  );
  const goHome = () => {
    setMenu(null);
    setProject(undefined);
    setSelection(undefined);
    setInspecting(false);
    setVersionPopoverScreenId(null);
    setBrowserAssetsPopoverId(null);
    setBrowserScreens([]);
    if (isTauri()) {
      void invoke("canvas_browser_close_all").catch(() => {});
    }
    setCompareByScreen({});
    setInspectedVersionByScreen({});
    setVariantSession(null);
    setNewScreen(false);
    clearContext();
    clearLiveStream();
    clearVariantStreams();
  };

  return (
    <main
      onDragOver={(e) => {
        e.preventDefault();
        if (project && !busy && e.dataTransfer.types.includes("Files"))
          setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDropping(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDropping(false);
        if (project && !busy) void attach(Array.from(e.dataTransfer.files));
      }}
      onPointerDown={(e) => {
        if (!(e.target as Element).closest(".popup,.trigger")) {
          setMenu(null);
          setVersionPopoverScreenId(null);
          setBrowserAssetsPopoverId(null);
        }
      }}
    >
      {!isWizardPage && (
      <header className="studio-header">
        <button
          type="button"
          className="brand-btn"
          title={project ? t("header.goHome") : "Duka"}
          onClick={() => {
            if (project && !busy) goHome();
          }}
        >
          <img src={mark} width="24" height="24" alt="" />
          <strong>duka</strong>
        </button>
        <span className="slash" aria-hidden="true">/</span>
        <div className="header-menu-anchor">
          <button
            type="button"
            className="trigger header-pill"
            aria-expanded={menu === "project"}
            onClick={() => toggle("project")}
          >
            <FolderOpen className="header-pill-icon" />
            <span>{project?.name || t("header.projects")}</span>
            <ChevronDown />
          </button>
          {menu === "project" && (
            <section className="popup projects" aria-label={t("header.projectMenuAria")}>
              {projects}
              {project && (
                <button type="button" onClick={() => load("refresh")}>
                  <RefreshCw />
                  {t("header.reload")}
                </button>
              )}
              <hr className="menu-divider" />
              <button
                type="button"
                disabled={!!busy}
                onClick={() => {
                  setMenu(null);
                  setBackup(undefined);
                  setRescueError("");
                  clearToast();
                  rescueDialog.current?.showModal();
                }}
              >
                <ArchiveRestore />
                {t("header.rescue")}
              </button>
              {recentList(6)}
            </section>
          )}
        </div>

        {project && project.screens.length > 0 && (
          <>
            <span className="slash" aria-hidden="true">/</span>
            <div className="header-menu-anchor">
              <button
                type="button"
                className="trigger header-pill screen-pill"
                aria-expanded={menu === "screens"}
                onClick={() => toggle("screens")}
              >
                <Monitor className="header-pill-icon" />
                <span className="header-screen-name">
                  {current?.name ?? t("header.screenFallback")}
                </span>
                {current && (
                  <small className="header-ver-tag">
                    {t("common.versionShort", { version: current.version })}
                  </small>
                )}
                <ChevronDown />
              </button>
              {menu === "screens" && (
                <section
                  className="popup header-screens-menu"
                  aria-label={t("header.switchScreensAria")}
                >
                  <h3>{t("header.screensCount", { count: project.screens.length })}</h3>
                  {project.screens.map((s) => {
                    const isActive = s.id === project.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => {
                          setMenu(null);
                          focusScreen(s.id, true);
                          if (!isActive) void load("refresh", s.id);
                        }}
                      >
                        <Monitor />
                        <span className="menu-row-label">{s.name}</span>
                        <small className="header-ver-tag">
                          {t("common.versionShort", { version: s.version })}
                        </small>
                        {s.approved !== null && (
                          <CheckCircle2 className="menu-approved-icon" />
                        )}
                      </button>
                    );
                  })}
                </section>
              )}
            </div>
          </>
        )}

        <div className="spacer" />

        {view && (
          <div className="header-menu-anchor">
            <button
              type="button"
              className="trigger header-export-btn"
              aria-expanded={menu === "export"}
              disabled={!!busy}
              onClick={() => {
                if (!current?.approved) setExportTarget("current");
                toggle("export");
              }}
            >
              <Download />
              <span>{t("header.export")}</span>
            </button>
            {menu === "export" && (
              <section
                className="popup export-popover"
                aria-label={t("header.exportAria")}
              >
                <div className="export-popover-head">
                  <b>{t("header.export")}</b>
                  <span>
                    {current?.name} ·{" "}
                    {t("common.versionShort", { version: exportVersion })}
                  </span>
                </div>
                {current?.approved && current.approved !== view.version && (
                  <div
                    className="export-target-tabs"
                    role="tablist"
                    aria-label={t("header.exportVersionAria")}
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={exportTarget === "current"}
                      className={exportTarget === "current" ? "is-active" : ""}
                      onClick={() => setExportTarget("current")}
                    >
                      {t("header.exportCurrent", { version: view.version })}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={exportTarget === "approved"}
                      className={exportTarget === "approved" ? "is-active" : ""}
                      onClick={() => setExportTarget("approved")}
                    >
                      {t("header.exportApproved", {
                        version: current.approved,
                      })}
                    </button>
                  </div>
                )}
                <div className="export-format-grid">
                  {(
                    [
                      ["png", "PNG", t("header.format.png")],
                      ["svg", "SVG", t("header.format.svg")],
                      ["html", "HTML", t("header.format.html")],
                      ["jsx", "JSX", t("header.format.jsx")],
                    ] as const
                  ).map(([format, label, desc]) => (
                    <button
                      key={format}
                      type="button"
                      className="export-format-card"
                      disabled={!!busy}
                      onClick={() =>
                        exportScreen(format, exportVersion, exportIsApproved)
                      }
                    >
                      <b>{label}</b>
                      <span>{desc}</span>
                    </button>
                  ))}
                </div>
                <label
                  className="export-width"
                  title={t("header.adaptiveTitle")}
                >
                  <input
                    type="checkbox"
                    checked={adaptive}
                    onChange={(e) => setAdaptive(e.target.checked)}
                  />
                  <span>{t("header.adaptiveLabel")}</span>
                </label>
              </section>
            )}
          </div>
        )}

        <button
          type="button"
          className={`header-status-pill${
            systemStatus && !systemStatus.allCoreReady
              ? " is-warn"
              : hasConnectedProvider
                ? " is-ok"
                : ""
          }`}
          title={t("header.statusTitle")}
          onClick={() =>
            openSettings(
              systemStatus && !systemStatus.allCoreReady ? "system" : "providers",
            )
          }
        >
          {systemStatus && !systemStatus.allCoreReady ? (
            <>
              <AlertTriangle />
              <span>{t("header.setupOpen")}</span>
            </>
          ) : hasConnectedProvider ? (
            <>
              <span className="status-pill-icons">
                {connectedProviders.slice(0, 3).map((p) => (
                  <ModelIcon key={p} provider={p} />
                ))}
              </span>
              <span>
                {t("header.activeCount", { count: connectedProviders.length })}
              </span>
            </>
          ) : (
            <>
              <span className="status-dot-idle" aria-hidden="true" />
              <span>{t("header.setupProviders")}</span>
            </>
          )}
        </button>

        {project && (
          <button
            type="button"
            className={`header-pill header-add-browser-btn${
              browserScreens.some((b) => b.agentControlled) ? " is-agent-active" : ""
            }`}
            title={t("browser.addScreen")}
            onClick={() => addBrowserScreen()}
          >
            <Globe className="header-pill-icon" />
            <Plus className="header-add-plus" />
            <span>{t("browser.title")}</span>
          </button>
        )}

        <button
          type="button"
          className="header-icon-btn"
          title={t("header.settingsTitle")}
          aria-label={t("header.settingsAria")}
          onClick={() => openSettings("providers")}
        >
          <Settings />
        </button>
      </header>
      )}
      {isWizardPage ? (
        <SetupWizard
          open={wizardOpen}
          mode="page"
          systemStatus={systemStatus}
          systemLoading={systemLoading}
          installingSystem={installingSystem}
          systemError={systemError}
          providerStates={providerStates}
          activeProvider={provider}
          activeModel={model}
          busy={!!busy}
          isDesktop={isTauri()}
          onRefreshSystem={refreshSystemStatus}
          onInstallSystem={installSystemComponents}
          onToggleProvider={toggleProvider}
          onLoginProvider={openLoginDialog}
          onRefreshProvider={(p) => void refreshSingleProvider(p)}
          onComplete={completeWizard}
          onDismiss={dismissWizard}
        />
      ) : !project ? (
        <div className="welcome">
          <div className="welcome-hero">
            <img src={mark} width="48" height="48" alt="" />
            <h1>{t("welcome.title")}</h1>
            <p className="welcome-subtitle">{t("welcome.subtitle")}</p>
          </div>

          <div className="welcome-actions-grid">
            <button
              type="button"
              className="welcome-action-card is-primary"
              disabled={!!busy}
              onClick={() => load("create")}
            >
              <span className="welcome-action-icon">
                <Plus />
              </span>
              <span className="welcome-action-text">
                <b>{t("welcome.newProject")}</b>
                <small>{t("welcome.newProjectDesc")}</small>
              </span>
            </button>
            <button
              type="button"
              className="welcome-action-card"
              disabled={!!busy}
              onClick={() => load("open")}
            >
              <span className="welcome-action-icon">
                <FolderOpen />
              </span>
              <span className="welcome-action-text">
                <b>{t("welcome.openProject")}</b>
                <small>{t("welcome.openProjectDesc")}</small>
              </span>
            </button>
          </div>

          <div className="welcome-status-strip">
            <button
              type="button"
              className="welcome-strip-btn"
              disabled={!!busy}
              onClick={() => openSettings("system")}
            >
              {systemStatus?.allCoreReady ? (
                <CheckCircle2 className="strip-icon is-ok" />
              ) : (
                <AlertTriangle className="strip-icon is-warn" />
              )}
              <span>
                {systemStatus?.allCoreReady
                  ? t("welcome.engineReady")
                  : isTauri()
                    ? t("welcome.systemCheckOpen")
                    : t("welcome.browserPreview")}
              </span>
            </button>
            <span className="strip-divider" aria-hidden="true" />
            <button
              type="button"
              className="welcome-strip-btn"
              disabled={!!busy}
              onClick={() => openSettings("providers")}
            >
              {hasConnectedProvider ? (
                <>
                  <span className="welcome-provider-icons">
                    {connectedProviders.map((p) => (
                      <ModelIcon key={p} provider={p} />
                    ))}
                  </span>
                  <span>
                    {t("welcome.activeProviders", {
                      count: connectedProviders.length,
                    })}
                  </span>
                </>
              ) : (
                <>
                  <Settings className="strip-icon" />
                  <span>{t("header.setupProviders")}</span>
                </>
              )}
            </button>
            <span className="strip-divider" aria-hidden="true" />
            <button
              type="button"
              className="welcome-strip-btn"
              disabled={!!busy}
              onClick={launchWizard}
            >
              <Wand2 className="strip-icon" />
              <span>{t("welcome.setupAssistant")}</span>
            </button>
          </div>

          {recentList(6)}

          <button
            type="button"
            className="welcome-rescue-link"
            disabled={!!busy}
            onClick={() => {
              setBackup(undefined);
              setRescueError("");
              clearToast();
              rescueDialog.current?.showModal();
            }}
          >
            <ArchiveRestore />
            <span>{t("welcome.rescueLink")}</span>
          </button>
        </div>
      ) : (
        <div className="workspace">
          {!sidebarCollapsed && (
          <ChatPanel
            activeTab={panelTab}
            onTabChange={setPanelTab}
            history={project.history || []}
            historyError={project.historyError}
            screens={project.screens}
            screenPreviews={screenPreviews}
            currentScreenId={project.id}
            selectedBoxId={selection?.id}
            contextBoxIds={
              new Set(
                contextItems
                  .filter(
                    (i): i is Extract<CanvasContextItem, { kind: "element" }> =>
                      i.kind === "element",
                  )
                  .map((i) => i.boxId),
              )
            }
            liveTurn={liveTurn}
            failedTurn={failedTurn}
            turnDetails={turnDetails}
            pendingVariants={variantSession}
            applyingVariantId={applyingVariantId}
            onFocusVariants={focusVariantsSlot}
            onSetVariantCompareMode={setVariantCompareMode}
            onAdoptVariant={(vid) => void adoptVariant(vid)}
            onDiscardVariants={discardVariants}
            busy={!!busy}
            onClearHistory={() => clearDialog.current?.showModal()}
            onSelectScreen={(screenId) => {
              focusScreen(screenId, true);
              void load("refresh", screenId);
            }}
            onFocusScreen={(screenId) => {
              focusScreen(screenId, true);
              if (screenId !== project.id) void load("refresh", screenId);
            }}
            onSelectLayer={(screenId, box) => {
              focusScreen(screenId, true);
              if (screenId !== project.id) {
                void load("refresh", screenId);
              } else {
                select(box);
              }
            }}
            onOpenVersions={(screenId) => {
              focusScreen(screenId, true);
              setVersionPopoverScreenId(screenId);
            }}
            onRetry={() => {
              if (failedTurn)
                submit("auto", {
                  prompt: failedTurn.prompt,
                  images: failedTurn.images,
                });
            }}
            onDismissError={() => setFailedTurn(null)}
            onCollapse={toggleSidebarCollapsed}
            onUseStarterPrompt={(prompt) => {
              const el = editor.current;
              if (!el) return;
              el.textContent = prompt;
              el.focus();
              const sel = window.getSelection();
              const range = document.createRange();
              range.selectNodeContents(el);
              range.collapse(false);
              sel?.removeAllRanges();
              sel?.addRange(range);
            }}
          >
            {composerElement}
          </ChatPanel>
          )}
          <div className="canvas-area" ref={canvasAreaRef}>
            {sidebarCollapsed && (
              <button
                type="button"
                className="sidebar-restore-btn"
                title={t("panel.restoreTitle")}
                aria-label={t("panel.restoreAria")}
                onClick={toggleSidebarCollapsed}
              >
                <PanelLeftOpen />
                <span>{t("panel.restoreBtn")}</span>
              </button>
            )}
            <div
              className="stage"
              onPointerDown={(e) => {
                if (pan || spacePan || e.button === 1) {
                  setIsPanning(true);
                  dragging.current = {
                    startX: e.clientX,
                    startY: e.clientY,
                    origCamX: camera.x,
                    origCamY: camera.y,
                    scale: Math.max(viewScale, 0.05),
                  };
                  e.currentTarget.setPointerCapture(e.pointerId);
                }
              }}
              onPointerMove={(e) => {
                const d = dragging.current;
                if (d) {
                  setCamera({
                    x: d.origCamX - (e.clientX - d.startX) / d.scale,
                    y: d.origCamY - (e.clientY - d.startY) / d.scale,
                  });
                }
              }}
              onPointerUp={() => {
                dragging.current = null;
                setIsPanning(false);
              }}
              onPointerCancel={() => {
                dragging.current = null;
                setIsPanning(false);
              }}
              onWheel={(e) => {
                if ((e.target as Element).closest(".popup,.canvas-browser-chrome")) return;
                setZoom((z) =>
                  Math.max(0.05, Math.min(12, z * Math.exp(-e.deltaY * 0.001))),
                );
              }}
              style={{ cursor: pan || spacePan ? "grab" : "default" }}
            >
              {canvasLayout.slots.length === 0 ? (
                <div className="blank">
                  <h2>{t("canvas.emptyTitle")}</h2>
                  <p>{t("canvas.emptyDesc")}</p>
                  <button
                    type="button"
                    className="btn-secondary btn-sm blank-browser-btn"
                    onClick={() => addBrowserScreen()}
                  >
                    <Globe />
                    <span>{t("browser.addScreen")}</span>
                  </button>
                </div>
              ) : (
                <div
                  className={
                    "canvas-world" +
                    (isLayoutAnimating ? " is-layout-animating" : "") +
                    (isCameraGliding ? " is-camera-gliding" : "")
                  }
                >
                  {canvasLayout.slots.map((slot) => {
                    const tx = Math.round((slot.x - camera.x) * viewScale);
                    const ty = Math.round((slot.y - camera.y) * viewScale);
                    const slotStyle = {
                      transform: `translate3d(${tx}px, ${ty}px, 0)`,
                    };

                    if (slot.isBrowserScreen) {
                      const bs = browserScreens.find((b) => b.id === slot.id);
                      if (!bs) return null;
                      return (
                        <div
                          key={slot.id}
                          className="screen-slot is-browser-screen"
                          style={slotStyle}
                        >
                          <CanvasBrowserCard
                            screen={bs}
                            viewScale={viewScale}
                            isLive={liveBrowserIds.has(bs.id)}
                            assetsPopoverOpen={browserAssetsPopoverId === bs.id}
                            onToggleAssetsPopover={() =>
                              setBrowserAssetsPopoverId((prev) =>
                                prev === bs.id ? null : bs.id,
                              )
                            }
                            onRegisterViewportEl={(id, el) => {
                              if (el) browserViewportRefs.current.set(id, el);
                              else browserViewportRefs.current.delete(id);
                            }}
                            onNavigate={(url) => {
                              if (isTauri()) {
                                void invoke("canvas_browser_navigate", {
                                  id: bs.id,
                                  url,
                                }).catch((err) => setError(String(err)));
                              }
                            }}
                            onBack={() => {
                              if (isTauri()) {
                                void invoke("canvas_browser_nav_action", {
                                  id: bs.id,
                                  action: "back",
                                }).catch(() => {});
                              }
                            }}
                            onForward={() => {
                              if (isTauri()) {
                                void invoke("canvas_browser_nav_action", {
                                  id: bs.id,
                                  action: "forward",
                                }).catch(() => {});
                              }
                            }}
                            onReload={() => {
                              if (isTauri()) {
                                void invoke("canvas_browser_nav_action", {
                                  id: bs.id,
                                  action: "reload",
                                }).catch(() => {});
                              }
                            }}
                            onSetPreset={(preset) => {
                              const dims = BROWSER_PRESET_SIZES[preset];
                              triggerLayoutAnimation();
                              setBrowserScreens((prev) =>
                                prev.map((item) =>
                                  item.id === bs.id
                                    ? {
                                        ...item,
                                        width: dims.width,
                                        height: dims.height,
                                        preset,
                                      }
                                    : item,
                                ),
                              );
                            }}
                            onResize={(width, height) => {
                              setBrowserScreens((prev) =>
                                prev.map((item) =>
                                  item.id === bs.id
                                    ? { ...item, width, height, preset: "custom" }
                                    : item,
                                ),
                              );
                            }}
                            onResizeStateChange={(resizing) =>
                              setIsResizingBrowser(resizing)
                            }
                            onFocus100={() => focusBrowser100(bs.id)}
                            onActivate={() => activateBrowserScreen(bs.id)}
                            onInsertScreenRef={() => {
                              const el = editor.current;
                              const label = bs.title || bs.url;
                              const token = ` [Browser: ${label} (${bs.url})] `;
                              if (el) {
                                el.focus();
                                document.execCommand("insertText", false, token);
                              }
                            }}
                            onInsertAssetRef={(asset) => {
                              const el = editor.current;
                              const kindLabel =
                                asset.kind === "logo"
                                  ? "Logo"
                                  : asset.kind === "icon"
                                    ? "Icon"
                                    : "Bild";
                              const token = ` [${kindLabel}: ${asset.label} -> $asset:${asset.id}] `;
                              if (el) {
                                el.focus();
                                document.execCommand("insertText", false, token);
                              }
                            }}
                            onRefreshAssets={() => {
                              if (!isTauri()) return;
                              void invoke<{
                                screenshotBase64?: string;
                                rawAssets?: Array<{
                                  kind?: "logo" | "icon" | "image";
                                  label?: string;
                                  width?: number;
                                  height?: number;
                                  sourceUrl?: string;
                                  dataUrl?: string;
                                }>;
                              }>("canvas_browser_capture", { id: bs.id })
                                .then((res) => {
                                  if (!res) return;
                                  const extracted: BrowserAsset[] = (
                                    res.rawAssets ?? []
                                  )
                                    .filter(
                                      (a) =>
                                        typeof a.dataUrl === "string" &&
                                        a.dataUrl.startsWith("data:image/"),
                                    )
                                    .map((a, idx) => {
                                      const w = Math.max(1, Math.round(a.width || 64));
                                      const h = Math.max(1, Math.round(a.height || 64));
                                      const kind =
                                        a.kind === "logo" || a.kind === "icon"
                                          ? a.kind
                                          : "image";
                                      return {
                                        id: `asset_${kind}_${idx + 1}`,
                                        kind,
                                        label: (a.label || "Asset").slice(0, 60),
                                        width: w,
                                        height: h,
                                        aspectRatio: Number((w / h).toFixed(3)),
                                        sourceUrl: a.sourceUrl || bs.url,
                                        mimeType: "image/png",
                                        dataUrl: a.dataUrl!,
                                      };
                                    });
                                  setBrowserScreens((prev) =>
                                    prev.map((item) =>
                                      item.id === bs.id
                                        ? {
                                            ...item,
                                            snapshot:
                                              res.screenshotBase64 ?? item.snapshot,
                                            assets:
                                              extracted.length > 0
                                                ? extracted
                                                : item.assets,
                                          }
                                        : item,
                                    ),
                                  );
                                })
                                .catch(() => {});
                            }}
                            onClose={() => closeBrowserScreen(bs.id)}
                          />
                        </div>
                      );
                    }

                    if (slot.isVirtualLive && liveStream) {
                      return (
                        <div
                          key={slot.id}
                          className="screen-slot is-virtual-live"
                          style={slotStyle}
                        >
                          {liveStream.frameId || liveStream.committedFallback ? (
                            <LiveCanvas
                              state={liveStream}
                              scale={viewScale}
                              embedded
                              provider={provider}
                              modelName={model?.name}
                              phase={liveTurn?.phase ?? "generating"}
                              statusLabel={liveTurn?.statusLabel ?? ""}
                            />
                          ) : (
                            <StreamDraftPlaceholder
                              statusLabel={liveTurn?.statusLabel ?? busy}
                            />
                          )}
                        </div>
                      );
                    }

                    if (slot.isVirtualVariants && variantSession) {
                      const gapPx = Math.max(
                        8,
                        Math.round(COMPARE_CARD_GAP * viewScale),
                      );
                      return (
                        <div
                          key={slot.id}
                          className="screen-slot is-comparing is-variants"
                          style={slotStyle}
                        >
                          {variantSession.status === "generating" ? (
                            <VariantGeneratingStage
                              session={variantSession}
                              viewScale={viewScale}
                              gapPx={gapPx}
                            />
                          ) : variantSession.compareMode === "slider" &&
                            (variantSession.originalPreview ? 1 : 0) +
                              variantSession.variants.length >=
                              2 ? (
                            <VariantSliderArt
                              session={variantSession}
                              viewScale={viewScale}
                              applyingVariantId={applyingVariantId}
                              onChangeSliderPos={(pos) =>
                                setVariantSession((prev) =>
                                  prev ? { ...prev, sliderPos: pos } : prev,
                                )
                              }
                              onChangePair={(leftId, rightId) =>
                                setVariantSession((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        sliderLeftId: leftId,
                                        sliderRightId: rightId,
                                      }
                                    : prev,
                                )
                              }
                              onSwitchToSideBySide={() =>
                                setVariantCompareMode("side-by-side")
                              }
                              onAdopt={(vid) => void adoptVariant(vid)}
                              onDiscard={discardVariants}
                            />
                          ) : (
                            <VariantSideBySideArt
                              session={variantSession}
                              viewScale={viewScale}
                              gapPx={gapPx}
                              applyingVariantId={applyingVariantId}
                              onToggleVariant={(vid) => {
                                setVariantSession((prev) => {
                                  if (!prev) return prev;
                                  const cur = prev.visibleVariantIds;
                                  const nextIds = cur.includes(vid)
                                    ? cur.length > 2
                                      ? cur.filter((x) => x !== vid)
                                      : cur
                                    : [...cur, vid];
                                  if (nextIds.length === cur.length) return prev;
                                  triggerLayoutAnimation();
                                  return {
                                    ...prev,
                                    visibleVariantIds: nextIds,
                                  };
                                });
                              }}
                              onSwitchToSlider={() =>
                                setVariantCompareMode("slider")
                              }
                              onAdopt={(vid) => void adoptVariant(vid)}
                              onDiscard={discardVariants}
                            />
                          )}
                        </div>
                      );
                    }

                    const screen = project.screens.find(
                      (s) => s.id === slot.id,
                    );
                    if (!screen) return null;

                    if (
                      variantSession &&
                      !variantSession.isNewScreen &&
                      variantSession.targetScreenId === screen.id
                    ) {
                      const gapPx = Math.max(
                        8,
                        Math.round(COMPARE_CARD_GAP * viewScale),
                      );
                      return (
                        <div
                          key={slot.id}
                          className="screen-slot is-comparing is-variants"
                          style={slotStyle}
                        >
                          {variantSession.status === "generating" ? (
                            <VariantGeneratingStage
                              session={variantSession}
                              viewScale={viewScale}
                              gapPx={gapPx}
                            />
                          ) : variantSession.compareMode === "slider" &&
                            (variantSession.originalPreview ? 1 : 0) +
                              variantSession.variants.length >=
                              2 ? (
                            <VariantSliderArt
                              session={variantSession}
                              viewScale={viewScale}
                              applyingVariantId={applyingVariantId}
                              onChangeSliderPos={(pos) =>
                                setVariantSession((prev) =>
                                  prev ? { ...prev, sliderPos: pos } : prev,
                                )
                              }
                              onChangePair={(leftId, rightId) =>
                                setVariantSession((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        sliderLeftId: leftId,
                                        sliderRightId: rightId,
                                      }
                                    : prev,
                                )
                              }
                              onSwitchToSideBySide={() =>
                                setVariantCompareMode("side-by-side")
                              }
                              onAdopt={(vid) => void adoptVariant(vid)}
                              onDiscard={discardVariants}
                            />
                          ) : (
                            <VariantSideBySideArt
                              session={variantSession}
                              viewScale={viewScale}
                              gapPx={gapPx}
                              applyingVariantId={applyingVariantId}
                              onToggleVariant={(vid) => {
                                setVariantSession((prev) => {
                                  if (!prev) return prev;
                                  const cur = prev.visibleVariantIds;
                                  const nextIds = cur.includes(vid)
                                    ? cur.length > 2
                                      ? cur.filter((x) => x !== vid)
                                      : cur
                                    : [...cur, vid];
                                  if (nextIds.length === cur.length) return prev;
                                  triggerLayoutAnimation();
                                  return {
                                    ...prev,
                                    visibleVariantIds: nextIds,
                                  };
                                });
                              }}
                              onSwitchToSlider={() =>
                                setVariantCompareMode("slider")
                              }
                              onAdopt={(vid) => void adoptVariant(vid)}
                              onDiscard={discardVariants}
                            />
                          )}
                        </div>
                      );
                    }

                    const isEditingThisLive = Boolean(
                      liveStream?.active &&
                        liveStream.screenId === screen.id &&
                        liveStream.intent !== "new" &&
                        liveStream.intent !== "variant",
                    );
                    if (isEditingThisLive && liveStream) {
                      return (
                        <div
                          key={slot.id}
                          className="screen-slot is-live"
                          style={slotStyle}
                        >
                          {liveStream.frameId || liveStream.committedFallback ? (
                            <LiveCanvas
                              state={liveStream}
                              scale={viewScale}
                              embedded
                              provider={provider}
                              modelName={model?.name}
                              phase={liveTurn?.phase ?? "generating"}
                              statusLabel={liveTurn?.statusLabel ?? ""}
                            />
                          ) : (
                            <StreamDraftPlaceholder
                              statusLabel={liveTurn?.statusLabel ?? busy}
                            />
                          )}
                        </div>
                      );
                    }

                    const cmp = compareByScreen[screen.id];
                    const MAX_RASTER_DIM = 12000;
                    const rawW = slot.baseWidth * viewScale;
                    const rawH = slot.baseHeight * viewScale;
                    const overflowScale = Math.max(
                      1,
                      rawW / MAX_RASTER_DIM,
                      rawH / MAX_RASTER_DIM,
                    );
                    const layoutW = Math.max(
                      1,
                      Math.round(rawW / overflowScale),
                    );
                    const layoutH = Math.max(
                      1,
                      Math.round(rawH / overflowScale),
                    );

                    if (cmp?.mode === "slider") {
                      const leftMedia = getVersionMedia(
                        screen.id,
                        cmp.leftVersion,
                      );
                      const rightMedia = getVersionMedia(
                        screen.id,
                        cmp.rightVersion,
                      );
                      const isCmpLoading =
                        loadingVersions.has(
                          `${screen.id}:${cmp.leftVersion}`,
                        ) ||
                        loadingVersions.has(
                          `${screen.id}:${cmp.rightVersion}`,
                        );
                      return (
                        <div
                          key={slot.id}
                          className="screen-slot is-comparing"
                          style={slotStyle}
                        >
                          <SliderCompareArt
                            screen={screen}
                            compare={cmp}
                            layoutW={layoutW}
                            layoutH={layoutH}
                            leftMedia={leftMedia}
                            rightMedia={rightMedia}
                            loading={isCmpLoading}
                            onChangeSliderPos={(pos) =>
                              setCompareByScreen((prev) => ({
                                ...prev,
                                [screen.id]: {
                                  mode: "slider",
                                  leftVersion: cmp.leftVersion,
                                  rightVersion: cmp.rightVersion,
                                  sliderPos: pos,
                                },
                              }))
                            }
                            onChangeVersions={(left, right) => {
                              setCompareByScreen((prev) => ({
                                ...prev,
                                [screen.id]: {
                                  mode: "slider",
                                  leftVersion: left,
                                  rightVersion: right,
                                  sliderPos: cmp.sliderPos,
                                },
                              }));
                              ensureVersionsLoaded(screen.id, [left, right]);
                            }}
                            onSwitchToSideBySide={() =>
                              startSideBySideCompare(screen.id)
                            }
                            onClose={() => closeCompare(screen.id)}
                          />
                        </div>
                      );
                    }

                    if (cmp?.mode === "side-by-side") {
                      const gapPx = Math.max(
                        8,
                        Math.round(COMPARE_CARD_GAP * viewScale),
                      );
                      return (
                        <div
                          key={slot.id}
                          className="screen-slot is-comparing is-sbs"
                          style={slotStyle}
                        >
                          <SideBySideCompareArt
                            screen={screen}
                            compare={cmp}
                            cardW={layoutW}
                            cardH={layoutH}
                            gapPx={gapPx}
                            getMedia={(v) => getVersionMedia(screen.id, v)}
                            loadingVersions={loadingVersions}
                            onToggleVersion={(v) => {
                              const currentList = cmp.versions;
                              const nextList = currentList.includes(v)
                                ? currentList.length > 2
                                  ? currentList.filter((item) => item !== v)
                                  : currentList
                                : [...currentList, v].sort((a, b) => a - b);
                              if (nextList.length === currentList.length)
                                return;
                              triggerLayoutAnimation();
                              setCompareByScreen((prev) => ({
                                ...prev,
                                [screen.id]: {
                                  mode: "side-by-side",
                                  versions: nextList,
                                },
                              }));
                              ensureVersionsLoaded(screen.id, nextList);
                            }}
                            onSwitchToSlider={() => {
                              const sorted = [...cmp.versions].sort(
                                (a, b) => a - b,
                              );
                              const left = sorted[0] ?? screen.version - 1;
                              const right =
                                sorted[sorted.length - 1] ?? screen.version;
                              triggerLayoutAnimation();
                              setCompareByScreen((prev) => ({
                                ...prev,
                                [screen.id]: {
                                  mode: "slider",
                                  leftVersion: left,
                                  rightVersion: right,
                                  sliderPos: 50,
                                },
                              }));
                              ensureVersionsLoaded(screen.id, [left, right]);
                            }}
                            onClose={() => closeCompare(screen.id)}
                            onRequestApprove={(v) =>
                              openVersionAction("approve", screen.id, v)
                            }
                            onRequestRestore={(v) =>
                              openVersionAction("restore", screen.id, v)
                            }
                          />
                        </div>
                      );
                    }

                    const screenPreview = screenPreviews[screen.id];
                    if (!screenPreview) return null;

                    const isActive = screen.id === project.id;
                    const inspectedVer = inspectedVersionByScreen[screen.id];
                    const isViewingOld =
                      inspectedVer !== undefined &&
                      inspectedVer !== screen.version;
                    const displayedVersion = isViewingOld
                      ? inspectedVer
                      : screen.version;
                    const oldMedia = isViewingOld
                      ? getVersionMedia(screen.id, inspectedVer)
                      : null;
                    const isOldLoading =
                      isViewingOld &&
                      loadingVersions.has(`${screen.id}:${inspectedVer}`);
                    const imgSrc = isViewingOld
                      ? oldMedia
                        ? oldMedia.svg
                          ? "data:image/svg+xml;base64," + oldMedia.svg
                          : "data:image/png;base64," + oldMedia.png
                        : ""
                      : screenPreview.svg
                        ? "data:image/svg+xml;base64," + screenPreview.svg
                        : "data:image/png;base64," + screenPreview.png;

                    const captionBar = (
                      <div
                        className="caption"
                        onPointerDown={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="caption-screen-btn"
                          onClick={() => {
                            if (!isActive) void load("refresh", screen.id);
                            else focusScreen(screen.id, true);
                          }}
                          title={
                            isActive
                              ? t("canvas.centerScreen", { name: screen.name })
                              : t("canvas.selectScreen", { name: screen.name })
                          }
                        >
                          <Monitor />
                          {screen.name}
                        </button>
                        <button
                          type="button"
                          className="version-trigger trigger"
                          disabled={!!busy}
                          onClick={() =>
                            setVersionPopoverScreenId((prev) =>
                              prev === screen.id ? null : screen.id,
                            )
                          }
                        >
                          <span>
                            {t("common.version", { version: displayedVersion })}
                          </span>
                          {displayedVersion === screen.approved && (
                            <Check className="caption-approved-icon" />
                          )}
                          <ChevronDown />
                        </button>
                        {isViewingOld && (
                          <div className="caption-old-actions">
                            <button
                              type="button"
                              className="caption-pill-btn"
                              onClick={() =>
                                setInspectedVersionByScreen((prev) => {
                                  const next = { ...prev };
                                  delete next[screen.id];
                                  return next;
                                })
                              }
                            >
                              {t("canvas.backToVersion", {
                                version: screen.version,
                              })}
                            </button>
                            <button
                              type="button"
                              className="caption-icon-btn"
                              title={t("compare.restoreVersionAria", {
                                version: inspectedVer,
                              })}
                              aria-label={t("compare.restoreVersionAria", {
                                version: inspectedVer,
                              })}
                              onClick={() =>
                                openVersionAction(
                                  "restore",
                                  screen.id,
                                  inspectedVer,
                                )
                              }
                            >
                              <RotateCcw />
                            </button>
                          </div>
                        )}
                        {screen.version >= 2 && (
                          <div className="caption-compare-actions">
                            <button
                              type="button"
                              className="caption-icon-btn"
                              title={t("canvas.openSlider")}
                              aria-label={t("canvas.sliderAria", {
                                name: screen.name,
                              })}
                              onClick={() => startSliderCompare(screen.id)}
                            >
                              <SlidersHorizontal />
                            </button>
                            <button
                              type="button"
                              className="caption-icon-btn"
                              title={t("canvas.openSideBySide")}
                              aria-label={t("canvas.sideBySideAria", {
                                name: screen.name,
                              })}
                              onClick={() => startSideBySideCompare(screen.id)}
                            >
                              <Columns2 />
                            </button>
                          </div>
                        )}
                        <span className="caption-dims">
                          {screenPreview.width} × {screenPreview.height}
                        </span>
                        {versionPopoverScreenId === screen.id && (
                          <VersionPopover
                            screen={screen}
                            displayedVersion={displayedVersion}
                            onStartSlider={startSliderCompare}
                            onStartSideBySide={startSideBySideCompare}
                            onInspectVersion={(sid, ver) => {
                              setVersionPopoverScreenId(null);
                              if (ver === null) {
                                setInspectedVersionByScreen((prev) => {
                                  if (!(sid in prev)) return prev;
                                  const next = { ...prev };
                                  delete next[sid];
                                  return next;
                                });
                              } else {
                                setInspectedVersionByScreen((prev) => ({
                                  ...prev,
                                  [sid]: ver,
                                }));
                                ensureVersionsLoaded(sid, [ver]);
                              }
                            }}
                            onRequestApprove={(sid, ver) =>
                              openVersionAction("approve", sid, ver)
                            }
                            onRequestRestore={(sid, ver) =>
                              openVersionAction("restore", sid, ver)
                            }
                          />
                        )}
                      </div>
                    );

                    const artTransform =
                      overflowScale > 1
                        ? `scale(${overflowScale})`
                        : undefined;

                    if (!isActive || isViewingOld) {
                      return (
                        <div
                          key={slot.id}
                          className="screen-slot"
                          style={slotStyle}
                        >
                          <div
                            className={
                              "art vector-art" +
                              (isActive
                                ? " is-active-screen"
                                : " is-inactive-screen")
                            }
                            style={{
                              width: layoutW,
                              height: layoutH,
                              transform: artTransform,
                              transformOrigin: "0 0",
                            }}
                            onClick={() => {
                              if (!isActive && !pan && !spacePan && !busy) {
                                void load("refresh", screen.id);
                              }
                            }}
                          >
                            {captionBar}
                            {imgSrc ? (
                              <img
                                className="art-surface"
                                draggable={false}
                                width={layoutW}
                                height={layoutH}
                                src={imgSrc}
                                alt={`${screen.name} · Version ${displayedVersion}`}
                              />
                            ) : isOldLoading ? (
                              <div className="compare-loading-overlay">
                                <Loader2 className="spin" />
                                <span>{t("compare.loadingVersion")}</span>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      );
                    }

                    // Active screen with full interactive element hover, select & region drag
                    const coordScale = layoutW / screenPreview.width;
                    const boxById = new Map(
                      screenPreview.boxes.map((b) => [b.id, b]),
                    );
                    const elementContexts = contextItems
                      .filter(
                        (
                          item,
                        ): item is Extract<
                          CanvasContextItem,
                          { kind: "element" }
                        > => item.kind === "element" && boxById.has(item.boxId),
                      )
                      .map((item) => ({
                        item,
                        box: boxById.get(item.boxId)!,
                      }));
                    const regionContexts = contextItems.filter(
                      (item): item is RegionContextItem =>
                        item.kind === "region",
                    );
                    const contextBoxIds = new Set(
                      elementContexts.map((entry) => entry.box.id),
                    );
                    const badgePositions = layoutBadgePositions(
                      [
                        ...elementContexts.map(({ item, box }) => ({
                          key: item.tokenId,
                          x: box.x,
                          y: box.y,
                          width: box.width,
                          height: box.height,
                        })),
                        ...regionContexts.map((r) => ({
                          key: r.tokenId,
                          x: r.x,
                          y: r.y,
                          width: r.width,
                          height: r.height,
                        })),
                      ],
                      coordScale,
                    );

                    const toArtPoint = (clientX: number, clientY: number) => {
                      const el = artRef.current;
                      if (!el) return null;
                      const rect = el.getBoundingClientRect();
                      if (rect.width <= 0 || rect.height <= 0) return null;
                      return {
                        x:
                          ((clientX - rect.left) * screenPreview.width) /
                          rect.width,
                        y:
                          ((clientY - rect.top) * screenPreview.height) /
                          rect.height,
                      };
                    };
                    const clampArtPoint = (pt: { x: number; y: number }) => ({
                      x: Math.max(0, Math.min(screenPreview.width, pt.x)),
                      y: Math.max(0, Math.min(screenPreview.height, pt.y)),
                    });

                    const renderBoxShape = (
                      box: Box,
                      className: string,
                      key: string,
                    ) => {
                      if (box.hit) {
                        return (
                          <path
                            key={key}
                            className={className}
                            d={box.hit.d}
                            fillRule={box.hit.rule}
                            vectorEffect="non-scaling-stroke"
                          />
                        );
                      }
                      if (box.polygon) {
                        return (
                          <polygon
                            key={key}
                            className={className}
                            points={box.polygon
                              .map((p) => p.join(","))
                              .join(" ")}
                            vectorEffect="non-scaling-stroke"
                          />
                        );
                      }
                      return (
                        <rect
                          key={key}
                          className={className}
                          x={box.x}
                          y={box.y}
                          width={box.width}
                          height={box.height}
                          vectorEffect="non-scaling-stroke"
                        />
                      );
                    };

                    const showHover =
                      !pan &&
                      !spacePan &&
                      !draftRegion &&
                      !busy &&
                      hoveredBox !== null;
                    const hoverInContext =
                      showHover &&
                      hoveredBox !== null &&
                      contextBoxIds.has(hoveredBox.id);
                    const hoverTopRaw = hoveredBox
                      ? hoveredBox.y * coordScale - 24
                      : 0;
                    const hoverBadgeStyle = hoveredBox
                      ? {
                          left: Math.max(
                            0,
                            hoverTopRaw < 4
                              ? hoveredBox.x * coordScale + 6
                              : hoveredBox.x * coordScale,
                          ),
                          top:
                            hoverTopRaw < 4
                              ? hoveredBox.y * coordScale + 6
                              : hoverTopRaw,
                        }
                      : undefined;

                    return (
                      <div
                        key={slot.id}
                        className="screen-slot is-active"
                        style={slotStyle}
                      >
                        <div
                          ref={artRef}
                          className={
                            "art vector-art is-active-screen" +
                            (draftRegion ? " is-dragging-region" : "")
                          }
                          style={{
                            width: layoutW,
                            height: layoutH,
                            transform: artTransform,
                            transformOrigin: "0 0",
                          }}
                          onPointerDown={(e) => {
                            if (pan || spacePan || busy || e.button !== 0)
                              return;
                            if (
                              (e.target as Element).closest(
                                ".caption,.popup,.context-badge",
                              )
                            ) {
                              return;
                            }
                            const pt = toArtPoint(e.clientX, e.clientY);
                            if (!pt) return;
                            e.stopPropagation();
                            const clamped = clampArtPoint(pt);
                            regionDragRef.current = {
                              pointerId: e.pointerId,
                              startClientX: e.clientX,
                              startClientY: e.clientY,
                              startX: clamped.x,
                              startY: clamped.y,
                              active: false,
                            };
                            e.currentTarget.setPointerCapture(e.pointerId);
                          }}
                          onPointerMove={(e) => {
                            const drag = regionDragRef.current;
                            if (drag && drag.pointerId === e.pointerId) {
                              const dist = Math.hypot(
                                e.clientX - drag.startClientX,
                                e.clientY - drag.startClientY,
                              );
                              if (!drag.active && dist >= 5) {
                                drag.active = true;
                                setHoveredBox(null);
                              }
                              if (drag.active) {
                                const pt = toArtPoint(e.clientX, e.clientY);
                                if (pt) {
                                  const cur = clampArtPoint(pt);
                                  setDraftRegion({
                                    x: Math.min(drag.startX, cur.x),
                                    y: Math.min(drag.startY, cur.y),
                                    width: Math.abs(cur.x - drag.startX),
                                    height: Math.abs(cur.y - drag.startY),
                                  });
                                }
                              }
                              return;
                            }
                            if (pan || spacePan || busy) return;
                            if (
                              (e.target as Element).closest(
                                ".caption,.popup,.context-badge",
                              )
                            ) {
                              if (hoveredBox) setHoveredBox(null);
                              return;
                            }
                            const pt = toArtPoint(e.clientX, e.clientY);
                            if (
                              !pt ||
                              pt.x < 0 ||
                              pt.y < 0 ||
                              pt.x > screenPreview.width ||
                              pt.y > screenPreview.height
                            ) {
                              if (hoveredBox) setHoveredBox(null);
                              return;
                            }
                            const hit =
                              screenPreview.boxes.findLast((box) =>
                                containsPoint(box, pt.x, pt.y),
                              ) ?? null;
                            if (hit?.id !== hoveredBox?.id) {
                              setHoveredBox(hit);
                            }
                          }}
                          onPointerUp={(e) => {
                            const drag = regionDragRef.current;
                            if (!drag || drag.pointerId !== e.pointerId) return;
                            regionDragRef.current = null;
                            setDraftRegion(null);
                            const pt = toArtPoint(e.clientX, e.clientY);
                            if (!pt) return;
                            if (drag.active) {
                              const cur = clampArtPoint(pt);
                              const region: ArtRegion = {
                                x: Math.min(drag.startX, cur.x),
                                y: Math.min(drag.startY, cur.y),
                                width: Math.abs(cur.x - drag.startX),
                                height: Math.abs(cur.y - drag.startY),
                              };
                              if (region.width >= 8 && region.height >= 8) {
                                void addRegionToContext(region);
                              }
                            } else {
                              const hit = screenPreview.boxes.findLast((box) =>
                                containsPoint(box, pt.x, pt.y),
                              );
                              if (hit) select(hit);
                            }
                          }}
                          onPointerCancel={(e) => {
                            if (
                              regionDragRef.current?.pointerId === e.pointerId
                            ) {
                              regionDragRef.current = null;
                              setDraftRegion(null);
                            }
                          }}
                          onPointerLeave={() => {
                            if (!regionDragRef.current) setHoveredBox(null);
                          }}
                        >
                          {captionBar}
                          <img
                            ref={artImgRef}
                            className="art-surface"
                            draggable={false}
                            width={layoutW}
                            height={layoutH}
                            src={imgSrc}
                            alt={screen.name}
                          />
                          <svg
                            className="canvas-shapes"
                            viewBox={`0 0 ${screenPreview.width} ${screenPreview.height}`}
                            preserveAspectRatio="none"
                            aria-hidden="true"
                          >
                            {elementContexts.map(({ item, box }) =>
                              renderBoxShape(
                                box,
                                "shape-context-element" +
                                  (selection?.id === box.id
                                    ? " is-selected"
                                    : ""),
                                item.tokenId,
                              ),
                            )}
                            {selection &&
                              !contextBoxIds.has(selection.id) &&
                              renderBoxShape(
                                selection,
                                "shape-selected",
                                "sel:" + selection.id,
                              )}
                            {showHover &&
                              hoveredBox &&
                              renderBoxShape(
                                hoveredBox,
                                "shape-hover" +
                                  (hoverInContext ? " is-in-context" : ""),
                                "hover:" + hoveredBox.id,
                              )}
                          </svg>
                          <div className="canvas-overlays">
                            {showHover && hoveredBox && !hoverInContext && (
                              <div
                                className="hover-badge"
                                style={hoverBadgeStyle}
                              >
                                {hoveredBox.name}
                              </div>
                            )}
                            {elementContexts.map(({ item, box }) => {
                              const pos = badgePositions.get(item.tokenId);
                              if (!pos) return null;
                              return (
                                <div
                                  key={item.tokenId}
                                  className={
                                    "context-badge element" +
                                    (selection?.id === box.id
                                      ? " is-selected"
                                      : "")
                                  }
                                  style={{ left: pos.left, top: pos.top }}
                                  onPointerDown={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    className="context-badge-label"
                                    title={t("canvas.elementPropsTitle", {
                                      name: box.name,
                                    })}
                                    onClick={() => {
                                      setSelection(box);
                                      setInspecting(true);
                                    }}
                                  >
                                    {item.label}
                                  </button>
                                  <button
                                    type="button"
                                    className="context-badge-remove"
                                    aria-label={t("canvas.elementRemoveAria", {
                                      label: item.label,
                                    })}
                                    title={t("canvas.removeContextTitle")}
                                    onClick={() =>
                                      removeContextItem(item.tokenId)
                                    }
                                  >
                                    <X />
                                  </button>
                                </div>
                              );
                            })}
                            {regionContexts.map((r) => {
                              const pos = badgePositions.get(r.tokenId);
                              return (
                                <div key={r.tokenId}>
                                  <div
                                    className="context-region-box"
                                    style={{
                                      left: r.x * coordScale,
                                      top: r.y * coordScale,
                                      width: Math.max(1, r.width * coordScale),
                                      height: Math.max(
                                        1,
                                        r.height * coordScale,
                                      ),
                                    }}
                                  />
                                  {pos && (
                                    <div
                                      className="context-badge region"
                                      style={{ left: pos.left, top: pos.top }}
                                      onPointerDown={(e) => e.stopPropagation()}
                                    >
                                      <span className="context-badge-label">
                                        <Crop />
                                        {r.label}
                                      </span>
                                      <button
                                        type="button"
                                        className="context-badge-remove"
                                        aria-label={t("canvas.regionRemoveAria", {
                                          label: r.label,
                                        })}
                                        title={t("canvas.removeContextTitle")}
                                        onClick={() =>
                                          removeContextItem(r.tokenId)
                                        }
                                      >
                                        <X />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                            {draftRegion && (
                              <div
                                className="draft-region-box"
                                style={{
                                  left: draftRegion.x * coordScale,
                                  top: draftRegion.y * coordScale,
                                  width: Math.max(
                                    1,
                                    draftRegion.width * coordScale,
                                  ),
                                  height: Math.max(
                                    1,
                                    draftRegion.height * coordScale,
                                  ),
                                }}
                              >
                                <span className="draft-region-size">
                                  {Math.round(draftRegion.width)} ×{" "}
                                  {Math.round(draftRegion.height)} px
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          {(project.screens.length > 0 ||
            browserScreens.length > 0 ||
            liveStream?.active ||
            variantSession) && (
            <nav aria-label={t("canvas.toolsAria")}>
              <button
                title={t("canvas.select")}
                aria-label={t("canvas.select")}
                aria-pressed={!pan}
                onClick={() => setPan(false)}
              >
                <MousePointer2 />
              </button>
              <button
                title={t("canvas.pan")}
                aria-label={t("canvas.pan")}
                aria-pressed={pan}
                onClick={() => setPan(true)}
              >
                <Hand />
              </button>
              <hr />
              <button
                title={t("canvas.undo")}
                aria-label={t("canvas.undo")}
                disabled={!!busy || !current?.undo}
                onClick={() => travel("undo")}
              >
                <Undo2 />
              </button>
              <button
                title={t("canvas.redo")}
                aria-label={t("canvas.redo")}
                disabled={!!busy || !current?.redo}
                onClick={() => travel("redo")}
              >
                <Redo2 />
              </button>
              <hr />
              <button
                title={t("canvas.zoomOut")}
                aria-label={t("canvas.zoomOut")}
                onClick={() => setZoom(Math.max(0.05, zoom / 1.2))}
              >
                <Minus />
              </button>
              <button
                className="dock-zoom"
                title={t("canvas.zoomReset")}
                onClick={() => setZoom(1 / Math.max(fit, 0.01))}
              >
                {Math.round(viewScale * 100)} %
              </button>
              <button
                title={t("canvas.zoomIn")}
                aria-label={t("canvas.zoomIn")}
                onClick={() => setZoom(Math.min(12, zoom * 1.2))}
              >
                <Plus />
              </button>
              <button
                title={t("canvas.fitAll")}
                aria-label={t("canvas.fitAll")}
                onClick={fitAllScreens}
              >
                <Maximize2 />
              </button>
              <hr />
              <button
                title={t("browser.addScreen")}
                aria-label={t("browser.addScreen")}
                onClick={() => addBrowserScreen()}
              >
                <Globe />
              </button>
            </nav>
          )}
          {selection && view && inspecting && !menu && (
            <Inspector
              key={JSON.stringify([selection.id, view.version])}
              save={changeStyle}
              busy={!!busy}
              box={selection}
              close={() => setInspecting(false)}
              left={
                (selection.x + selection.width / 2 - camera.x) * viewScale >
                canvasW / 2 - 278
              }
            />
          )}
          <input
            ref={picker}
            type="file"
            hidden
            multiple
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              void attach(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
          {dropping && (
            <div className="drop">
              <ImagePlus />
              {t("canvas.dropHint")}
            </div>
          )}
          <dialog
            ref={approval}
            aria-labelledby="approval-dialog-title"
            onCancel={(e) => {
              if (approving) e.preventDefault();
            }}
          >
            <h2 id="approval-dialog-title" className="dialog-title">
              {t("dialog.approve.title", {
                version: versionActionTarget?.version ?? "",
                name: actionScreen?.name ?? "",
              })}
            </h2>
            <p>
              {t("dialog.approve.body")}
              {actionScreen?.approved
                ? t("dialog.approve.replaces", {
                    version: actionScreen.approved,
                  })
                : ""}
              {t("dialog.approve.tail")}
            </p>
            <footer>
              <button
                disabled={approving}
                onClick={() => approval.current?.close()}
              >
                {t("common.cancel")}
              </button>
              <button disabled={approving} onClick={approveVersion}>
                {approving ? t("common.saving") : t("common.approve")}
              </button>
            </footer>
          </dialog>
          <dialog
            ref={restoreDialog}
            aria-labelledby="restore-dialog-title"
            onCancel={(e) => {
              if (restoring) e.preventDefault();
            }}
          >
            <h2 id="restore-dialog-title" className="dialog-title">
              {t("dialog.restore.title", {
                version: versionActionTarget?.version ?? "",
              })}
            </h2>
            <p>
              {t("dialog.restore.body1", {
                next: (actionScreen?.version ?? 0) + 1,
              })}
            </p>
            <p>{t("dialog.restore.body2")}</p>
            <footer>
              <button
                disabled={restoring}
                onClick={() => restoreDialog.current?.close()}
              >
                {t("common.cancel")}
              </button>
              <button disabled={restoring} onClick={restoreVersion}>
                {restoring ? t("common.saving") : t("common.restore")}
              </button>
            </footer>
          </dialog>
          <dialog
            className="intent-dialog"
            ref={clarify}
            aria-labelledby="clarify-dialog-title"
          >
            <h2 id="clarify-dialog-title" className="dialog-title">
              {t("dialog.clarify.title")}
            </h2>
            <p>{t("dialog.clarify.body", { provider })}</p>
            {(
              [
                ["edit", t("dialog.clarify.edit", { name: current?.name ?? "" })],
                ["new", t("dialog.clarify.new")],
                ["variant", t("dialog.clarify.variant")],
              ] as const
            ).map(([intent, label]) => (
              <button
                key={intent}
                onClick={() => {
                  clarify.current?.close();
                  submit(intent, pendingSubmission.current ?? undefined);
                }}
              >
                {intent === "edit" ? (
                  <Monitor />
                ) : intent === "new" ? (
                  <Plus />
                ) : (
                  <Layers />
                )}
                {label}
              </button>
            ))}
            <footer>
              <button
                onClick={() => {
                  clarify.current?.close();
                  editor.current?.focus();
                }}
              >
                {t("common.cancel")}
              </button>
            </footer>
          </dialog>
          <dialog ref={clearDialog} aria-labelledby="clear-dialog-title">
            <h2 id="clear-dialog-title" className="dialog-title">
              {t("dialog.clear.title")}
            </h2>
            <p>{t("dialog.clear.body", { name: project.name })}</p>
            <footer>
              <button onClick={() => clearDialog.current?.close()}>
                {t("common.cancel")}
              </button>
              <button onClick={clearHistory}>{t("dialog.clear.confirm")}</button>
            </footer>
          </dialog>
          </div>
        </div>
      )}
      <dialog
        ref={rescueDialog}
        className="rescue"
        aria-labelledby="rescue-dialog-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <h2 id="rescue-dialog-title" className="dialog-title">
          {t("dialog.rescue.title")}
        </h2>
        <p>{t("dialog.rescue.body")}</p>
        <button disabled={!!busy} onClick={pickBackup}>
          <FolderOpen />
          {backup ? t("dialog.rescue.pickAnother") : t("dialog.rescue.pick")}
        </button>
        {backup && chosen && (
          <form
            id="rescue"
            onSubmit={(e) => {
              e.preventDefault();
              setRescueError("");
              void load("recover", chosen.id);
            }}
          >
            <label>
              {t("dialog.rescue.screenLabel", { name: backup.name })}
              <select
                disabled={!!busy}
                value={screenIndex}
                onChange={(e) => {
                  const i = Number(e.target.value);
                  setScreenIndex(i);
                  setRescueVersion(String(backup.screens[i].latest));
                  setRescueError("");
                }}
              >
                {backup.screens.map((s, i) => (
                  <option value={i} key={s.id}>
                    {s.id}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("dialog.rescue.versionLabel", { max: chosen.latest })}
              <input
                disabled={!!busy}
                type="number"
                required
                min={1}
                max={chosen.latest}
                step={1}
                value={rescueVersion}
                onChange={(e) => {
                  setRescueVersion(e.target.value);
                  setRescueError("");
                }}
              />
            </label>
            <p>{t("dialog.rescue.targetHint")}</p>
          </form>
        )}
        {rescueError && <p role="alert">{rescueError}</p>}
        {busy && <p role="status">{busy}</p>}
        <footer>
          <button
            disabled={!!busy}
            onClick={() => rescueDialog.current?.close()}
          >
            {t("common.cancel")}
          </button>
          {chosen && (
            <button disabled={!!busy} form="rescue" type="submit">
              {t("dialog.rescue.confirm")}
            </button>
          )}
        </footer>
      </dialog>
      <SettingsDialog
        dialogRef={settingsDialog}
        activeTab={settingsTab}
        onTabChange={(tab) => {
          setSettingsTab(tab);
          if (
            tab === "system" &&
            isTauri() &&
            !systemLoading &&
            !installingSystem &&
            !active.current
          ) {
            void refreshSystemStatus();
          }
        }}
        providerStates={providerStates}
        systemStatus={systemStatus}
        systemLoading={systemLoading}
        installingSystem={installingSystem}
        adaptiveExportDefault={adaptive}
        onAdaptiveExportDefaultChange={updateAdaptiveDefault}
        fullAgentAccess={fullAgentAccess}
        onFullAgentAccessChange={updateFullAgentAccess}
        busy={!!busy}
        isDesktop={isTauri()}
        onToggleProvider={toggleProvider}
        onLoginProvider={openLoginDialog}
        onRefreshProvider={(p) => void refreshSingleProvider(p)}
        onRefreshSystem={() => void refreshSystemStatus()}
        onInstallSystem={(globalSkill) => void installSystemComponents(globalSkill)}
        onLaunchWizard={launchWizard}
      />
      {wizardMode === "modal" && (
        <SetupWizard
          open={wizardOpen}
          mode="modal"
          systemStatus={systemStatus}
          systemLoading={systemLoading}
          installingSystem={installingSystem}
          systemError={systemError}
          providerStates={providerStates}
          activeProvider={provider}
          activeModel={model}
          busy={!!busy}
          isDesktop={isTauri()}
          onRefreshSystem={refreshSystemStatus}
          onInstallSystem={installSystemComponents}
          onToggleProvider={toggleProvider}
          onLoginProvider={openLoginDialog}
          onRefreshProvider={(p) => void refreshSingleProvider(p)}
          onComplete={completeWizard}
          onDismiss={dismissWizard}
        />
      )}
      <dialog
        ref={setup}
        aria-labelledby="login-dialog-title"
      >
        <h2 id="login-dialog-title" className="dialog-title">
          {loginTarget === "Claude Code"
            ? t("dialog.login.claudeTitle")
            : loginTarget === "Google"
              ? t("dialog.login.googleTitle")
              : installAgent
                ? t("dialog.login.codexInstallTitle")
                : t("dialog.login.codexTitle")}
        </h2>
        <p>
          {loginTarget === "Claude Code"
            ? t("dialog.login.claudeBody")
            : loginTarget === "Google"
              ? t("dialog.login.googleBody")
              : (installAgent ? t("dialog.login.codexInstallPrefix") : "") +
                t("dialog.login.codexBody")}
        </p>
        <footer>
          <button onClick={() => setup.current?.close()}>
            {t("common.cancel")}
          </button>
          <button
            onClick={() => {
              const target = loginTarget ?? "Codex";
              setup.current?.close();
              void loginProviderAction(target, installAgent);
            }}
          >
            {loginTarget === "Codex" && installAgent
              ? t("dialog.login.installConnect")
              : t("common.signIn")}
          </button>
        </footer>
      </dialog>
      <div className="toast-region">
        <div role="status" aria-live="polite">
          {busy && !working && (
            <aside className="toast is-info">
              <Loader2 className="spin" />
              <span>{busy}</span>
            </aside>
          )}
          {!busy && toast && toast.kind !== "error" && (
            <aside className={`toast is-${toast.kind}`}>
              {toast.kind === "success" ? <CheckCircle2 /> : <Info />}
              <span>{toast.message}</span>
              <button
                type="button"
                aria-label={t("toast.closeNotice")}
                onClick={clearToast}
              >
                <X />
              </button>
            </aside>
          )}
        </div>
        <div role="alert" aria-live="assertive">
          {!busy && toast && toast.kind === "error" && (
            <aside className="toast is-error">
              <AlertTriangle />
              <span>{toast.message}</span>
              <button
                type="button"
                aria-label={t("toast.closeError")}
                onClick={clearToast}
              >
                <X />
              </button>
            </aside>
          )}
        </div>
      </div>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(
  <I18nProvider>
    <App />
  </I18nProvider>,
);
