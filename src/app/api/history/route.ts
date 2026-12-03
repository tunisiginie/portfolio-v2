import { NextResponse } from "next/server";
import {
  fetchStockHistory,
  fetchCryptoHistory,
  type PricePoint,
} from "@/lib/quotes";
import type { ValuePoint } from "@/lib/types";

// Reconstructs a daily NET WORTH series from each asset's events + historical
// prices. Stateless (no DB) so it serves both local and cloud mode.
//
// Net-worth rules (so the line only moves when wealth actually changes):
//  • Before an asset's first known event it is held flat at its first known
//    value — adding/importing an existing account is NOT a gain.
//  • Manual assets follow a running balance: deposits/buys add, sells/
//    withdrawals subtract, and `valuation` snapshots set the exact balance.
//  • Tradable assets follow shares × historical close (valuations ignored).

interface Lot {
  date: string; // YYYY-MM-DD
  amount: number; // USD cash moved
  shares?: number | null; // units (tradable assets)
  type?: "buy" | "sell" | "deposit" | "withdraw" | "valuation";
}

interface Holding {
  category: string;
  ticker?: string | null;
  lots: Lot[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const sign = (t?: string) => (t === "sell" || t === "withdraw" ? -1 : 1);
const isMark = (t?: string) => t === "valuation";
/** Date order; on the same day, flows apply before the balance snapshot. */
const lotOrder = (a: Lot, b: Lot) =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : Number(isMark(a.type)) - Number(isMark(b.type));

/** Priced from market history: stocks, crypto, and Roth IRA holdings with a ticker. */
function isTradable(h: Holding): boolean {
  return (
    (h.category === "stocks" || h.category === "crypto" || h.category === "roth") &&
    !!h.ticker?.trim()
  );
}

/** Latest close on/before `day` from an ascending price series. */
function closeOnOrBefore(series: PricePoint[], day: string): number | null {
  let lo = 0;
  let hi = series.length - 1;
  let ans: number | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid].date <= day) {
      ans = series[mid].close;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

export async function POST(request: Request) {
  let body: { holdings?: Holding[]; from?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const holdings = Array.isArray(body.holdings) ? body.holdings.slice(0, 200) : [];
  const allLots = holdings.flatMap((h) => h.lots ?? []);
  if (allLots.length === 0) return NextResponse.json({ series: [] });

  // Date range: earliest lot (or `from`) → today, inclusive.
  const earliest = allLots.reduce(
    (min, l) => (l.date < min ? l.date : min),
    allLots[0].date,
  );
  const startISO = body.from && body.from < earliest ? body.from : earliest;
  const startMs = Date.parse(`${startISO}T00:00:00Z`);
  const todayMs = Date.parse(`${isoDay(Date.now())}T00:00:00Z`);
  if (!Number.isFinite(startMs) || startMs > todayMs) {
    return NextResponse.json({ series: [] });
  }

  // Fetch price history once per tradable holding (in parallel).
  const histories = await Promise.all(
    holdings.map((h) =>
      isTradable(h)
        ? h.category === "crypto"
          ? fetchCryptoHistory(h.ticker!, startISO)
          : fetchStockHistory(h.ticker!, startISO)
        : Promise.resolve<PricePoint[]>([]),
    ),
  );

  // Resolve each lot's effective share count up front (derive from amount/price
  // when the lot has no explicit share quantity).
  const resolvedLots = holdings.map((h, i) => {
    const tradable = isTradable(h);
    return h.lots.map((l) => {
      let shares = l.shares ?? null;
      if (isMark(l.type)) return { ...l, shares: 0 };
      if (tradable && (shares == null || shares === 0)) {
        const close = closeOnOrBefore(histories[i], l.date);
        shares = close && close > 0 ? l.amount / close : 0;
      }
      return { ...l, shares: shares ?? 0 };
    });
  });

  const days: string[] = [];
  for (let ms = startMs; ms <= todayMs; ms += DAY_MS) days.push(isoDay(ms));

  const totals = days.map(() => ({ value: 0, costBasis: 0 }));
  /** Per-category daily totals (same dates as `series`) for % change by section. */
  const byCategory: Record<string, number[]> = {};

  holdings.forEach((h, i) => {
    // No price history (lookup failed / unknown ticker) → value it like a
    // manual asset from its recorded amounts instead of dropping it to $0.
    const tradable = isTradable(h) && histories[i].length > 0;
    const lots = [...resolvedLots[i]].sort(lotOrder);
    if (lots.length === 0) return;
    const v = new Array<number>(days.length).fill(0);
    const c = new Array<number>(days.length).fill(0);

    let j = 0;
    let balance = 0;
    let basis = 0;
    let sharesHeld = 0;
    days.forEach((day, k) => {
      while (j < lots.length && lots[j].date <= day) {
        const l = lots[j++];
        if (isMark(l.type)) {
          balance = l.amount;
        } else {
          balance += sign(l.type) * l.amount;
          basis += sign(l.type) * l.amount;
          sharesHeld += sign(l.type) * (l.shares ?? 0);
        }
      }
      if (tradable) {
        // Back-fill the earliest known close for days before the first data
        // point (e.g. a weekend/holiday start) so the line never dips to zero.
        const close = closeOnOrBefore(histories[i], day) ?? histories[i][0]?.close ?? null;
        v[k] = close != null ? sharesHeld * close : 0;
      } else {
        v[k] = balance;
      }
      c[k] = basis;
    });

    // Before tracking began: market holdings replay the starting position at
    // historical prices (so 1Y/5Y show real ups and downs); everything else
    // holds flat at its first known value. Either way, adding an account is
    // never a fake spike.
    const firstIdx = days.findIndex((d) => d >= lots[0].date);
    if (firstIdx > 0) {
      let startShares = 0;
      for (const l of lots) {
        if (l.date === lots[0].date && !isMark(l.type)) startShares += sign(l.type) * (l.shares ?? 0);
      }
      for (let k = 0; k < firstIdx; k++) {
        if (tradable && startShares > 0) {
          const close = closeOnOrBefore(histories[i], days[k]) ?? histories[i][0]?.close ?? null;
          v[k] = close != null ? startShares * close : v[firstIdx];
        } else {
          v[k] = v[firstIdx];
        }
        c[k] = c[firstIdx];
      }
    }

    const cat = (byCategory[h.category] ??= new Array<number>(days.length).fill(0));
    for (let k = 0; k < days.length; k++) {
      totals[k].value += v[k];
      totals[k].costBasis += c[k];
      cat[k] += v[k];
    }
  });

  const series: ValuePoint[] = days.map((date, k) => ({
    date,
    value: totals[k].value,
    costBasis: totals[k].costBasis,
  }));

  return NextResponse.json({ series, byCategory });
}
