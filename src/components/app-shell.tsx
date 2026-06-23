"use client";

import { LayoutDashboard, Moon, Plus, Sparkles, Sun, User } from "lucide-react";
import { useTheme } from "next-themes";

function Logo() {
  return (
    <div className="flex items-center gap-2">
      <div className="grid size-8 place-items-center rounded-xl bg-primary font-bold text-primary-foreground">
        F
      </div>
      <span className="text-lg font-bold tracking-tight">FinTrackr</span>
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
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[480px] flex-col px-4 pb-28 lg:max-w-3xl lg:pb-8">
      <header className="sticky top-0 z-30 -mx-4 mb-4 flex items-center justify-between border-b border-border bg-background px-4 py-3">
        <Logo />
        <div className="flex items-center gap-2">
          {header}
          <ThemeToggle />
          <IconButton label="Profile" onClick={onProfile}>
            <User className="size-4" />
          </IconButton>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      {/* Mobile bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 mx-auto flex max-w-[480px] items-center justify-around border-t border-border bg-background px-2 py-2 lg:hidden">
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
