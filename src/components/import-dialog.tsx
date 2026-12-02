"use client";

import { useRef, useState } from "react";
import { Loader2, RefreshCw, Sparkles, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { usePortfolio } from "@/components/portfolio-provider";
import { CATEGORIES, isTradable, type CategorySlug } from "@/lib/categories";
import { formatCurrency } from "@/lib/format";
import type { Asset } from "@/lib/types";

interface Candidate {
  category: CategorySlug;
  name: string;
  group_name: string | null;
  ticker: string | null;
  shares: number | null;
  value: number;
  cost_basis_total: number | null;
  purchase_date: string | null;
  /** Existing asset this row updates (null → added as a new asset). */
  match_id: string | null;
  /** Interest rate % if the screenshot showed one. */
  apy: number | null;
  include: boolean;
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Fallback when Claude didn't link a row: same ticker or same name, same (or unknown) account. */
function heuristicMatch(c: Omit<Candidate, "include">, assets: Asset[], taken: Set<string>): string | null {
  const g = norm(c.group_name);
  const sameGroup = (a: Asset) => !g || !norm(a.group_name) || norm(a.group_name) === g;
  const pool = assets.filter((a) => !taken.has(a.id) && sameGroup(a));
  const t = norm(c.ticker);
  const byTicker = t ? pool.filter((a) => norm(a.ticker) === t) : [];
  if (byTicker.length === 1) return byTicker[0].id;
  const n = norm(c.name);
  const byName = n ? pool.filter((a) => norm(a.name) === n) : [];
  if (byName.length === 1) return byName[0].id;
  return null;
}

type Phase = "idle" | "analyzing" | "review" | "importing";

const ERROR_TEXT: Record<string, string> = {
  not_configured: "Screenshot import needs an Anthropic API key — add ANTHROPIC_API_KEY to enable it.",
  rate_limited: "Claude is rate-limited right now — try again shortly.",
  bad_request: "That file couldn't be read — upload a PNG, JPG, or WebP image.",
  error: "Couldn't analyze the screenshot — please try again.",
};

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error("read failed"));
    r.readAsDataURL(file);
  });
}

export function ImportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { addAsset, updateAsset, assets } = usePortfolio();
  const byId = new Map(assets.map((a) => [a.id, a]));
  const fileRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [rows, setRows] = useState<Candidate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [analyzeCount, setAnalyzeCount] = useState(0);

  // Existing folder names, for the review-row datalist suggestions.
  const existingFolders = Array.from(
    new Set(
      assets
        .map((a) => a.group_name?.trim())
        .filter((g): g is string => Boolean(g)),
    ),
  );

  function reset() {
    setPhase("idle");
    setRows([]);
    setError(null);
    setAnalyzeCount(0);
  }

  /** Analyze one screenshot; never throws — returns its candidates or an error code. */
  async function analyzeImage(
    image: string,
  ): Promise<{ assets: Omit<Candidate, "include">[]; error?: string }> {
    try {
      const res = await fetch("/api/import/screenshot", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          image,
          existing: assets.map((a) => ({
            id: a.id,
            name: a.name,
            group_name: a.group_name,
            category: a.category,
            ticker: a.ticker,
            value: a.value,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) return { assets: [], error: (data?.error as string) ?? "error" };
      return { assets: (data.assets ?? []) as Omit<Candidate, "include">[] };
    } catch {
      return { assets: [], error: "error" };
    }
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setError(null);
    setAnalyzeCount(files.length);
    setPhase("analyzing");
    try {
      const images = await Promise.all(files.map(readAsDataUrl));
      const results = await Promise.all(images.map(analyzeImage));
      const found = results.flatMap((r) => r.assets);
      if (found.length === 0) {
        const firstError = results.find((r) => r.error)?.error;
        setError(
          firstError
            ? (ERROR_TEXT[firstError] ?? ERROR_TEXT.error)
            : "No holdings were detected in those images.",
        );
        setPhase("idle");
        return;
      }
      // Link each row to an existing asset (Claude's pick, else name/ticker match)
      // so re-uploading the same account updates it instead of duplicating it.
      // If several rows hit the same asset (overlapping screenshots), keep the last.
      const taken = new Set<string>();
      const linked = found.map((a) => {
        const id = a.match_id && byId.has(a.match_id) ? a.match_id : null;
        if (id) taken.add(id);
        return { ...a, match_id: id };
      });
      for (const r of linked) {
        if (!r.match_id) {
          r.match_id = heuristicMatch(r, assets, taken);
          if (r.match_id) taken.add(r.match_id);
        }
      }
      const lastFor = new Map<string, number>();
      linked.forEach((r, i) => r.match_id && lastFor.set(r.match_id, i));
      const deduped = linked.filter((r, i) => !r.match_id || lastFor.get(r.match_id) === i);
      setRows(deduped.map((a) => ({ ...a, include: true })));
      setPhase("review");
    } catch {
      setError(ERROR_TEXT.error);
      setPhase("idle");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function patch(i: number, p: Partial<Candidate>) {
    setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...p } : r)));
  }

  async function importSelected() {
    const selected = rows.filter((r) => r.include && r.name.trim() && r.value > 0);
    if (selected.length === 0) return;
    setPhase("importing");
    let updated = 0;
    for (const r of selected) {
      const tradable = isTradable(r.category) && !!r.ticker?.trim();
      const existing = r.match_id ? byId.get(r.match_id) : undefined;
      if (existing) {
        const patch: Partial<Asset> = {
          name: r.name.trim(),
          value: r.value,
        };
        if (r.group_name?.trim()) patch.group_name = r.group_name.trim();
        if (r.apy != null && r.apy > 0) patch.apy = r.apy;
        if (existing.pricing_mode === "LIVE" && r.shares) patch.shares = r.shares;
        await updateAsset(existing.id, patch);
        updated++;
        continue;
      }
      await addAsset(
        {
          category: r.category,
          name: r.name.trim(),
          group_name: r.group_name?.trim() || undefined,
          ticker: tradable ? r.ticker!.trim().toUpperCase() : undefined,
          shares: tradable && r.shares ? r.shares : undefined,
          value: r.value,
          cost_basis_total: r.cost_basis_total ?? undefined,
          apy: !tradable && r.apy != null && r.apy > 0 ? r.apy : undefined,
          pricing_mode: tradable ? "LIVE" : "MANUAL",
        },
        {
          purchaseDate: r.purchase_date ?? undefined,
          amountInvested: r.cost_basis_total ?? r.value,
          importedFrom: "screenshot_summary",
        },
      );
    }
    if (updated > 0) toast.success(`Updated ${updated} existing ${updated === 1 ? "account" : "accounts"}`);
    reset();
    onOpenChange(false);
  }

  const selectedCount = rows.filter((r) => r.include).length;
  const updateCount = rows.filter((r) => r.include && r.match_id).length;
  const newCount = selectedCount - updateCount;
  const buttonLabel =
    updateCount && newCount
      ? `Update ${updateCount} · Add ${newCount}`
      : updateCount
        ? `Update ${updateCount} ${updateCount === 1 ? "account" : "accounts"}`
        : `Import ${selectedCount} ${selectedCount === 1 ? "asset" : "assets"}`;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="glass max-w-lg">
        <DialogHeader>
          <DialogTitle>Import from screenshot</DialogTitle>
          <DialogDescription>
            Upload a screenshot of your brokerage, wallet, or bank. Claude reads it and pre-fills
            your holdings to confirm.
          </DialogDescription>
        </DialogHeader>

        {phase === "idle" && (
          <div className="space-y-3">
            <button
              onClick={() => fileRef.current?.click()}
              className="flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-secondary/40 px-4 py-8 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              <Upload className="size-6" />
              Choose screenshots (PNG, JPG, WebP) — select one or many
            </button>
            {error && <p className="text-sm text-warning">{error}</p>}
          </div>
        )}

        {phase === "analyzing" && (
          <div className="flex flex-col items-center gap-2 py-10 text-sm text-muted-foreground">
            <Loader2 className="size-6 animate-spin" />
            {analyzeCount > 1
              ? `Reading ${analyzeCount} screenshots…`
              : "Reading your screenshot…"}
          </div>
        )}

        {(phase === "review" || phase === "importing") && (
          <div className="space-y-2">
            <div className="max-h-80 space-y-2 overflow-auto pr-1">
              {rows.map((r, i) => (
                <div
                  key={i}
                  className={`rounded-lg border border-border p-2.5 ${r.include ? "" : "opacity-50"}`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={r.include}
                      onChange={(e) => patch(i, { include: e.target.checked })}
                      className="size-4 accent-[var(--primary)]"
                      aria-label="Include this holding"
                    />
                    <Input
                      value={r.name}
                      onChange={(e) => patch(i, { name: e.target.value })}
                      className="h-8 flex-1"
                      placeholder="Name"
                    />
                    <button
                      onClick={() => setRows((rs) => rs.filter((_, idx) => idx !== i))}
                      aria-label="Remove"
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                  {r.match_id && byId.get(r.match_id) && (
                    <div className="mt-2 flex items-center justify-between gap-2 rounded-md bg-primary/10 px-2 py-1.5 text-xs">
                      <span className="flex min-w-0 items-center gap-1.5 text-primary-strong">
                        <RefreshCw className="size-3 shrink-0" />
                        <span className="truncate">
                          Updates {byId.get(r.match_id)!.name}:{" "}
                          <span className="nums">
                            {formatCurrency(Number(byId.get(r.match_id)!.value) || 0)} →{" "}
                            {formatCurrency(r.value || 0)}
                          </span>
                        </span>
                      </span>
                      <button
                        onClick={() => patch(i, { match_id: null })}
                        className="shrink-0 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                      >
                        Add as new
                      </button>
                    </div>
                  )}
                  <div className="mt-2 grid grid-cols-6 gap-2">
                    <select
                      value={r.category}
                      onChange={(e) => patch(i, { category: e.target.value as CategorySlug })}
                      className="col-span-2 h-8 rounded-md border border-input bg-secondary px-2 text-xs outline-none"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    {isTradable(r.category) ? (
                      <>
                        <Input
                          value={r.ticker ?? ""}
                          onChange={(e) => patch(i, { ticker: e.target.value || null })}
                          className="col-span-2 h-8 text-xs uppercase"
                          placeholder="Ticker"
                        />
                        <Input
                          inputMode="decimal"
                          value={r.shares != null ? String(r.shares) : ""}
                          onChange={(e) =>
                            patch(i, {
                              shares: e.target.value ? parseFloat(e.target.value) : null,
                            })
                          }
                          className="h-8 text-xs"
                          placeholder="Units"
                        />
                        <Input
                          inputMode="decimal"
                          value={String(r.value || "")}
                          onChange={(e) => patch(i, { value: parseFloat(e.target.value) || 0 })}
                          className="h-8 text-xs"
                          placeholder="$"
                        />
                      </>
                    ) : (
                      <>
                        <Input
                          inputMode="decimal"
                          value={String(r.value || "")}
                          onChange={(e) => patch(i, { value: parseFloat(e.target.value) || 0 })}
                          className="col-span-3 h-8 text-xs"
                          placeholder="Value $"
                        />
                        <Input
                          inputMode="decimal"
                          value={r.apy != null ? String(r.apy) : ""}
                          onChange={(e) =>
                            patch(i, { apy: e.target.value ? parseFloat(e.target.value) : null })
                          }
                          className="h-8 text-xs"
                          placeholder="APY%"
                          aria-label="Interest rate (APY %)"
                        />
                      </>
                    )}
                  </div>
                  <Input
                    value={r.group_name ?? ""}
                    onChange={(e) => patch(i, { group_name: e.target.value || null })}
                    list="import-folder-suggestions"
                    className="mt-2 h-8 text-xs"
                    placeholder="Folder / account (optional)"
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-1">
              <button
                onClick={() => fileRef.current?.click()}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Upload a different image
              </button>
              <Button onClick={importSelected} disabled={phase === "importing" || selectedCount === 0}>
                {phase === "importing" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Sparkles className="size-4" />
                )}
                {buttonLabel}
              </Button>
            </div>
          </div>
        )}

        <datalist id="import-folder-suggestions">
          {existingFolders.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>

        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          onChange={onFile}
          className="hidden"
        />
      </DialogContent>
    </Dialog>
  );
}
