"use client";

import { Languages } from "lucide-react";
import { useI18n, type LocaleCode } from "@/lib/i18n";

/**
 * Adaptive multi-language selector:
 * - Compact 1-tap toggle when 2 locales are registered (EN | हिं)
 * - Automatic dropdown when 3+ locales are registered in SUPPORTED_LOCALES
 */
export function LanguageSwitcher({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { locale, locales, setLocale, dict } = useI18n();

  if (locales.length > 2) {
    return (
      <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
        <Languages className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
        <select
          aria-label={dict.common.language}
          value={locale}
          onChange={(e) => setLocale(e.target.value as LocaleCode)}
          className="bg-transparent outline-none cursor-pointer"
        >
          {locales.map((l) => (
            <option key={l.code} value={l.code}>
              {l.nativeName}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (compact) {
    const next = locales.find((l) => l.code !== locale) ?? locales[0];
    return (
      <button
        type="button"
        onClick={() => setLocale(next.code)}
        aria-label={`${dict.common.language}: ${next.nativeName}`}
        title={`${dict.common.language}: ${next.nativeName}`}
        className="flex h-8 px-2 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-50 active:scale-95 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
      >
        <Languages className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
        <span>{next.shortLabel}</span>
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label={dict.common.language}
      className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100/80 p-0.5 dark:border-slate-700 dark:bg-slate-800"
    >
      {locales.map((l) => {
        const active = l.code === locale;
        return (
          <button
            key={l.code}
            type="button"
            onClick={() => setLocale(l.code)}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
              active
                ? "bg-white text-indigo-700 shadow-xs dark:bg-slate-900 dark:text-indigo-300"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            {l.nativeName}
          </button>
        );
      })}
    </div>
  );
}
