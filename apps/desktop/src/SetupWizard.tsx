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
  ProviderIcon,
  providerMeta,
  providers,
  type Model,
  type Provider,
} from "./ProviderIcons";
import type { ProviderState } from "./SettingsDialog";
import type { SystemStatus } from "./types";

type WizardStep = 0 | 1 | 2 | 3;

const stepLabels = [
  "Willkommen",
  "System & Engine",
  "KI-Anbieter",
  "Bereit",
] as const;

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
      aria-label={copied ? `${label} kopiert` : `${label} kopieren`}
      title={copied ? "Kopiert" : "In Zwischenablage kopieren"}
      onClick={() => void handleCopy()}
    >
      {copied ? <Check /> : <Copy />}
      <span>{copied ? "Kopiert" : "Kopieren"}</span>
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
    ? "Wird geprüft …"
    : !systemStatus.skill.bundledReady
      ? "Fehlt im Startpaket"
      : systemStatus.skill.globalInstalled && systemStatus.skill.globalUpToDate
        ? `Lokal & global aktuell (${systemStatus.skill.referenceCount} Referenzen)`
        : systemStatus.skill.globalInstalled
          ? `Global veraltet (${systemStatus.skill.referenceCount} Referenzen)`
          : `Im Startpaket bereit (${systemStatus.skill.referenceCount} Referenzen)`;

  const content = (
    <div className="wizard-card">
      <div className="wizard-top">
        <div className="wizard-brand">
          <img src={mark} width="26" height="26" alt="" />
          <span>duka</span>
        </div>
        <ol className="wizard-stepper" aria-label="Einrichtungsschritte">
          {stepLabels.map((label, idx) => {
            const state =
              idx < step ? "done" : idx === step ? "current" : "upcoming";
            return (
              <li
                key={label}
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
                  <span className="wizard-step-label">{label}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          className="wizard-close-btn"
          aria-label="Einrichtung schließen"
          title="Überspringen"
          disabled={installingSystem}
          onClick={onDismiss}
        >
          <X />
        </button>
      </div>

      <div className="wizard-body">
        <div key={step} className="wizard-step-pane">
        {step === 0 && (
          <div className="wizard-welcome">
            <img className="wizard-hero-mark" src={mark} width="56" height="56" alt="" />
            <h2 id="setup-wizard-title">Willkommen bei Duka</h2>
            <p className="wizard-lead">
              Dein lokales Design-Studio für KI-gestützte UI-Entwürfe. In zwei
              Minuten prüfen wir Engine, Agent-Skill und deine bevorzugten
              KI-Anbieter.
            </p>
            <div className="wizard-highlights">
              <div className="wizard-highlight">
                <span className="wizard-highlight-icon">
                  <Cpu />
                </span>
                <div>
                  <b>Lokale Engine &amp; CLI</b>
                  <p>
                    Entwürfe, Versionen und Freigaben bleiben vollständig auf
                    deinem Gerät.
                  </p>
                </div>
              </div>
              <div className="wizard-highlight">
                <span className="wizard-highlight-icon">
                  <Sparkles />
                </span>
                <div>
                  <b>Deine KI-Abos</b>
                  <p>
                    Verbinde Codex, Claude Code, Google oder OpenCode direkt
                    über lokale CLIs.
                  </p>
                </div>
              </div>
              <div className="wizard-highlight">
                <span className="wizard-highlight-icon">
                  <Layers />
                </span>
                <div>
                  <b>Live-Canvas &amp; Export</b>
                  <p>
                    Direkt bearbeiten, Versionen vergleichen und sauber als PNG,
                    SVG, HTML oder JSX exportieren.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="wizard-section">
            <div className="wizard-section-head">
              <div>
                <h2 id="setup-wizard-title">System &amp; Komponenten</h2>
                <p>
                  Duka prüft lokale Engine, Agent-Skill und eigenständige CLI.
                </p>
              </div>
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={busy || systemLoading || installingSystem || !isDesktop}
                onClick={() => void onRefreshSystem()}
              >
                <RefreshCw className={systemLoading ? "spin" : undefined} />
                <span>Erneut prüfen</span>
              </button>
            </div>

            {!isDesktop && (
              <div className="inline-banner is-warn" role="status">
                <AlertTriangle />
                <span>
                  Du siehst Duka im Browser-Vorschaumodus. Systemprüfungen und
                  Installation sind in der Desktop-App aktiv.
                </span>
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
                    <b>Duka Engine</b>
                    {systemLoading && !systemStatus ? (
                      <span className="status-pill is-muted">
                        <Loader2 className="spin" />
                        Prüft …
                      </span>
                    ) : systemStatus?.engine.ready &&
                      systemStatus.engine.installedInShared ? (
                      <span className="status-pill is-success">
                        <CheckCircle2 />
                        Bereit
                      </span>
                    ) : systemStatus?.engine.ready ? (
                      <span className="status-pill is-warn">
                        <Clock />
                        Noch einzurichten
                      </span>
                    ) : isDesktop ? (
                      <span className="status-pill is-danger">
                        <AlertTriangle />
                        Nicht verfügbar
                      </span>
                    ) : (
                      <span className="status-pill is-muted">Vorschau</span>
                    )}
                  </div>
                  <p className="system-card-desc">
                    {systemStatus?.engine.ready
                      ? `Protokoll ${systemStatus.engine.protocol ?? 1} · Revision ${systemStatus.engine.revision || "lokal"}`
                      : "Lokale Render- und Design-Engine für Projekte und Exporte."}
                  </p>
                  {systemStatus?.engine.path && (
                    <div className="system-path-row">
                      <code title={systemStatus.engine.path}>
                        {systemStatus.engine.path}
                      </code>
                      <CopyButton
                        text={systemStatus.engine.path}
                        label="Engine-Pfad"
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
                    <b>Duka Agent-Skill</b>
                    {systemLoading && !systemStatus ? (
                      <span className="status-pill is-muted">
                        <Loader2 className="spin" />
                        Prüft …
                      </span>
                    ) : systemStatus?.skill.globalInstalled &&
                      systemStatus.skill.globalUpToDate ? (
                      <span className="status-pill is-success">
                        <CheckCircle2 />
                        Global aktuell
                      </span>
                    ) : systemStatus?.skill.bundledReady ? (
                      <span className="status-pill is-warn">
                        <Clock />
                        {systemStatus.skill.globalInstalled
                          ? "Update verfügbar"
                          : "Nur intern"}
                      </span>
                    ) : isDesktop ? (
                      <span className="status-pill is-danger">
                        <AlertTriangle />
                        Fehlt
                      </span>
                    ) : (
                      <span className="status-pill is-muted">Vorschau</span>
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
                        label="Skill-Pfad"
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
                    <span>
                      Skill auch global für externe CLI-Agenten installieren
                      (~/.agents/skills/duka)
                    </span>
                  </label>
                </div>
              </div>

              <div className="system-card">
                <div className="system-card-icon">
                  <Terminal />
                </div>
                <div className="system-card-body">
                  <div className="system-card-title">
                    <b>Duka CLI</b>
                    {systemLoading && !systemStatus ? (
                      <span className="status-pill is-muted">
                        <Loader2 className="spin" />
                        Prüft …
                      </span>
                    ) : systemStatus?.cli.installed ? (
                      <span className="status-pill is-success">
                        <CheckCircle2 />
                        Installiert
                      </span>
                    ) : isDesktop ? (
                      <span className="status-pill is-warn">
                        <Clock />
                        Wird angelegt
                      </span>
                    ) : (
                      <span className="status-pill is-muted">Vorschau</span>
                    )}
                  </div>
                  <p className="system-card-desc">
                    Eigenständiger Launcher für Terminal- und Agent-Workflows
                    ohne Desktop-Fenster.
                  </p>
                  {systemStatus?.cli.path && (
                    <div className="system-path-row">
                      <code title={systemStatus.cli.path}>
                        {systemStatus.cli.path}
                      </code>
                      <CopyButton
                        text={systemStatus.cli.path}
                        label="CLI-Pfad"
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
                <h2 id="setup-wizard-title">KI-Anbieter aktivieren</h2>
                <p>
                  Schalte die gewünschten Anbieter ein und melde dich an. Du
                  kannst dies jederzeit in den Einstellungen ändern.
                </p>
              </div>
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={busy || systemLoading || !isDesktop}
                onClick={() => void onRefreshSystem()}
              >
                <RefreshCw className={systemLoading ? "spin" : undefined} />
                <span>CLIs prüfen</span>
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
                                  ? "Von Duka verwaltet"
                                  : "CLI erkannt"
                                : "CLI nicht gefunden"}
                            </span>
                          )}
                        </div>
                        <p className="provider-card-desc">{meta.description}</p>
                        <div className="provider-card-status">
                          {!state.enabled ? (
                            <span className="status-inline is-muted">
                              Deaktiviert
                            </span>
                          ) : state.status === "checking" ? (
                            <span className="status-inline is-muted">
                              <Loader2 className="spin" />
                              Wird geprüft …
                            </span>
                          ) : state.status === "connected" ? (
                            <span className="status-inline is-success">
                              <CheckCircle2 />
                              Verbunden · {modelCount}{" "}
                              {modelCount === 1 ? "Modell" : "Modelle"}
                              {preferredModel
                                ? ` · Standard: ${preferredModel.name.replace(/^OpenCode \/ /, "")}`
                                : ""}
                            </span>
                          ) : state.status === "needs-login" ? (
                            <span className="status-inline is-warn">
                              <AlertTriangle />
                              Anmeldung erforderlich
                            </span>
                          ) : state.status === "error" ? (
                            <span
                              className="status-inline is-danger"
                              title={state.error}
                            >
                              <AlertTriangle />
                              {state.error || "Nicht verfügbar"}
                            </span>
                          ) : (
                            <span className="status-inline is-muted">
                              Wird vorbereitet …
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="provider-card-controls">
                        <label
                          className="switch"
                          title={
                            state.enabled
                              ? `${meta.label} deaktivieren`
                              : `${meta.label} aktivieren`
                          }
                        >
                          <input
                            type="checkbox"
                            role="switch"
                            aria-label={`${meta.label} aktivieren`}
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
                              label={`Installationsbefehl für ${meta.label}`}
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
                                Installieren &amp; anmelden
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
                                ? "Installieren & anmelden"
                                : "Anmelden"}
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
                                Erneut prüfen
                              </button>
                              {meta.supportsLogin && (
                                <button
                                  type="button"
                                  className="btn-primary btn-sm"
                                  disabled={busy}
                                  onClick={() => onLoginProvider(p)}
                                >
                                  Anmelden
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
                              <span>Aktualisieren</span>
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
            <h2 id="setup-wizard-title">Alles bereit</h2>
            <p className="wizard-lead">
              {connectedProviders.length > 0
                ? "Dein Studio ist eingerichtet. Du kannst direkt mit deinem ersten Entwurf starten."
                : "Die lokalen Komponenten sind geprüft. KI-Anbieter kannst du jederzeit später in den Einstellungen aktivieren."}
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
                  <b>Duka Engine</b>
                  <span>
                    {systemStatus?.engine.ready
                      ? `Bereit (Protokoll ${systemStatus.engine.protocol ?? 1})`
                      : "Wird beim ersten Projektstart initialisiert"}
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
                  <b>Duka Agent-Skill</b>
                  <span>
                    {systemStatus?.skill.globalInstalled
                      ? systemStatus.skill.globalUpToDate
                        ? "Lokal & global aktuell"
                        : "Lokal bereit, globales Update offen"
                      : "Im Startpaket bereit"}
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
                  <b>Eigenständige CLI</b>
                  <span>
                    {systemStatus?.cli.installed
                      ? systemStatus.cli.path
                      : "Wird beim ersten Projekt angelegt"}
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
                  <b>KI-Anbieter</b>
                  <span>
                    {connectedProviders.length > 0
                      ? `${connectedProviders.join(", ")}${
                          activeModel
                            ? ` · Standard: ${activeModel.name.replace(/^OpenCode \/ /, "")} (${activeProvider})`
                            : ""
                        }`
                      : "Noch kein Anbieter verbunden – jederzeit konfigurierbar"}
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
                <span>Neues Projekt erstellen</span>
              </button>
              <button
                type="button"
                className="btn-secondary btn-lg"
                disabled={busy}
                onClick={() => onComplete("open")}
              >
                <FolderOpen />
                <span>Projekt öffnen</span>
              </button>
              <button
                type="button"
                className="btn-ghost"
                disabled={busy}
                onClick={() => onComplete("home")}
              >
                {mode === "modal"
                  ? "Zurück zum Arbeitsbereich"
                  : "Zur Startseite"}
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
                Überspringen
              </button>
            ) : (
              <button
                type="button"
                className="btn-secondary"
                disabled={installingSystem}
                onClick={() => setStep((s) => Math.max(0, s - 1) as WizardStep)}
              >
                <ArrowLeft />
                <span>Zurück</span>
              </button>
            )}
          </div>

          <div className="wizard-footer-meta">
            {step === 2 && (
              <span>
                {connectedProviders.length > 0
                  ? `${connectedProviders.length} Anbieter bereit`
                  : "Optional – jederzeit änderbar"}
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
                <span>Einrichtung starten</span>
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
                    <span>Richte ein …</span>
                  </>
                ) : (
                  <>
                    <span>Komponenten einrichten</span>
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
                <span>Weiter zu den KI-Anbietern</span>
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
                    ? "Weiter"
                    : "Ohne Anbieter weiter"}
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
