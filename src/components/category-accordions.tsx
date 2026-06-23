"use client";

import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { usePortfolio } from "@/components/portfolio-provider";
import { TransactionsDialog } from "@/components/transactions-dialog";
import { CATEGORIES, categoryColor } from "@/lib/categories";
import { formatCurrency } from "@/lib/format";

export function CategoryAccordions() {
  const { assets, portfolio, totalBalance, removeAsset } = usePortfolio();
  const [txnAssetId, setTxnAssetId] = useState<string | null>(null);

  const groups = useMemo(() => {
    return CATEGORIES.map((c) => {
      const items = assets.filter((a) => a.category === c.slug);
      const total = items.reduce((s, a) => s + (Number(a.value) || 0), 0);
      return { ...c, items, total };
    }).filter((g) => g.items.length > 0);
  }, [assets]);

  if (groups.length === 0) return null;

  return (
    <>
    <Accordion className="space-y-3">
      {groups.map((g) => {
        const Icon = g.icon;
        const pct = totalBalance > 0 ? (g.total / totalBalance) * 100 : 0;
        const color = categoryColor(g.slug, portfolio?.category_colors);
        return (
          <AccordionItem
            key={g.slug}
            value={g.slug}
            className="glass overflow-hidden rounded-2xl border-0 px-4"
          >
            <AccordionTrigger className="py-3 hover:no-underline">
              <div className="flex w-full items-center gap-3 pr-2">
                <span
                  className="grid size-9 shrink-0 place-items-center rounded-xl"
                  style={{ backgroundColor: `${color}22`, color }}
                >
                  <Icon className="size-4" />
                </span>
                <div className="flex-1 text-left">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{g.label}</span>
                    <span className="nums text-sm font-medium">{formatCurrency(g.total)}</span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${Math.min(pct, 100)}%`, backgroundColor: color }}
                    />
                  </div>
                </div>
              </div>
            </AccordionTrigger>
            <AccordionContent className="pb-3">
              <ul className="space-y-1">
                {g.items.map((a) => (
                  <li
                    key={a.id}
                    className="flex items-center justify-between rounded-lg px-2 py-2 hover:bg-secondary/60"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm">{a.name}</p>
                      {a.ticker && (
                        <p className="nums text-xs text-muted-foreground">
                          {a.ticker}
                          {a.shares ? ` · ${a.shares} sh` : ""}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="nums text-sm">{formatCurrency(a.value)}</span>
                      <button
                        onClick={() => setTxnAssetId(a.id)}
                        aria-label={`Contributions for ${a.name}`}
                        className="text-muted-foreground transition-colors hover:text-foreground"
                      >
                        <Plus className="size-4" />
                      </button>
                      <button
                        onClick={() => removeAsset(a.id)}
                        aria-label={`Remove ${a.name}`}
                        className="text-muted-foreground transition-colors hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </AccordionContent>
          </AccordionItem>
        );
      })}
    </Accordion>
    <TransactionsDialog
      assetId={txnAssetId}
      open={txnAssetId !== null}
      onOpenChange={(o) => !o && setTxnAssetId(null)}
    />
    </>
  );
}
