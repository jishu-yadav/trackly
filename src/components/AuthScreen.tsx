"use client";

import { useState } from "react";
import { Wallet, ShieldCheck, ArrowRight, Sparkles } from "lucide-react";
import type { UserDTO } from "@/types/finance";
import { useI18n } from "@/lib/i18n";
import { LanguageSwitcher } from "./LanguageSwitcher";

export function AuthScreen({
  appName,
  enableDemo = true,
  onAuthenticated,
}: {
  appName: string;
  enableDemo?: boolean;
  onAuthenticated: (user: UserDTO) => void;
}) {
  const { dict } = useI18n();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submitAuth(
    endpoint: string,
    payload: Record<string, string>
  ) {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? dict.auth.authFailed);
        return;
      }
      onAuthenticated(data.user);
    } catch {
      setError(dict.common.networkError);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "register") {
      submitAuth("/api/v1/auth/register", { name, email, password });
    } else {
      submitAuth("/api/v1/auth/login", { email, password });
    }
  }

  function handleDemoLogin() {
    submitAuth("/api/v1/auth/login", {
      email: "demo@paisatrack.in",
      password: "demo1234",
    });
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-slate-50 via-white to-indigo-50/40 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-end">
          <LanguageSwitcher />
        </div>

        <div className="text-center space-y-2">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/20">
            <Wallet className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {appName}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {dict.auth.tagline}
          </p>
        </div>

        {/* Instant Localhost Demo CTA (hidden in production when ENABLE_DEMO_LOGIN=false) */}
        {enableDemo && (
          <button
            type="button"
            onClick={handleDemoLogin}
            disabled={loading}
            className="w-full group flex items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-4 py-3.5 text-left transition hover:bg-indigo-100/70 dark:border-indigo-500/30 dark:bg-indigo-950/40 dark:hover:bg-indigo-950/70"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-indigo-950 dark:text-indigo-100">
                  {dict.auth.demoTitle}
                </div>
                <div className="text-xs text-indigo-700/80 dark:text-indigo-300/80">
                  {dict.auth.demoSubtitle}
                </div>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-indigo-600 transition group-hover:translate-x-0.5 dark:text-indigo-400" />
          </button>
        )}

        {/* Auth Form Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 mb-5 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`rounded-lg py-2 text-sm font-medium transition ${
                mode === "login"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white"
                  : "text-slate-500 hover:text-slate-700 dark:text-slate-400"
              }`}
            >
              {dict.auth.signIn}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`rounded-lg py-2 text-sm font-medium transition ${
                mode === "register"
                  ? "bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-white"
                  : "text-slate-500 hover:text-slate-700 dark:text-slate-400"
              }`}
            >
              {dict.auth.createAccount}
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  {dict.auth.fullName}
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={dict.auth.fullNamePlaceholder}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                {dict.auth.email}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                {dict.auth.password}
              </label>
              <input
                type="password"
                required
                minLength={mode === "register" ? 8 : 6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === "register"
                    ? dict.auth.passwordHintRegister
                    : "••••••••"
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            {error && (
              <div className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600 dark:hover:bg-indigo-500"
            >
              {loading
                ? dict.common.pleaseWait
                : mode === "register"
                  ? dict.auth.createWorkspaceBtn
                  : dict.auth.signIn}
            </button>
          </form>

          <div className="mt-4 flex items-center justify-center gap-1.5 text-xs text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span className="text-center">{dict.auth.footerTrust}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
