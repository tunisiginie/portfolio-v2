"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { usePortfolio } from "@/components/portfolio-provider";

const DISMISS_KEY = "ft_banner_dismissed";

interface Props {
  onLogin: () => void;
}

export function PersistenceBanner({ onLogin }: Props) {
  const { storageMode, isAnonymous, assets } = usePortfolio();
  const [dismissed, setDismissed] = useState(true); // start hidden, read from LS below

  // Read dismissal state after mount (localStorage is client-only).
  useEffect(() => {
    // Re-show the banner each session so the warning stays prominent.
    const dismissedAt = sessionStorage.getItem(DISMISS_KEY);
    setDismissed(Boolean(dismissedAt));
  }, []);

  // Don't show if already authenticated or no assets yet.
  const shouldShow = !dismissed && isAnonymous && assets.length > 0;
  if (!shouldShow) return null;

  const isLocal = storageMode === "local";

  function dismiss() {
    sessionStorage.setItem(DISMISS_KEY, "1");
    setDismissed(true);
  }

  return (
    <div
      role="alert"
      className={`relative flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm text-foreground ${
        isLocal ? "border-warning/30 bg-warning/10" : "border-primary/30 bg-primary/10"
      }`}
    >
      <AlertTriangle
        className={`mt-0.5 size-4 shrink-0 ${isLocal ? "text-warning" : "text-primary-strong"}`}
      />

      <div className="flex-1">
        {isLocal ? (
          <>
            <span className="font-medium">Your data is saved in this browser only.</span>{" "}
            Closing or refreshing this tab will erase your portfolio.{" "}
          </>
        ) : (
          <>
            <span className="font-medium">Your portfolio lives in this session.</span>{" "}
            It&apos;ll disappear if you clear your cookies or switch browsers.{" "}
          </>
        )}
        <button
          onClick={() => { dismiss(); onLogin(); }}
          className="font-semibold text-primary-strong underline underline-offset-2 hover:opacity-80"
        >
          Create a free account to save it permanently →
        </button>
      </div>

      <button
        onClick={dismiss}
        aria-label="Dismiss"
        className="mt-0.5 shrink-0 opacity-60 hover:opacity-100"
      >
        <X className="size-4" />
      </button>
    </div>
  );
}
