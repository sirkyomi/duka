import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronsLeftRight,
  Columns2,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { useI18n } from "./i18n";
import { LiveCanvas, shortAgentName } from "./LiveCanvas";
import {
  ORIGINAL_VARIANT_ID,
  VARIANT_AGENT_COLORS,
  type VariantProgressItem,
  type VariantSessionState,
} from "./canvasLayout";

type CompareItem =
  | {
      kind: "original";
      id: string;
      label: string;
      shortLabel: string;
      screenName: string;
      version: number;
      width: number;
      height: number;
      png: string;
      svg?: string;
    }
  | {
      kind: "variant";
      id: string;
      index: number;
      label: string;
      shortLabel: string;
      screenName: string;
      note: string;
      width: number;
      height: number;
      png: string;
      svg?: string;
    };

function buildCompareItems(
  session: VariantSessionState,
  t: ReturnType<typeof useI18n>["t"],
): CompareItem[] {
  const items: CompareItem[] = [];
  if (session.originalPreview) {
    items.push({
      kind: "original",
      id: ORIGINAL_VARIANT_ID,
      label: t("variants.original"),
      shortLabel: t("variants.original"),
      screenName: session.originalPreview.screenName,
      version: session.originalPreview.version,
      width: session.originalPreview.width,
      height: session.originalPreview.height,
      png: session.originalPreview.png,
      svg: session.originalPreview.svg,
    });
  }
  for (const v of session.variants) {
    items.push({
      kind: "variant",
      id: v.id,
      index: v.index,
      label: t("variants.label", { index: v.index }),
      shortLabel: t("variants.shortLabel", { index: v.index }),
      screenName: v.screenName,
      note: v.note,
      width: v.width,
      height: v.height,
      png: v.png,
      svg: v.svg,
    });
  }
  return items;
}

function shortPhaseLabel(
  item: VariantProgressItem,
  t: ReturnType<typeof useI18n>["t"],
): string {
  if (item.opsCount > 0) {
    return item.opsCount === 1
      ? t("chat.changeOne")
      : t("chat.changeMany", { count: item.opsCount });
  }
  switch (item.phase) {
    case "preparing":
    case "thinking":
      return t("variants.statusThinking");
    case "generating":
      return t("variants.statusGenerating");
    case "rendering":
      return t("variants.statusRendering");
    case "reviewing":
      return t("variants.statusReviewing");
    default:
      return t("variants.statusThinking");
  }
}

function mediaSrc(media: { png: string; svg?: string }): string {
  return media.svg
    ? "data:image/svg+xml;base64," + media.svg
    : "data:image/png;base64," + media.png;
}

function CompareVariantDropdown({
  label,
  value,
  items,
  open,
  onToggle,
  onClose,
  onSelect,
}: {
  label: string;
  value: string;
  items: CompareItem[];
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSelect: (variantId: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const selected = items.find((v) => v.id === value) ?? items[0];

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
        <span>{selected.shortLabel}</span>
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
          {items.map((v) => {
            const isSelected = v.id === value;
            return (
              <button
                key={v.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                className="compare-dropdown-option"
                onClick={() => {
                  onSelect(v.id);
                  onClose();
                }}
              >
                <span className="compare-dropdown-option-label">
                  {v.label}
                </span>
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

export function VariantGeneratingStage({
  session,
  viewScale,
  gapPx,
}: {
  session: VariantSessionState;
  viewScale: number;
  gapPx: number;
}) {
  const { t } = useI18n();
  const doneCount = session.progress.filter(
    (p) => p.phase === "done" || p.phase === "error",
  ).length;

  return (
    <div className="compare-sbs-group variant-compare-group">
      <div
        className="compare-bar variant-compare-bar"
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        <span className="compare-screen-name">
          <Sparkles />
          <span>
            {t("variants.generatingHeader", {
              done: doneCount,
              total: session.requestedCount,
            })}
          </span>
        </span>
        <Loader2 className="spin variant-bar-spinner" />
      </div>

      <div className="compare-sbs-row" style={{ gap: gapPx }}>
        {session.progress.map((item) => {
          const color =
            VARIANT_AGENT_COLORS[(item.index - 1) % VARIANT_AGENT_COLORS.length];
          const liveW =
            item.preview?.width ??
            (item.liveStream?.frameWidth
              ? item.liveStream.frameWidth
              : undefined) ??
            session.baseWidth;
          const liveH =
            item.preview?.height ??
            (item.liveStream?.frameHeight
              ? item.liveStream.frameHeight
              : undefined) ??
            session.baseHeight;
          const cardW = Math.max(1, Math.round(liveW * viewScale));
          const cardH = Math.max(1, Math.round(liveH * viewScale));
          const livePhase =
            item.phase === "done" || item.phase === "error"
              ? "rendering"
              : item.phase;
          const showLiveCanvas = Boolean(
            item.phase !== "done" &&
              item.phase !== "error" &&
              item.liveStream &&
              (item.liveStream.frameId || item.liveStream.committedFallback),
          );
          return (
            <div key={item.index} className="compare-sbs-card variant-card">
              <div
                className="compare-sbs-card-head"
                style={{ maxWidth: cardW }}
              >
                <span
                  className="variant-color-dot"
                  style={{ background: color }}
                  aria-hidden="true"
                />
                <b>{t("variants.label", { index: item.index })}</b>
                <div className="spacer" />
                {item.phase === "done" && (
                  <small className="version-badge approved">
                    <Check />
                    {t("common.ready")}
                  </small>
                )}
                {item.phase === "error" && (
                  <small className="version-badge variant-badge-error">
                    <AlertTriangle />
                    {t("variants.failedBadge")}
                  </small>
                )}
                {item.phase !== "done" && item.phase !== "error" && (
                  <span className="variant-card-status">
                    <Loader2 className="spin" />
                    <span>{shortPhaseLabel(item, t)}</span>
                  </span>
                )}
              </div>
              {item.phase === "done" && item.preview ? (
                <div
                  className="art compare-sbs-surface"
                  style={{ width: cardW, height: cardH }}
                >
                  <img
                    draggable={false}
                    src={mediaSrc(item.preview)}
                    alt={t("variants.label", { index: item.index })}
                  />
                </div>
              ) : item.phase === "error" ? (
                <div
                  className="art compare-sbs-surface"
                  style={{ width: cardW, height: cardH }}
                >
                  <div className="compare-loading-overlay variant-error-overlay">
                    <AlertTriangle />
                    <span>{item.error || t("variants.failedBadge")}</span>
                  </div>
                </div>
              ) : showLiveCanvas && item.liveStream ? (
                <LiveCanvas
                  state={item.liveStream}
                  scale={viewScale}
                  embedded
                  hideCaption
                  cursorColor={color}
                  agentLabel={`${shortAgentName(session.provider, session.modelName)} · V${item.index}`}
                  provider={session.provider}
                  modelName={session.modelName}
                  phase={livePhase}
                  statusLabel={item.statusLabel}
                />
              ) : (
                <div
                  className="art compare-sbs-surface"
                  style={{ width: cardW, height: cardH }}
                >
                  <div className="compare-loading-overlay">
                    <Loader2 className="spin" />
                    <span>{shortPhaseLabel(item, t)}</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function VariantSideBySideArt({
  session,
  viewScale,
  gapPx,
  applyingVariantId,
  onToggleVariant,
  onSwitchToSlider,
  onAdopt,
  onDiscard,
}: {
  session: VariantSessionState;
  viewScale: number;
  gapPx: number;
  applyingVariantId: string | null;
  onToggleVariant: (id: string) => void;
  onSwitchToSlider: () => void;
  onAdopt: (id: string) => void;
  onDiscard: () => void;
}) {
  const { t } = useI18n();
  const allItems = buildCompareItems(session, t);
  const visible = allItems.filter((v) =>
    session.visibleVariantIds.includes(v.id),
  );
  const cards = visible.length > 0 ? visible : allItems;
  const busy = applyingVariantId !== null;

  return (
    <div className="compare-sbs-group variant-compare-group">
      <div
        className="compare-bar side-by-side-bar variant-compare-bar"
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        <span className="compare-screen-name">
          <Sparkles />
          <span>{t("variants.compareTitle")}</span>
        </span>
        {session.failedCount > 0 && (
          <small className="version-badge variant-badge-error">
            {t("variants.readyPartial", {
              ready: session.variants.length,
              total: session.requestedCount,
            })}
          </small>
        )}
        {allItems.length >= 2 && (
          <div className="compare-version-pills">
            {allItems.map((v) => {
              const active = cards.some((c) => c.id === v.id);
              const cantRemove = active && cards.length <= 2;
              return (
                <button
                  key={v.id}
                  type="button"
                  className={
                    "compare-version-pill" + (active ? " is-active" : "")
                  }
                  aria-pressed={active}
                  disabled={cantRemove}
                  title={
                    active
                      ? cantRemove
                        ? t("variants.minTwoVariants")
                        : v.kind === "original"
                          ? t("variants.hideOriginal")
                          : t("variants.hideVariant", { index: v.index })
                      : v.kind === "original"
                        ? t("variants.addOriginal")
                        : t("variants.addVariant", { index: v.index })
                  }
                  onClick={() => onToggleVariant(v.id)}
                >
                  {v.shortLabel}
                </button>
              );
            })}
          </div>
        )}
        <div className="compare-mode-toggle" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={false}
            disabled={allItems.length < 2}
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
          disabled={busy}
          title={t("variants.discard")}
          aria-label={t("variants.discard")}
          onClick={onDiscard}
        >
          <X />
        </button>
      </div>

      <div className="compare-sbs-row" style={{ gap: gapPx }}>
        {cards.map((v) => {
          const cardW = Math.max(1, Math.round(v.width * viewScale));
          const cardH = Math.max(1, Math.round(v.height * viewScale));
          const isApplying = applyingVariantId === v.id;
          return (
            <div key={v.id} className="compare-sbs-card variant-card">
              <div
                className="compare-sbs-card-head"
                style={{ maxWidth: cardW }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <b>{v.label}</b>
                {v.kind === "original" ? (
                  <small className="version-badge">
                    {t("common.versionShort", { version: v.version })}
                  </small>
                ) : (
                  v.screenName && (
                    <span className="variant-screen-subtitle">
                      {v.screenName}
                    </span>
                  )
                )}
                <div className="spacer" />
                {v.kind === "original" ? (
                  <button
                    type="button"
                    className="variant-keep-btn"
                    disabled={busy}
                    onClick={onDiscard}
                  >
                    <span>{t("variants.keepOriginal")}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="variant-adopt-btn"
                    disabled={busy}
                    onClick={() => onAdopt(v.id)}
                  >
                    {isApplying ? <Loader2 className="spin" /> : <Check />}
                    <span>
                      {isApplying ? t("variants.adopting") : t("variants.adopt")}
                    </span>
                  </button>
                )}
              </div>
              <div
                className="art compare-sbs-surface"
                style={{ width: cardW, height: cardH }}
              >
                <img
                  draggable={false}
                  src={mediaSrc(v)}
                  alt={v.label}
                />
              </div>
              {v.kind === "variant" && v.note && (
                <p
                  className="variant-card-note"
                  style={{ maxWidth: cardW }}
                  title={v.note}
                >
                  {v.note}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function VariantSliderArt({
  session,
  viewScale,
  applyingVariantId,
  onChangeSliderPos,
  onChangePair,
  onSwitchToSideBySide,
  onAdopt,
  onDiscard,
}: {
  session: VariantSessionState;
  viewScale: number;
  applyingVariantId: string | null;
  onChangeSliderPos: (pos: number) => void;
  onChangePair: (leftId: string, rightId: string) => void;
  onSwitchToSideBySide: () => void;
  onAdopt: (id: string) => void;
  onDiscard: () => void;
}) {
  const { t } = useI18n();
  const surfaceRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);
  const [openSelect, setOpenSelect] = useState<"left" | "right" | null>(null);

  const allItems = buildCompareItems(session, t);
  const left =
    allItems.find((v) => v.id === session.sliderLeftId) ?? allItems[0];
  const right =
    allItems.find((v) => v.id === session.sliderRightId) ??
    allItems[1] ??
    allItems[0];
  const layoutW = Math.max(
    1,
    Math.round(Math.max(left.width, right.width) * viewScale),
  );
  const layoutH = Math.max(
    1,
    Math.round(Math.max(left.height, right.height) * viewScale),
  );
  const busy = applyingVariantId !== null;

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
    <div className="compare-slider-group variant-compare-group">
      <div
        className="compare-bar variant-compare-bar"
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        <span className="compare-screen-name">
          <Sparkles />
          <span>{t("variants.compareTitle")}</span>
        </span>
        <div className="compare-selects">
          <CompareVariantDropdown
            label={t("variants.leftVariant")}
            value={left.id}
            items={allItems}
            open={openSelect === "left"}
            onToggle={() =>
              setOpenSelect((prev) => (prev === "left" ? null : "left"))
            }
            onClose={() =>
              setOpenSelect((prev) => (prev === "left" ? null : prev))
            }
            onSelect={(id) => onChangePair(id, right.id)}
          />
          <button
            type="button"
            className="compare-swap-btn"
            title={t("variants.swapVariants")}
            aria-label={t("variants.swapVariants")}
            onClick={() => {
              setOpenSelect(null);
              onChangePair(right.id, left.id);
            }}
          >
            <ArrowLeftRight />
          </button>
          <CompareVariantDropdown
            label={t("variants.rightVariant")}
            value={right.id}
            items={allItems}
            open={openSelect === "right"}
            onToggle={() =>
              setOpenSelect((prev) => (prev === "right" ? null : "right"))
            }
            onClose={() =>
              setOpenSelect((prev) => (prev === "right" ? null : prev))
            }
            onSelect={(id) => onChangePair(left.id, id)}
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
          disabled={busy}
          title={t("variants.discard")}
          aria-label={t("variants.discard")}
          onClick={onDiscard}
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
        <img
          className="compare-img-base"
          draggable={false}
          src={mediaSrc(right)}
          alt={right.label}
        />
        <div
          className="compare-slider-clip"
          style={{
            clipPath: `inset(0 ${100 - session.sliderPos}% 0 0)`,
          }}
        >
          <img
            className="compare-img-top"
            draggable={false}
            src={mediaSrc(left)}
            alt={left.label}
          />
        </div>

        <span
          className="compare-corner-badge left"
          style={{
            opacity: session.sliderPos < 14 ? 0 : 1,
            transform:
              session.sliderPos < 14 ? "translateY(-4px)" : "translateY(0)",
          }}
        >
          {left.label}
        </span>
        <span
          className="compare-corner-badge right"
          style={{
            opacity: session.sliderPos > 86 ? 0 : 1,
            transform:
              session.sliderPos > 86 ? "translateY(-4px)" : "translateY(0)",
          }}
        >
          {right.label}
        </span>

        <div
          className="compare-divider-track"
          style={{ left: `${session.sliderPos}%` }}
        >
          <div className="compare-divider-line" />
          <div
            className="compare-divider-handle"
            role="slider"
            tabIndex={0}
            aria-label={t("compare.sliderHandleAria")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(session.sliderPos)}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") {
                e.preventDefault();
                onChangeSliderPos(
                  Math.max(0, session.sliderPos - (e.shiftKey ? 10 : 2)),
                );
              } else if (e.key === "ArrowRight") {
                e.preventDefault();
                onChangeSliderPos(
                  Math.min(100, session.sliderPos + (e.shiftKey ? 10 : 2)),
                );
              }
            }}
          >
            <ChevronsLeftRight />
          </div>
        </div>
      </div>

      <div
        className="variant-slider-actions"
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        {left.kind === "original" ? (
          <button
            type="button"
            className="variant-keep-btn"
            disabled={busy}
            onClick={onDiscard}
          >
            <span>{t("variants.keepOriginalLong")}</span>
          </button>
        ) : (
          <button
            type="button"
            className="variant-adopt-btn"
            disabled={busy}
            onClick={() => onAdopt(left.id)}
          >
            {applyingVariantId === left.id ? (
              <Loader2 className="spin" />
            ) : (
              <Check />
            )}
            <span>
              {applyingVariantId === left.id
                ? t("variants.adopting")
                : t("variants.adoptNumber", { index: left.index })}
            </span>
          </button>
        )}
        {right.id !== left.id &&
          (right.kind === "original" ? (
            <button
              type="button"
              className="variant-keep-btn"
              disabled={busy}
              onClick={onDiscard}
            >
              <span>{t("variants.keepOriginalLong")}</span>
            </button>
          ) : (
            <button
              type="button"
              className="variant-adopt-btn"
              disabled={busy}
              onClick={() => onAdopt(right.id)}
            >
              {applyingVariantId === right.id ? (
                <Loader2 className="spin" />
              ) : (
                <Check />
              )}
              <span>
                {applyingVariantId === right.id
                  ? t("variants.adopting")
                  : t("variants.adoptNumber", { index: right.index })}
              </span>
            </button>
          ))}
      </div>
    </div>
  );
}
