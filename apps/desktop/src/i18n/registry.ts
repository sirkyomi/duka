import { deMessages, deMeta } from "./locales/de";
import { enMessages, enMeta } from "./locales/en";
import type {
  LocaleMetadata,
  TranslationCatalog,
  TranslationKey,
  TranslationParams,
} from "./types";

export const DEFAULT_FALLBACK_LOCALE = "en" as const;

export const LOCALE_REGISTRY = {
  en: { meta: enMeta, messages: enMessages },
  de: { meta: deMeta, messages: deMessages },
} as const satisfies Record<
  string,
  { meta: LocaleMetadata; messages: TranslationCatalog }
>;

export type SupportedLocale = keyof typeof LOCALE_REGISTRY;
export type LanguagePreference = "system" | SupportedLocale;

export const AVAILABLE_LOCALES: LocaleMetadata[] = Object.values(
  LOCALE_REGISTRY,
).map((entry) => entry.meta);

export function isSupportedLocale(value: string): value is SupportedLocale {
  return Object.prototype.hasOwnProperty.call(LOCALE_REGISTRY, value);
}

export function resolveSystemLocale(
  languages?: readonly string[],
): SupportedLocale {
  const candidates =
    languages !== undefined
      ? languages
      : typeof navigator !== "undefined"
        ? navigator.languages && navigator.languages.length > 0
          ? navigator.languages
          : navigator.language
            ? [navigator.language]
            : []
        : [];

  for (const raw of candidates) {
    if (typeof raw !== "string") continue;
    const normalized = raw.trim().toLowerCase();
    if (!normalized) continue;
    if (isSupportedLocale(normalized)) return normalized;
    const primary = normalized.split("-")[0];
    if (isSupportedLocale(primary)) return primary;
  }

  return DEFAULT_FALLBACK_LOCALE;
}

export function formatMessage(
  template: string,
  params?: TranslationParams,
): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(params, key)
      ? String(params[key])
      : match,
  );
}

export function translate(
  locale: SupportedLocale,
  key: TranslationKey,
  params?: TranslationParams,
): string {
  const entry = LOCALE_REGISTRY[locale] ?? LOCALE_REGISTRY[DEFAULT_FALLBACK_LOCALE];
  const template =
    entry.messages[key] ?? LOCALE_REGISTRY[DEFAULT_FALLBACK_LOCALE].messages[key];
  return formatMessage(template, params);
}

const EXACT_HOST_STATUS_KEYS: Record<string, TranslationKey> = {
  "Kontext wird vorbereitet …": "host.preparingContext",
  "Website-Referenz wird geladen …": "host.loadingWebRef",
  "Duka rendert …": "host.rendering",
  "Duka rendert den Entwurf …": "host.renderingDraft",
  "Duka-Engine & CLI werden eingerichtet …": "host.settingUpSystem",
  "Duka-Skill wird global installiert …": "host.installingGlobalSkill",
  "Codex wird von npm geladen …": "host.downloadingCodex",
  "Abgebrochen.": "host.cancelled",
  "Agent recherchiert im Browser …": "host.browsing",
};

const PATTERN_HOST_STATUS: Array<{
  regex: RegExp;
  key: TranslationKey;
  map: (match: RegExpMatchArray) => TranslationParams;
}> = [
  {
    regex: /^Sucht: (.+)$/,
    key: "host.browserSearching",
    map: (m) => ({ query: m[1] }),
  },
  {
    regex: /^Öffnet (.+)$/,
    key: "host.browserOpening",
    map: (m) => ({ url: m[1] }),
  },
  {
    regex: /^Erstelle (\d+) Varianten …$/,
    key: "host.creatingVariants",
    map: (m) => ({ count: m[1] }),
  },
  {
    regex: /^Version (\d+) wird gerendert …$/,
    key: "host.renderingVersion",
    map: (m) => ({ version: m[1] }),
  },
  {
    regex: /^Entwurf wird visuell geprüft \(V(\d+)\) …$/,
    key: "host.reviewingVersion",
    map: (m) => ({ version: m[1] }),
  },
  {
    regex: /^(.+) erstellt den Entwurf …$/,
    key: "host.providerCreating",
    map: (m) => ({ provider: m[1] }),
  },
  {
    regex: /^(.+) denkt nach …$/,
    key: "host.providerThinking",
    map: (m) => ({ provider: m[1] }),
  },
  {
    regex: /^(.+)-Antwort wird geprüft …$/,
    key: "host.providerChecking",
    map: (m) => ({ provider: m[1] }),
  },
  {
    regex: /^(.+)-Anmeldung im Browser abschließen …$/,
    key: "host.providerLogin",
    map: (m) => ({ provider: m[1] }),
  },
];

export function localizeHostStatus(
  raw: string,
  locale: SupportedLocale,
): string {
  if (!raw || locale === "de") return raw;
  const exactKey = EXACT_HOST_STATUS_KEYS[raw];
  if (exactKey) return translate(locale, exactKey);
  for (const rule of PATTERN_HOST_STATUS) {
    const match = raw.match(rule.regex);
    if (match) return translate(locale, rule.key, rule.map(match));
  }
  return raw;
}
