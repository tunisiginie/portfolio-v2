"use client";

import { useState } from "react";
import Image from "next/image";
import { Eye, EyeOff, LayoutDashboard, Moon, Plus, Share2, Sparkles, Sun, User } from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import { usePortfolio } from "@/components/portfolio-provider";

/** Tree-of-Life logo plus the user-editable portfolio name (the app's title). */
function Logo() {
  const { portfolio, renamePortfolio } = usePortfolio();
  const name = portfolio?.name ?? "My Portfolio";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  function commit() {
    const next = draft.trim();
    if (next && next !== name) renamePortfolio(next);
    setEditing(false);
  }

  return (
    <div className="flex min-w-0 items-center gap-2">
      <Image
        src="/logo-tree.png"
        alt=""
        width={32}
        height={32}
        priority
        className="size-8 shrink-0 object-contain"
      />
      {editing ? (
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setEditing(false);
          }}
          className="w-40 rounded-md bg-secondary px-2 py-0.5 text-lg font-bold tracking-tight outline-none ring-1 ring-ring"
          aria-label="Rename portfolio"
        />
      ) : (
        <button
          onClick={() => {
            setDraft(name);
            setEditing(true);
          }}
          title="Click to rename"
          className="truncate text-lg font-bold tracking-tight transition-colors hover:text-muted-foreground"
        >
          {name}
        </button>
      )}
    </div>
  );
}

/** Circular, flat icon button used across the header. */
function IconButton({
  onClick,
  label,
  disabled,
  children,
}: {
  onClick?: () => void;
  label: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="grid size-9 place-items-center rounded-full bg-secondary text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60"
    >
      {children}
    </button>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  // Both icons render on the server; CSS shows the right one for the active
  // theme (class on <html>), so there's no hydration mismatch and no effect.
  return (
    <IconButton
      label="Toggle theme"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      <Moon className="size-4 dark:hidden" />
      <Sun className="hidden size-4 dark:block" />
    </IconButton>
  );
}

/** Privacy mode: hides every $ amount, keeps the percentages. */
function PrivacyToggle() {
  const { privacy, togglePrivacy } = usePortfolio();
  return (
    <IconButton label={privacy ? "Show amounts" : "Hide amounts"} onClick={togglePrivacy}>
      {privacy ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
    </IconButton>
  );
}

/** Share the app link via the native share sheet, falling back to copy-to-clipboard. */
function ShareButton() {
  async function share() {
    const url = window.location.origin;
    try {
      if (navigator.share) {
        await navigator.share({
          title: "FinTrackr",
          text: "Track your net worth with FinTrackr",
          url,
        });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch (err) {
      // Ignore the user dismissing the share sheet; otherwise fall back to copy.
      if ((err as Error)?.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied");
      } catch {
        /* clipboard unavailable — nothing more we can do */
      }
    }
  }

  return (
    <IconButton label="Share app" onClick={share}>
      <Share2 className="size-4" />
    </IconButton>
  );
}

export interface ShellActions {
  onAdd?: () => void;
  onImport?: () => void;
  onProfile?: () => void;
}

/**
 * App chrome: a flat sticky header on every breakpoint plus a fixed bottom
 * navigation on mobile. Content lives in a mobile-first 480px column.
 */
export function AppShell({
  children,
  header,
  onAdd,
  onImport,
  onProfile,
}: { children: React.ReactNode; header?: React.ReactNode } & ShellActions) {
  const nav = [
    { icon: LayoutDashboard, label: "Dashboard", onClick: () => window.scrollTo({ top: 0, behavior: "smooth" }) },
    { icon: Sparkles, label: "Import", onClick: onImport },
    { icon: Plus, label: "Add", onClick: onAdd, primary: true },
    { icon: User, label: "Profile", onClick: onProfile },
  ];

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[480px] flex-col px-4 pb-28 lg:max-w-3xl">
      <header className="sticky top-0 z-30 -mx-4 mb-4 flex items-center justify-between gap-2 border-b border-border bg-background px-4 py-3">
        <Logo />
        <div className="flex shrink-0 items-center gap-2">
          {header}
          <PrivacyToggle />
          <ThemeToggle />
          <ShareButton />
          <IconButton label="Profile" onClick={onProfile}>
            <User className="size-4" />
          </IconButton>
        </div>
      </header>

      <main className="flex-1">
        {children}
        {/* Footer signature — the tree mark (room for a second image later). */}
        <footer className="mt-8 flex items-center justify-center gap-3 pb-2 opacity-40">
          <Image
            src="/logo-tree.png"
            alt=""
            width={20}
            height={20}
            aria-hidden
            className="size-5 object-contain"
          />
        </footer>
      </main>

      {/* Side signature — subtle, desktop only (there's margin beside the column). */}
      <Image
        src="/logo-tree.png"
        alt=""
        width={24}
        height={24}
        aria-hidden
        className="pointer-events-none fixed left-3 top-1/2 hidden size-6 -translate-y-1/2 object-contain opacity-30 lg:block"
      />

      {/* Bottom navigation (shown on every breakpoint) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-[480px] items-center justify-around border-t border-border bg-background px-2 py-2 lg:max-w-3xl">
        {nav.map(({ icon: Icon, label, onClick, primary }) => (
          <button
            key={label}
            onClick={onClick}
            className={
              primary
                ? "grid size-12 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm transition-transform active:scale-95"
                : "flex flex-col items-center gap-0.5 px-3 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
            }
            aria-label={label}
          >
            <Icon className={primary ? "size-6" : "size-5"} />
            {!primary && <span>{label}</span>}
          </button>
        ))}
      </nav>
    </div>
  );
}
