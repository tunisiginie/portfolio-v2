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

/**
 * buy/sell/deposit/withdraw move money in or out of an asset (cost basis).
 * valuation is a balance snapshot: "this asset was worth `amount` on this day".
 * It never touches cost basis — it only drives the net-worth-over-time chart.
 */
export type TransactionType = "buy" | "sell" | "deposit" | "withdraw" | "valuation";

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
  /** Monthly income / expense tracker settings (see cashflow-card). */
  cashflow?: Cashflow;
  created_at: string;
}

export type PayFrequency = "monthly" | "semimonthly" | "biweekly" | "weekly";

export interface Paycheck {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  amount: number;
}

export interface Cashflow {
  monthly_income?: number;
  monthly_expenses?: number;
  pay_frequency?: PayFrequency;
  /** Asset that paychecks land in and daily expenses come out of. */
  account_id?: string | null;
  /** Last local day (YYYY-MM-DD) whose expenses have been deducted. */
  expenses_applied_through?: string;
  /** Per interest-earning asset: last local day interest was credited through. */
  interest_through?: Record<string, string>;
  paychecks?: Paycheck[];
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
