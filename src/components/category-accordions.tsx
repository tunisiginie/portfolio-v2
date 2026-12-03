"use client";

import { useMemo, useState } from "react";
import { ChevronDown, Folder, GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { usePortfolio } from "@/components/portfolio-provider";
import { TransactionsDialog } from "@/components/transactions-dialog";
import { EditAssetDialog } from "@/components/edit-asset-dialog";
import { EditFolderDialog, type FolderRef } from "@/components/edit-folder-dialog";
import { AddCategoryDialog } from "@/components/add-category-dialog";
import {
  categoryColor,
  isGrowthAsset,
  resolveCategories,
  type CategoryMeta,
} from "@/lib/categories";
import { rangeCutoff } from "@/lib/ranges";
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
    <li className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-secondary/60">
      <div className="min-w-0">
        <p className="truncate text-sm">{asset.name}</p>
        {asset.ticker && (
          <p className="nums text-xs text-muted-foreground">
            {asset.ticker}
            {asset.shares ? ` · ${asset.shares} sh` : ""}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3">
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
  onEditFolder,
  ...handlers
}: {
  name: string;
  items: Asset[];
  open: boolean;
  onToggle: () => void;
  onEditFolder: () => void;
} & RowHandlers) {
  const subtotal = items.reduce((s, a) => s + (Number(a.value) || 0), 0);
  return (
    <li>
      <div className="flex items-center gap-1 rounded-lg pr-1 hover:bg-secondary/60">
        <button
          onClick={onToggle}
          aria-expanded={open}
          className="flex flex-1 items-center justify-between gap-3 rounded-lg px-2 py-2"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Folder className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate text-sm font-medium">{name}</span>
            <span className="text-xs text-muted-foreground">({items.length})</span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <span className="nums text-sm">{formatCurrency(subtotal)}</span>
            <ChevronDown
              className={`size-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
            />
          </span>
        </button>
        <button
          onClick={onEditFolder}
          aria-label={`Edit folder ${name}`}
          className="shrink-0 px-1 py-2 text-muted-foreground/60 transition-colors hover:text-foreground"
        >
          <Pencil className="size-4" />
        </button>
      </div>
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

type Group = CategoryMeta & { items: Asset[]; total: number; isCustom: boolean };

/**
 * % change of a section's invested / interest-earning holdings over the range
 * picked on the chart. null for sections the chart doesn't track (checking,
 * real estate, vehicles…) or when there's no history yet.
 */
function useRangeChange(group: Group): number | null {
  const { valueSeries, categorySeries, chartRange } = usePortfolio();
  return useMemo(() => {
    const series = categorySeries[group.slug];
    if (!series || valueSeries.length < 2) return null;
    const cutoff = rangeCutoff(valueSeries[valueSeries.length - 1].date, chartRange);
    let idx = valueSeries.findIndex((p) => p.date >= cutoff);
    if (idx < 0 || idx >= valueSeries.length - 1) idx = Math.max(0, valueSeries.length - 2);
    const start = series[idx];
    // End on today's live value (same as the chart's last point).
    const end = group.items
      .filter(isGrowthAsset)
      .reduce((s, a) => s + (Number(a.value) || 0), 0);
    if (!(start > 0)) return null;
    return ((end - start) / start) * 100;
  }, [categorySeries, valueSeries, chartRange, group.slug, group.items]);
}

/** One draggable, collapsible asset-class section. */
function CategorySection({
  group,
  color,
  pct,
  openFolders,
  toggleFolder,
  onAddAsset,
  onDeleteType,
  onEditFolder,
  rowHandlers,
}: {
  group: Group;
  color: string;
  pct: number;
  openFolders: Set<string>;
  toggleFolder: (key: string) => void;
  onAddAsset?: (slug?: string) => void;
  onDeleteType: (group: Group) => void;
  onEditFolder: (category: string, name: string) => void;
  rowHandlers: RowHandlers;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: group.slug,
  });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 20 : undefined,
    opacity: isDragging ? 0.85 : 1,
  };
  const Icon = group.icon;
  const { folders, ungrouped } = partition(group.items);
  const change = useRangeChange(group);
  const empty = group.items.length === 0;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      className="glass overflow-hidden rounded-2xl"
    >
      <AccordionItem value={group.slug} className="border-0">
        <div className="flex items-center pr-2 pl-1">
          <button
            {...listeners}
            aria-label={`Drag to reorder ${group.label}`}
            className="shrink-0 cursor-grab touch-none px-1 py-3 text-muted-foreground/50 transition-colors hover:text-foreground active:cursor-grabbing"
          >
            <GripVertical className="size-4" />
          </button>
          <AccordionTrigger className="flex-1 py-3 hover:no-underline">
            <div className="flex w-full items-center gap-3 pr-2">
              <span
                className="grid size-9 shrink-0 place-items-center rounded-xl"
                style={{ backgroundColor: `${color}22`, color }}
              >
                {group.emoji ? (
                  <span className="text-lg leading-none">{group.emoji}</span>
                ) : (
                  <Icon className="size-4" />
                )}
              </span>
              <div className="flex-1 text-left">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium">{group.label}</span>
                  <span className="flex items-center gap-2">
                    <span className="nums text-sm font-medium">{formatCurrency(group.total)}</span>
                    {change != null && (
                      <span
                        className={`nums rounded-md px-1.5 py-0.5 text-xs font-semibold ${
                          change >= 0
                            ? "bg-success/15 text-success"
                            : "bg-destructive/15 text-destructive"
                        }`}
                        title="Change over the range selected on the chart"
                      >
                        {change >= 0 ? "▲" : "▼"} {Math.abs(change).toFixed(Math.abs(change) < 10 ? 2 : 1)}%
                      </span>
                    )}
                  </span>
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
          {group.isCustom && (
            <button
              onClick={() => onDeleteType(group)}
              aria-label={`Delete ${group.label} type`}
              className="shrink-0 px-1.5 py-3 text-muted-foreground/50 transition-colors hover:text-destructive"
            >
              <Trash2 className="size-4" />
            </button>
          )}
        </div>
        <AccordionContent className="px-4 pb-3">
          {empty ? (
            <div className="flex flex-col items-center gap-2 py-3 text-center">
              <p className="text-sm text-muted-foreground">No assets yet.</p>
              <button
                onClick={() => onAddAsset?.(group.slug)}
                className="text-sm font-medium text-primary-strong hover:underline"
              >
                + Add asset
              </button>
            </div>
          ) : (
            <ul className="space-y-1">
              {folders.map(([folderName, items]) => {
                const key = `${group.slug}:${folderName}`;
                return (
                  <FolderGroup
                    key={key}
                    name={folderName}
                    items={items}
                    open={openFolders.has(key)}
                    onToggle={() => toggleFolder(key)}
                    onEditFolder={() => onEditFolder(group.slug, folderName)}
                    {...rowHandlers}
                  />
                );
              })}
              {ungrouped.map((a) => (
                <AssetRow key={a.id} asset={a} {...rowHandlers} />
              ))}
            </ul>
          )}
        </AccordionContent>
      </AccordionItem>
    </div>
  );
}

export function CategoryAccordions({
  onAddAsset,
}: {
  onAddAsset?: (slug?: string) => void;
}) {
  const {
    assets,
    portfolio,
    totalBalance,
    removeAsset,
    customCategories,
    categoryOrder,
    setCategoryOrder,
    removeCategory,
  } = usePortfolio();
  const [txnAssetId, setTxnAssetId] = useState<string | null>(null);
  const [editAsset, setEditAsset] = useState<Asset | null>(null);
  const [editFolder, setEditFolder] = useState<FolderRef | null>(null);
  const [openFolders, setOpenFolders] = useState<Set<string>>(new Set());
  const [addTypeOpen, setAddTypeOpen] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Group | null>(null);

  // Deleting an empty custom type is harmless; confirm only when it has assets.
  const onDeleteType = (group: Group) => {
    if (group.items.length > 0) setPendingDelete(group);
    else removeCategory(group.slug);
  };

  const customSlugs = useMemo(
    () => new Set(customCategories.map((c) => c.slug)),
    [customCategories],
  );

  // Ordered sections: show a category when it has assets OR is a custom type.
  const groups: Group[] = useMemo(() => {
    return resolveCategories(customCategories, categoryOrder)
      .map((c) => {
        const items = assets.filter((a) => a.category === c.slug);
        const total = items.reduce((s, a) => s + (Number(a.value) || 0), 0);
        return { ...c, items, total, isCustom: customSlugs.has(c.slug) };
      })
      .filter((g) => g.items.length > 0 || g.isCustom);
  }, [assets, customCategories, categoryOrder, customSlugs]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
  );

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

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const visible = groups.map((g) => g.slug);
    const oldIndex = visible.indexOf(String(active.id));
    const newIndex = visible.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    const movedVisible = arrayMove(visible, oldIndex, newIndex);
    // Persist the full order: reordered visible sections, then any hidden slugs after.
    const allSlugs = resolveCategories(customCategories, categoryOrder).map((c) => c.slug);
    const hidden = allSlugs.filter((s) => !movedVisible.includes(s));
    setCategoryOrder([...movedVisible, ...hidden]);
  }

  const orderedSlugs = groups.map((g) => g.slug);

  return (
    <>
      {groups.length > 0 && (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={orderedSlugs} strategy={verticalListSortingStrategy}>
            <Accordion className="space-y-3">
              {groups.map((g) => {
                const pct = totalBalance > 0 ? (g.total / totalBalance) * 100 : 0;
                const color = categoryColor(g.slug, portfolio?.category_colors);
                return (
                  <CategorySection
                    key={g.slug}
                    group={g}
                    color={color}
                    pct={pct}
                    openFolders={openFolders}
                    toggleFolder={toggleFolder}
                    onAddAsset={onAddAsset}
                    onDeleteType={onDeleteType}
                    onEditFolder={(category, name) => setEditFolder({ category, name })}
                    rowHandlers={rowHandlers}
                  />
                );
              })}
            </Accordion>
          </SortableContext>
        </DndContext>
      )}

      {/* Create a brand-new asset type */}
      <button
        onClick={() => setAddTypeOpen(true)}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-border py-3 text-sm font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
      >
        <Plus className="size-4" />
        Add asset type
      </button>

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
      <EditFolderDialog
        folder={editFolder}
        open={editFolder !== null}
        onOpenChange={(o) => !o && setEditFolder(null)}
      />
      <AddCategoryDialog open={addTypeOpen} onOpenChange={setAddTypeOpen} />

      <Dialog open={pendingDelete !== null} onOpenChange={(o) => !o && setPendingDelete(null)}>
        <DialogContent className="glass max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete “{pendingDelete?.label}”?</DialogTitle>
            <DialogDescription>
              This permanently deletes this asset type and its{" "}
              {pendingDelete?.items.length}{" "}
              {pendingDelete?.items.length === 1 ? "asset" : "assets"}. This can&rsquo;t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (pendingDelete) removeCategory(pendingDelete.slug);
                setPendingDelete(null);
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
