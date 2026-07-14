import type { CategorySlug } from "@/lib/categories";

export type PricingMode = "MANUAL" | "LIVE";
export type ImportedFrom = "manual" | "screenshot_summary";

export interface Asset {
  id: string;
  user_id: string;
  portfolio_id: string | null;
  /** Built-in CategorySlug or a user-created custom asset-type slug. */
  category: string;
  name: string;
  /** Optional folder/account this asset is grouped under (e.g. "LPL Financial"). */
  group_name: string | null;
  ticker: string | null;
  shares: number | null;
  address: string | null;
  apy: number | null;
  value: number;
  cost_basis_total: number | null;
  pricing_mode: PricingMode;
  imported_from: ImportedFrom;
  currency: string;
  last_priced_at: string | null;
  created_at: string;
  updated_at: string;
}

/** Fields a user supplies when creating an asset (server fills the rest). */
export type NewAsset = Pick<Asset, "category" | "name"> &
  Partial<
    Pick<
      Asset,
      | "group_name"
      | "ticker"
      | "shares"
      | "address"
      | "apy"
      | "value"
      | "cost_basis_total"
      | "pricing_mode"
    >
  >;

export type TransactionType = "buy" | "sell" | "deposit" | "withdraw";

export interface Transaction {
  id: string;
  user_id: string;
  asset_id: string;
  type: TransactionType;
  /** ISO date (YYYY-MM-DD) the money moved. */
  occurred_on: string;
  /** USD cash in (buy/deposit) or out (sell/withdraw). */
  amount: number;
  /** Units acquired/sold; null for manual (untradable) assets. */
  shares: number | null;
  price_per_unit: number | null;
  created_at: string;
}

/** Fields a user supplies when logging a contribution (server fills the rest). */
export type NewTransaction = Pick<Transaction, "asset_id" | "occurred_on" | "amount"> &
  Partial<Pick<Transaction, "type" | "shares" | "price_per_unit">>;

/** One point on the value-over-time chart. */
export interface ValuePoint {
  /** ISO date (YYYY-MM-DD). */
  date: string;
  value: number;
  costBasis: number;
}

export interface CustomCategory {
  slug: string;
  label: string;
  /** Optional emoji shown as the section icon. */
  emoji?: string;
}

export interface Portfolio {
  id: string;
  user_id: string;
  name: string;
  category_colors: Record<string, string>;
  /** User-created asset types (beyond the built-in 8). */
  custom_categories: CustomCategory[];
  /** Ordered slug list controlling asset-class section order. */
  category_order: string[];
  created_at: string;
}

export interface Profile {
  id: string;
  email: string | null;
  photo_url: string | null;
  is_anonymous: boolean;
  created_at: string;
}

/** Shape returned by the /api/quote/* route handlers. */
export interface Quote {
  value: number; // price per unit (symbol) or total estimate (real estate)
  low: number | null;
  high: number | null;
  currency: string;
  label: string | null;
}

/** Reason a quote failed, surfaced to the UI for precise messaging. */
export type QuoteError =
  | "not_configured"
  | "not_found"
  | "rate_limited"
  | "bad_request"
  | "error";
