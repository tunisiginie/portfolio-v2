import { NextResponse } from "next/server";
import {
  fetchStockQuote,
  fetchCryptoQuote,
  fetchRealEstateValue,
  type QuoteResult,
} from "@/lib/quotes";

interface BatchItem {
  id: string;
  category: string;
  ticker?: string | null;
  shares?: number | null;
  address?: string | null;
  lastPricedAt?: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

async function priceItem(
  item: BatchItem,
  force: boolean,
): Promise<{ id: string; value: number; low?: number; high?: number } | null> {
  const { category } = item;

  if (category === "stocks" || category === "crypto") {
    const symbol = item.ticker?.trim();
    if (!symbol) return null;
    const result: QuoteResult =
      category === "crypto"
        ? await fetchCryptoQuote(symbol)
        : await fetchStockQuote(symbol);
    if (!result.ok) return null;
    // Never fabricate a quantity. Without a known share/coin count we can't value
    // the holding, so skip it (leaving its stored value untouched) rather than
    // collapsing it to the unit price (e.g. 1 XRP = $1.07).
    if (!item.shares || item.shares <= 0) return null;
    return { id: item.id, value: result.value * item.shares };
  }

  if (category === "real-estate") {
    const address = item.address?.trim();
    if (!address) return null;
    // Protect RentCast's small free quota: skip fresh estimates unless forced.
    if (!force && item.lastPricedAt) {
      const age = Date.now() - new Date(item.lastPricedAt).getTime();
      if (age < DAY_MS) return null;
    }
    const result = await fetchRealEstateValue(address);
    if (!result.ok) return null;
    return { id: item.id, value: result.value, low: result.low, high: result.high };
  }

  return null;
}

export async function POST(request: Request) {
  let body: { items?: BatchItem[]; force?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const items = Array.isArray(body.items) ? body.items.slice(0, 100) : [];
  const force = Boolean(body.force);

  const settled = await Promise.all(items.map((it) => priceItem(it, force)));
  const results = settled.filter(
    (r): r is { id: string; value: number; low?: number; high?: number } => r !== null,
  );

  return NextResponse.json({ results });
}
