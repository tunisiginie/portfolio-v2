"use client";

import { useEffect, useState } from "react";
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
import { isTradable, monthlyRate, resolveCategories } from "@/lib/categories";
import { formatCurrency } from "@/lib/format";
import type { Asset } from "@/lib/types";

/** Rename an asset, change its $ value, and/or move it to a different folder/account. */
export function EditAssetDialog({
  asset,
  open,
  onOpenChange,
}: {
  asset: Asset | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { assets, updateAsset, customCategories, categoryOrder } = usePortfolio();
  const categories = resolveCategories(customCategories, categoryOrder);
  const [name, setName] = useState("");
  const [folder, setFolder] = useState("");
  const [category, setCategory] = useState<string>("stocks");
  const [value, setValue] = useState("");
  const [apy, setApy] = useState("");
  const [saving, setSaving] = useState(false);

  // Load the selected asset's values whenever the dialog opens for a new asset.
  useEffect(() => {
    if (asset) {
      setName(asset.name);
      setFolder(asset.group_name ?? "");
      setCategory(asset.category);
      setValue(String(Math.round((Number(asset.value) || 0) * 100) / 100));
      setApy(asset.apy != null ? String(asset.apy) : "");
    }
  }, [asset]);

  const existingFolders = Array.from(
    new Set(
      assets
        .map((a) => a.group_name?.trim())
        .filter((g): g is string => Boolean(g)),
    ),
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!asset || !name.trim()) return;
    setSaving(true);
    const patch: Partial<Asset> = {
      name: name.trim(),
      group_name: folder.trim() || null,
      category,
    };
    // Moving to a non-tradable class can't be live-priced — keep the data clean.
    if (!isTradable(category)) patch.pricing_mode = "MANUAL";

    // New $ value. For live-priced holdings, rescale the unit count so the next
    // price refresh keeps the value the user entered (value = units × price).
    // Interest rate — credited once a month on the 1st.
    const newApy = apy.trim() === "" ? null : parseFloat(apy.replace(/[%\s]/g, ""));
    if (newApy === null || (Number.isFinite(newApy) && newApy >= 0)) {
      if (newApy !== (asset.apy ?? null)) patch.apy = newApy;
    }

    const newValue = parseFloat(value.replace(/[$,\s]/g, ""));
    const oldValue = Number(asset.value) || 0;
    if (Number.isFinite(newValue) && newValue >= 0 && Math.abs(newValue - oldValue) > 0.005) {
      patch.value = newValue;
      const shares = Number(asset.shares) || 0;
      if (asset.pricing_mode === "LIVE" && shares > 0 && oldValue > 0) {
        patch.shares = newValue / (oldValue / shares);
      }
    }
    await updateAsset(asset.id, patch);
    setSaving(false);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass max-w-sm">
        <DialogHeader>
          <DialogTitle>Edit asset</DialogTitle>
          <DialogDescription>Rename it, update its value, or move it to a folder.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="edit-category">Asset class</Label>
            <select
              id="edit-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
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
            <Label htmlFor="edit-name">Name</Label>
            <Input
              id="edit-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Apple"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-value">Value ($)</Label>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-muted-foreground">
                $
              </span>
              <Input
                id="edit-value"
                inputMode="decimal"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="0.00"
                className="nums pl-6"
              />
            </div>
          </div>

          {!(isTradable(category) && asset?.pricing_mode === "LIVE") && (
            <div className="space-y-1.5">
              <Label htmlFor="edit-apy">Interest rate — APY % (optional)</Label>
              <Input
                id="edit-apy"
                inputMode="decimal"
                value={apy}
                onChange={(e) => setApy(e.target.value)}
                placeholder="e.g. 4.25"
                className="nums"
              />
              {Number(apy) > 0 && Number(value) > 0 && (
                <p className="text-xs text-muted-foreground">
                  ≈{" "}
                  {formatCurrency(
                    (parseFloat(value.replace(/[$,\s]/g, "")) || 0) * monthlyRate(Number(apy)),
                  )}{" "}
                  / month, added on the 1st
                </p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="edit-folder">Account / Folder (optional)</Label>
            <Input
              id="edit-folder"
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              list="edit-folder-suggestions"
              placeholder="LPL Financial"
            />
            <datalist id="edit-folder-suggestions">
              {existingFolders.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          </div>

          <div className="flex justify-end pt-1">
            <Button type="submit" disabled={saving || !name.trim()}>
              Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
