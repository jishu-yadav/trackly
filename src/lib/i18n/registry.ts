import type { LocaleCode, LocaleMeta, TranslationDictionary } from "./types";
import { en } from "./locales/en";
import { hi } from "./locales/hi";

/**
 * Multi-language locale registry.
 * To add a new language (e.g. Marathi "mr", Tamil "ta", Bengali "bn", Spanish "es"):
 * 1. Add the locale code to `LocaleCode` in `./types.ts`
 * 2. Create `./locales/<code>.ts` implementing `TranslationDictionary`
 * 3. Register it in `SUPPORTED_LOCALES` and `DICTIONARIES` below.
 */
export const DEFAULT_LOCALE: LocaleCode = "en";

export const SUPPORTED_LOCALES: LocaleMeta[] = [
  {
    code: "en",
    nativeName: "English",
    englishName: "English",
    shortLabel: "EN",
    intlLocale: "en-IN",
    dir: "ltr",
  },
  {
    code: "hi",
    nativeName: "हिन्दी",
    englishName: "Hindi",
    shortLabel: "हिं",
    intlLocale: "hi-IN",
    dir: "ltr",
  },
];

export const DICTIONARIES: Record<LocaleCode, TranslationDictionary> = {
  en,
  hi,
};

export function isSupportedLocale(value: unknown): value is LocaleCode {
  return typeof value === "string" && value in DICTIONARIES;
}

export function getLocaleMeta(code: LocaleCode): LocaleMeta {
  return (
    SUPPORTED_LOCALES.find((l) => l.code === code) ?? SUPPORTED_LOCALES[0]
  );
}

export function getDictionary(code: LocaleCode): TranslationDictionary {
  return DICTIONARIES[code] ?? DICTIONARIES[DEFAULT_LOCALE];
}

/**
 * Simple `{param}` template interpolation (e.g. formatTemplate("{count} entries", { count: 5 })).
 */
export function formatTemplate(
  template: string,
  params?: Record<string, string | number>
): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key) =>
    key in params ? String(params[key]) : `{${key}}`
  );
}

export function localizeCategoryName(
  canonicalName: string,
  locale: LocaleCode
): string {
  const dict = getDictionary(locale);
  return dict.categoryNames[canonicalName] ?? canonicalName;
}

export function localizePaymentMethod(
  method: string,
  locale: LocaleCode
): string {
  const dict = getDictionary(locale);
  return dict.paymentMethods[method] ?? method.replace(/_/g, " ");
}

export function localizeAccountType(
  accountType: string,
  locale: LocaleCode
): string {
  const dict = getDictionary(locale);
  return dict.accountTypes[accountType] ?? accountType.replace(/_/g, " ");
}

export function localizeTransactionType(
  txnType: string,
  locale: LocaleCode
): string {
  const dict = getDictionary(locale);
  return dict.transactionTypes[txnType] ?? txnType.replace(/_/g, " ");
}

/**
 * Localizes server-computed range labels ("Today", "This Week", "December 2026", etc.)
 * without modifying server API contracts.
 */
export function localizeRangeLabel(
  preset: string,
  fallbackLabel: string,
  startDate: string,
  locale: LocaleCode
): string {
  const dict = getDictionary(locale);
  if (preset === "today") return dict.timePresets.today;
  if (preset === "this_week") return dict.timePresets.this_week;
  if (preset === "all_time") return dict.timePresets.all_time;
  if (preset === "custom") return dict.timePresets.custom;
  if (preset === "this_month" || preset === "last_month") {
    const [y, m] = startDate.split("-").map(Number);
    if (y && m) {
      const d = new Date(y, m - 1, 1);
      return d.toLocaleString(getLocaleMeta(locale).intlLocale, {
        month: "long",
        year: "numeric",
      });
    }
  }
  return fallbackLabel;
}
