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
import type { Asset } from "@/lib/types";

/** Rename an asset and/or move it to a different folder/account. */
export function EditAssetDialog({
  asset,
  open,
  onOpenChange,
}: {
  asset: Asset | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { assets, updateAsset } = usePortfolio();
  const [name, setName] = useState("");
  const [folder, setFolder] = useState("");
  const [saving, setSaving] = useState(false);

  // Load the selected asset's values whenever the dialog opens for a new asset.
  useEffect(() => {
    if (asset) {
      setName(asset.name);
      setFolder(asset.group_name ?? "");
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
    await updateAsset(asset.id, {
      name: name.trim(),
      group_name: folder.trim() || null,
    });
    setSaving(false);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass max-w-sm">
        <DialogHeader>
          <DialogTitle>Edit asset</DialogTitle>
          <DialogDescription>Rename this asset or move it to a folder.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="edit-name">Name</Label>
            <Input
              id="edit-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Apple"
              autoFocus
            />
          </div>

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
