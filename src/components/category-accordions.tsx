"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Folder, Pencil, Plus, Trash2 } from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { usePortfolio } from "@/components/portfolio-provider";
import { TransactionsDialog } from "@/components/transactions-dialog";
import { EditAssetDialog } from "@/components/edit-asset-dialog";
import { CATEGORIES, categoryColor } from "@/lib/categories";
import { formatCurrency } from "@/lib/format";
import type { Asset } from "@/lib/types";

interface RowHandlers {
  onTxn: (id: string) => void;
  onEdit: (asset: Asset) => void;
  onRemove: (id: string) => void;
}

/** A single asset line — used both directly and inside folders. */
function AssetRow({ asset, onTxn, onEdit, onRemove }: { asset: Asset } & RowHandlers) {
  return (
    <li className="flex items-center justify-between rounded-lg px-2 py-2 hover:bg-secondary/60">
      <div className="min-w-0">
        <p className="truncate text-sm">{asset.name}</p>
        {asset.ticker && (
          <p className="nums text-xs text-muted-foreground">
            {asset.ticker}
            {asset.shares ? ` · ${asset.shares} sh` : ""}
          </p>
        )}
      </div>
      <div className="flex items-center gap-3">
        <span className="nums text-sm">{formatCurrency(asset.value)}</span>
        <button
          onClick={() => onEdit(asset)}
          aria-label={`Edit ${asset.name}`}
          className="text-muted-foreground transition-colors hover:text-foreground"
        >
          <Pencil className="size-4" />
        </button>
        <button
          onClick={() => onTxn(asset.id)}
          aria-label={`Contributions for ${asset.name}`}
          className="text-muted-foreground transition-colors hover:text-foreground"
        >
          <Plus className="size-4" />
        </button>
        <button
          onClick={() => onRemove(asset.id)}
          aria-label={`Remove ${asset.name}`}
          className="text-muted-foreground transition-colors hover:text-destructive"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
    </li>
  );
}

/** A collapsible folder grouping assets that share a `group_name`. */
function FolderGroup({
  name,
  items,
  open,
  onToggle,
  ...handlers
}: {
  name: string;
  items: Asset[];
  open: boolean;
  onToggle: () => void;
} & RowHandlers) {
  const subtotal = items.reduce((s, a) => s + (Number(a.value) || 0), 0);
  return (
    <li>
      <button
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between rounded-lg px-2 py-2 hover:bg-secondary/60"
      >
        <span className="flex min-w-0 items-center gap-2">
          <Folder className="size-4 shrink-0 text-muted-foreground" />
          <span className="truncate text-sm font-medium">{name}</span>
          <span className="text-xs text-muted-foreground">({items.length})</span>
        </span>
        <span className="flex items-center gap-2">
          <span className="nums text-sm">{formatCurrency(subtotal)}</span>
          <ChevronDown
            className={`size-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
          />
        </span>
      </button>
      {open && (
        <ul className="ml-4 space-y-1 border-l border-border pl-2">
          {items.map((a) => (
            <AssetRow key={a.id} asset={a} {...handlers} />
          ))}
        </ul>
      )}
    </li>
  );
}

/** Split a category's assets into named folders + the ungrouped remainder. */
function partition(items: Asset[]): { folders: [string, Asset[]][]; ungrouped: Asset[] } {
  const folders = new Map<string, Asset[]>();
  const ungrouped: Asset[] = [];
  for (const a of items) {
    const g = a.group_name?.trim();
    if (g) folders.set(g, [...(folders.get(g) ?? []), a]);
    else ungrouped.push(a);
  }
  return { folders: [...folders.entries()], ungrouped };
}

export function CategoryAccordions() {
  const { assets, portfolio, totalBalance, removeAsset } = usePortfolio();
  const [txnAssetId, setTxnAssetId] = useState<string | null>(null);
  const [editAsset, setEditAsset] = useState<Asset | null>(null);
  const [openFolders, setOpenFolders] = useState<Set<string>>(new Set());

  const groups = useMemo(() => {
    return CATEGORIES.map((c) => {
      const items = assets.filter((a) => a.category === c.slug);
      const total = items.reduce((s, a) => s + (Number(a.value) || 0), 0);
      return { ...c, items, total };
    }).filter((g) => g.items.length > 0);
  }, [assets]);

  if (groups.length === 0) return null;

  const toggleFolder = (key: string) =>
    setOpenFolders((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const rowHandlers: RowHandlers = {
    onTxn: setTxnAssetId,
    onEdit: setEditAsset,
    onRemove: removeAsset,
  };

  return (
    <>
      <Accordion className="space-y-3">
        {groups.map((g) => {
          const Icon = g.icon;
          const pct = totalBalance > 0 ? (g.total / totalBalance) * 100 : 0;
          const color = categoryColor(g.slug, portfolio?.category_colors);
          const { folders, ungrouped } = partition(g.items);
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
                  {folders.map(([folderName, items]) => {
                    const key = `${g.slug}:${folderName}`;
                    return (
                      <FolderGroup
                        key={key}
                        name={folderName}
                        items={items}
                        open={openFolders.has(key)}
                        onToggle={() => toggleFolder(key)}
                        {...rowHandlers}
                      />
                    );
                  })}
                  {ungrouped.map((a) => (
                    <AssetRow key={a.id} asset={a} {...rowHandlers} />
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
      <EditAssetDialog
        asset={editAsset}
        open={editAsset !== null}
        onOpenChange={(o) => !o && setEditAsset(null)}
      />
    </>
  );
}
