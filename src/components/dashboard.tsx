"use client";

import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, Plus, RefreshCw, Sparkles } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { AllocationChart } from "@/components/allocation-chart";
import { ValueChart } from "@/components/value-chart";
import { CashflowCard } from "@/components/cashflow-card";
import { CategoryAccordions } from "@/components/category-accordions";
import { AddAssetDialog } from "@/components/add-asset-dialog";
import { ImportDialog } from "@/components/import-dialog";
import { ProfileDialog } from "@/components/profile-dialog";
import { PersistenceBanner } from "@/components/persistence-banner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePortfolio } from "@/components/portfolio-provider";
import { formatCurrency, formatPercent } from "@/lib/format";

export function Dashboard() {
  const {
    loading,
    assets,
    totalBalance,
    valueSeries,
    refreshing,
    refreshPrices,
  } = usePortfolio();
  const [addOpen, setAddOpen] = useState(false);
  const [addCategory, setAddCategory] = useState<string | undefined>(undefined);
  const [profileOpen, setProfileOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const openAdd = (slug?: string) => {
    setAddCategory(slug);
    setAddOpen(true);
  };

  // All-time change in NET WORTH since tracking began (newly added accounts
  // count as already-owned, so they don't show up as fake gains).
  const startValue = valueSeries[0]?.value ?? 0;
  const dollarReturn = totalBalance - startValue;
  const totalReturn = startValue > 0 ? (dollarReturn / startValue) * 100 : 0;
  const gain = dollarReturn >= 0;
  const hasLive = assets.some((a) => a.pricing_mode === "LIVE");

  const refreshButton = hasLive ? (
    <button
      onClick={() => refreshPrices(true)}
      disabled={refreshing}
      aria-label="Refresh prices"
      className="grid size-9 place-items-center rounded-full bg-secondary text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60"
    >
      <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
    </button>
  ) : null;

  return (
    <AppShell
      header={refreshButton}
      onAdd={() => openAdd()}
      onProfile={() => setProfileOpen(true)}
      onImport={() => setImportOpen(true)}
    >
      <section className="space-y-4">
        {/* Persistence warning — shown once per session when not logged in and assets exist */}
        <PersistenceBanner onLogin={() => setProfileOpen(true)} />

        {/* Hero: total balance + ROI */}
        <Card className="glass border-0 p-6">
          <p className="text-sm font-medium text-muted-foreground">Total Balance</p>
          {loading ? (
            <Skeleton className="mt-2 h-11 w-52" />
          ) : (
            <p className="nums mt-1 text-5xl font-bold tracking-tight">
              {formatCurrency(totalBalance)}
            </p>
          )}
          {valueSeries.length > 1 && !loading && (
            <div
              className={`mt-3 flex items-center gap-1.5 text-base font-medium ${
                gain ? "text-success" : "text-destructive"
              }`}
            >
              {gain ? (
                <ArrowUpRight className="size-5" />
              ) : (
                <ArrowDownRight className="size-5" />
              )}
              <span className="nums">
                {gain ? "+" : "−"}
                {formatCurrency(Math.abs(dollarReturn))}
              </span>
              <span className="nums opacity-70">({formatPercent(totalReturn)})</span>
              <span className="text-sm font-normal text-muted-foreground">All time</span>
            </div>
          )}
        </Card>

        {/* Value over time */}
        {!loading && assets.length > 0 && (
          <Card className="glass border-0 p-6">
            <ValueChart />
          </Card>
        )}

        {/* Monthly income + expenses */}
        {!loading && assets.length > 0 && (
          <Card className="glass border-0 p-6">
            <CashflowCard />
          </Card>
        )}

        {/* Allocation donut */}
        {!loading && assets.length > 0 && (
          <Card className="glass border-0 p-6">
            <AllocationChart />
          </Card>
        )}

        {/* Empty state */}
        {!loading && assets.length === 0 && (
          <Card className="glass border-0 p-8 text-center">
            <p className="text-base font-medium">No assets yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Add stocks, crypto, real estate and more to see your net worth.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button onClick={() => openAdd()}>
                <Plus className="size-4" /> Add your first asset
              </Button>
              <Button variant="outline" onClick={() => setImportOpen(true)}>
                <Sparkles className="size-4" /> Import from screenshot
              </Button>
            </div>
          </Card>
        )}

        {/* Detailed breakdown + custom asset types (also hosts "Add asset type") */}
        {!loading && <CategoryAccordions onAddAsset={openAdd} />}

        {loading && (
          <div className="space-y-3">
            <Skeleton className="h-56 rounded-2xl" />
            <Skeleton className="h-16 rounded-2xl" />
            <Skeleton className="h-16 rounded-2xl" />
          </div>
        )}
      </section>

      <AddAssetDialog open={addOpen} onOpenChange={setAddOpen} initialCategory={addCategory} />
      <ImportDialog open={importOpen} onOpenChange={setImportOpen} />
      <ProfileDialog open={profileOpen} onOpenChange={setProfileOpen} />
    </AppShell>
  );
}
