import { useState, type KeyboardEvent, type RefObject } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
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
  busy: boolean;
  isDesktop: boolean;
  onToggleProvider: (provider: Provider, enabled: boolean) => void;
  onLoginProvider: (provider: Provider) => void;
  onRefreshProvider: (provider: Provider) => void;
  onRefreshSystem: () => void;
  onInstallSystem: (installGlobalSkill: boolean) => void;
  onLaunchWizard: () => void;
};

const tabs: { key: SettingsTab; label: string }[] = [
  { key: "providers", label: "KI-Anbieter" },
  { key: "system", label: "System & Engine" },
  { key: "general", label: "Allgemein" },
];

const shortcuts: { keys: string; desc: string }[] = [
  { keys: "V", desc: "Auswahl-Werkzeug aktivieren" },
  { keys: "H", desc: "Verschieben-Werkzeug (Hand)" },
  { keys: "Leertaste", desc: "Temporär auf dem Canvas verschieben" },
  { keys: "Strg+0", desc: "Alle Screens einpassen" },
  { keys: "Strg+B", desc: "Seitenleiste ein-/ausblenden" },
  { keys: "Strg+,", desc: "Einstellungen öffnen" },
  { keys: "Strg+Z", desc: "Rückgängig" },
  { keys: "Strg+Umschalt+Z", desc: "Wiederholen" },
  { keys: "Enter", desc: "Designwunsch senden" },
  { keys: "Umschalt+Enter", desc: "Zeilenumbruch im Chat" },
  { keys: "Esc", desc: "Menü oder Dialog schließen" },
];

function CopyMini({ text, label }: { text: string; label: string }) {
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
      aria-label={copied ? `${label} kopiert` : `${label} kopieren`}
      title={copied ? "Kopiert" : "Kopieren"}
      onClick={() => void copy()}
    >
      {copied ? <Check /> : <Copy />}
      <span>{copied ? "Kopiert" : "Kopieren"}</span>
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
  busy,
  isDesktop,
  onToggleProvider,
  onLoginProvider,
  onRefreshProvider,
  onRefreshSystem,
  onInstallSystem,
  onLaunchWizard,
}: Props) {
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
        <h2 id="settings-dialog-title">Einstellungen</h2>
        <button
          type="button"
          aria-label="Einstellungen schließen"
          onClick={() => dialogRef.current?.close()}
        >
          <X />
        </button>
      </div>

      <div
        className="settings-tabs"
        role="tablist"
        aria-label="Einstellungsbereiche"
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
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="settings-body" role="tabpanel">
        <div key={activeTab} className="settings-tab-pane">
        {activeTab === "providers" && (
          <>
            <p className="settings-hint">
              Aktiviere und melde Anbieter an, damit ihre Modelle in der Auswahl
              verfügbar sind. Duka nutzt bevorzugt deine lokalen CLI-Abos.
            </p>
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
                                  ? "Von Duka verwaltet"
                                  : "CLI erkannt"
                                : "CLI fehlt"}
                            </span>
                          )}
                        </div>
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
                              Angemeldet · {modelCount}{" "}
                              {modelCount === 1 ? "Modell" : "Modelle"}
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
                        {state.enabled && state.status === "connected" && (
                          <button
                            type="button"
                            className="provider-refresh"
                            title="Modelle aktualisieren"
                            aria-label={`${meta.label} aktualisieren`}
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
                        state.status === "error")) ||
                      (probe && !cliInstalled)) && (
                      <div className="provider-card-footer">
                        {probe && !cliInstalled && meta.installCommand && (
                          <div className="install-cmd-box">
                            <code>{meta.installCommand}</code>
                            <CopyMini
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
            <p className="settings-hint">
              Status der lokalen Duka-Engine, des Agent-Skills und der
              eigenständigen CLI auf diesem Gerät.
            </p>
            <div className="system-cards">
              <div className="system-card compact">
                <div className="system-card-icon">
                  <Cpu />
                </div>
                <div className="system-card-body">
                  <div className="system-card-title">
                    <b>Duka Engine</b>
                    {systemStatus?.engine.ready &&
                    systemStatus.engine.installedInShared ? (
                      <span className="status-pill is-success">
                        <CheckCircle2 />
                        Bereit
                      </span>
                    ) : systemStatus?.engine.ready ? (
                      <span className="status-pill is-warn">
                        <Clock />
                        Noch nicht synchronisiert
                      </span>
                    ) : (
                      <span className="status-pill is-muted">
                        {isDesktop ? "Ungeprüft" : "Vorschau"}
                      </span>
                    )}
                  </div>
                  <p className="system-card-desc">
                    {systemStatus
                      ? `Protokoll ${systemStatus.engine.protocol ?? "–"} · Revision ${systemStatus.engine.revision || "lokal"} · Quelle: ${systemStatus.engine.source}`
                      : "Starte eine Prüfung, um Engine-Details anzuzeigen."}
                  </p>
                  {systemStatus?.engine.path && (
                    <div className="system-path-row">
                      <code title={systemStatus.engine.path}>
                        {systemStatus.engine.path}
                      </code>
                      <CopyMini
                        text={systemStatus.engine.path}
                        label="Engine-Pfad"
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
                    <b>Duka Agent-Skill</b>
                    {systemStatus?.skill.globalInstalled &&
                    systemStatus.skill.globalUpToDate ? (
                      <span className="status-pill is-success">
                        <CheckCircle2 />
                        Global aktuell
                      </span>
                    ) : systemStatus?.skill.globalInstalled ? (
                      <span className="status-pill is-warn">
                        <Clock />
                        Update verfügbar
                      </span>
                    ) : systemStatus?.skill.bundledReady ? (
                      <span className="status-pill is-muted">Nur intern</span>
                    ) : (
                      <span className="status-pill is-muted">
                        {isDesktop ? "Ungeprüft" : "Vorschau"}
                      </span>
                    )}
                  </div>
                  <p className="system-card-desc">
                    {systemStatus
                      ? `${systemStatus.skill.referenceCount} Referenzdateien · Quelle: ${systemStatus.skill.activeSource}`
                      : "Design-Wissen für den Agenten und externe CLI-Tools."}
                  </p>
                  {systemStatus?.skill.globalPath && (
                    <div className="system-path-row">
                      <code title={systemStatus.skill.globalPath}>
                        {systemStatus.skill.globalPath}
                      </code>
                      <CopyMini
                        text={systemStatus.skill.globalPath}
                        label="Globaler Skill-Pfad"
                      />
                    </div>
                  )}
                  {isDesktop &&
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
                              <span>Installiere …</span>
                            </>
                          ) : systemStatus?.skill.globalInstalled ? (
                            "Global aktualisieren"
                          ) : (
                            "Global installieren"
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
                    <b>Duka CLI</b>
                    {systemStatus?.cli.installed ? (
                      <span className="status-pill is-success">
                        <CheckCircle2 />
                        Installiert
                      </span>
                    ) : (
                      <span className="status-pill is-muted">
                        {isDesktop ? "Ausstehend" : "Vorschau"}
                      </span>
                    )}
                  </div>
                  <p className="system-card-desc">
                    Eigenständige Befehlszeile für Automatisierungen und
                    externe Agenten.
                  </p>
                  {systemStatus?.cli.path && (
                    <div className="system-path-row">
                      <code title={systemStatus.cli.path}>
                        {systemStatus.cli.path}
                      </code>
                      <CopyMini text={systemStatus.cli.path} label="CLI-Pfad" />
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
                <span>Erneut prüfen</span>
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={busy || installingSystem || !isDesktop}
                onClick={() =>
                  onInstallSystem(
                    Boolean(systemStatus?.skill.globalInstalled),
                  )
                }
              >
                <span>Komponenten synchronisieren</span>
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
                <span>Einrichtungsassistent starten</span>
              </button>
            </div>
          </div>
        )}

        {activeTab === "general" && (
          <div className="settings-general">
            <div className="settings-group">
              <h3>Export</h3>
              <label className="settings-toggle-row">
                <div>
                  <b>HTML &amp; JSX standardmäßig an Breite anpassen</b>
                  <span>
                    Automatische Layouts reagieren flexibel auf Containerbreiten.
                    Feste Entwürfe werden proportional skaliert.
                  </span>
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
                <span>Tastenkürzel</span>
              </h3>
              <dl className="shortcut-list">
                {shortcuts.map((s) => (
                  <div key={s.keys} className="shortcut-row">
                    <dt>
                      <kbd>{s.keys}</kbd>
                    </dt>
                    <dd>{s.desc}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="settings-version-meta">
              <span>Duka Desktop</span>
              <span>Version 0.2.14</span>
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
          Fertig
        </button>
      </div>
    </dialog>
  );
}
