import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Monitor } from "lucide-react";
import { renderNodeToContext } from "../../../engine/renderer";
import { useI18n } from "./i18n";
import type { AgentPhase } from "./ChatPanel";
import type { LiveStreamState } from "./liveStream";

type Props = {
  state: LiveStreamState;
  scale: number;
  offset?: { x: number; y: number };
  embedded?: boolean;
  hideCaption?: boolean;
  cursorColor?: string;
  agentLabel?: string;
  provider: string;
  modelName?: string;
  phase: AgentPhase;
  statusLabel: string;
};

export function shortAgentName(provider: string, modelName?: string): string {
  if (provider === "Claude Code") return "Claude";
  if (provider === "Google") return "Gemini";
  if (provider === "Codex") return "Codex";
  if (provider === "OpenCode") {
    if (modelName) {
      return modelName.replace(/^OpenCode\s*\/\s*/, "").split(/\s+/)[0] || "OpenCode";
    }
    return "OpenCode";
  }
  return provider || "Agent";
}

export function LiveCanvas({
  state,
  scale,
  offset = { x: 0, y: 0 },
  embedded = false,
  hideCaption = false,
  cursorColor = "#a73120",
  agentLabel,
  provider,
  modelName,
  phase,
}: Props) {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [fontReadyTick, setFontReadyTick] = useState(0);
  const [imgTick, setImgTick] = useState(0);

  const hasLiveFrame = Boolean(state.doc && state.frameId && state.layout);
  const width = hasLiveFrame
    ? state.frameWidth
    : (state.committedFallback?.width ?? 0);
  const height = hasLiveFrame
    ? state.frameHeight
    : (state.committedFallback?.height ?? 0);

  useEffect(() => {
    let alive = true;
    document.fonts?.ready
      .then(() => {
        if (alive) setFontReadyTick((t) => t + 1);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Preload embedded image layers found in the live document.
  useEffect(() => {
    if (!state.doc) return;
    const cache = imageCacheRef.current;
    for (const node of Object.values(state.doc.nodes)) {
      if (node.type === "image" && node.src && !cache.has(node.src)) {
        const img = new Image();
        img.onload = () => setImgTick((t) => t + 1);
        img.onerror = () => {};
        img.src = node.src;
        cache.set(node.src, img);
      }
    }
  }, [state.doc, state.renderTick]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !state.doc || !state.frameId || !state.layout) return;
    if (width <= 0 || height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, targetW, targetH);

    const frameNode = state.doc.nodes[state.frameId];
    const hasRootFill =
      frameNode && "fills" in frameNode && Array.isArray(frameNode.fills)
        ? frameNode.fills.length > 0
        : false;
    if (!hasRootFill) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, targetW, targetH);
    }

    ctx.scale(dpr, dpr);
    ctx.translate(-state.frameOffsetX, -state.frameOffsetY);
    renderNodeToContext(
      ctx,
      state.doc,
      state.frameId,
      state.layout,
      1,
      imageCacheRef.current,
    );
    ctx.restore();
  }, [
    state.doc,
    state.frameId,
    state.layout,
    state.frameOffsetX,
    state.frameOffsetY,
    state.renderTick,
    width,
    height,
    fontReadyTick,
    imgTick,
  ]);

  if (width <= 0 || height <= 0) return null;

  const invScale = 1 / Math.max(scale, 0.05);
  const pillLabel =
    phase === "rendering"
      ? t("live.rendering")
      : phase === "reviewing" && state.round >= 2
        ? t("live.roundRefining", { round: state.round })
        : state.opCount > 0
          ? state.opCount === 1
            ? t("live.elementOne")
            : t("live.elementMany", { count: state.opCount })
          : t("live.creating");

  const latestHighlightKey =
    state.highlights.length > 0
      ? state.highlights[state.highlights.length - 1].key
      : -1;

  const agentName = agentLabel ?? shortAgentName(provider, modelName);
  const cursorPaused = phase === "reviewing" || phase === "rendering";

  const artStyle = (
    embedded
      ? {
          width,
          height,
          transform: `scale(${scale})`,
          transformOrigin: "0 0",
          "--art-scale": String(scale),
          "--inv-scale": String(invScale),
          "--cursor-color": cursorColor,
        }
      : {
          width,
          height,
          transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
          "--art-scale": String(scale),
          "--inv-scale": String(invScale),
          "--cursor-color": cursorColor,
        }
  ) as unknown as CSSProperties;

  const fallbackSrc = state.committedFallback
    ? state.committedFallback.svg
      ? "data:image/svg+xml;base64," + state.committedFallback.svg
      : "data:image/png;base64," + state.committedFallback.png
    : null;

  const content = (
    <div className="art live-art" style={artStyle}>
      {!hideCaption && (
        <div className="caption live-caption">
          <span className="live-caption-name">
            <Monitor />
            {state.screenName || t("live.defaultScreen")}
          </span>
          <span className="stream-live-pill">
            <span className="agent-pulse" aria-hidden="true" />
            <span>{pillLabel}</span>
          </span>
          <span>
            {width} × {height}
          </span>
        </div>
      )}

      {hasLiveFrame ? (
        <canvas ref={canvasRef} className="stream-canvas" />
      ) : (
        fallbackSrc && (
          <img
            draggable={false}
            src={fallbackSrc}
            alt={state.screenName || "Screen"}
          />
        )
      )}

      <div className="stream-highlights" aria-hidden="true">
        {state.highlights.map((h) => {
          const isLatest = h.key === latestHighlightKey;
          return (
            <div
              key={h.key}
              className={`stream-highlight op-${h.action}${isLatest ? " is-latest" : ""}`}
              style={{
                left: h.x,
                top: h.y,
                width: Math.max(4, h.width),
                height: Math.max(4, h.height),
              }}
            >
              {isLatest && (
                <>
                  <span className="sh-corner tl" />
                  <span className="sh-corner tr" />
                  <span className="sh-corner bl" />
                  <span className="sh-corner br" />
                </>
              )}
            </div>
          );
        })}
      </div>

      {state.cursor?.visible && (
        <div
          className={`agent-cursor${cursorPaused ? " is-paused" : ""}`}
          aria-hidden="true"
          style={{
            transform: `translate3d(${state.cursor.x}px, ${state.cursor.y}px, 0) scale(${invScale})`,
            transformOrigin: "0 0",
          }}
        >
          <span key={state.cursor.pulseKey} className="agent-cursor-ripple" />
          <svg
            className="agent-cursor-arrow"
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
          >
            <path
              d="M3.2 2.2L16.8 9.2L10.2 11.1L7.8 17.6L3.2 2.2Z"
              fill={cursorColor}
              stroke="#ffffff"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
          </svg>
          <div
            className={`agent-cursor-tag${state.cursor.flipLeft ? " flip-left" : ""}`}
          >
            <span
              className="agent-cursor-dot"
              style={{ background: cursorColor }}
              aria-hidden="true"
            />
            <strong>{agentName}</strong>
            {state.cursor.label && (
              <>
                <span className="agent-cursor-sep">·</span>
                <span className="agent-cursor-label">{state.cursor.label}</span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );

  if (embedded) {
    return (
      <div
        className="live-art-slot"
        style={{
          width: Math.max(1, Math.round(width * scale)),
          height: Math.max(1, Math.round(height * scale)),
          position: "relative",
        }}
      >
        {content}
      </div>
    );
  }

  return content;
}

export function StreamDraftPlaceholder({
  statusLabel,
}: {
  statusLabel: string;
}) {
  const { t } = useI18n();
  return (
    <div className="stream-blank">
      <div className="stream-blank-badge">
        <span className="agent-pulse" aria-hidden="true" />
        <span>{t("live.badge")}</span>
      </div>
      <h2>{t("live.drafting")}</h2>
      <p>{statusLabel || t("live.waitingFirst")}</p>
    </div>
  );
}
