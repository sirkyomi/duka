import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  AVAILABLE_LOCALES,
  DEFAULT_FALLBACK_LOCALE,
  LOCALE_REGISTRY,
  isSupportedLocale,
  localizeHostStatus,
  resolveSystemLocale,
  translate,
  type LanguagePreference,
  type SupportedLocale,
} from "./registry";
import type {
  LocaleMetadata,
  TranslationKey,
  TranslationParams,
} from "./types";

export const LANGUAGE_PREF_KEY = "duka.language.v1";

export function loadLanguagePreference(): LanguagePreference {
  try {
    const raw = localStorage.getItem(LANGUAGE_PREF_KEY);
    if (!raw || raw === "system") return "system";
    if (isSupportedLocale(raw)) return raw;
  } catch {}
  return "system";
}

export function saveLanguagePreference(pref: LanguagePreference) {
  try {
    localStorage.setItem(LANGUAGE_PREF_KEY, pref);
  } catch {}
}

type I18nContextValue = {
  preference: LanguagePreference;
  locale: SupportedLocale;
  systemLocale: SupportedLocale;
  meta: LocaleMetadata;
  availableLocales: LocaleMetadata[];
  setPreference: (pref: LanguagePreference) => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  formatNumber: (n: number, maxFractionDigits?: number) => string;
  localizeStatus: (raw: string) => string;
};

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<LanguagePreference>(() =>
    loadLanguagePreference(),
  );
  const [systemLocale, setSystemLocale] = useState<SupportedLocale>(() =>
    resolveSystemLocale(),
  );

  useEffect(() => {
    const handleLanguageChange = () => {
      setSystemLocale(resolveSystemLocale());
    };
    window.addEventListener("languagechange", handleLanguageChange);
    return () =>
      window.removeEventListener("languagechange", handleLanguageChange);
  }, []);

  const locale: SupportedLocale =
    preference === "system" ? systemLocale : preference;
  const meta =
    LOCALE_REGISTRY[locale]?.meta ??
    LOCALE_REGISTRY[DEFAULT_FALLBACK_LOCALE].meta;

  useEffect(() => {
    document.documentElement.lang = meta.code;
    document.documentElement.dir = meta.dir;
  }, [meta.code, meta.dir]);

  const setPreference = useCallback((next: LanguagePreference) => {
    setPreferenceState(next);
    saveLanguagePreference(next);
  }, []);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) =>
      translate(locale, key, params),
    [locale],
  );

  const numberFormatter = useMemo(
    () => new Intl.NumberFormat(meta.intlLocale, { maximumFractionDigits: 2 }),
    [meta.intlLocale],
  );

  const formatNumber = useCallback(
    (n: number, maxFractionDigits?: number) => {
      if (maxFractionDigits === undefined || maxFractionDigits === 2) {
        return numberFormatter.format(n);
      }
      return new Intl.NumberFormat(meta.intlLocale, {
        maximumFractionDigits: maxFractionDigits,
      }).format(n);
    },
    [meta.intlLocale, numberFormatter],
  );

  const localizeStatus = useCallback(
    (raw: string) => localizeHostStatus(raw, locale),
    [locale],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      preference,
      locale,
      systemLocale,
      meta,
      availableLocales: AVAILABLE_LOCALES,
      setPreference,
      t,
      formatNumber,
      localizeStatus,
    }),
    [
      preference,
      locale,
      systemLocale,
      meta,
      setPreference,
      t,
      formatNumber,
      localizeStatus,
    ],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within an I18nProvider");
  }
  return ctx;
}

export {
  AVAILABLE_LOCALES,
  DEFAULT_FALLBACK_LOCALE,
  LOCALE_REGISTRY,
  isSupportedLocale,
  localizeHostStatus,
  resolveSystemLocale,
  translate,
  type LanguagePreference,
  type SupportedLocale,
} from "./registry";
export type {
  LocaleMetadata,
  TranslationCatalog,
  TranslationKey,
  TranslationParams,
} from "./types";
