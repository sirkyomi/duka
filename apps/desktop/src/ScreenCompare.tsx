import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronsLeftRight,
  Columns2,
  Loader2,
  Monitor,
  RotateCcw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useI18n } from "./i18n";
import type {
  CanvasScreenInfo,
  ScreenCompareState,
  VersionPreviewData,
} from "./canvasLayout";

function mediaSrc(media: VersionPreviewData): string {
  return media.svg
    ? "data:image/svg+xml;base64," + media.svg
    : "data:image/png;base64," + media.png;
}

export function VersionPopover({
  screen,
  displayedVersion,
  onStartSlider,
  onStartSideBySide,
  onInspectVersion,
  onRequestApprove,
  onRequestRestore,
}: {
  screen: CanvasScreenInfo;
  displayedVersion: number;
  onStartSlider: (screenId: string) => void;
  onStartSideBySide: (screenId: string) => void;
  onInspectVersion: (screenId: string, version: number | null) => void;
  onRequestApprove: (screenId: string, version: number) => void;
  onRequestRestore: (screenId: string, version: number) => void;
}) {
  const { t } = useI18n();
  const versions = Array.from(
    { length: screen.version },
    (_, i) => screen.version - i,
  );
  return (
    <section
      className="popup version-popover"
      aria-label={t("compare.versionsAria", { name: screen.name })}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {screen.version >= 2 && (
        <>
          <button
            type="button"
            className="version-popover-action"
            data-action="slider"
            onClick={() => onStartSlider(screen.id)}
          >
            <SlidersHorizontal />
            <span>{t("compare.sliderAction")}</span>
          </button>
          <button
            type="button"
            className="version-popover-action"
            data-action="sbs"
            onClick={() => onStartSideBySide(screen.id)}
          >
            <Columns2 />
            <span>{t("compare.sideBySideAction")}</span>
          </button>
          <hr className="menu-divider" />
        </>
      )}
      <div className="version-popover-list">
        {versions.map((v) => {
          const isLatest = v === screen.version;
          const isApproved = v === screen.approved;
          const isSelected = v === displayedVersion;
          return (
            <div
              key={v}
              className={
                "version-popover-row" + (isSelected ? " is-selected" : "")
              }
            >
              <button
                type="button"
                className="version-popover-select"
                aria-pressed={isSelected}
                onClick={() => onInspectVersion(screen.id, isLatest ? null : v)}
              >
                <span>{t("common.version", { version: v })}</span>
                {isApproved && (
                  <small className="version-badge approved">
                    <Check />
                    {t("common.approved")}
                  </small>
                )}
                {!isApproved && isLatest && (
                  <small className="version-badge">{t("common.latest")}</small>
                )}
              </button>
              <div className="version-popover-icons">
                {!isApproved && (
                  <button
                    type="button"
                    className="version-mini-btn"
                    title={t("compare.approveVersionAria", { version: v })}
                    aria-label={t("compare.approveVersionAria", { version: v })}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRequestApprove(screen.id, v);
                    }}
                  >
                    <Check />
                  </button>
                )}
                {!isLatest && (
                  <button
                    type="button"
                    className="version-mini-btn"
                    title={t("compare.restoreVersionAria", { version: v })}
                    aria-label={t("compare.restoreVersionAria", { version: v })}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRequestRestore(screen.id, v);
                    }}
                  >
                    <RotateCcw />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function CompareVersionDropdown({
  label,
  value,
  screen,
  open,
  onToggle,
  onClose,
  onSelect,
}: {
  label: string;
  value: number;
  screen: CanvasScreenInfo;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSelect: (version: number) => void;
}) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  const versions = Array.from({ length: screen.version }, (_, i) => i + 1);

  return (
    <div className="compare-dropdown" ref={containerRef}>
      <button
        type="button"
        className={"compare-dropdown-trigger" + (open ? " is-open" : "")}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        onClick={onToggle}
      >
        <span>{t("common.versionShort", { version: value })}</span>
        <ChevronDown className="compare-dropdown-chevron" />
      </button>
      {open && (
        <div
          className="popup compare-dropdown-menu"
          role="listbox"
          aria-label={label}
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
        >
          {versions.map((v) => {
            const isSelected = v === value;
            const isLatest = v === screen.version;
            const isApproved = v === screen.approved;
            return (
              <button
                key={v}
                type="button"
                role="option"
                aria-selected={isSelected}
                className="compare-dropdown-option"
                onClick={() => {
                  onSelect(v);
                  onClose();
                }}
              >
                <span className="compare-dropdown-option-label">
                  {t("common.version", { version: v })}
                </span>
                {isApproved && (
                  <small className="version-badge approved">
                    <Check />
                    {t("common.approved")}
                  </small>
                )}
                {!isApproved && isLatest && (
                  <small className="version-badge">{t("common.latest")}</small>
                )}
                <span className="compare-dropdown-check-slot">
                  {isSelected && <Check className="compare-dropdown-check" />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SliderCompareArt({
  screen,
  compare,
  layoutW,
  layoutH,
  leftMedia,
  rightMedia,
  loading,
  onChangeSliderPos,
  onChangeVersions,
  onSwitchToSideBySide,
  onClose,
}: {
  screen: CanvasScreenInfo;
  compare: Extract<ScreenCompareState, { mode: "slider" }>;
  layoutW: number;
  layoutH: number;
  leftMedia: VersionPreviewData | null;
  rightMedia: VersionPreviewData | null;
  loading: boolean;
  onChangeSliderPos: (pos: number) => void;
  onChangeVersions: (left: number, right: number) => void;
  onSwitchToSideBySide: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const surfaceRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);
  const [openSelect, setOpenSelect] = useState<"left" | "right" | null>(null);

  const updateFromClientX = (clientX: number) => {
    const el = surfaceRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    onChangeSliderPos(Math.max(0, Math.min(100, pct)));
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    draggingRef.current = true;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    e.stopPropagation();
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    e.stopPropagation();
    draggingRef.current = false;
    setIsDragging(false);
  };

  return (
    <div className="compare-slider-group">
      <div
        className="compare-bar"
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        <span className="compare-screen-name">
          <Monitor />
          <span>{screen.name}</span>
        </span>
        <div className="compare-selects">
          <CompareVersionDropdown
            label={t("compare.leftVersion")}
            value={compare.leftVersion}
            screen={screen}
            open={openSelect === "left"}
            onToggle={() =>
              setOpenSelect((prev) => (prev === "left" ? null : "left"))
            }
            onClose={() =>
              setOpenSelect((prev) => (prev === "left" ? null : prev))
            }
            onSelect={(v) => onChangeVersions(v, compare.rightVersion)}
          />
          <button
            type="button"
            className="compare-swap-btn"
            title={t("compare.swapVersions")}
            aria-label={t("compare.swapVersions")}
            onClick={() => {
              setOpenSelect(null);
              onChangeVersions(compare.rightVersion, compare.leftVersion);
            }}
          >
            <ArrowLeftRight />
          </button>
          <CompareVersionDropdown
            label={t("compare.rightVersion")}
            value={compare.rightVersion}
            screen={screen}
            open={openSelect === "right"}
            onToggle={() =>
              setOpenSelect((prev) => (prev === "right" ? null : "right"))
            }
            onClose={() =>
              setOpenSelect((prev) => (prev === "right" ? null : prev))
            }
            onSelect={(v) => onChangeVersions(compare.leftVersion, v)}
          />
        </div>
        <div className="compare-mode-toggle" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={true}
            title={t("compare.sliderAction")}
          >
            <SlidersHorizontal />
            <span>{t("compare.sliderShort")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={false}
            title={t("compare.sideBySideAction")}
            onClick={onSwitchToSideBySide}
          >
            <Columns2 />
            <span>{t("compare.sideBySideShort")}</span>
          </button>
        </div>
        <button
          type="button"
          className="compare-close-btn"
          title={t("compare.closeCompare")}
          aria-label={t("compare.closeCompare")}
          onClick={onClose}
        >
          <X />
        </button>
      </div>

      <div
        ref={surfaceRef}
        className={"art compare-slider-art" + (isDragging ? " is-dragging" : "")}
        style={{ width: layoutW, height: layoutH }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {rightMedia && (
          <img
            className="compare-img-base"
            draggable={false}
            src={mediaSrc(rightMedia)}
            alt={`${screen.name} · Version ${compare.rightVersion}`}
          />
        )}
        {leftMedia && (
          <div
            className="compare-slider-clip"
            style={{
              clipPath: `inset(0 ${100 - compare.sliderPos}% 0 0)`,
            }}
          >
            <img
              className="compare-img-top"
              draggable={false}
              src={mediaSrc(leftMedia)}
              alt={`${screen.name} · Version ${compare.leftVersion}`}
            />
          </div>
        )}

        <span
          className="compare-corner-badge left"
          style={{
            opacity: compare.sliderPos < 14 ? 0 : 1,
            transform: compare.sliderPos < 14 ? "translateY(-4px)" : "translateY(0)",
          }}
        >
          {t("common.version", { version: compare.leftVersion })}
        </span>
        <span
          className="compare-corner-badge right"
          style={{
            opacity: compare.sliderPos > 86 ? 0 : 1,
            transform: compare.sliderPos > 86 ? "translateY(-4px)" : "translateY(0)",
          }}
        >
          {t("common.version", { version: compare.rightVersion })}
        </span>

        {loading && (!leftMedia || !rightMedia) && (
          <div className="compare-loading-overlay">
            <Loader2 className="spin" />
            <span>{t("compare.loadingVersion")}</span>
          </div>
        )}

        <div
          className="compare-divider-track"
          style={{ left: `${compare.sliderPos}%` }}
        >
          <div className="compare-divider-line" />
          <div
            className="compare-divider-handle"
            role="slider"
            tabIndex={0}
            aria-label={t("compare.sliderHandleAria")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(compare.sliderPos)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                onChangeSliderPos(
                  Math.max(0, compare.sliderPos - (e.shiftKey ? 10 : 2)),
                );
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                onChangeSliderPos(
                  Math.min(100, compare.sliderPos + (e.shiftKey ? 10 : 2)),
                );
              }
            }}
          >
            <ChevronsLeftRight />
          </div>
        </div>
      </div>
    </div>
  );
}

export function SideBySideCompareArt({
  screen,
  compare,
  cardW,
  cardH,
  gapPx,
  getMedia,
  loadingVersions,
  onToggleVersion,
  onSwitchToSlider,
  onClose,
  onRequestApprove,
  onRequestRestore,
}: {
  screen: CanvasScreenInfo;
  compare: Extract<ScreenCompareState, { mode: "side-by-side" }>;
  cardW: number;
  cardH: number;
  gapPx: number;
  getMedia: (version: number) => VersionPreviewData | null;
  loadingVersions: Set<string>;
  onToggleVersion: (version: number) => void;
  onSwitchToSlider: () => void;
  onClose: () => void;
  onRequestApprove: (version: number) => void;
  onRequestRestore: (version: number) => void;
}) {
  const { t } = useI18n();
  const allVersions = Array.from({ length: screen.version }, (_, i) => i + 1);
  const activeVersions = [...compare.versions].sort((a, b) => a - b);

  return (
    <div className="compare-sbs-group">
      <div
        className="compare-bar side-by-side-bar"
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        <span className="compare-screen-name">
          <Monitor />
          <span>{screen.name}</span>
        </span>
        <div className="compare-version-pills">
          {allVersions.map((v) => {
            const active = activeVersions.includes(v);
            const cantRemove = active && activeVersions.length <= 2;
            return (
              <button
                key={v}
                type="button"
                className={
                  "compare-version-pill" + (active ? " is-active" : "")
                }
                aria-pressed={active}
                disabled={cantRemove}
                title={
                  active
                    ? cantRemove
                      ? t("compare.minTwoVersions")
                      : t("compare.hideVersion", { version: v })
                    : t("compare.addVersion", { version: v })
                }
                onClick={() => onToggleVersion(v)}
              >
                {t("common.versionShort", { version: v })}
              </button>
            );
          })}
        </div>
        <div className="compare-mode-toggle" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={false}
            title={t("compare.sliderAction")}
            onClick={onSwitchToSlider}
          >
            <SlidersHorizontal />
            <span>{t("compare.sliderShort")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={true}
            title={t("compare.sideBySideAction")}
          >
            <Columns2 />
            <span>{t("compare.sideBySideShort")}</span>
          </button>
        </div>
        <button
          type="button"
          className="compare-close-btn"
          title={t("compare.closeCompare")}
          aria-label={t("compare.closeCompare")}
          onClick={onClose}
        >
          <X />
        </button>
      </div>

      <div className="compare-sbs-row" style={{ gap: gapPx }}>
        {activeVersions.map((v) => {
          const media = getMedia(v);
          const isLoading = loadingVersions.has(`${screen.id}:${v}`);
          const isLatest = v === screen.version;
          const isApproved = v === screen.approved;
          return (
            <div key={v} className="compare-sbs-card">
              <div
                className="compare-sbs-card-head"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <b>{t("common.version", { version: v })}</b>
                {isApproved && (
                  <small className="version-badge approved">
                    <Check />
                    {t("common.approved")}
                  </small>
                )}
                {!isApproved && isLatest && (
                  <small className="version-badge">{t("common.latest")}</small>
                )}
                <div className="spacer" />
                {!isApproved && (
                  <button
                    type="button"
                    className="version-mini-btn"
                    title={t("compare.approveVersionAria", { version: v })}
                    aria-label={t("compare.approveVersionAria", { version: v })}
                    onClick={() => onRequestApprove(v)}
                  >
                    <Check />
                  </button>
                )}
                {!isLatest && (
                  <button
                    type="button"
                    className="version-mini-btn"
                    title={t("compare.restoreVersionAria", { version: v })}
                    aria-label={t("compare.restoreVersionAria", { version: v })}
                    onClick={() => onRequestRestore(v)}
                  >
                    <RotateCcw />
                  </button>
                )}
              </div>
              <div
                className="art compare-sbs-surface"
                style={{ width: cardW, height: cardH }}
              >
                {media ? (
                  <img
                    draggable={false}
                    src={mediaSrc(media)}
                    alt={`${screen.name} · ${t("common.version", { version: v })}`}
                  />
                ) : isLoading ? (
                  <div className="compare-loading-overlay">
                    <Loader2 className="spin" />
                    <span>{t("common.loading")}</span>
                  </div>
                ) : (
                  <div className="compare-loading-overlay">
                    <span>{t("compare.noPreview")}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
