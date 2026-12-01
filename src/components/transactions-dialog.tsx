"use client";

import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { usePortfolio } from "@/components/portfolio-provider";
import { isTradable } from "@/lib/categories";
import { formatCurrency } from "@/lib/format";

const today = () => new Date().toISOString().slice(0, 10);

export function TransactionsDialog({
  assetId,
  open,
  onOpenChange,
}: {
  assetId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { assets, transactions, addTransaction, removeTransaction } = usePortfolio();
  const asset = assets.find((a) => a.id === assetId) ?? null;
  const tradable = asset ? isTradable(asset.category) : false;

  const rows = useMemo(
    () =>
      transactions
        .filter((t) => t.asset_id === assetId && t.type !== "valuation")
        .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on)),
    [transactions, assetId],
  );

  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [shares, setShares] = useState("");
  const [type, setType] = useState<"buy" | "sell">("buy");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!asset) return;
    const amt = parseFloat(amount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setSaving(true);
    await addTransaction({
      asset_id: asset.id,
      occurred_on: date || today(),
      amount: amt,
      type,
      shares: tradable && shares ? parseFloat(shares) : null,
    });
    setAmount("");
    setShares("");
    setSaving(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass max-w-md">
        <DialogHeader>
          <DialogTitle>{asset ? `Contributions — ${asset.name}` : "Contributions"}</DialogTitle>
          <DialogDescription>
            Record when you added or withdrew money. These drive your value-over-time chart.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="txn-date">Date</Label>
              <Input
                id="txn-date"
                type="date"
                max={today()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="txn-amount">Amount (USD)</Label>
              <Input
                id="txn-amount"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="500"
              />
            </div>
          </div>

          {tradable && (
            <div className="space-y-1.5">
              <Label htmlFor="txn-shares">Shares / units (optional)</Label>
              <Input
                id="txn-shares"
                inputMode="decimal"
                value={shares}
                onChange={(e) => setShares(e.target.value)}
                placeholder="2.5"
              />
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <div className="flex gap-1">
              {(["buy", "sell"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={
                    type === t
                      ? "rounded-md bg-primary/15 px-3 py-1 text-xs font-medium capitalize text-primary-strong"
                      : "rounded-md px-3 py-1 text-xs font-medium capitalize text-muted-foreground hover:text-foreground"
                  }
                >
                  {t === "buy" ? "Add" : "Withdraw"}
                </button>
              ))}
            </div>
            <Button type="submit" disabled={saving || !amount}>
              Record
            </Button>
          </div>
        </form>

        {rows.length > 0 && (
          <ul className="mt-2 max-h-56 space-y-1 overflow-auto border-t border-border pt-3">
            {rows.map((t) => (
              <li
                key={t.id}
                className="flex items-center justify-between rounded-lg px-2 py-2 hover:bg-secondary/60"
              >
                <div className="min-w-0">
                  <p className="nums text-sm">
                    {t.type === "sell" || t.type === "withdraw" ? "−" : "+"}
                    {formatCurrency(Number(t.amount) || 0)}
                  </p>
                  <p className="nums text-xs text-muted-foreground">
                    {t.occurred_on}
                    {t.shares ? ` · ${t.shares} units` : ""}
                  </p>
                </div>
                <button
                  onClick={() => removeTransaction(t.id)}
                  aria-label="Remove contribution"
                  className="text-muted-foreground transition-colors hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
