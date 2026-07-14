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

// A small curated set to pick an icon from — no picker dependency needed.
const EMOJI_CHOICES = [
  "💰", "💵", "🏦", "📈", "🪙", "💎", "⌚", "🎨", "🖼️", "🏠",
  "🚗", "🏍️", "⛵", "✈️", "🎸", "📚", "🍷", "🏆", "👟", "💍",
  "🎮", "🌳", "🧸", "🛠️", "💼", "🐕", "🃏", "🔑",
];

/** Create a new custom asset type (a category section) from a name + optional emoji. */
export function AddCategoryDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { addCategory } = usePortfolio();
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState<string>("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) {
      setName("");
      setEmoji("");
    }
  }, [open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    await addCategory(name, emoji || undefined);
    setSaving(false);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass max-w-sm">
        <DialogHeader>
          <DialogTitle>New asset type</DialogTitle>
          <DialogDescription>
            Add your own asset class (e.g. Collectibles, Business, Precious Metals).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="new-type">Name</Label>
            <Input
              id="new-type"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Collectibles"
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <Label>Icon (optional)</Label>
            <div className="grid grid-cols-8 gap-1">
              {EMOJI_CHOICES.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => setEmoji((cur) => (cur === e ? "" : e))}
                  aria-label={`Choose ${e}`}
                  aria-pressed={emoji === e}
                  className={`grid aspect-square place-items-center rounded-md text-lg transition-colors ${
                    emoji === e
                      ? "bg-primary/15 ring-1 ring-primary"
                      : "hover:bg-secondary"
                  }`}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <Button type="submit" disabled={saving || !name.trim()}>
              Create
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
