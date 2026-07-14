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
import { resolveCategories } from "@/lib/categories";

export interface FolderRef {
  /** The asset-class slug the folder currently lives under. */
  category: string;
  /** The folder's (trimmed) group_name. */
  name: string;
}

/** Rename a folder and/or move all of its assets to a different asset class. */
export function EditFolderDialog({
  folder,
  open,
  onOpenChange,
}: {
  folder: FolderRef | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { updateFolder, customCategories, categoryOrder } = usePortfolio();
  const categories = resolveCategories(customCategories, categoryOrder);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>("stocks");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (folder) {
      setName(folder.name);
      setCategory(folder.category);
    }
  }, [folder]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!folder || !name.trim()) return;
    setSaving(true);
    await updateFolder(folder, { name: name.trim(), category });
    setSaving(false);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass max-w-sm">
        <DialogHeader>
          <DialogTitle>Edit folder</DialogTitle>
          <DialogDescription>
            Rename this folder or move all of its assets to another class.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="edit-folder-class">Asset class</Label>
            <select
              id="edit-folder-class"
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
            <Label htmlFor="edit-folder-name">Folder name</Label>
            <Input
              id="edit-folder-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="LPL Financial"
              autoFocus
            />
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
