"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { LocaleCode, LocaleMeta, TranslationDictionary } from "./types";
import {
  DEFAULT_LOCALE,
  SUPPORTED_LOCALES,
  formatTemplate,
  getDictionary,
  getLocaleMeta,
  isSupportedLocale,
  localizeAccountType,
  localizeCategoryName,
  localizePaymentMethod,
  localizeRangeLabel,
  localizeTransactionType,
} from "./registry";

const STORAGE_KEY = "trackly_locale";

interface I18nContextValue {
  locale: LocaleCode;
  meta: LocaleMeta;
  dict: TranslationDictionary;
  locales: LocaleMeta[];
  setLocale: (next: LocaleCode) => void;
  fmt: (template: string, params?: Record<string, string | number>) => string;
  catName: (canonicalName: string) => string;
  pmLabel: (method: string) => string;
  accTypeLabel: (accountType: string) => string;
  txnTypeLabel: (txnType: string) => string;
  rangeLabel: (preset: string, fallbackLabel: string, startDate: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<LocaleCode>(DEFAULT_LOCALE);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (isSupportedLocale(saved)) {
        setLocaleState(saved);
        return;
      }
      // Auto-detect Hindi browser preference if no explicit choice yet
      const navLang = navigator.language?.toLowerCase() ?? "";
      if (navLang.startsWith("hi")) {
        setLocaleState("hi");
      }
    } catch {
      // Ignore storage access failures in restricted browsing modes
    }
  }, []);

  useEffect(() => {
    const meta = getLocaleMeta(locale);
    document.documentElement.lang = meta.code;
    document.documentElement.dir = meta.dir;
  }, [locale]);

  const setLocale = useCallback((next: LocaleCode) => {
    if (!isSupportedLocale(next)) return;
    setLocaleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const value = useMemo<I18nContextValue>(() => {
    const meta = getLocaleMeta(locale);
    const dict = getDictionary(locale);
    return {
      locale,
      meta,
      dict,
      locales: SUPPORTED_LOCALES,
      setLocale,
      fmt: formatTemplate,
      catName: (name: string) => localizeCategoryName(name, locale),
      pmLabel: (method: string) => localizePaymentMethod(method, locale),
      accTypeLabel: (type: string) => localizeAccountType(type, locale),
      txnTypeLabel: (type: string) => localizeTransactionType(type, locale),
      rangeLabel: (preset: string, fallback: string, startDate: string) =>
        localizeRangeLabel(preset, fallback, startDate, locale),
    };
  }, [locale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within <I18nProvider>");
  }
  return ctx;
}
