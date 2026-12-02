import {
  TrendingUp,
  Bitcoin,
  Wallet,
  PiggyBank,
  Landmark,
  Home,
  Car,
  Boxes,
  type LucideIcon,
} from "lucide-react";

/**
 * Canonical asset categories. Slugs are carried over from the original
 * vanilla app (legacy/script.js) and stored verbatim in `assets.category`.
 */
export type CategorySlug =
  | "stocks"
  | "crypto"
  | "checking"
  | "savings"
  | "roth"
  | "real-estate"
  | "vehicles"
  | "other";

/**
 * How an asset in this category is valued:
 *  - 'symbol'  → live quote by ticker (stocks, crypto)
 *  - 'address' → live valuation by street address (real estate)
 *  - 'none'    → manual value
 */
export type PricingKind = "symbol" | "address" | "none";

export interface CategoryMeta {
  /** Built-in CategorySlug or a custom asset-type slug. */
  slug: string;
  label: string;
  icon: LucideIcon;
  /** Optional emoji shown instead of the icon (custom types). */
  emoji?: string;
  /** Default allocation color; overridable per-portfolio via category_colors. */
  color: string;
  /** How the asset is priced. */
  pricing: PricingKind;
  /** Whether to offer an optional APY/yield field (e.g. savings). */
  yield?: boolean;
}

export const CATEGORIES: CategoryMeta[] = [
  { slug: "stocks", label: "Stocks", icon: TrendingUp, color: "#6366f1", pricing: "symbol" },
  { slug: "crypto", label: "Crypto", icon: Bitcoin, color: "#8b5cf6", pricing: "symbol" },
  { slug: "checking", label: "Checking", icon: Wallet, color: "#06b6d4", pricing: "none" },
  { slug: "savings", label: "Savings", icon: PiggyBank, color: "#10b981", pricing: "none", yield: true },
  { slug: "roth", label: "Roth IRA", icon: Landmark, color: "#f59e0b", pricing: "none" },
  { slug: "real-estate", label: "Real Estate", icon: Home, color: "#ec4899", pricing: "address" },
  { slug: "vehicles", label: "Vehicles", icon: Car, color: "#14b8a6", pricing: "none" },
  { slug: "other", label: "Other", icon: Boxes, color: "#94a3b8", pricing: "none" },
];

export const CATEGORY_MAP: Record<CategorySlug, CategoryMeta> = Object.fromEntries(
  CATEGORIES.map((c) => [c.slug, c]),
) as Record<CategorySlug, CategoryMeta>;

export function categoryLabel(slug: string): string {
  return CATEGORY_MAP[slug as CategorySlug]?.label ?? slug;
}

/** Asset classes the growth chart always tracks (invested money). */
const GROWTH_CATEGORIES = new Set(["stocks", "crypto", "roth", "savings"]);

/**
 * Invested or interest-earning — what the value-over-time chart tracks.
 * Checking, real estate, vehicles etc. only count if they carry an APY.
 */
export function isGrowthAsset(a: { category: string; apy: number | null }): boolean {
  return GROWTH_CATEGORIES.has(a.category) || (Number(a.apy) || 0) > 0;
}

/** Has a ticker + units we can price from the market (incl. Roth IRA holdings). */
export function isMarketPriced(a: {
  category: string;
  ticker: string | null;
  shares: number | null;
  pricing_mode?: string;
}): boolean {
  if (!a.ticker?.trim()) return false;
  if (isTradable(a.category)) return a.pricing_mode === "LIVE";
  return a.category === "roth" && (Number(a.shares) || 0) > 0;
}

/** Monthly rate from an annual percentage yield (interest credited once a month). */
export function monthlyRate(apy: number): number {
  return Math.pow(1 + apy / 100, 1 / 12) - 1;
}

/** Tradable = priced by ticker (stocks, crypto) — eligible for share-based history. */
export function isTradable(slug: string): boolean {
  return slug === "stocks" || slug === "crypto";
}

export function categoryColor(
  slug: string,
  overrides?: Record<string, string> | null,
): string {
  return overrides?.[slug] ?? CATEGORY_MAP[slug as CategorySlug]?.color ?? "#94a3b8";
}

/** Default meta for a user-created custom asset type (manual value, generic look). */
const CUSTOM_DEFAULT = { icon: Boxes, color: "#94a3b8", pricing: "none" as const };

/**
 * Built-in categories + any custom ones, ordered by `order` (a slug list). Slugs not present
 * in `order` are appended in their natural order. This is the single source of truth for the
 * category sections, the add/edit dropdowns, and the allocation donut.
 */
export function resolveCategories(
  custom: { slug: string; label: string; emoji?: string }[] = [],
  order: string[] = [],
): CategoryMeta[] {
  const customMetas: CategoryMeta[] = custom.map((c) => ({
    slug: c.slug,
    label: c.label,
    emoji: c.emoji,
    ...CUSTOM_DEFAULT,
  }));
  const all = [...CATEGORIES, ...customMetas];
  if (order.length === 0) return all;
  const rank = new Map(order.map((s, i) => [s, i]));
  return all
    .map((m, i) => ({ m, i }))
    .sort((a, b) => {
      const ra = rank.has(a.m.slug) ? rank.get(a.m.slug)! : Infinity;
      const rb = rank.has(b.m.slug) ? rank.get(b.m.slug)! : Infinity;
      return ra - rb || a.i - b.i; // stable for unlisted slugs
    })
    .map(({ m }) => m);
}

/** Lookup map (slug → meta) across built-in + custom categories. */
export function mergedCategoryMap(
  custom: { slug: string; label: string }[] = [],
): Record<string, CategoryMeta> {
  return Object.fromEntries(resolveCategories(custom).map((m) => [m.slug, m]));
}
