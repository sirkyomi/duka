import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  FolderOpen,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import mark from "../mark.svg";
import {
  LOCALE_REGISTRY,
  useI18n,
  type LanguagePreference,
  type TranslationKey,
} from "./i18n";
import {
  ProviderIcon,
  providerMeta,
  providers,
  type Model,
  type Provider,
} from "./ProviderIcons";
import type { ProviderState } from "./SettingsDialog";
import type { SystemStatus } from "./types";

type WizardStep = 0 | 1 | 2 | 3;

const stepLabelKeys: readonly TranslationKey[] = [
  "wizard.step.welcome",
  "wizard.step.system",
  "wizard.step.providers",
  "wizard.step.ready",
];

type Props = {
  open: boolean;
  mode: "page" | "modal";
  systemStatus: SystemStatus | null;
  systemLoading: boolean;
  installingSystem: boolean;
  systemError: string;
  providerStates: Record<Provider, ProviderState>;
  activeProvider: Provider;
  activeModel?: Model;
  busy: boolean;
  isDesktop: boolean;
  onRefreshSystem: () => Promise<void>;
  onInstallSystem: (installGlobalSkill: boolean) => Promise<boolean>;
  onToggleProvider: (provider: Provider, enabled: boolean) => void;
  onLoginProvider: (provider: Provider) => void;
  onRefreshProvider: (provider: Provider) => void;
  onComplete: (action?: "new" | "open" | "home") => void;
  onDismiss: () => void;
};

function CopyButton({
  text,
  label,
}: {
  text: string;
  label: string;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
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
      onClick={() => void handleCopy()}
    >
      {copied ? <Check /> : <Copy />}
      <span>{copied ? t("common.copied") : t("common.copy")}</span>
    </button>
  );
}

export function SetupWizard({
  open,
  mode,
  systemStatus,
  systemLoading,
  installingSystem,
  systemError,
  providerStates,
  activeProvider,
  activeModel,
  busy,
  isDesktop,
  onRefreshSystem,
  onInstallSystem,
  onToggleProvider,
  onLoginProvider,
  onRefreshProvider,
  onComplete,
  onDismiss,
}: Props) {
  const { t, preference, setPreference, systemLocale, availableLocales } =
    useI18n();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<WizardStep>(0);
  const [wantGlobalSkill, setWantGlobalSkill] = useState(true);

  useEffect(() => {
    if (open) {
      setStep(0);
    }
  }, [open]);

  useEffect(() => {
    if (systemStatus?.skill.globalUpToDate) {
      setWantGlobalSkill(false);
    } else if (systemStatus && !systemStatus.skill.globalUpToDate) {
      setWantGlobalSkill(true);
    }
  }, [systemStatus?.skill.globalUpToDate]);

  useEffect(() => {
    if (mode !== "modal") return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, mode]);

  if (!open) return null;

  const connectedProviders = providers.filter(
    (p) =>
      providerStates[p].enabled &&
      providerStates[p].status === "connected" &&
      providerStates[p].models.length > 0,
  );

  const needsSystemInstall = Boolean(
    isDesktop &&
      systemStatus &&
      (!systemStatus.allCoreReady ||
        (wantGlobalSkill && !systemStatus.skill.globalUpToDate)),
  );

  const skillStatusText = !systemStatus
    ? t("wizard.system.checking")
    : !systemStatus.skill.bundledReady
      ? t("wizard.system.skillMissing")
      : systemStatus.skill.globalRelation === "newer"
        ? t("wizard.system.skillNewer", {
            version:
              systemStatus.skill.globalVersion ||
              systemStatus.skill.activeVersion ||
              "?",
            count: systemStatus.skill.referenceCount,
          })
        : systemStatus.skill.globalRelation === "modified"
          ? t("wizard.system.skillModified", {
              count: systemStatus.skill.referenceCount,
            })
          : systemStatus.skill.globalInstalled &&
              systemStatus.skill.globalUpToDate
            ? t("wizard.system.skillCurrent", {
                count: systemStatus.skill.referenceCount,
              })
            : systemStatus.skill.globalInstalled
              ? t("wizard.system.skillOutdated", {
                  count: systemStatus.skill.referenceCount,
                })
              : t("wizard.system.skillBundled", {
                  count: systemStatus.skill.referenceCount,
                });

  const content = (
    <div className="wizard-card">
      <div className="wizard-top">
        <div className="wizard-brand">
          <img src={mark} width="26" height="26" alt="" />
          <span>duka</span>
        </div>
        <ol className="wizard-stepper" aria-label={t("wizard.stepsAria")}>
          {stepLabelKeys.map((labelKey, idx) => {
            const state =
              idx < step ? "done" : idx === step ? "current" : "upcoming";
            return (
              <li
                key={labelKey}
                className={`wizard-step is-${state}`}
                aria-current={idx === step ? "step" : undefined}
              >
                <button
                  type="button"
                  onClick={() => setStep(idx as WizardStep)}
                  disabled={installingSystem}
                >
                  <span className="wizard-step-num" aria-hidden="true">
                    {idx < step ? <Check /> : idx + 1}
                  </span>
                  <span className="wizard-step-label">{t(labelKey)}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <div className="wizard-top-actions">
          <select
            className="wizard-lang-select"
            aria-label={t("settings.general.languageAria")}
            value={preference}
            disabled={installingSystem}
            onChange={(e) =>
              setPreference(e.target.value as LanguagePreference)
            }
          >
            <option value="system">
              {t("settings.language.systemOption", {
                language: LOCALE_REGISTRY[systemLocale].meta.nativeName,
              })}
            </option>
            {availableLocales.map((entry) => (
              <option key={entry.code} value={entry.code}>
                {entry.nativeName}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="wizard-close-btn"
            aria-label={t("wizard.closeAria")}
            title={t("wizard.skipTitle")}
            disabled={installingSystem}
            onClick={onDismiss}
          >
            <X />
          </button>
        </div>
      </div>

      <div className="wizard-body">
        <div key={step} className="wizard-step-pane">
        {step === 0 && (
          <div className="wizard-welcome">
            <img className="wizard-hero-mark" src={mark} width="56" height="56" alt="" />
            <h2 id="setup-wizard-title">{t("wizard.welcome.title")}</h2>
            <p className="wizard-lead">{t("wizard.welcome.lead")}</p>
            <div className="wizard-highlights">
              <div className="wizard-highlight">
                <span className="wizard-highlight-icon">
                  <Cpu />
                </span>
                <div>
                  <b>{t("wizard.welcome.h1Title")}</b>
                  <p>{t("wizard.welcome.h1Text")}</p>
                </div>
              </div>
              <div className="wizard-highlight">
                <span className="wizard-highlight-icon">
                  <Sparkles />
                </span>
                <div>
                  <b>{t("wizard.welcome.h2Title")}</b>
                  <p>{t("wizard.welcome.h2Text")}</p>
                </div>
              </div>
              <div className="wizard-highlight">
                <span className="wizard-highlight-icon">
                  <Layers />
                </span>
                <div>
                  <b>{t("wizard.welcome.h3Title")}</b>
                  <p>{t("wizard.welcome.h3Text")}</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="wizard-section">
            <div className="wizard-section-head">
              <div>
                <h2 id="setup-wizard-title">{t("wizard.system.title")}</h2>
                <p>{t("wizard.system.lead")}</p>
              </div>
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={busy || systemLoading || installingSystem || !isDesktop}
                onClick={() => void onRefreshSystem()}
              >
                <RefreshCw className={systemLoading ? "spin" : undefined} />
                <span>{t("settings.system.recheck")}</span>
              </button>
            </div>

            {!isDesktop && (
              <div className="inline-banner is-warn" role="status">
                <AlertTriangle />
                <span>{t("wizard.system.browserNotice")}</span>
              </div>
            )}

            {systemError && (
              <div className="inline-banner is-danger" role="alert">
                <AlertTriangle />
                <span>{systemError}</span>
              </div>
            )}

            <div className="system-cards">
              <div className="system-card">
                <div className="system-card-icon">
                  <Cpu />
                </div>
                <div className="system-card-body">
                  <div className="system-card-title">
                    <b>{t("settings.system.engineTitle")}</b>
                    {systemLoading && !systemStatus ? (
                      <span className="status-pill is-muted">
                        <Loader2 className="spin" />
                        {t("wizard.system.checking")}
                      </span>
                    ) : systemStatus?.engine.ready &&
                      systemStatus.engine.installedInShared ? (
                      <span className="status-pill is-success">
                        <CheckCircle2 />
                        {t("common.ready")}
                      </span>
                    ) : systemStatus?.engine.ready ? (
                      <span className="status-pill is-warn">
                        <Clock />
                        {t("wizard.system.needsSetup")}
                      </span>
                    ) : isDesktop ? (
                      <span className="status-pill is-danger">
                        <AlertTriangle />
                        {t("wizard.system.unavailable")}
                      </span>
                    ) : (
                      <span className="status-pill is-muted">
                        {t("common.preview")}
                      </span>
                    )}
                  </div>
                  <p className="system-card-desc">
                    {systemStatus?.engine.ready
                      ? t("wizard.system.engineMeta", {
                          protocol: systemStatus.engine.protocol ?? 1,
                          revision: systemStatus.engine.revision || "local",
                        })
                      : t("wizard.system.engineFallback")}
                  </p>
                  {systemStatus?.engine.path && (
                    <div className="system-path-row">
                      <code title={systemStatus.engine.path}>
                        {systemStatus.engine.path}
                      </code>
                      <CopyButton
                        text={systemStatus.engine.path}
                        label={t("settings.system.enginePath")}
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="system-card">
                <div className="system-card-icon">
                  <Sparkles />
                </div>
                <div className="system-card-body">
                  <div className="system-card-title">
                    <b>{t("settings.system.skillTitle")}</b>
                    {systemLoading && !systemStatus ? (
                      <span className="status-pill is-muted">
                        <Loader2 className="spin" />
                        {t("wizard.system.checking")}
                      </span>
                    ) : systemStatus?.skill.globalRelation === "newer" ? (
                      <span className="status-pill is-success">
                        <CheckCircle2 />
                        {systemStatus.skill.globalVersion
                          ? t("settings.system.globalNewer", {
                              version: systemStatus.skill.globalVersion,
                            })
                          : t("settings.system.globalNewerSimple")}
                      </span>
                    ) : systemStatus?.skill.globalInstalled &&
                      systemStatus.skill.globalUpToDate ? (
                      <span className="status-pill is-success">
                        <CheckCircle2 />
                        {t("settings.system.globalCurrent")}
                      </span>
                    ) : systemStatus?.skill.globalInstalled &&
                      systemStatus.skill.globalRelation === "modified" ? (
                      <span className="status-pill is-warn">
                        <Clock />
                        {t("settings.system.globalModified")}
                      </span>
                    ) : systemStatus?.skill.bundledReady ? (
                      <span className="status-pill is-warn">
                        <Clock />
                        {systemStatus.skill.globalInstalled
                          ? t("settings.system.updateAvailable")
                          : t("settings.system.internalOnly")}
                      </span>
                    ) : isDesktop ? (
                      <span className="status-pill is-danger">
                        <AlertTriangle />
                        {t("wizard.system.skillMissingBadge")}
                      </span>
                    ) : (
                      <span className="status-pill is-muted">
                        {t("common.preview")}
                      </span>
                    )}
                  </div>
                  <p className="system-card-desc">{skillStatusText}</p>
                  {systemStatus?.skill.globalPath && (
                    <div className="system-path-row">
                      <code title={systemStatus.skill.globalPath}>
                        {systemStatus.skill.globalPath}
                      </code>
                      <CopyButton
                        text={systemStatus.skill.globalPath}
                        label={t("wizard.system.skillPath")}
                      />
                    </div>
                  )}
                  <label className="wizard-checkbox">
                    <input
                      type="checkbox"
                      checked={wantGlobalSkill}
                      disabled={installingSystem || !isDesktop}
                      onChange={(e) => setWantGlobalSkill(e.target.checked)}
                    />
                    <span>{t("wizard.system.globalSkillCheckbox")}</span>
                  </label>
                </div>
              </div>

              <div className="system-card">
                <div className="system-card-icon">
                  <Terminal />
                </div>
                <div className="system-card-body">
                  <div className="system-card-title">
                    <b>{t("settings.system.cliTitle")}</b>
                    {systemLoading && !systemStatus ? (
                      <span className="status-pill is-muted">
                        <Loader2 className="spin" />
                        {t("wizard.system.checking")}
                      </span>
                    ) : systemStatus?.cli.installed ? (
                      <span className="status-pill is-success">
                        <CheckCircle2 />
                        {t("settings.system.installed")}
                      </span>
                    ) : isDesktop ? (
                      <span className="status-pill is-warn">
                        <Clock />
                        {t("wizard.system.cliPending")}
                      </span>
                    ) : (
                      <span className="status-pill is-muted">
                        {t("common.preview")}
                      </span>
                    )}
                  </div>
                  <p className="system-card-desc">
                    {t("wizard.system.cliDesc")}
                  </p>
                  {systemStatus?.cli.path && (
                    <div className="system-path-row">
                      <code title={systemStatus.cli.path}>
                        {systemStatus.cli.path}
                      </code>
                      <CopyButton
                        text={systemStatus.cli.path}
                        label={t("settings.system.cliPath")}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="wizard-section">
            <div className="wizard-section-head">
              <div>
                <h2 id="setup-wizard-title">{t("wizard.providers.title")}</h2>
                <p>{t("wizard.providers.lead")}</p>
              </div>
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={busy || systemLoading || !isDesktop}
                onClick={() => void onRefreshSystem()}
              >
                <RefreshCw className={systemLoading ? "spin" : undefined} />
                <span>{t("wizard.providers.checkClis")}</span>
              </button>
            </div>

            <div className="provider-cards">
              {providers.map((p) => {
                const meta = providerMeta[p];
                const state = providerStates[p];
                const probe = systemStatus?.providers[p];
                const cliInstalled = probe?.cliInstalled ?? false;
                const modelCount = state.models.length;
                const preferredModel =
                  state.models.find((m) => m.preferred) || state.models[0];

                return (
                  <div
                    className={`provider-card${state.enabled ? " is-enabled" : ""}`}
                    key={p}
                  >
                    <div className="provider-card-main">
                      <div className="provider-card-icon">
                        <ProviderIcon provider={p} />
                      </div>
                      <div className="provider-card-info">
                        <div className="provider-card-title">
                          <b>{meta.label}</b>
                          <span className="provider-vendor">
                            {meta.subheading}
                          </span>
                          {probe && (
                            <span
                              className={`cli-badge ${cliInstalled ? "is-found" : "is-missing"}`}
                            >
                              {cliInstalled
                                ? probe.managedByDuka
                                  ? t("provider.cliManaged")
                                  : t("provider.cliDetected")
                                : t("provider.cliNotFound")}
                            </span>
                          )}
                        </div>
                        <p className="provider-card-desc">
                          {t(meta.descriptionKey)}
                        </p>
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
                                ? t("provider.connectedCountOne")
                                : t("provider.connectedCount", {
                                    count: modelCount,
                                  })}
                              {preferredModel
                                ? ` · ${t("provider.defaultModel", {
                                    model: preferredModel.name.replace(
                                      /^OpenCode \/ /,
                                      "",
                                    ),
                                  })}`
                                : ""}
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
                        state.status === "error" ||
                        state.status === "connected")) ||
                      (probe && !cliInstalled)) && (
                      <div className="provider-card-footer">
                        {probe && !cliInstalled && meta.installCommand && (
                          <div className="install-cmd-box">
                            <code>{meta.installCommand}</code>
                            <CopyButton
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
                          {state.enabled && state.status === "connected" && (
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              disabled={busy}
                              onClick={() => onRefreshProvider(p)}
                            >
                              <RefreshCw />
                              <span>{t("common.refresh")}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="wizard-ready">
            <div className="wizard-ready-badge" aria-hidden="true">
              <CheckCircle2 />
            </div>
            <h2 id="setup-wizard-title">{t("wizard.ready.title")}</h2>
            <p className="wizard-lead">
              {connectedProviders.length > 0
                ? t("wizard.ready.leadConnected")
                : t("wizard.ready.leadNone")}
            </p>
            <ul className="ready-checklist">
              <li>
                <span
                  className={
                    systemStatus?.engine.ready
                      ? "check-icon is-ok"
                      : "check-icon is-muted"
                  }
                >
                  {systemStatus?.engine.ready ? <Check /> : <Clock />}
                </span>
                <div>
                  <b>{t("settings.system.engineTitle")}</b>
                  <span>
                    {systemStatus?.engine.ready
                      ? t("wizard.ready.engineOk", {
                          protocol: systemStatus.engine.protocol ?? 1,
                        })
                      : t("wizard.ready.enginePending")}
                  </span>
                </div>
              </li>
              <li>
                <span
                  className={
                    systemStatus?.skill.bundledReady
                      ? "check-icon is-ok"
                      : "check-icon is-muted"
                  }
                >
                  {systemStatus?.skill.bundledReady ? <Check /> : <Clock />}
                </span>
                <div>
                  <b>{t("settings.system.skillTitle")}</b>
                  <span>
                    {systemStatus?.skill.globalRelation === "newer"
                      ? t("wizard.ready.skillGlobalNewer", {
                          version:
                            systemStatus.skill.globalVersion ||
                            systemStatus.skill.activeVersion ||
                            "?",
                        })
                      : systemStatus?.skill.globalInstalled
                        ? systemStatus.skill.globalUpToDate
                          ? t("wizard.ready.skillGlobalOk")
                          : t("wizard.ready.skillGlobalOutdated")
                        : t("wizard.ready.skillBundled")}
                  </span>
                </div>
              </li>
              <li>
                <span
                  className={
                    systemStatus?.cli.installed
                      ? "check-icon is-ok"
                      : "check-icon is-muted"
                  }
                >
                  {systemStatus?.cli.installed ? <Check /> : <Clock />}
                </span>
                <div>
                  <b>{t("wizard.ready.cliTitle")}</b>
                  <span>
                    {systemStatus?.cli.installed
                      ? systemStatus.cli.path
                      : t("wizard.ready.cliPending")}
                  </span>
                </div>
              </li>
              <li>
                <span
                  className={
                    connectedProviders.length > 0
                      ? "check-icon is-ok"
                      : "check-icon is-warn"
                  }
                >
                  {connectedProviders.length > 0 ? <Check /> : <AlertTriangle />}
                </span>
                <div>
                  <b>{t("settings.tab.providers")}</b>
                  <span>
                    {connectedProviders.length > 0
                      ? `${connectedProviders.join(", ")}${
                          activeModel
                            ? ` · ${t("provider.defaultModel", {
                                model: `${activeModel.name.replace(/^OpenCode \/ /, "")} (${activeProvider})`,
                              })}`
                            : ""
                        }`
                      : t("wizard.ready.providersNone")}
                  </span>
                </div>
              </li>
            </ul>

            <div className="wizard-ready-actions">
              <button
                type="button"
                className="btn-primary btn-lg"
                disabled={busy}
                onClick={() => onComplete("new")}
              >
                <Plus />
                <span>{t("wizard.ready.newProject")}</span>
              </button>
              <button
                type="button"
                className="btn-secondary btn-lg"
                disabled={busy}
                onClick={() => onComplete("open")}
              >
                <FolderOpen />
                <span>{t("wizard.ready.openProject")}</span>
              </button>
              <button
                type="button"
                className="btn-ghost"
                disabled={busy}
                onClick={() => onComplete("home")}
              >
                {mode === "modal"
                  ? t("wizard.ready.backWorkspace")
                  : t("wizard.ready.backHome")}
              </button>
            </div>
          </div>
        )}
        </div>
      </div>

      {step < 3 && (
        <div className="wizard-footer">
          <div className="wizard-footer-left">
            {step === 0 ? (
              <button
                type="button"
                className="btn-ghost"
                disabled={installingSystem}
                onClick={onDismiss}
              >
                {t("common.skip")}
              </button>
            ) : (
              <button
                type="button"
                className="btn-secondary"
                disabled={installingSystem}
                onClick={() => setStep((s) => Math.max(0, s - 1) as WizardStep)}
              >
                <ArrowLeft />
                <span>{t("common.back")}</span>
              </button>
            )}
          </div>

          <div className="wizard-footer-meta">
            {step === 2 && (
              <span>
                {connectedProviders.length > 0
                  ? t("wizard.providers.readyCount", {
                      count: connectedProviders.length,
                    })
                  : t("wizard.providers.optional")}
              </span>
            )}
          </div>

          <div className="wizard-footer-right">
            {step === 0 && (
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setStep(1);
                  if (isDesktop && !systemStatus && !systemLoading) {
                    void onRefreshSystem();
                  }
                }}
              >
                <span>{t("wizard.footer.start")}</span>
                <ArrowRight />
              </button>
            )}

            {step === 1 && needsSystemInstall && (
              <button
                type="button"
                className="btn-primary"
                disabled={busy || installingSystem}
                onClick={async () => {
                  const ok = await onInstallSystem(wantGlobalSkill);
                  if (ok) setStep(2);
                }}
              >
                {installingSystem ? (
                  <>
                    <Loader2 className="spin" />
                    <span>{t("wizard.footer.settingUp")}</span>
                  </>
                ) : (
                  <>
                    <span>{t("wizard.footer.setupComponents")}</span>
                    <ArrowRight />
                  </>
                )}
              </button>
            )}

            {step === 1 && !needsSystemInstall && (
              <button
                type="button"
                className="btn-primary"
                disabled={installingSystem}
                onClick={() => setStep(2)}
              >
                <span>{t("wizard.footer.nextProviders")}</span>
                <ArrowRight />
              </button>
            )}

            {step === 2 && (
              <button
                type="button"
                className="btn-primary"
                onClick={() => setStep(3)}
              >
                <span>
                  {connectedProviders.length > 0
                    ? t("wizard.footer.next")
                    : t("wizard.footer.nextNoProvider")}
                </span>
                <ArrowRight />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );

  if (mode === "modal") {
    return (
      <dialog
        ref={dialogRef}
        className="wizard-dialog"
        aria-labelledby="setup-wizard-title"
        onCancel={(e) => {
          if (installingSystem) {
            e.preventDefault();
            return;
          }
          onDismiss();
        }}
      >
        {content}
      </dialog>
    );
  }

  return (
    <div className="wizard-page" role="region" aria-labelledby="setup-wizard-title">
      {content}
    </div>
  );
}
