"use client";

import { useRef, useState } from "react";
import { Loader2, Sparkles, Trash2, Upload } from "lucide-react";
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

interface Candidate {
  category: CategorySlug;
  name: string;
  group_name: string | null;
  ticker: string | null;
  shares: number | null;
  value: number;
  cost_basis_total: number | null;
  purchase_date: string | null;
  include: boolean;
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
  const { addAsset, assets } = usePortfolio();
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
        body: JSON.stringify({ image }),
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
      setRows(found.map((a) => ({ ...a, include: true })));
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
    for (const r of selected) {
      const tradable = isTradable(r.category) && !!r.ticker?.trim();
      await addAsset(
        {
          category: r.category,
          name: r.name.trim(),
          group_name: r.group_name?.trim() || undefined,
          ticker: tradable ? r.ticker!.trim().toUpperCase() : undefined,
          shares: tradable && r.shares ? r.shares : undefined,
          value: r.value,
          cost_basis_total: r.cost_basis_total ?? undefined,
          pricing_mode: tradable ? "LIVE" : "MANUAL",
        },
        {
          purchaseDate: r.purchase_date ?? undefined,
          amountInvested: r.cost_basis_total ?? r.value,
          importedFrom: "screenshot_summary",
        },
      );
    }
    reset();
    onOpenChange(false);
  }

  const selectedCount = rows.filter((r) => r.include).length;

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
                      <Input
                        inputMode="decimal"
                        value={String(r.value || "")}
                        onChange={(e) => patch(i, { value: parseFloat(e.target.value) || 0 })}
                        className="col-span-4 h-8 text-xs"
                        placeholder="Value $"
                      />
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
                Import {selectedCount} {selectedCount === 1 ? "asset" : "assets"}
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
