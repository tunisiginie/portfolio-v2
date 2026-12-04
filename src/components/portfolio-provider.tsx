"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { User } from "@supabase/supabase-js";
import { toast } from "sonner";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type {
  Asset,
  Cashflow,
  CustomCategory,
  ImportedFrom,
  NewAsset,
  NewTransaction,
  Portfolio,
  Transaction,
  ValuePoint,
} from "@/lib/types";
import { RANGES, type RangeKey } from "@/lib/ranges";
import { setAmountsHidden } from "@/lib/format";
import { CATEGORIES, isGrowthAsset, isMarketPriced, monthlyRate } from "@/lib/categories";

// ─── localStorage keys ────────────────────────────────────────────────────────
const LS_ASSETS = "ft_v1_assets";
const LS_PORTFOLIO = "ft_v1_portfolio";
const LS_TRANSACTIONS = "ft_v1_transactions";

function readLocalAssets(): Asset[] {
  try {
    const raw = localStorage.getItem(LS_ASSETS);
    return raw ? (JSON.parse(raw) as Asset[]) : [];
  } catch {
    return [];
  }
}

function readLocalTransactions(): Transaction[] {
  try {
    const raw = localStorage.getItem(LS_TRANSACTIONS);
    return raw ? (JSON.parse(raw) as Transaction[]) : [];
  } catch {
    return [];
  }
}

function writeLocalTransactions(txns: Transaction[]) {
  localStorage.setItem(LS_TRANSACTIONS, JSON.stringify(txns));
}

const isTradableCategory = (c: string) => c === "stocks" || c === "crypto";
const txnSign = (t: Transaction["type"]) =>
  t === "sell" || t === "withdraw" ? -1 : 1;
const isoDay = (d: string | number | Date) =>
  new Date(d).toISOString().slice(0, 10);
/** The user's local calendar day (YYYY-MM-DD) — used for paydays + daily expenses. */
export const localDay = (d: string | number | Date = new Date()) =>
  new Date(d).toLocaleDateString("en-CA");
const addDays = (day: string, n: number) => {
  const dt = new Date(`${day}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
};
const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000,
  );
/** Money-moving events (count toward cost basis); excludes balance snapshots. */
const isFlow = (t: Transaction) => t.type !== "valuation";
const isLivePriced = (a: Asset) => isMarketPriced(a);
/** 1st-of-month dates d with from < d <= to (when monthly interest posts). */
function interestDaysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7)); // next month after `from` (1-based → index)
  for (let guard = 0; guard < 120; guard++) {
    if (m === 12) { y += 1; m = 1; } else { m += 1; }
    const d = `${y}-${String(m).padStart(2, "0")}-01`;
    if (d > to) break;
    if (d > from) out.push(d);
  }
  return out;
}
const HISTORY_YEARS = 5;

/** An asset's balance at the end of the day before `day`, from its event log. */
function balanceBefore(txns: Transaction[], assetId: string, day: string): number | null {
  const lots = txns
    .filter((t) => t.asset_id === assetId && t.occurred_on < day)
    .sort((a, b) =>
      a.occurred_on !== b.occurred_on
        ? a.occurred_on.localeCompare(b.occurred_on)
        : Number(a.type === "valuation") - Number(b.type === "valuation"),
    );
  if (lots.length === 0) return null;
  let bal = 0;
  for (const t of lots) {
    bal = t.type === "valuation" ? Number(t.amount) || 0 : bal + txnSign(t.type) * (Number(t.amount) || 0);
  }
  return bal;
}

interface Mark {
  asset_id: string;
  occurred_on: string;
  amount: number;
}

function readLocalPortfolio(): Portfolio {
  try {
    const raw = localStorage.getItem(LS_PORTFOLIO);
    if (raw) return JSON.parse(raw) as Portfolio;
  } catch { /* empty */ }
  return {
    id: "local",
    user_id: "local",
    name: "My Portfolio",
    category_colors: {},
    custom_categories: [],
    category_order: [],
    created_at: new Date().toISOString(),
  };
}

function writeLocal(assets: Asset[], portfolio: Portfolio) {
  localStorage.setItem(LS_ASSETS, JSON.stringify(assets));
  localStorage.setItem(LS_PORTFOLIO, JSON.stringify(portfolio));
}

function clearLocal() {
  localStorage.removeItem(LS_ASSETS);
  localStorage.removeItem(LS_PORTFOLIO);
  localStorage.removeItem(LS_TRANSACTIONS);
}

// ─── Context ──────────────────────────────────────────────────────────────────

/**
 * 'local'  — no Supabase configured; data lives in localStorage only.
 * 'cloud'  — Supabase connected; data is server-side.
 */
export type StorageMode = "local" | "cloud";

interface PortfolioContextValue {
  user: User | null;
  /** True when signed in with a real (non-anonymous) account. */
  isAuthenticated: boolean;
  /** True when the user has NO persistent account (local mode or anon session). */
  isAnonymous: boolean;
  storageMode: StorageMode;
  loading: boolean;
  portfolio: Portfolio | null;
  assets: Asset[];
  totalBalance: number;
  /** Invested + interest-earning assets only (what the chart tracks). */
  investedBalance: number;
  totalCostBasis: number;
  totalReturn: number;
  /** True while a price refresh is in flight. */
  refreshing: boolean;
  /** Re-quote all LIVE-priced assets. `force` re-prices real estate even if recent. */
  refreshPrices: (force?: boolean) => Promise<void>;
  /** Create an asset; optionally records the initial contribution (date + amount). */
  addAsset: (
    input: NewAsset,
    opts?: {
      purchaseDate?: string;
      amountInvested?: number;
      importedFrom?: ImportedFrom;
    },
  ) => Promise<void>;
  removeAsset: (id: string) => Promise<void>;
  /** Patch an existing asset (e.g. rename, reassign folder, change $ value). */
  updateAsset: (id: string, patch: Partial<Asset>) => Promise<void>;
  /** Monthly income / expenses tracker. */
  cashflow: Cashflow;
  updateCashflow: (patch: Partial<Cashflow>) => Promise<void>;
  /** Record a paycheck: adds it to the pay-into account's balance. */
  logPaycheck: (amount: number, date: string) => Promise<void>;
  /** Undo a logged paycheck (subtracts it back out). */
  removePaycheck: (id: string) => Promise<void>;
  /** Rename a folder and/or move all its assets to another asset class. */
  updateFolder: (
    from: { category: string; name: string },
    patch: { name?: string; category?: string },
  ) => Promise<void>;
  /** Contribution log driving cost basis + the value-over-time chart. */
  transactions: Transaction[];
  addTransaction: (input: NewTransaction) => Promise<void>;
  removeTransaction: (id: string) => Promise<void>;
  /** Reconstructed daily value series (full range); chart slices it per range. */
  valueSeries: ValuePoint[];
  /** Daily value per category, aligned with valueSeries dates. */
  categorySeries: Record<string, number[]>;
  /** Time range selected on the chart (drives the % change on each section). */
  chartRange: RangeKey;
  setChartRange: (r: RangeKey) => void;
  historyLoading: boolean;
  /** Privacy mode: hide $ amounts, keep percentages. */
  privacy: boolean;
  togglePrivacy: () => void;
  loadHistory: () => Promise<void>;
  renamePortfolio: (name: string) => Promise<void>;
  setCategoryColor: (category: string, color: string) => Promise<void>;
  /** User-created asset types + their persisted section order. */
  customCategories: CustomCategory[];
  categoryOrder: string[];
  /** Create a new custom asset type from a label (with an optional emoji icon). */
  addCategory: (label: string, emoji?: string) => Promise<void>;
  /** Delete a custom asset type and every asset inside it. */
  removeCategory: (slug: string) => Promise<void>;
  /** Persist a new order (slug list) for the asset-class sections. */
  setCategoryOrder: (order: string[]) => Promise<void>;
  /** Creates a permanent account, carrying over any existing assets (local or anon). */
  upgradeAccount: (email: string, password: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const PortfolioContext = createContext<PortfolioContextValue | null>(null);

export function usePortfolio() {
  const ctx = useContext(PortfolioContext);
  if (!ctx) throw new Error("usePortfolio must be used within PortfolioProvider");
  return ctx;
}

// ─── Provider ─────────────────────────────────────────────────────────────────

export function PortfolioProvider({ children }: { children: React.ReactNode }) {
  const configured = isSupabaseConfigured();
  const supabase = useMemo(
    () => (configured ? createClient() : null),
    [configured],
  );

  const [storageMode, setStorageMode] = useState<StorageMode>(
    configured ? "cloud" : "local",
  );
  const [user, setUser] = useState<User | null>(null);
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [valueSeries, setValueSeries] = useState<ValuePoint[]>([]);
  const [categorySeries, setCategorySeries] = useState<Record<string, number[]>>({});
  const [privacy, setPrivacy] = useState(false);
  // Apply before children render so every formatted amount agrees.
  setAmountsHidden(privacy);
  useEffect(() => {
    try {
      if (localStorage.getItem("nw-privacy") === "1") setPrivacy(true);
    } catch {}
  }, []);
  const togglePrivacy = useCallback(() => {
    setPrivacy((p) => {
      const next = !p;
      try {
        localStorage.setItem("nw-privacy", next ? "1" : "0");
      } catch {}
      return next;
    });
  }, []);
  const [chartRange, setChartRangeState] = useState<RangeKey>("1M");
  // Remember the picked range on this device.
  useEffect(() => {
    try {
      const saved = localStorage.getItem("nw-chart-range");
      if (saved && RANGES.some((r) => r.key === saved)) setChartRangeState(saved as RangeKey);
    } catch {}
  }, []);
  const setChartRange = useCallback((r: RangeKey) => {
    setChartRangeState(r);
    try {
      localStorage.setItem("nw-chart-range", r);
    } catch {}
  }, []);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const didAutoRefresh = useRef(false);

  // ── Cloud helpers ────────────────────────────────────────────────────────
  const loadCloudData = useCallback(
    async (uid: string) => {
      if (!supabase) return;
      const [{ data: pf }, { data: rows }, { data: txns }] = await Promise.all([
        supabase.from("portfolios").select("*").eq("user_id", uid).limit(1).maybeSingle(),
        supabase
          .from("assets")
          .select("*")
          .eq("user_id", uid)
          .order("created_at", { ascending: true }),
        supabase
          .from("transactions")
          .select("*")
          .eq("user_id", uid)
          .order("occurred_on", { ascending: true }),
      ]);
      // Coalesce the newer jsonb columns in case a row predates them.
      setPortfolio(
        pf
          ? {
              ...(pf as Portfolio),
              custom_categories: (pf as Portfolio).custom_categories ?? [],
              category_order: (pf as Portfolio).category_order ?? [],
              cashflow: (pf as Portfolio).cashflow ?? {},
            }
          : null,
      );
      setAssets((rows as Asset[]) ?? []);
      setTransactions((txns as Transaction[]) ?? []);
    },
    [supabase],
  );

  /** Push any local assets + contributions into Supabase after sign-in. */
  const migrateLocalToCloud = useCallback(
    async (uid: string, pfId: string | null) => {
      const localAssets = readLocalAssets();
      if (!supabase || localAssets.length === 0) return;
      // Keep the local uuids so transaction → asset references stay intact.
      const assetRows = localAssets.map((a) => ({
        ...a,
        user_id: uid,
        portfolio_id: pfId,
      }));
      await supabase.from("assets").insert(assetRows);

      const localTxns = readLocalTransactions();
      if (localTxns.length > 0) {
        const txnRows = localTxns.map((t) => ({ ...t, user_id: uid }));
        await supabase.from("transactions").insert(txnRows);
      }
      clearLocal();
      toast.success(`Imported ${localAssets.length} local asset${localAssets.length > 1 ? "s" : ""} to your account.`);
    },
    [supabase],
  );

  // ── Mount: initialise store ──────────────────────────────────────────────
  useEffect(() => {
    // LOCAL MODE — no Supabase; load from localStorage immediately.
    if (!supabase) {
      setPortfolio(readLocalPortfolio());
      setAssets(readLocalAssets());
      setTransactions(readLocalTransactions());
      setStorageMode("local");
      setLoading(false);
      return;
    }

    // CLOUD MODE — try to get/create an anonymous Supabase session.
    let active = true;
    (async () => {
      let { data: { user: u } } = await supabase.auth.getUser();
      if (!u) {
        const { data, error } = await supabase.auth.signInAnonymously();
        if (error) { if (active) setLoading(false); return; }
        u = data.user;
      }
      if (!active) return;
      setUser(u);
      setStorageMode("cloud");
      if (u) await loadCloudData(u.id);
      if (active) setLoading(false);
    })();

    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
    });
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, [supabase, loadCloudData]);

  // ── Warn before close when data is local-only ────────────────────────────
  useEffect(() => {
    if (storageMode !== "local") return;
    const handler = (e: BeforeUnloadEvent) => {
      if (assets.length === 0) return;
      e.preventDefault();
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [storageMode, assets.length]);

  // ── Derived totals ───────────────────────────────────────────────────────
  const totalBalance = useMemo(
    () => assets.reduce((s, a) => s + (Number(a.value) || 0), 0),
    [assets],
  );
  const investedBalance = useMemo(
    () => assets.filter(isGrowthAsset).reduce((s, a) => s + (Number(a.value) || 0), 0),
    [assets],
  );
  const totalCostBasis = useMemo(
    () => assets.reduce((s, a) => s + (Number(a.cost_basis_total) || 0), 0),
    [assets],
  );
  const totalReturn = useMemo(
    () => (totalCostBasis > 0 ? ((totalBalance - totalCostBasis) / totalCostBasis) * 100 : 0),
    [totalBalance, totalCostBasis],
  );

  // Latest snapshots for loadHistory, so its identity stays stable (no refetch
  // on every live-price tick — only when holdings/contributions actually change).
  // Synced via effects (refs must not be written during render); event handlers
  // that need a synchronous value also assign these directly.
  const assetsRef = useRef(assets);
  const txnsRef = useRef(transactions);

  // Keep the document title in sync with the portfolio name so the browser tab
  // — and the iOS "Add to Home Screen" suggested name — follow what the user
  // named their portfolio (falls back to "Net Worth").
  useEffect(() => {
    document.title = portfolio?.name?.trim() || "Net Worth";
  }, [portfolio?.name]);

  useEffect(() => {
    assetsRef.current = assets;
  }, [assets]);
  useEffect(() => {
    txnsRef.current = transactions;
  }, [transactions]);

  // ── Transactions (contribution log) ───────────────────────────────────────
  const addTransaction = useCallback(
    async (input: NewTransaction) => {
      const now = new Date().toISOString();
      const txn: Transaction = {
        id: crypto.randomUUID(),
        user_id: user?.id ?? "local",
        asset_id: input.asset_id,
        type: input.type ?? "buy",
        occurred_on: input.occurred_on,
        amount: input.amount,
        shares: input.shares ?? null,
        price_per_unit: input.price_per_unit ?? null,
        created_at: now,
      };
      const nextTxns = [...txnsRef.current, txn];
      const lots = nextTxns.filter((t) => t.asset_id === txn.asset_id);

      // Roll the asset's cost basis (+ shares for tradables) up from its lots.
      let updatedAsset: Asset | undefined;
      const nextAssets = assetsRef.current.map((a) => {
        if (a.id !== txn.asset_id) return a;
        const costBasis = lots
          .filter(isFlow)
          .reduce((s, t) => s + txnSign(t.type) * (Number(t.amount) || 0), 0);
        const patch: Partial<Asset> = { cost_basis_total: costBasis };
        if (isTradableCategory(a.category)) {
          const shares = lots
            .filter(isFlow)
            .reduce((s, t) => s + txnSign(t.type) * (Number(t.shares) || 0), 0);
          if (shares) patch.shares = shares;
        }
        updatedAsset = { ...a, ...patch };
        return updatedAsset;
      });

      setTransactions(nextTxns);
      setAssets(nextAssets);

      if (storageMode === "local") {
        writeLocalTransactions(nextTxns);
        writeLocal(nextAssets, portfolio ?? readLocalPortfolio());
        return;
      }
      if (!supabase || !user) return;
      const { error } = await supabase.from("transactions").insert(txn);
      if (error) {
        setTransactions(txnsRef.current);
        toast.error("Couldn't save contribution");
        return;
      }
      if (updatedAsset) {
        void supabase
          .from("assets")
          .update({
            cost_basis_total: updatedAsset.cost_basis_total,
            shares: updatedAsset.shares,
          })
          .eq("id", updatedAsset.id);
      }
    },
    [supabase, user, portfolio, storageMode],
  );

  const removeTransaction = useCallback(
    async (id: string) => {
      const removed = txnsRef.current.find((t) => t.id === id);
      if (!removed) return;
      const nextTxns = txnsRef.current.filter((t) => t.id !== id);
      const lots = nextTxns.filter((t) => t.asset_id === removed.asset_id);

      let updatedAsset: Asset | undefined;
      const nextAssets = assetsRef.current.map((a) => {
        if (a.id !== removed.asset_id) return a;
        const costBasis = lots
          .filter(isFlow)
          .reduce((s, t) => s + txnSign(t.type) * (Number(t.amount) || 0), 0);
        const patch: Partial<Asset> = { cost_basis_total: costBasis };
        if (isTradableCategory(a.category)) {
          patch.shares = lots
            .filter(isFlow)
            .reduce((s, t) => s + txnSign(t.type) * (Number(t.shares) || 0), 0);
        }
        updatedAsset = { ...a, ...patch };
        return updatedAsset;
      });

      setTransactions(nextTxns);
      setAssets(nextAssets);

      if (storageMode === "local") {
        writeLocalTransactions(nextTxns);
        writeLocal(nextAssets, portfolio ?? readLocalPortfolio());
        return;
      }
      if (!supabase) return;
      await supabase.from("transactions").delete().eq("id", id);
      if (updatedAsset) {
        void supabase
          .from("assets")
          .update({
            cost_basis_total: updatedAsset.cost_basis_total,
            shares: updatedAsset.shares,
          })
          .eq("id", updatedAsset.id);
      }
    },
    [supabase, portfolio, storageMode],
  );

  // Reconstruct the daily value series from holdings + their contribution lots.
  const loadHistory = useCallback(async () => {
    // The chart tracks invested + interest-earning money only.
    const currentAssets = assetsRef.current.filter(isGrowthAsset);
    if (currentAssets.length === 0) {
      setValueSeries([]);
      setCategorySeries({});
      return;
    }
    const byAsset = new Map<string, Transaction[]>();
    for (const t of txnsRef.current) {
      const arr = byAsset.get(t.asset_id) ?? [];
      arr.push(t);
      byAsset.set(t.asset_id, arr);
    }
    const holdings = currentAssets.map((a) => {
      const lots = (byAsset.get(a.id) ?? []).map((t) => ({
        date: t.occurred_on,
        amount: Number(t.amount) || 0,
        shares: t.shares,
        type: t.type,
      }));
      // Pre-transactions assets: synthesize one lot from creation + cost basis.
      if (lots.length === 0) {
        lots.push({
          date: isoDay(a.created_at),
          amount: Number(a.cost_basis_total ?? a.value) || 0,
          shares: a.shares,
          type: "buy",
        });
      }
      return { category: a.category, ticker: a.ticker, lots };
    });

    setHistoryLoading(true);
    try {
      const res = await fetch("/api/history", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          holdings,
          // Go back up to 5 years so market holdings show their real history.
          from: addDays(localDay(), -Math.round(HISTORY_YEARS * 365.25)),
        }),
      });
      if (!res.ok) return;
      const { series, byCategory } = (await res.json()) as {
        series: ValuePoint[];
        byCategory?: Record<string, number[]>;
      };
      setValueSeries(series ?? []);
      setCategorySeries(byCategory ?? {});
    } catch {
      /* keep the previous series on failure */
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  // Refetch the series whenever holdings/contributions change — but not on live
  // price ticks (the signature excludes the volatile `value` field).
  const historySignature = useMemo(
    () =>
      JSON.stringify({
        a: assets.map((a) => [
          a.id,
          a.category,
          a.ticker,
          a.created_at,
          a.cost_basis_total,
          a.shares,
          a.apy,
        ]),
        t: transactions.map((t) => [
          t.id,
          t.asset_id,
          t.type,
          t.occurred_on,
          t.amount,
          t.shares,
        ]),
      }),
    [assets, transactions],
  );

  useEffect(() => {
    if (loading) return;
    void loadHistory();
  }, [historySignature, loading, loadHistory]);

  // ── CRUD ─────────────────────────────────────────────────────────────────
  const addAsset = useCallback(
    async (
      input: NewAsset,
      opts?: {
        purchaseDate?: string;
        amountInvested?: number;
        importedFrom?: ImportedFrom;
      },
    ) => {
      const nowIso = new Date().toISOString();
      const mode = input.pricing_mode ?? "MANUAL";
      const newAsset: Asset = {
        id: crypto.randomUUID(),
        user_id: user?.id ?? "local",
        portfolio_id: portfolio?.id ?? null,
        category: input.category,
        name: input.name,
        group_name: input.group_name ?? null,
        ticker: input.ticker ?? null,
        shares: input.shares ?? null,
        address: input.address ?? null,
        apy: input.apy ?? null,
        value: input.value ?? 0,
        cost_basis_total: input.cost_basis_total ?? null,
        pricing_mode: mode,
        imported_from: opts?.importedFrom ?? "manual",
        currency: "USD",
        last_priced_at: mode === "LIVE" ? nowIso : null,
        created_at: nowIso,
        updated_at: nowIso,
      };

      // Insert with the client-generated id so local and cloud share one id and
      // the just-added asset is immediately available for the rollup below.
      const next = [...assetsRef.current, newAsset];
      setAssets(next);
      assetsRef.current = next;

      if (storageMode === "local") {
        writeLocal(next, portfolio ?? readLocalPortfolio());
      } else {
        if (!supabase || !user) return;
        const { error } = await supabase.from("assets").insert(newAsset);
        if (error) {
          const reverted = assetsRef.current.filter((a) => a.id !== newAsset.id);
          setAssets(reverted);
          assetsRef.current = reverted;
          toast.error("Couldn't save asset");
          return;
        }
      }

      // Record the opening contribution so it shows on the value-over-time chart.
      const amount =
        opts?.amountInvested ?? input.cost_basis_total ?? input.value ?? 0;
      if (amount > 0) {
        await addTransaction({
          asset_id: newAsset.id,
          occurred_on: opts?.purchaseDate ?? isoDay(nowIso),
          amount,
          type: "buy",
          shares: input.shares ?? null,
        });
      }

      toast.success(`Added ${input.name}`);
    },
    [supabase, user, portfolio, storageMode, addTransaction],
  );

  const removeAsset = useCallback(
    async (id: string) => {
      const prevAssets = assetsRef.current;
      const prevTxns = txnsRef.current;
      const next = prevAssets.filter((a) => a.id !== id);
      const nextTxns = prevTxns.filter((t) => t.asset_id !== id);
      setAssets(next);
      setTransactions(nextTxns);
      assetsRef.current = next;
      txnsRef.current = nextTxns;

      if (storageMode === "local") {
        writeLocal(next, portfolio ?? readLocalPortfolio());
        writeLocalTransactions(nextTxns);
        return;
      }
      if (!supabase) return;
      // Transactions cascade-delete via the FK; just remove the asset row.
      const { error } = await supabase.from("assets").delete().eq("id", id);
      if (error) {
        setAssets(prevAssets);
        setTransactions(prevTxns);
        assetsRef.current = prevAssets;
        txnsRef.current = prevTxns;
        toast.error("Couldn't remove asset");
      }
    },
    [supabase, portfolio, storageMode],
  );

  /**
   * Upsert balance snapshots (one per asset per day) — these are what let the
   * chart show a manual asset's value changing over time.
   */
  const upsertMarks = useCallback(
    async (marks: Mark[]) => {
      if (marks.length === 0) return;
      const keys = new Set(marks.map((m) => `${m.asset_id}|${m.occurred_on}`));
      const replaced = txnsRef.current.filter(
        (t) => t.type === "valuation" && keys.has(`${t.asset_id}|${t.occurred_on}`),
      );
      const replacedIds = new Set(replaced.map((t) => t.id));
      const now = new Date().toISOString();
      const rows: Transaction[] = marks.map((m) => ({
        id: crypto.randomUUID(),
        user_id: user?.id ?? "local",
        asset_id: m.asset_id,
        type: "valuation",
        occurred_on: m.occurred_on,
        amount: Math.round(m.amount * 100) / 100,
        shares: null,
        price_per_unit: null,
        created_at: now,
      }));
      const next = [...txnsRef.current.filter((t) => !replacedIds.has(t.id)), ...rows];
      setTransactions(next);
      txnsRef.current = next;

      if (storageMode === "local") {
        writeLocalTransactions(next);
        return;
      }
      if (!supabase || !user) return;
      if (replaced.length > 0) {
        await supabase.from("transactions").delete().in("id", [...replacedIds]);
      }
      const { error } = await supabase.from("transactions").insert(rows);
      if (error) toast.error("Couldn't save balance history");
    },
    [supabase, user, storageMode],
  );

  /**
   * Snapshots for a manual asset whose value just changed today. If the log
   * doesn't already explain the old value, anchor it on yesterday so the chart
   * shows the change happening today (not a jump somewhere in the past).
   */
  const marksForChange = useCallback(
    (asset: Asset, oldValue: number, newValue: number): Mark[] => {
      const today = localDay();
      const marks: Mark[] = [];
      const hasEventToday = txnsRef.current.some(
        (t) => t.asset_id === asset.id && t.occurred_on === today,
      );
      if (!hasEventToday && localDay(asset.created_at) < today) {
        const before = balanceBefore(txnsRef.current, asset.id, today);
        if (before == null || Math.abs(before - oldValue) > 0.005) {
          marks.push({ asset_id: asset.id, occurred_on: addDays(today, -1), amount: oldValue });
        }
      }
      marks.push({ asset_id: asset.id, occurred_on: today, amount: newValue });
      return marks;
    },
    [],
  );

  const updateAsset = useCallback(
    async (id: string, patch: Partial<Asset>, opts?: { skipMark?: boolean }) => {
      const prev = assetsRef.current;
      const before = prev.find((a) => a.id === id);
      const next = prev.map((a) => (a.id === id ? { ...a, ...patch } : a));
      setAssets(next);
      assetsRef.current = next;

      // A changed $ value on a manually-valued asset is a real net-worth move.
      const after = next.find((a) => a.id === id);
      if (
        !opts?.skipMark &&
        before &&
        after &&
        patch.value !== undefined &&
        Math.abs((Number(before.value) || 0) - (Number(patch.value) || 0)) > 0.005 &&
        !isLivePriced(after)
      ) {
        await upsertMarks(
          marksForChange(after, Number(before.value) || 0, Number(patch.value) || 0),
        );
      }

      if (storageMode === "local") {
        writeLocal(next, portfolio ?? readLocalPortfolio());
        return;
      }
      if (!supabase) return;
      const { error } = await supabase.from("assets").update(patch).eq("id", id);
      if (error) {
        setAssets(prev);
        assetsRef.current = prev;
        toast.error("Couldn't update asset");
      }
    },
    [supabase, portfolio, storageMode, upsertMarks, marksForChange],
  );

  // ── Cash flow (monthly income + expenses) ────────────────────────────────
  const cashflow: Cashflow = useMemo(() => portfolio?.cashflow ?? {}, [portfolio?.cashflow]);
  const portfolioRef = useRef(portfolio);
  useEffect(() => {
    portfolioRef.current = portfolio;
  }, [portfolio]);

  const updateCashflow = useCallback(
    async (patch: Partial<Cashflow>) => {
      const pf = portfolioRef.current;
      if (!pf) return;
      const nextCf: Cashflow = { ...(pf.cashflow ?? {}), ...patch };
      // Start deducting expenses from today forward once there's an account
      // and an amount — never retroactively.
      if (!nextCf.expenses_applied_through && nextCf.account_id && (nextCf.monthly_expenses ?? 0) > 0) {
        nextCf.expenses_applied_through = localDay();
      }
      const next = { ...pf, cashflow: nextCf };
      setPortfolio(next);
      portfolioRef.current = next;

      if (storageMode === "local") {
        writeLocal(assetsRef.current, next);
        return;
      }
      if (!supabase) return;
      const { error } = await supabase
        .from("portfolios")
        .update({ cashflow: nextCf })
        .eq("id", pf.id);
      if (error) {
        setPortfolio(pf);
        portfolioRef.current = pf;
        toast.error("Couldn't save cash flow");
      }
    },
    [supabase, storageMode],
  );

  const logPaycheck = useCallback(
    async (amount: number, date: string) => {
      const cf = portfolioRef.current?.cashflow ?? {};
      const acct = assetsRef.current.find((a) => a.id === cf.account_id);
      if (!acct || !(amount > 0)) {
        toast.error("Pick the account your pay goes into first.");
        return;
      }
      await updateAsset(acct.id, { value: (Number(acct.value) || 0) + amount });
      const paychecks = [
        { id: crypto.randomUUID(), date, amount },
        ...(cf.paychecks ?? []),
      ].slice(0, 36);
      await updateCashflow({ paychecks });
      toast.success(`Added ${amount.toLocaleString("en-US", { style: "currency", currency: "USD" })} to ${acct.name}`);
    },
    [updateAsset, updateCashflow],
  );

  const removePaycheck = useCallback(
    async (id: string) => {
      const cf = portfolioRef.current?.cashflow ?? {};
      const pc = (cf.paychecks ?? []).find((p) => p.id === id);
      if (!pc) return;
      const acct = assetsRef.current.find((a) => a.id === cf.account_id);
      if (acct) await updateAsset(acct.id, { value: (Number(acct.value) || 0) - pc.amount });
      await updateCashflow({ paychecks: (cf.paychecks ?? []).filter((p) => p.id !== id) });
    },
    [updateAsset, updateCashflow],
  );

  // Daily upkeep, run when the app opens:
  //  1. Interest — every asset with an APY gets one month of interest credited
  //     on the 1st of each month (monthly compounding from the APY).
  //  2. Expenses — (monthly expenses × 12 ÷ 365) per day comes out of the
  //     pay-into account for every day since the last run.
  // Each writes dated balance snapshots so the chart moves on the right days.
  const upkeepRunning = useRef(false);
  useEffect(() => {
    if (loading || upkeepRunning.current || !portfolio) return;
    const today = localDay();
    const cf = portfolio.cashflow ?? {};
    const interestThrough = cf.interest_through ?? {};
    const interestDue = assets.filter(
      (a) =>
        (Number(a.apy) || 0) > 0 &&
        !isLivePriced(a) &&
        (!interestThrough[a.id] || interestDaysBetween(interestThrough[a.id], today).length > 0),
    );
    const monthlyExp = Number(cf.monthly_expenses) || 0;
    const expThrough = cf.expenses_applied_through;
    const expDue =
      monthlyExp > 0 &&
      !!expThrough &&
      daysBetween(expThrough, today) > 0 &&
      assets.some((a) => a.id === cf.account_id);
    if (interestDue.length === 0 && !expDue) return;

    upkeepRunning.current = true;
    (async () => {
      try {
        const patch: Partial<Cashflow> = {};
        const valueOf = (id: string) =>
          Number(assetsRef.current.find((a) => a.id === id)?.value) || 0;
        const hasMarkOn = (id: string, day: string) =>
          txnsRef.current.some(
            (t) => t.asset_id === id && t.type === "valuation" && t.occurred_on === day,
          );

        if (interestDue.length > 0) {
          const nextThrough = { ...interestThrough };
          let credited = 0;
          for (const a of interestDue) {
            const through = interestThrough[a.id];
            nextThrough[a.id] = today;
            if (!through) continue; // start earning from today, never retroactive
            const r = monthlyRate(Number(a.apy) || 0);
            let v = valueOf(a.id);
            const start = v;
            const marks: Mark[] = hasMarkOn(a.id, through)
              ? []
              : [{ asset_id: a.id, occurred_on: through, amount: v }];
            for (const d of interestDaysBetween(through, today)) {
              v *= 1 + r;
              marks.push({ asset_id: a.id, occurred_on: d, amount: v });
            }
            await upsertMarks(marks);
            await updateAsset(a.id, { value: Math.round(v * 100) / 100 }, { skipMark: true });
            credited += v - start;
          }
          patch.interest_through = nextThrough;
          if (credited > 0.005) {
            toast.success(
              `Interest credited: +${credited.toLocaleString("en-US", { style: "currency", currency: "USD" })}`,
            );
          }
        }

        if (expDue && expThrough && cf.account_id) {
          const acctId = cf.account_id;
          const days = daysBetween(expThrough, today);
          const daily = (monthlyExp * 12) / 365;
          const start = valueOf(acctId);
          const marks: Mark[] = hasMarkOn(acctId, expThrough)
            ? []
            : [{ asset_id: acctId, occurred_on: expThrough, amount: start }];
          // One snapshot per day (cap the backlog so a long absence stays cheap).
          const steps = days > 90 ? [days] : Array.from({ length: days }, (_, i) => i + 1);
          for (const n of steps) {
            marks.push({ asset_id: acctId, occurred_on: addDays(expThrough, n), amount: start - daily * n });
          }
          await upsertMarks(marks);
          await updateAsset(
            acctId,
            { value: Math.round((start - daily * days) * 100) / 100 },
            { skipMark: true },
          );
          patch.expenses_applied_through = today;
        }

        await updateCashflow(patch);
      } finally {
        upkeepRunning.current = false;
      }
    })();
  }, [loading, portfolio, assets, upsertMarks, updateAsset, updateCashflow]);

  /** Rename a folder and/or move every asset in it to a different asset class. */
  const updateFolder = useCallback(
    async (
      from: { category: string; name: string },
      patch: { name?: string; category?: string },
    ) => {
      const newName = (patch.name ?? from.name).trim() || from.name;
      const newCategory = patch.category ?? from.category;
      const inFolder = (a: Asset) =>
        a.category === from.category && (a.group_name?.trim() ?? "") === from.name;
      // Moving into a non-tradable class shouldn't leave a stale LIVE flag.
      const assetPatch: Partial<Asset> = { group_name: newName, category: newCategory };
      if (!isTradableCategory(newCategory)) assetPatch.pricing_mode = "MANUAL";

      const prev = assetsRef.current;
      const next = prev.map((a) => (inFolder(a) ? { ...a, ...assetPatch } : a));
      setAssets(next);
      assetsRef.current = next;

      if (storageMode === "local") {
        writeLocal(next, portfolio ?? readLocalPortfolio());
        return;
      }
      if (!supabase) return;
      const { error } = await supabase
        .from("assets")
        .update(assetPatch)
        .eq("category", from.category)
        .eq("group_name", from.name);
      if (error) {
        setAssets(prev);
        assetsRef.current = prev;
        toast.error("Couldn't update folder");
      }
    },
    [supabase, portfolio, storageMode],
  );

  const renamePortfolio = useCallback(
    async (name: string) => {
      if (!portfolio) return;
      const prev = portfolio;
      const next = { ...portfolio, name };
      setPortfolio(next);

      if (storageMode === "local") {
        writeLocal(assets, next);
        return;
      }
      if (!supabase) return;
      const { error } = await supabase.from("portfolios").update({ name }).eq("id", portfolio.id);
      if (error) { setPortfolio(prev); toast.error("Couldn't rename portfolio"); }
    },
    [supabase, portfolio, assets, storageMode],
  );

  const setCategoryColor = useCallback(
    async (category: string, color: string) => {
      if (!portfolio) return;
      const prev = portfolio;
      const colors = { ...portfolio.category_colors, [category]: color };
      const next = { ...portfolio, category_colors: colors };
      setPortfolio(next);

      if (storageMode === "local") {
        writeLocal(assets, next);
        return;
      }
      if (!supabase) return;
      const { error } = await supabase
        .from("portfolios").update({ category_colors: colors }).eq("id", portfolio.id);
      if (error) { setPortfolio(prev); toast.error("Couldn't update color"); }
    },
    [supabase, portfolio, assets, storageMode],
  );

  /** Create a custom asset type (unique slug), appended to the portfolio. */
  const addCategory = useCallback(
    async (label: string, emoji?: string) => {
      if (!portfolio) return;
      const name = label.trim();
      if (!name) return;
      const base =
        name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "type";
      const taken = new Set([
        ...CATEGORIES.map((c) => c.slug),
        ...portfolio.custom_categories.map((c) => c.slug),
      ]);
      let slug = base;
      for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;

      const entry = emoji ? { slug, label: name, emoji } : { slug, label: name };
      const custom_categories = [...portfolio.custom_categories, entry];
      // Keep the new type at the end of an explicit order (if one exists).
      const category_order =
        portfolio.category_order.length > 0
          ? [...portfolio.category_order, slug]
          : portfolio.category_order;
      const prev = portfolio;
      const next = { ...portfolio, custom_categories, category_order };
      setPortfolio(next);

      if (storageMode === "local") {
        writeLocal(assets, next);
        return;
      }
      if (!supabase) return;
      const { error } = await supabase
        .from("portfolios")
        .update({ custom_categories, category_order })
        .eq("id", portfolio.id);
      if (error) { setPortfolio(prev); toast.error("Couldn't add asset type"); }
    },
    [supabase, portfolio, assets, storageMode],
  );

  /** Persist a new order (slug list) for the asset-class sections. */
  const setCategoryOrder = useCallback(
    async (order: string[]) => {
      if (!portfolio) return;
      const prev = portfolio;
      const next = { ...portfolio, category_order: order };
      setPortfolio(next);

      if (storageMode === "local") {
        writeLocal(assets, next);
        return;
      }
      if (!supabase) return;
      const { error } = await supabase
        .from("portfolios").update({ category_order: order }).eq("id", portfolio.id);
      if (error) { setPortfolio(prev); toast.error("Couldn't reorder types"); }
    },
    [supabase, portfolio, assets, storageMode],
  );

  /** Delete a custom asset type AND every asset inside it (transactions cascade). */
  const removeCategory = useCallback(
    async (slug: string) => {
      if (!portfolio) return;
      const custom_categories = portfolio.custom_categories.filter((c) => c.slug !== slug);
      const category_order = portfolio.category_order.filter((s) => s !== slug);

      const prevPortfolio = portfolio;
      const prevAssets = assetsRef.current;
      const prevTxns = txnsRef.current;

      const removedIds = new Set(
        prevAssets.filter((a) => a.category === slug).map((a) => a.id),
      );
      const nextAssets = prevAssets.filter((a) => !removedIds.has(a.id));
      const nextTxns = prevTxns.filter((t) => !removedIds.has(t.asset_id));
      const nextPortfolio = { ...portfolio, custom_categories, category_order };

      setAssets(nextAssets);
      assetsRef.current = nextAssets;
      setTransactions(nextTxns);
      txnsRef.current = nextTxns;
      setPortfolio(nextPortfolio);

      if (storageMode === "local") {
        writeLocalTransactions(nextTxns);
        writeLocal(nextAssets, nextPortfolio);
        return;
      }
      if (!supabase) return;
      if (removedIds.size > 0) {
        const { error: aerr } = await supabase.from("assets").delete().eq("category", slug);
        if (aerr) {
          setAssets(prevAssets);
          assetsRef.current = prevAssets;
          setTransactions(prevTxns);
          txnsRef.current = prevTxns;
          setPortfolio(prevPortfolio);
          toast.error("Couldn't delete asset type");
          return;
        }
      }
      const { error } = await supabase
        .from("portfolios")
        .update({ custom_categories, category_order })
        .eq("id", portfolio.id);
      if (error) { setPortfolio(prevPortfolio); toast.error("Couldn't delete asset type"); }
    },
    [supabase, portfolio, storageMode],
  );

  const refreshPrices = useCallback(
    async (force = false) => {
      // LIVE assets + Roth IRA holdings that have a ticker and units.
      const live = assets.filter(
        (a) => a.pricing_mode === "LIVE" || (a.category === "roth" && isMarketPriced(a)),
      );
      if (live.length === 0) return;
      setRefreshing(true);
      try {
        const items = live.map((a) => ({
          id: a.id,
          category: a.category === "roth" ? "stocks" : a.category,
          ticker: a.ticker,
          shares: a.shares,
          address: a.address,
          lastPricedAt: a.last_priced_at,
        }));
        const res = await fetch("/api/quote/batch", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ items, force }),
        });
        if (!res.ok) return;
        const { results } = (await res.json()) as {
          results: Array<{ id: string; value: number }>;
        };
        if (!results?.length) return;

        const byId = new Map(results.map((r) => [r.id, r.value]));
        const now = new Date().toISOString();
        const next = assets.map((a) =>
          byId.has(a.id)
            ? { ...a, value: byId.get(a.id)!, last_priced_at: now }
            : a,
        );
        setAssets(next);

        if (storageMode === "local") {
          writeLocal(next, portfolio ?? readLocalPortfolio());
        } else if (supabase) {
          await Promise.all(
            results.map((r) =>
              supabase
                .from("assets")
                .update({ value: r.value, last_priced_at: now })
                .eq("id", r.id),
            ),
          );
        }
        if (force) toast.success(`Refreshed ${results.length} price${results.length > 1 ? "s" : ""}`);
      } catch {
        if (force) toast.error("Couldn't refresh prices");
      } finally {
        setRefreshing(false);
      }
    },
    [assets, storageMode, supabase, portfolio],
  );

  // Auto-refresh live prices once after the initial load (cheap for stocks/crypto;
  // real estate is skipped server-side unless its estimate is > 24h stale).
  useEffect(() => {
    if (loading || didAutoRefresh.current || assets.length === 0) return;
    didAutoRefresh.current = true;
    void refreshPrices(false);
  }, [loading, assets, refreshPrices]);

  const upgradeAccount = useCallback(
    async (email: string, password: string) => {
      if (!supabase) {
        toast.error("Add your Supabase env vars to enable cloud sync.");
        throw new Error("not configured");
      }
      // Attach credentials to the existing anonymous user — data stays under the same uid.
      const { error } = await supabase.auth.updateUser({ email, password });
      if (error) { toast.error(error.message); throw error; }

      // If they had local-only data, push it up now.
      await migrateLocalToCloud(user!.id, portfolio?.id ?? null);
      await supabase.from("profiles").update({ email, is_anonymous: false }).eq("id", user!.id);
      await loadCloudData(user!.id);
      setStorageMode("cloud");
      toast.success("Account saved — your portfolio is safe.");
    },
    [supabase, user, portfolio, migrateLocalToCloud, loadCloudData],
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!supabase) {
        toast.error("Add your Supabase env vars to enable cloud sync.");
        throw new Error("not configured");
      }
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) { toast.error(error.message); throw error; }

      // If they had local assets, offer to push them to their account.
      await migrateLocalToCloud(data.user.id, null);
      setUser(data.user);
      await loadCloudData(data.user.id);
      setStorageMode("cloud");
      toast.success("Welcome back!");
    },
    [supabase, migrateLocalToCloud, loadCloudData],
  );

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setAssets([]);
    setTransactions([]);
    setValueSeries([]);
    setCategorySeries({});
    setPortfolio(null);
    setStorageMode("local");
    window.location.reload();
  }, [supabase]);

  const isAuthenticated = Boolean(user && !user.is_anonymous);
  const isAnonymous = !isAuthenticated;

  const value: PortfolioContextValue = {
    user,
    isAuthenticated,
    isAnonymous,
    storageMode,
    loading,
    portfolio,
    assets,
    totalBalance,
    investedBalance,
    totalCostBasis,
    totalReturn,
    refreshing,
    refreshPrices,
    addAsset,
    removeAsset,
    updateAsset,
    cashflow,
    updateCashflow,
    logPaycheck,
    removePaycheck,
    updateFolder,
    transactions,
    addTransaction,
    removeTransaction,
    valueSeries,
    categorySeries,
    privacy,
    togglePrivacy,
    chartRange,
    setChartRange,
    historyLoading,
    loadHistory,
    renamePortfolio,
    setCategoryColor,
    customCategories: portfolio?.custom_categories ?? [],
    categoryOrder: portfolio?.category_order ?? [],
    addCategory,
    removeCategory,
    setCategoryOrder,
    upgradeAccount,
    signIn,
    signOut,
  };

  return <PortfolioContext.Provider value={value}>{children}</PortfolioContext.Provider>;
}
