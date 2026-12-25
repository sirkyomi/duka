import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  AtSign,
  Focus,
  Globe,
  Image as ImageIcon,
  Loader2,
  Monitor,
  Plus,
  RotateCw,
  Search,
  Smartphone,
  Sparkles,
  Tablet,
  X,
} from "lucide-react";
import {
  BROWSER_PRESET_SIZES,
  type BrowserAsset,
  type BrowserViewportPreset,
  type CanvasBrowserScreen,
} from "./canvasLayout";
import { useI18n } from "./i18n";

type Props = {
  screen: CanvasBrowserScreen;
  viewScale: number;
  isLive: boolean;
  assetsPopoverOpen: boolean;
  onToggleAssetsPopover: () => void;
  onRegisterViewportEl: (id: string, el: HTMLDivElement | null) => void;
  onNavigate: (url: string) => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onSetPreset: (preset: Exclude<BrowserViewportPreset, "custom">) => void;
  onResize: (width: number, height: number) => void;
  onResizeStateChange: (resizing: boolean) => void;
  onFocus100: () => void;
  onActivate: () => void;
  onInsertScreenRef: () => void;
  onInsertAssetRef: (asset: BrowserAsset) => void;
  onRefreshAssets: () => void;
  onClose: () => void;
};

const MIN_BROWSER_W = 320;
const MAX_BROWSER_W = 2200;
const MIN_BROWSER_H = 320;
const MAX_BROWSER_H = 1600;

export function CanvasBrowserCard({
  screen,
  viewScale,
  isLive,
  assetsPopoverOpen,
  onToggleAssetsPopover,
  onRegisterViewportEl,
  onNavigate,
  onBack,
  onForward,
  onReload,
  onSetPreset,
  onResize,
  onResizeStateChange,
  onFocus100,
  onActivate,
  onInsertScreenRef,
  onInsertAssetRef,
  onRefreshAssets,
  onClose,
}: Props) {
  const { t } = useI18n();
  const [urlInput, setUrlInput] = useState(screen.url);
  const [urlFocused, setUrlFocused] = useState(false);
  const resizeDragRef = useRef<{
    axis: "right" | "bottom" | "corner";
    startX: number;
    startY: number;
    origW: number;
    origH: number;
  } | null>(null);

  useEffect(() => {
    if (!urlFocused) {
      setUrlInput(screen.url || "");
    }
  }, [screen.url, urlFocused]);

  const layoutW = Math.max(120, Math.round(screen.width * viewScale));
  const layoutH = Math.max(120, Math.round(screen.height * viewScale));

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const target = urlInput.trim();
    if (!target) return;
    onNavigate(target);
  }

  function startResize(
    axis: "right" | "bottom" | "corner",
    e: React.PointerEvent<HTMLDivElement>,
  ) {
    e.stopPropagation();
    e.preventDefault();
    resizeDragRef.current = {
      axis,
      startX: e.clientX,
      startY: e.clientY,
      origW: screen.width,
      origH: screen.height,
    };
    onResizeStateChange(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function moveResize(e: React.PointerEvent<HTMLDivElement>) {
    const drag = resizeDragRef.current;
    if (!drag) return;
    e.stopPropagation();
    const scale = Math.max(viewScale, 0.1);
    const dx = (e.clientX - drag.startX) / scale;
    const dy = (e.clientY - drag.startY) / scale;
    const nextW =
      drag.axis === "bottom"
        ? drag.origW
        : Math.max(MIN_BROWSER_W, Math.min(MAX_BROWSER_W, Math.round(drag.origW + dx)));
    const nextH =
      drag.axis === "right"
        ? drag.origH
        : Math.max(MIN_BROWSER_H, Math.min(MAX_BROWSER_H, Math.round(drag.origH + dy)));
    onResize(nextW, nextH);
  }

  function endResize(e: React.PointerEvent<HTMLDivElement>) {
    if (!resizeDragRef.current) return;
    e.stopPropagation();
    resizeDragRef.current = null;
    onResizeStateChange(false);
  }

  return (
    <div
      className={`canvas-browser-card${screen.agentControlled ? " is-agent-active" : ""}${isLive ? " is-live" : " is-parked"}`}
      style={{ width: layoutW }}
    >
      <div
        className="canvas-browser-chrome"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="canvas-browser-top-row">
          <div className="canvas-browser-identity">
            {screen.agentControlled ? (
              <span className="browser-agent-pill">
                <Sparkles />
                <span>{t("browser.agentActive")}</span>
              </span>
            ) : (
              <Globe className="canvas-browser-globe" />
            )}
            <strong title={screen.title || screen.url}>
              {screen.agentControlled && screen.actionLabel
                ? screen.actionLabel
                : screen.title || screen.url || t("browser.title")}
            </strong>
            <span className="canvas-browser-dims">
              {Math.round(screen.width)}×{Math.round(screen.height)}
            </span>
          </div>

          <div className="canvas-browser-controls">
            <div className="canvas-browser-presets" role="group" aria-label={t("browser.presetsAria")}>
              {(
                [
                  ["desktop", Monitor, BROWSER_PRESET_SIZES.desktop],
                  ["tablet", Tablet, BROWSER_PRESET_SIZES.tablet],
                  ["mobile", Smartphone, BROWSER_PRESET_SIZES.mobile],
                ] as const
              ).map(([preset, Icon, dims]) => (
                <button
                  key={preset}
                  type="button"
                  className={screen.preset === preset ? "is-active" : ""}
                  aria-pressed={screen.preset === preset}
                  title={`${preset[0].toUpperCase() + preset.slice(1)} (${dims.width}×${dims.height})`}
                  onClick={() => onSetPreset(preset)}
                >
                  <Icon />
                </button>
              ))}
            </div>

            <button
              type="button"
              className="canvas-browser-action-btn"
              title={t("browser.focus100")}
              aria-label={t("browser.focus100")}
              onClick={onFocus100}
            >
              <Focus />
            </button>

            <button
              type="button"
              className="canvas-browser-action-btn"
              title={t("browser.referencePrompt")}
              aria-label={t("browser.referencePrompt")}
              onClick={onInsertScreenRef}
            >
              <AtSign />
            </button>

            <div className="canvas-browser-assets-anchor">
              <button
                type="button"
                className={`trigger canvas-browser-action-btn canvas-browser-assets-btn${assetsPopoverOpen ? " is-active" : ""}`}
                title={t("browser.assetsTitle", { count: screen.assets.length })}
                aria-expanded={assetsPopoverOpen}
                onClick={() => {
                  if (!assetsPopoverOpen && screen.assets.length === 0) {
                    onRefreshAssets();
                  }
                  onToggleAssetsPopover();
                }}
              >
                <ImageIcon />
                {screen.assets.length > 0 && (
                  <span>{screen.assets.length}</span>
                )}
              </button>

              {assetsPopoverOpen && (
                <section
                  className="popup canvas-browser-assets-popover"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <div className="canvas-browser-assets-popover-head">
                    <b>{t("browser.assetsTitle", { count: screen.assets.length })}</b>
                    <button
                      type="button"
                      className="browser-icon-btn"
                      title={t("common.refresh")}
                      onClick={onRefreshAssets}
                    >
                      <RotateCw />
                    </button>
                  </div>
                  {screen.assets.length === 0 ? (
                    <p className="browser-assets-empty">{t("browser.assetsEmpty")}</p>
                  ) : (
                    <div className="browser-assets-grid">
                      {screen.assets.map((asset) => (
                        <button
                          key={asset.id}
                          type="button"
                          className="browser-asset-card"
                          title={t("browser.insertAssetTitle", {
                            label: asset.label,
                            id: asset.id,
                          })}
                          onClick={() => {
                            onInsertAssetRef(asset);
                            onToggleAssetsPopover();
                          }}
                        >
                          <div className="browser-asset-thumb">
                            <img src={asset.dataUrl} alt={asset.label} />
                          </div>
                          <div className="browser-asset-meta">
                            <b>{asset.label}</b>
                            <small>
                              {asset.kind === "logo"
                                ? t("browser.assetKindLogo")
                                : asset.kind === "icon"
                                  ? t("browser.assetKindIcon")
                                  : t("browser.assetKindImage")}{" "}
                              · {asset.width}×{asset.height}
                            </small>
                          </div>
                          <Plus className="browser-asset-add" />
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>

            <button
              type="button"
              className="canvas-browser-action-btn is-close"
              title={t("browser.closeScreen")}
              aria-label={t("browser.closeScreen")}
              onClick={onClose}
            >
              <X />
            </button>
          </div>
        </div>

        <div className="canvas-browser-nav-row">
          <button
            type="button"
            className="browser-icon-btn"
            title={t("browser.back")}
            aria-label={t("browser.back")}
            disabled={!screen.canGoBack}
            onClick={onBack}
          >
            <ArrowLeft />
          </button>
          <button
            type="button"
            className="browser-icon-btn"
            title={t("browser.forward")}
            aria-label={t("browser.forward")}
            disabled={!screen.canGoForward}
            onClick={onForward}
          >
            <ArrowRight />
          </button>
          <button
            type="button"
            className="browser-icon-btn"
            title={t("browser.reload")}
            aria-label={t("browser.reload")}
            onClick={onReload}
          >
            {screen.loading ? <Loader2 className="spin" /> : <RotateCw />}
          </button>
          <form className="browser-url-form" onSubmit={handleSubmit}>
            <Search className="browser-url-icon" />
            <input
              type="text"
              value={urlInput}
              placeholder={t("browser.urlPlaceholder")}
              aria-label={t("browser.urlPlaceholder")}
              onFocus={() => setUrlFocused(true)}
              onBlur={() => setUrlFocused(false)}
              onChange={(e) => setUrlInput(e.target.value)}
            />
          </form>
        </div>
      </div>

      <div
        ref={(el) => onRegisterViewportEl(screen.id, el)}
        className="canvas-browser-viewport"
        style={{ width: layoutW, height: layoutH }}
        onPointerDown={(e) => {
          if (!isLive) {
            e.stopPropagation();
            onActivate();
          }
        }}
      >
        {screen.loading && (
          <div className="browser-loading-bar" aria-hidden="true" />
        )}
        {!isLive && screen.snapshot ? (
          <img
            className="canvas-browser-snapshot"
            src={`data:image/jpeg;base64,${screen.snapshot}`}
            alt={screen.title || screen.url}
            draggable={false}
          />
        ) : !isLive ? (
          <div className="canvas-browser-placeholder">
            {screen.loading ? <Loader2 className="spin" /> : <Globe />}
            <span>{screen.url || t("browser.emptyTitle")}</span>
          </div>
        ) : null}
        {!isLive && (
          <button
            type="button"
            className="canvas-browser-activate-badge"
            onClick={(e) => {
              e.stopPropagation();
              onActivate();
            }}
          >
            <Focus />
            <span>{t("browser.clickToInteract")}</span>
          </button>
        )}
      </div>

      <div
        className="canvas-browser-resize-right"
        onPointerDown={(e) => startResize("right", e)}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
      />
      <div
        className="canvas-browser-resize-bottom"
        onPointerDown={(e) => startResize("bottom", e)}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
      />
      <div
        className="canvas-browser-resize-corner"
        onPointerDown={(e) => startResize("corner", e)}
        onPointerMove={moveResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
      />
    </div>
  );
}
