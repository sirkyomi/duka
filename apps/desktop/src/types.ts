import type { Provider } from "./ProviderIcons";

export type ProviderProbe = {
  cliInstalled: boolean;
  binaryPath: string | null;
  managedByDuka?: boolean;
  canAutoInstall: boolean;
  supportsLogin: boolean;
  installHint: string;
};

export type SystemStatus = {
  platform: string;
  arch: string;
  allCoreReady: boolean;
  warning?: string;
  engine: {
    ready: boolean;
    installedInShared: boolean;
    source: string;
    path: string;
    protocol: number | null;
    features: string[];
    revision: string;
    warning?: string;
  };
  skill: {
    bundledReady: boolean;
    referenceCount: number;
    activeSource: string;
    activePath: string;
    globalPath: string;
    globalInstalled: boolean;
    globalUpToDate: boolean;
  };
  cli: {
    installed: boolean;
    path: string;
    binDir: string;
  };
  providers: Record<Provider, ProviderProbe>;
};

export type ToastMessage = {
  id: number;
  kind: "info" | "success" | "error";
  message: string;
};

export type SettingsTab = "providers" | "system" | "general";
