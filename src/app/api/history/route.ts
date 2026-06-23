import { NextResponse } from "next/server";
import {
  fetchStockHistory,
  fetchCryptoHistory,
  type PricePoint,
} from "@/lib/quotes";
import type { ValuePoint } from "@/lib/types";

// Reconstructs a daily portfolio value series from each asset's contribution
// lots + historical prices. Stateless (no DB) so it serves both local and cloud
// mode, mirroring /api/quote/batch.

interface Lot {
  date: string; // YYYY-MM-DD
  amount: number; // USD cash moved
  shares?: number | null; // units (tradable assets)
  type?: "buy" | "sell" | "deposit" | "withdraw";
}

interface Holding {
  category: string;
  ticker?: string | null;
  lots: Lot[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const sign = (t?: string) => (t === "sell" || t === "withdraw" ? -1 : 1);

function isTradable(h: Holding): boolean {
  return (h.category === "stocks" || h.category === "crypto") && !!h.ticker?.trim();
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
      if (tradable && (shares == null || shares === 0)) {
        const close = closeOnOrBefore(histories[i], l.date);
        shares = close && close > 0 ? l.amount / close : 0;
      }
      return { ...l, shares: shares ?? 0 };
    });
  });

  const series: ValuePoint[] = [];
  for (let ms = startMs; ms <= todayMs; ms += DAY_MS) {
    const day = isoDay(ms);
    let value = 0;
    let costBasis = 0;

    holdings.forEach((h, i) => {
      const tradable = isTradable(h);
      const lots = resolvedLots[i];
      if (tradable) {
        let sharesHeld = 0;
        for (const l of lots) {
          if (l.date <= day) sharesHeld += sign(l.type) * l.shares;
        }
        // Back-fill the earliest known close for days before the first data
        // point (e.g. a weekend/holiday start) so the line never dips to zero.
        const close = closeOnOrBefore(histories[i], day) ?? histories[i][0]?.close ?? null;
        if (close != null) value += sharesHeld * close;
      } else {
        // Manual asset: held flat at net contributed capital from each lot date.
        for (const l of lots) {
          if (l.date <= day) value += sign(l.type) * l.amount;
        }
      }
      for (const l of lots) {
        if (l.date <= day) costBasis += sign(l.type) * l.amount;
      }
    });

    series.push({ date: day, value, costBasis });
  }

  return NextResponse.json({ series });
}
