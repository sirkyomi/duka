import { useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronRight, RefreshCw, Settings } from "lucide-react";
import { useI18n } from "./i18n";
import {
  ModelIcon,
  providerMeta,
  providers,
  type Model,
  type Provider,
} from "./ProviderIcons";
import type { ProviderState } from "./SettingsDialog";

type Props = {
  providerStates: Record<Provider, ProviderState>;
  activeProvider: Provider;
  activeModel?: Model;
  activeEffort: string;
  effortLabel: (e: string) => string;
  busy: boolean;
  refreshing: boolean;
  onSelect: (provider: Provider, model: Model, effort?: string) => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
};

type HoveredModel = {
  provider: Provider;
  model: Model;
  top: number;
  flipLeft: boolean;
};

export function ModelPicker({
  providerStates,
  activeProvider,
  activeModel,
  activeEffort,
  effortLabel,
  busy,
  refreshing,
  onSelect,
  onRefresh,
  onOpenSettings,
}: Props) {
  const { t } = useI18n();
  const pickerRef = useRef<HTMLElement>(null);
  const rowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const submenuRef = useRef<HTMLDivElement>(null);
  const [hoveredModel, setHoveredModel] = useState<HoveredModel | null>(null);

  const hasEnabled = providers.some((p) => providerStates[p].enabled);
  const visibleGroups = providers
    .map((p) => ({
      provider: p,
      models:
        providerStates[p].enabled && providerStates[p].status === "connected"
          ? providerStates[p].models
          : [],
    }))
    .filter((group) => group.models.length > 0);

  function showSubmenu(
    el: HTMLElement,
    provider: Provider,
    model: Model,
  ) {
    if (model.efforts.length <= 1) {
      setHoveredModel(null);
      return;
    }
    const pickerEl = pickerRef.current;
    if (!pickerEl) return;
    const pickerRect = pickerEl.getBoundingClientRect();
    const rowRect = el.getBoundingClientRect();
    const top = Math.max(8, rowRect.top - pickerRect.top - 6);
    const flipLeft = pickerRect.right + 165 >= window.innerWidth;
    setHoveredModel({ provider, model, top, flipLeft });
  }

  const flatModels = visibleGroups.flatMap(({ provider, models }) =>
    models.map((model) => ({ provider, model, key: `${provider}:${model.id}` })),
  );

  function handleRowKeyDown(
    e: KeyboardEvent<HTMLButtonElement>,
    provider: Provider,
    model: Model,
    index: number,
  ) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = flatModels[(index + 1) % flatModels.length];
      if (next) rowRefs.current.get(next.key)?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev =
        flatModels[(index - 1 + flatModels.length) % flatModels.length];
      if (prev) rowRefs.current.get(prev.key)?.focus();
    } else if (e.key === "ArrowRight" && model.efforts.length > 1) {
      e.preventDefault();
      showSubmenu(e.currentTarget, provider, model);
      window.requestAnimationFrame(() => {
        submenuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
      });
    } else if (e.key === "Escape" && hoveredModel) {
      e.preventDefault();
      e.stopPropagation();
      setHoveredModel(null);
    }
  }

  function handleSubmenuKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!hoveredModel) return;
    const buttons = Array.from(
      submenuRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [],
    );
    const currentIdx = buttons.indexOf(
      document.activeElement as HTMLButtonElement,
    );
    if (e.key === "ArrowDown") {
      e.preventDefault();
      buttons[(currentIdx + 1) % buttons.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      buttons[(currentIdx - 1 + buttons.length) % buttons.length]?.focus();
    } else if (e.key === "ArrowLeft" || e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      const parentKey = `${hoveredModel.provider}:${hoveredModel.model.id}`;
      setHoveredModel(null);
      rowRefs.current.get(parentKey)?.focus();
    }
  }

  return (
    <section
      className="popup picker"
      ref={pickerRef}
      aria-label={t("modelPicker.aria")}
      onMouseLeave={() => setHoveredModel(null)}
    >
      <div className="picker-head">
        <span>{t("modelPicker.title")}</span>
        <div className="picker-head-actions">
          <button
            type="button"
            className="picker-icon-btn"
            title={t("modelPicker.refresh")}
            aria-label={t("modelPicker.refresh")}
            disabled={busy || refreshing || !hasEnabled}
            onClick={onRefresh}
          >
            <RefreshCw className={refreshing ? "spin" : undefined} />
          </button>
        </div>
      </div>

      <div className="picker-list">
        {visibleGroups.length === 0 ? (
          <div className="picker-empty">
            <p>{t("modelPicker.empty")}</p>
            <button type="button" onClick={onOpenSettings}>
              {t("common.openSettings")}
            </button>
          </div>
        ) : (
          visibleGroups.map(({ provider, models }) => (
            <div key={provider} className="picker-group">
              <div className="picker-subheading">
                {providerMeta[provider].subheading}
              </div>
              {models.map((m) => {
                const isActive =
                  activeProvider === provider && activeModel?.id === m.id;
                const displayEffort = isActive
                  ? activeEffort
                  : m.efforts.includes(m.standard)
                    ? m.standard
                    : m.efforts[0] || "";
                const hasEfforts = m.efforts.length > 1;
                const isSubmenuOpen =
                  hoveredModel?.provider === provider &&
                  hoveredModel.model.id === m.id;

                const flatIdx = flatModels.findIndex(
                  (entry) => entry.key === `${provider}:${m.id}`,
                );
                const rowKey = `${provider}:${m.id}`;

                return (
                  <button
                    ref={(el) => {
                      if (el) rowRefs.current.set(rowKey, el);
                      else rowRefs.current.delete(rowKey);
                    }}
                    type="button"
                    key={rowKey}
                    className={`picker-row${isSubmenuOpen ? " submenu-open" : ""}`}
                    disabled={busy}
                    aria-pressed={isActive}
                    aria-haspopup={hasEfforts ? "menu" : undefined}
                    aria-expanded={hasEfforts ? isSubmenuOpen : undefined}
                    onMouseEnter={(e) =>
                      showSubmenu(e.currentTarget, provider, m)
                    }
                    onFocus={(e) => showSubmenu(e.currentTarget, provider, m)}
                    onKeyDown={(e) => handleRowKeyDown(e, provider, m, flatIdx)}
                    onClick={() =>
                      onSelect(provider, m, isActive ? activeEffort : undefined)
                    }
                  >
                    <ModelIcon
                      provider={provider}
                      modelId={m.id}
                      modelName={m.name}
                    />
                    <span className="picker-model-name">
                      {m.name.replace(/^OpenCode \/ /, "")}
                    </span>
                    {displayEffort && (
                      <span className="picker-effort">
                        {effortLabel(displayEffort)}
                      </span>
                    )}
                    <span className="picker-trailing" aria-hidden="true">
                      {isActive ? (
                        <Check className="picker-check" />
                      ) : hasEfforts ? (
                        <ChevronRight className="picker-chevron" />
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>

      {hoveredModel && (
        <div
          ref={submenuRef}
          className={`effort-submenu${hoveredModel.flipLeft ? " flip-left" : ""}`}
          style={{ top: hoveredModel.top }}
          role="menu"
          aria-label={t("effort.label")}
          onKeyDown={handleSubmenuKeyDown}
        >
          <div className="picker-subheading">{t("effort.label")}</div>
          {hoveredModel.model.efforts.map((e) => {
            const isSelected =
              activeProvider === hoveredModel.provider &&
              activeModel?.id === hoveredModel.model.id &&
              activeEffort === e;
            return (
              <button
                type="button"
                key={e}
                role="menuitemradio"
                aria-checked={isSelected}
                className="effort-option"
                disabled={busy}
                onClick={() =>
                  onSelect(hoveredModel.provider, hoveredModel.model, e)
                }
              >
                <span>{effortLabel(e)}</span>
                {isSelected && <Check className="picker-check" />}
              </button>
            );
          })}
        </div>
      )}

      <div className="picker-footer">
        <button type="button" onClick={onOpenSettings}>
          <Settings />
          {t("modelPicker.manageProviders")}
        </button>
      </div>
    </section>
  );
}
