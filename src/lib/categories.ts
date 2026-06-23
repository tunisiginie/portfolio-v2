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
  slug: CategorySlug;
  label: string;
  icon: LucideIcon;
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
