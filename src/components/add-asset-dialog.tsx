"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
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
import { mergedCategoryMap, resolveCategories } from "@/lib/categories";
import { formatCurrency } from "@/lib/format";
import type { Quote, QuoteError } from "@/lib/types";

const EMPTY = {
  category: "stocks" as string,
  name: "",
  ticker: "",
  shares: "",
  address: "",
  folder: "",
  manualValue: "",
  costBasis: "",
  apy: "",
  purchaseDate: new Date().toISOString().slice(0, 10),
};

const ERROR_TEXT: Record<QuoteError, string> = {
  not_configured: "Live pricing isn't set up — add the API key to enable it.",
  not_found: "No match found — enter a value manually below.",
  rate_limited: "Pricing is rate-limited right now — try again shortly.",
  bad_request: "",
  error: "Couldn't reach the pricing service — enter a value manually.",
};

export function AddAssetDialog({
  open,
  onOpenChange,
  initialCategory,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Preselect an asset class when the dialog opens (e.g. from an empty section). */
  initialCategory?: string;
}) {
  const { addAsset, assets, customCategories, categoryOrder } = usePortfolio();
  const [form, setForm] = useState(EMPTY);
  const categories = resolveCategories(customCategories, categoryOrder);
  const existingFolders = Array.from(
    new Set(
      assets
        .map((a) => a.group_name?.trim())
        .filter((g): g is string => Boolean(g)),
    ),
  );
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<QuoteError | null>(null);
  const [pricing, setPricing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const meta = mergedCategoryMap(customCategories)[form.category];
  const kind = meta?.pricing ?? "none";
  const isSymbol = kind === "symbol";
  const isAddress = kind === "address";

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  // Reset on close; seed the preset class on open.
  useEffect(() => {
    if (!open) {
      setForm(EMPTY);
      setQuote(null);
      setQuoteError(null);
    } else if (initialCategory) {
      setForm({ ...EMPTY, category: initialCategory });
    }
  }, [open, initialCategory]);

  // Debounced live quote: keyed on ticker (symbol) or address (real estate).
  const lookup = isSymbol ? form.ticker.trim() : isAddress ? form.address.trim() : "";
  useEffect(() => {
    setQuote(null);
    setQuoteError(null);
    if (!lookup || (isAddress && lookup.length < 6)) return;

    let cancelled = false;
    setPricing(true);
    const delay = isAddress ? 600 : 300;
    const t = setTimeout(async () => {
      try {
        const endpoint = isAddress
          ? `/api/quote/realestate?address=${encodeURIComponent(lookup)}`
          : `/api/quote/${form.category === "crypto" ? "crypto" : "stock"}?symbol=${encodeURIComponent(lookup)}`;
        const res = await fetch(endpoint);
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setQuoteError((data?.error as QuoteError) ?? "error");
          return;
        }
        const q = data as Quote;
        setQuote(q);
        // For real estate, prefill the (editable) value with the estimate.
        if (isAddress) set("manualValue", String(Math.round(q.value)));
      } catch {
        if (!cancelled) setQuoteError("error");
      } finally {
        if (!cancelled) setPricing(false);
      }
    }, delay);

    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lookup, form.category, isSymbol, isAddress]);

  const sharesNum = parseFloat(form.shares);
  const livePrice = isSymbol ? (quote?.value ?? null) : null;
  const usingLiveSymbol =
    isSymbol && livePrice != null && Number.isFinite(sharesNum) && sharesNum > 0;

  const computedValue = useMemo(() => {
    if (usingLiveSymbol) return livePrice! * sharesNum;
    return parseFloat(form.manualValue) || 0;
  }, [usingLiveSymbol, livePrice, sharesNum, form.manualValue]);

  const apyNum = parseFloat(form.apy);
  const projectedYield =
    meta?.yield && Number.isFinite(apyNum) && apyNum > 0
      ? (computedValue * apyNum) / 100
      : null;

  // Show the manual value field unless a live per-unit symbol quote fully determines it.
  const showValueField = !usingLiveSymbol;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim() || computedValue <= 0) return;
    setSubmitting(true);

    const isLive = usingLiveSymbol || (isAddress && quote != null);
    await addAsset(
      {
        category: form.category,
        name: form.name.trim(),
        group_name: form.folder.trim() || undefined,
        ticker: isSymbol ? form.ticker.trim() || undefined : undefined,
        shares: isSymbol && Number.isFinite(sharesNum) ? sharesNum : undefined,
        address: isAddress ? form.address.trim() || undefined : undefined,
        apy: meta?.yield && Number.isFinite(apyNum) ? apyNum : undefined,
        value: computedValue,
        cost_basis_total: parseFloat(form.costBasis) || undefined,
        pricing_mode: isLive ? "LIVE" : "MANUAL",
      },
      {
        purchaseDate: form.purchaseDate || undefined,
        amountInvested: parseFloat(form.costBasis) || computedValue,
      },
    );
    setSubmitting(false);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass max-w-md">
        <DialogHeader>
          <DialogTitle>Add asset</DialogTitle>
          <DialogDescription>
            Stocks &amp; crypto pull a live price; real estate is valued by address.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="category">Category</Label>
            <select
              id="category"
              value={form.category}
              onChange={(e) => set("category", e.target.value)}
              className="h-9 w-full rounded-lg border border-input bg-secondary px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="name">Name</Label>
            <Input
              id="name"
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              placeholder={
                isSymbol ? "Apple" : isAddress ? "Primary residence" : "Savings account"
              }
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="folder">Account / Folder (optional)</Label>
            <Input
              id="folder"
              value={form.folder}
              onChange={(e) => set("folder", e.target.value)}
              list="add-folder-suggestions"
              placeholder="LPL Financial"
            />
            <datalist id="add-folder-suggestions">
              {existingFolders.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          </div>

          {/* Symbol pricing: ticker + shares */}
          {isSymbol && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="ticker">Ticker</Label>
                <Input
                  id="ticker"
                  value={form.ticker}
                  onChange={(e) => set("ticker", e.target.value.toUpperCase())}
                  placeholder={form.category === "crypto" ? "BTC" : "AAPL"}
                  className="font-mono uppercase"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="shares">Shares / units</Label>
                <Input
                  id="shares"
                  inputMode="decimal"
                  value={form.shares}
                  onChange={(e) => set("shares", e.target.value)}
                  placeholder="10"
                />
              </div>
            </div>
          )}

          {/* Address pricing: full street address */}
          {isAddress && (
            <div className="space-y-1.5">
              <Label htmlFor="address">Property address</Label>
              <Input
                id="address"
                value={form.address}
                onChange={(e) => set("address", e.target.value)}
                placeholder="123 Main St, Austin, TX 78701"
              />
            </div>
          )}

          {/* Live pricing status line */}
          {(isSymbol || isAddress) && lookup && (
            <p className="flex items-center gap-2 text-xs">
              {pricing ? (
                <span className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="size-3 animate-spin" />
                  {isAddress ? "Estimating value…" : "Fetching price…"}
                </span>
              ) : quote ? (
                <span className="text-success">
                  {isAddress ? (
                    <>
                      Est. {formatCurrency(quote.value)}
                      {quote.low != null && quote.high != null && (
                        <span className="text-muted-foreground">
                          {" "}
                          (range {formatCurrency(quote.low)}–{formatCurrency(quote.high)})
                        </span>
                      )}
                    </>
                  ) : (
                    <>Live: {formatCurrency(quote.value)} / unit</>
                  )}
                </span>
              ) : quoteError ? (
                <span className="text-warning">{ERROR_TEXT[quoteError]}</span>
              ) : null}
            </p>
          )}

          {/* Manual / editable value */}
          {showValueField && (
            <div className="space-y-1.5">
              <Label htmlFor="value">
                {isAddress ? "Estimated value (USD)" : "Value (USD)"}
              </Label>
              <Input
                id="value"
                inputMode="decimal"
                value={form.manualValue}
                onChange={(e) => set("manualValue", e.target.value)}
                placeholder="25000"
              />
            </div>
          )}

          {/* Optional savings yield */}
          {meta?.yield && (
            <div className="space-y-1.5">
              <Label htmlFor="apy">APY % (optional)</Label>
              <Input
                id="apy"
                inputMode="decimal"
                value={form.apy}
                onChange={(e) => set("apy", e.target.value)}
                placeholder="4.5"
              />
              {projectedYield != null && (
                <p className="text-xs text-success">
                  ≈ {formatCurrency(projectedYield)} / yr at {apyNum}% APY
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cost">Amount invested</Label>
              <Input
                id="cost"
                inputMode="decimal"
                value={form.costBasis}
                onChange={(e) => set("costBasis", e.target.value)}
                placeholder="20000"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="purchaseDate">Purchase date</Label>
              <Input
                id="purchaseDate"
                type="date"
                max={new Date().toISOString().slice(0, 10)}
                value={form.purchaseDate}
                onChange={(e) => set("purchaseDate", e.target.value)}
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-sm text-muted-foreground">
              Total:{" "}
              <span className="nums text-foreground">
                {formatCurrency(computedValue)}
              </span>
            </span>
            <Button type="submit" disabled={submitting || computedValue <= 0}>
              {submitting && <Loader2 className="size-4 animate-spin" />}
              Add asset
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
