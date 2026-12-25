import { useState, type KeyboardEvent, type RefObject } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Globe,
  Keyboard,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  Wand2,
  X,
} from "lucide-react";
import {
  useI18n,
  type LanguagePreference,
  type TranslationKey,
} from "./i18n";
import { LanguageDropdown } from "./LanguageDropdown";
import {
  ProviderIcon,
  providerMeta,
  providers,
  type Model,
  type Provider,
} from "./ProviderIcons";
import type { SettingsTab, SystemStatus } from "./types";

export type ProviderStatus =
  | "idle"
  | "checking"
  | "connected"
  | "needs-login"
  | "error";

export type ProviderState = {
  enabled: boolean;
  status: ProviderStatus;
  models: Model[];
  error?: string;
  needsInstall?: boolean;
};

type Props = {
  dialogRef: RefObject<HTMLDialogElement | null>;
  activeTab: SettingsTab;
  onTabChange: (tab: SettingsTab) => void;
  providerStates: Record<Provider, ProviderState>;
  systemStatus: SystemStatus | null;
  systemLoading: boolean;
  installingSystem: boolean;
  adaptiveExportDefault: boolean;
  onAdaptiveExportDefaultChange: (value: boolean) => void;
  fullAgentAccess: boolean;
  onFullAgentAccessChange: (value: boolean) => void;
  busy: boolean;
  isDesktop: boolean;
  onToggleProvider: (provider: Provider, enabled: boolean) => void;
  onLoginProvider: (provider: Provider) => void;
  onRefreshProvider: (provider: Provider) => void;
  onRefreshSystem: () => void;
  onInstallSystem: (installGlobalSkill: boolean) => void;
  onLaunchWizard: () => void;
};

const tabs: { key: SettingsTab; labelKey: TranslationKey }[] = [
  { key: "providers", labelKey: "settings.tab.providers" },
  { key: "system", labelKey: "settings.tab.system" },
  { key: "general", labelKey: "settings.tab.general" },
];

const shortcuts: { keysKey: TranslationKey; descKey: TranslationKey }[] = [
  { keysKey: "shortcut.select.keys", descKey: "shortcut.select.desc" },
  { keysKey: "shortcut.pan.keys", descKey: "shortcut.pan.desc" },
  { keysKey: "shortcut.spacePan.keys", descKey: "shortcut.spacePan.desc" },
  { keysKey: "shortcut.fitAll.keys", descKey: "shortcut.fitAll.desc" },
  { keysKey: "shortcut.sidebar.keys", descKey: "shortcut.sidebar.desc" },
  { keysKey: "shortcut.settings.keys", descKey: "shortcut.settings.desc" },
  { keysKey: "shortcut.undo.keys", descKey: "shortcut.undo.desc" },
  { keysKey: "shortcut.redo.keys", descKey: "shortcut.redo.desc" },
  { keysKey: "shortcut.send.keys", descKey: "shortcut.send.desc" },
  { keysKey: "shortcut.newline.keys", descKey: "shortcut.newline.desc" },
  { keysKey: "shortcut.esc.keys", descKey: "shortcut.esc.desc" },
];

function CopyMini({ text, label }: { text: string; label: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {}
  }

  return (
    <button
      type="button"
      className="copy-mini-btn"
      aria-label={
        copied
          ? t("common.copiedLabel", { label })
          : t("common.copyLabel", { label })
      }
      title={copied ? t("common.copied") : t("common.copy")}
      onClick={() => void copy()}
    >
      {copied ? <Check /> : <Copy />}
      <span>{copied ? t("common.copied") : t("common.copy")}</span>
    </button>
  );
}

export function SettingsDialog({
  dialogRef,
  activeTab,
  onTabChange,
  providerStates,
  systemStatus,
  systemLoading,
  installingSystem,
  adaptiveExportDefault,
  onAdaptiveExportDefaultChange,
  fullAgentAccess,
  onFullAgentAccessChange,
  busy,
  isDesktop,
  onToggleProvider,
  onLoginProvider,
  onRefreshProvider,
  onRefreshSystem,
  onInstallSystem,
  onLaunchWizard,
}: Props) {
  const { t, preference, setPreference, systemLocale, availableLocales } =
    useI18n();
  function handleTabKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const idx = tabs.findIndex((t) => t.key === activeTab);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      onTabChange(tabs[(idx + 1) % tabs.length].key);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onTabChange(tabs[(idx - 1 + tabs.length) % tabs.length].key);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="settings-dialog"
      aria-labelledby="settings-dialog-title"
    >
      <div className="settings-head">
        <h2 id="settings-dialog-title">{t("settings.title")}</h2>
        <button
          type="button"
          aria-label={t("settings.closeAria")}
          onClick={() => dialogRef.current?.close()}
        >
          <X />
        </button>
      </div>

      <div
        className="settings-tabs"
        role="tablist"
        aria-label={t("settings.tabsAria")}
        onKeyDown={handleTabKeyDown}
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              className={isActive ? "is-active" : ""}
              onClick={() => onTabChange(tab.key)}
            >
              {tab.key === "providers" && <Sparkles />}
              {tab.key === "system" && <Cpu />}
              {tab.key === "general" && <SlidersHorizontal />}
              <span>{t(tab.labelKey)}</span>
            </button>
          );
        })}
      </div>

      <div className="settings-body" role="tabpanel">
        <div key={activeTab} className="settings-tab-pane">
        {activeTab === "providers" && (
          <>
            <p className="settings-hint">{t("settings.providers.hint")}</p>
            <div className="provider-cards">
              {providers.map((p) => {
                const meta = providerMeta[p];
                const state = providerStates[p];
                const probe = systemStatus?.providers[p];
                const cliInstalled = probe?.cliInstalled ?? false;
                const showVendor = meta.subheading !== meta.label;
                const modelCount = state.models.length;

                return (
                  <div
                    className={`provider-card compact${state.enabled ? " is-enabled" : ""}`}
                    key={p}
                  >
                    <div className="provider-card-main">
                      <div className="provider-card-icon">
                        <ProviderIcon provider={p} />
                      </div>
                      <div className="provider-card-info">
                        <div className="provider-card-title">
                          <b>{meta.label}</b>
                          {showVendor && (
                            <span className="provider-vendor">
                              {meta.subheading}
                            </span>
                          )}
                          {probe && (
                            <span
                              className={`cli-badge ${cliInstalled ? "is-found" : "is-missing"}`}
                            >
                              {cliInstalled
                                ? probe.managedByDuka
                                  ? t("provider.cliManaged")
                                  : t("provider.cliDetected")
                                : t("provider.cliMissing")}
                            </span>
                          )}
                        </div>
                        <div className="provider-card-status">
                          {!state.enabled ? (
                            <span className="status-inline is-muted">
                              {t("provider.disabled")}
                            </span>
                          ) : state.status === "checking" ? (
                            <span className="status-inline is-muted">
                              <Loader2 className="spin" />
                              {t("provider.checking")}
                            </span>
                          ) : state.status === "connected" ? (
                            <span className="status-inline is-success">
                              <CheckCircle2 />
                              {modelCount === 1
                                ? t("provider.signedInCountOne")
                                : t("provider.signedInCount", {
                                    count: modelCount,
                                  })}
                            </span>
                          ) : state.status === "needs-login" ? (
                            <span className="status-inline is-warn">
                              <AlertTriangle />
                              {t("provider.needsLogin")}
                            </span>
                          ) : state.status === "error" ? (
                            <span
                              className="status-inline is-danger"
                              title={state.error}
                            >
                              <AlertTriangle />
                              {state.error || t("provider.unavailable")}
                            </span>
                          ) : (
                            <span className="status-inline is-muted">
                              {t("provider.preparing")}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="provider-card-controls">
                        {state.enabled && state.status === "connected" && (
                          <button
                            type="button"
                            className="provider-refresh"
                            title={t("settings.providers.refreshModels")}
                            aria-label={t("provider.refreshAria", {
                              name: meta.label,
                            })}
                            disabled={busy}
                            onClick={() => onRefreshProvider(p)}
                          >
                            <RefreshCw />
                          </button>
                        )}
                        <label
                          className="switch"
                          title={
                            state.enabled
                              ? t("provider.disableAria", { name: meta.label })
                              : t("provider.enableAria", { name: meta.label })
                          }
                        >
                          <input
                            type="checkbox"
                            role="switch"
                            aria-label={t("provider.enableAria", {
                              name: meta.label,
                            })}
                            checked={state.enabled}
                            disabled={busy || state.status === "checking"}
                            onChange={(e) =>
                              onToggleProvider(p, e.target.checked)
                            }
                          />
                          <span />
                        </label>
                      </div>
                    </div>

                    {((state.enabled &&
                      (state.status === "needs-login" ||
                        state.status === "error")) ||
                      (probe && !cliInstalled)) && (
                      <div className="provider-card-footer">
                        {probe && !cliInstalled && meta.installCommand && (
                          <div className="install-cmd-box">
                            <code>{meta.installCommand}</code>
                            <CopyMini
                              text={meta.installCommand}
                              label={t("provider.installCmdLabel", {
                                name: meta.label,
                              })}
                            />
                          </div>
                        )}
                        {probe && !cliInstalled && !meta.installCommand && (
                          <span className="provider-hint-inline">
                            {probe.installHint}
                          </span>
                        )}
                        <div className="provider-card-actions">
                          {p === "Codex" &&
                            probe &&
                            !cliInstalled &&
                            probe.canAutoInstall && (
                              <button
                                type="button"
                                className="btn-primary btn-sm"
                                disabled={busy}
                                onClick={() => onLoginProvider("Codex")}
                              >
                                {t("provider.installAndSignIn")}
                              </button>
                            )}
                          {state.enabled && state.status === "needs-login" && (
                            <button
                              type="button"
                              className="btn-primary btn-sm"
                              disabled={busy}
                              onClick={() => onLoginProvider(p)}
                            >
                              {p === "Codex" && state.needsInstall
                                ? t("provider.installAndSignIn")
                                : t("common.signIn")}
                            </button>
                          )}
                          {state.enabled && state.status === "error" && (
                            <>
                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                disabled={busy}
                                onClick={() => onRefreshProvider(p)}
                              >
                                {t("provider.checkAgain")}
                              </button>
                              {meta.supportsLogin && (
                                <button
                                  type="button"
                                  className="btn-primary btn-sm"
                                  disabled={busy}
                                  onClick={() => onLoginProvider(p)}
                                >
                                  {t("common.signIn")}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {activeTab === "system" && (
          <div className="settings-system">
            <p className="settings-hint">{t("settings.system.hint")}</p>
            <div className="system-cards">
              <div className="system-card compact">
                <div className="system-card-icon">
                  <Cpu />
                </div>
                <div className="system-card-body">
                  <div className="system-card-title">
                    <b>{t("settings.system.engineTitle")}</b>
                    {systemStatus?.engine.ready &&
                    systemStatus.engine.installedInShared ? (
                      <span className="status-pill is-success">
                        <CheckCircle2 />
                        {t("common.ready")}
                      </span>
                    ) : systemStatus?.engine.ready ? (
                      <span className="status-pill is-warn">
                        <Clock />
                        {t("settings.system.notSynced")}
                      </span>
                    ) : (
                      <span className="status-pill is-muted">
                        {isDesktop
                          ? t("common.unchecked")
                          : t("common.preview")}
                      </span>
                    )}
                  </div>
                  <p className="system-card-desc">
                    {systemStatus
                      ? t("settings.system.engineDetails", {
                          protocol: systemStatus.engine.protocol ?? "–",
                          revision: systemStatus.engine.revision || "local",
                          source: systemStatus.engine.source,
                        })
                      : t("settings.system.engineFallback")}
                  </p>
                  {systemStatus?.engine.path && (
                    <div className="system-path-row">
                      <code title={systemStatus.engine.path}>
                        {systemStatus.engine.path}
                      </code>
                      <CopyMini
                        text={systemStatus.engine.path}
                        label={t("settings.system.enginePath")}
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="system-card compact">
                <div className="system-card-icon">
                  <Sparkles />
                </div>
                <div className="system-card-body">
                  <div className="system-card-title">
                    <b>{t("settings.system.skillTitle")}</b>
                    {systemStatus?.skill.globalRelation === "newer" ? (
                      <span className="status-pill is-success">
                        <CheckCircle2 />
                        {systemStatus.skill.globalVersion
                          ? t("settings.system.globalNewer", {
                              version: systemStatus.skill.globalVersion,
                            })
                          : t("settings.system.globalNewerSimple")}
                      </span>
                    ) : systemStatus?.skill.globalInstalled &&
                      systemStatus.skill.globalRelation === "modified" ? (
                      <span className="status-pill is-warn">
                        <Clock />
                        {t("settings.system.globalModified")}
                      </span>
                    ) : systemStatus?.skill.globalInstalled &&
                      systemStatus.skill.globalUpToDate ? (
                      <span className="status-pill is-success">
                        <CheckCircle2 />
                        {t("settings.system.globalCurrent")}
                      </span>
                    ) : systemStatus?.skill.globalInstalled ? (
                      <span className="status-pill is-warn">
                        <Clock />
                        {t("settings.system.updateAvailable")}
                      </span>
                    ) : systemStatus?.skill.bundledReady ? (
                      <span className="status-pill is-muted">
                        {t("settings.system.internalOnly")}
                      </span>
                    ) : (
                      <span className="status-pill is-muted">
                        {isDesktop
                          ? t("common.unchecked")
                          : t("common.preview")}
                      </span>
                    )}
                  </div>
                  <p className="system-card-desc">
                    {systemStatus
                      ? systemStatus.skill.activeVersion
                        ? t("settings.system.skillDetailsVersion", {
                            version: systemStatus.skill.activeVersion,
                            count: systemStatus.skill.referenceCount,
                            source: systemStatus.skill.activeSource,
                          })
                        : t("settings.system.skillDetails", {
                            count: systemStatus.skill.referenceCount,
                            source: systemStatus.skill.activeSource,
                          })
                      : t("settings.system.skillFallback")}
                  </p>
                  {systemStatus?.skill.globalPath && (
                    <div className="system-path-row">
                      <code title={systemStatus.skill.globalPath}>
                        {systemStatus.skill.globalPath}
                      </code>
                      <CopyMini
                        text={systemStatus.skill.globalPath}
                        label={t("settings.system.globalSkillPath")}
                      />
                    </div>
                  )}
                  {isDesktop &&
                    systemStatus?.skill.globalRelation !== "newer" &&
                    (!systemStatus?.skill.globalInstalled ||
                      !systemStatus.skill.globalUpToDate) && (
                      <div className="system-card-action-row">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          disabled={busy || installingSystem}
                          onClick={() => onInstallSystem(true)}
                        >
                          {installingSystem ? (
                            <>
                              <Loader2 className="spin" />
                              <span>{t("settings.system.installing")}</span>
                            </>
                          ) : systemStatus?.skill.globalInstalled ? (
                            t("settings.system.updateGlobal")
                          ) : (
                            t("settings.system.installGlobal")
                          )}
                        </button>
                      </div>
                    )}
                </div>
              </div>

              <div className="system-card compact">
                <div className="system-card-icon">
                  <Terminal />
                </div>
                <div className="system-card-body">
                  <div className="system-card-title">
                    <b>{t("settings.system.cliTitle")}</b>
                    {systemStatus?.cli.installed ? (
                      <span className="status-pill is-success">
                        <CheckCircle2 />
                        {t("settings.system.installed")}
                      </span>
                    ) : (
                      <span className="status-pill is-muted">
                        {isDesktop ? t("common.pending") : t("common.preview")}
                      </span>
                    )}
                  </div>
                  <p className="system-card-desc">
                    {t("settings.system.cliDesc")}
                  </p>
                  {systemStatus?.cli.path && (
                    <div className="system-path-row">
                      <code title={systemStatus.cli.path}>
                        {systemStatus.cli.path}
                      </code>
                      <CopyMini
                        text={systemStatus.cli.path}
                        label={t("settings.system.cliPath")}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="settings-system-actions">
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={busy || systemLoading || !isDesktop}
                onClick={onRefreshSystem}
              >
                <RefreshCw className={systemLoading ? "spin" : undefined} />
                <span>{t("settings.system.recheck")}</span>
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={busy || installingSystem || !isDesktop}
                onClick={() =>
                  onInstallSystem(
                    Boolean(
                      systemStatus?.skill.globalInstalled &&
                        systemStatus.skill.globalRelation !== "newer",
                    ),
                  )
                }
              >
                <span>{t("settings.system.syncComponents")}</span>
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={busy || installingSystem}
                onClick={() => {
                  dialogRef.current?.close();
                  onLaunchWizard();
                }}
              >
                <Wand2 />
                <span>{t("settings.system.launchWizard")}</span>
              </button>
            </div>
          </div>
        )}

        {activeTab === "general" && (
          <div className="settings-general">
            <div className="settings-group">
              <h3>
                <Globe />
                <span>{t("settings.general.language")}</span>
              </h3>
              <div className="settings-select-row">
                <div>
                  <b>{t("settings.general.languageTitle")}</b>
                  <span>{t("settings.general.languageDesc")}</span>
                </div>
                <LanguageDropdown
                  value={preference}
                  systemLocale={systemLocale}
                  availableLocales={availableLocales}
                  ariaLabel={t("settings.general.languageAria")}
                  onChange={(next: LanguagePreference) => setPreference(next)}
                />
              </div>
            </div>

            <div className="settings-group">
              <h3>{t("settings.general.agent")}</h3>
              <label className="settings-toggle-row">
                <div>
                  <b>{t("settings.general.fullAccessTitle")}</b>
                  <span>{t("settings.general.fullAccessDesc")}</span>
                </div>
                <span className="switch">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={fullAgentAccess}
                    onChange={(e) =>
                      onFullAgentAccessChange(e.target.checked)
                    }
                  />
                  <span />
                </span>
              </label>
            </div>

            <div className="settings-group">
              <h3>{t("settings.general.export")}</h3>
              <label className="settings-toggle-row">
                <div>
                  <b>{t("settings.general.adaptiveTitle")}</b>
                  <span>{t("settings.general.adaptiveDesc")}</span>
                </div>
                <span className="switch">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={adaptiveExportDefault}
                    onChange={(e) =>
                      onAdaptiveExportDefaultChange(e.target.checked)
                    }
                  />
                  <span />
                </span>
              </label>
            </div>

            <div className="settings-group">
              <h3>
                <Keyboard />
                <span>{t("settings.general.shortcuts")}</span>
              </h3>
              <dl className="shortcut-list">
                {shortcuts.map((s) => (
                  <div key={s.keysKey} className="shortcut-row">
                    <dt>
                      <kbd>{t(s.keysKey)}</kbd>
                    </dt>
                    <dd>{t(s.descKey)}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="settings-version-meta">
              <span>{t("settings.general.appName")}</span>
              <span>{t("settings.general.version", { version: "0.8.0" })}</span>
            </div>
          </div>
        )}
        </div>
      </div>

      <div className="settings-footer">
        <button
          type="button"
          className="btn-primary"
          onClick={() => dialogRef.current?.close()}
        >
          {t("common.done")}
        </button>
      </div>
    </dialog>
  );
}
