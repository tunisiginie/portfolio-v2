// Server-only market-data + valuation providers.
// All functions return a discriminated QuoteResult so callers can distinguish
// "no API key" from "no match" from "rate limited".

export type QuoteOk = {
  ok: true;
  value: number; // price per unit (symbol) or total estimate (real estate)
  low?: number;
  high?: number;
  currency: string;
  label?: string; // e.g. resolved/normalized address
};
export type QuoteFailReason =
  | "not_configured"
  | "not_found"
  | "rate_limited"
  | "bad_request"
  | "error";
export type QuoteResult = QuoteOk | { ok: false; reason: QuoteFailReason };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One daily close on a reconstructed price series. */
export type PricePoint = { date: string; close: number };

/** UTC ms epoch → YYYY-MM-DD. */
function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

// ─── Stocks — Yahoo Finance (keyless) with optional Finnhub fallback ─────────────
// Yahoo's chart endpoint needs no API key and serves both the live price
// (meta.regularMarketPrice) and daily history. A browser-like User-Agent avoids
// the occasional bot block. Finnhub is used only when a key is configured.
const YF = "https://query1.finance.yahoo.com/v8/finance/chart";
const YF_HEADERS = { "User-Agent": "Mozilla/5.0", accept: "application/json" };

interface YahooChart {
  chart?: {
    result?: Array<{
      meta?: { regularMarketPrice?: number };
      timestamp?: number[];
      indicators?: { quote?: Array<{ close?: Array<number | null> }> };
    }>;
    error?: unknown;
  };
}

async function fetchStockQuoteYahoo(sym: string): Promise<QuoteResult> {
  const url = `${YF}/${encodeURIComponent(sym)}?range=1d&interval=1d`;
  try {
    const res = await fetch(url, { headers: YF_HEADERS, next: { revalidate: 30 } });
    if (res.status === 429) return { ok: false, reason: "rate_limited" };
    if (!res.ok) return { ok: false, reason: "error" };
    const data = (await res.json()) as YahooChart;
    const price = data.chart?.result?.[0]?.meta?.regularMarketPrice;
    if (typeof price !== "number") return { ok: false, reason: "not_found" };
    return { ok: true, value: price, currency: "USD" };
  } catch {
    return { ok: false, reason: "error" };
  }
}

async function fetchStockQuoteFinnhub(sym: string): Promise<QuoteResult> {
  const token = process.env.FINNHUB_API_KEY;
  if (!token) return { ok: false, reason: "not_configured" };
  const url = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(sym)}&token=${token}`;
  try {
    const res = await fetch(url, { next: { revalidate: 30 } });
    if (res.status === 429) return { ok: false, reason: "rate_limited" };
    if (!res.ok) return { ok: false, reason: "error" };
    const data = (await res.json()) as { c?: number };
    // Finnhub returns c=0 for unknown symbols.
    if (typeof data.c !== "number" || data.c === 0)
      return { ok: false, reason: "not_found" };
    return { ok: true, value: data.c, currency: "USD" };
  } catch {
    return { ok: false, reason: "error" };
  }
}

export async function fetchStockQuote(symbol: string): Promise<QuoteResult> {
  const sym = symbol.trim().toUpperCase();
  if (!sym) return { ok: false, reason: "bad_request" };

  const yahoo = await fetchStockQuoteYahoo(sym);
  if (yahoo.ok) return yahoo;
  // Fall back to Finnhub only if a key is configured and Yahoo didn't resolve it.
  if (process.env.FINNHUB_API_KEY) {
    const finnhub = await fetchStockQuoteFinnhub(sym);
    if (finnhub.ok) return finnhub;
  }
  return yahoo;
}

/** Daily close history for a stock since `fromISO` (keyless, via Yahoo). */
export async function fetchStockHistory(
  symbol: string,
  fromISO: string,
): Promise<PricePoint[]> {
  const sym = symbol.trim().toUpperCase();
  if (!sym) return [];
  const period1 = Math.floor(new Date(fromISO).getTime() / 1000);
  const period2 = Math.floor(Date.now() / 1000);
  const url = `${YF}/${encodeURIComponent(sym)}?period1=${period1}&period2=${period2}&interval=1d`;
  try {
    const res = await fetch(url, { headers: YF_HEADERS, next: { revalidate: 3600 } });
    if (!res.ok) return [];
    const data = (await res.json()) as YahooChart;
    const r = data.chart?.result?.[0];
    const ts = r?.timestamp;
    const closes = r?.indicators?.quote?.[0]?.close;
    if (!ts || !closes) return [];
    const out: PricePoint[] = [];
    for (let i = 0; i < ts.length; i++) {
      const c = closes[i];
      if (typeof c === "number") out.push({ date: isoDay(ts[i] * 1000), close: c });
    }
    return out;
  } catch {
    return [];
  }
}

// ─── Crypto — CoinGecko (Demo key optional but recommended) ─────────────────────
const CG = "https://api.coingecko.com/api/v3";

function cgUrl(path: string): string {
  const key = process.env.COINGECKO_DEMO_API_KEY;
  if (!key) return `${CG}${path}`;
  return `${CG}${path}${path.includes("?") ? "&" : "?"}x_cg_demo_api_key=${key}`;
}

// Common ticker → CoinGecko id, to avoid symbol collisions and a network hop.
const COIN_IDS: Record<string, string> = {
  btc: "bitcoin",
  eth: "ethereum",
  usdt: "tether",
  usdc: "usd-coin",
  bnb: "binancecoin",
  xrp: "ripple",
  sol: "solana",
  ada: "cardano",
  doge: "dogecoin",
  trx: "tron",
  ton: "the-open-network",
  dot: "polkadot",
  matic: "matic-network",
  pol: "polygon-ecosystem-token",
  ltc: "litecoin",
  shib: "shiba-inu",
  avax: "avalanche-2",
  link: "chainlink",
  bch: "bitcoin-cash",
  xlm: "stellar",
  atom: "cosmos",
  uni: "uniswap",
  etc: "ethereum-classic",
  near: "near",
  apt: "aptos",
  fil: "filecoin",
  arb: "arbitrum",
  op: "optimism",
  sui: "sui",
};

const idCache = new Map<string, string | null>();

async function resolveCoinId(symbol: string): Promise<string | null> {
  const sym = symbol.trim().toLowerCase();
  if (COIN_IDS[sym]) return COIN_IDS[sym];
  if (idCache.has(sym)) return idCache.get(sym)!;

  try {
    const res = await fetch(cgUrl(`/search?query=${encodeURIComponent(sym)}`), {
      next: { revalidate: 86400 },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      coins?: Array<{ id: string; symbol: string }>;
    };
    const exact = data.coins?.find((c) => c.symbol.toLowerCase() === sym);
    const id = exact?.id ?? data.coins?.[0]?.id ?? null;
    idCache.set(sym, id);
    return id;
  } catch {
    return null;
  }
}

export async function fetchCryptoQuote(symbol: string): Promise<QuoteResult> {
  const sym = symbol.trim();
  if (!sym) return { ok: false, reason: "bad_request" };

  const id = await resolveCoinId(sym);
  if (!id) return { ok: false, reason: "not_found" };

  const url = cgUrl(`/coins/markets?vs_currency=usd&ids=${encodeURIComponent(id)}`);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { accept: "application/json" },
        next: { revalidate: 30 },
      });
      if (res.status === 429) {
        if (attempt === 0) {
          await sleep(900);
          continue;
        }
        return { ok: false, reason: "rate_limited" };
      }
      if (!res.ok) return { ok: false, reason: "error" };
      const data = (await res.json()) as Array<{ current_price: number }>;
      const price = data?.[0]?.current_price;
      if (typeof price !== "number") return { ok: false, reason: "not_found" };
      return { ok: true, value: price, currency: "USD" };
    } catch {
      return { ok: false, reason: "error" };
    }
  }
  return { ok: false, reason: "rate_limited" };
}

/**
 * Daily close history for a crypto since `fromISO`. Yahoo (SYMBOL-USD) first —
 * it has years of history keyless; CoinGecko's free tier caps at 365 days.
 */
export async function fetchCryptoHistory(
  symbol: string,
  fromISO: string,
): Promise<PricePoint[]> {
  const sym = symbol.trim().toUpperCase();
  if (sym) {
    const yahoo = await fetchStockHistory(`${sym}-USD`, fromISO);
    if (yahoo.length > 0) return yahoo;
  }
  const yearAgo = new Date(Date.now() - 364 * 86400000).toISOString().slice(0, 10);
  return fetchCryptoHistoryCoinGecko(symbol, fromISO < yearAgo ? yearAgo : fromISO);
}

async function fetchCryptoHistoryCoinGecko(
  symbol: string,
  fromISO: string,
): Promise<PricePoint[]> {
  const id = await resolveCoinId(symbol.trim());
  if (!id) return [];

  // CoinGecko's free market_chart takes a day span; ask for the range we need.
  const days = Math.max(
    1,
    Math.ceil((Date.now() - new Date(fromISO).getTime()) / (24 * 60 * 60 * 1000)),
  );
  const url = cgUrl(
    `/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=${days}&interval=daily`,
  );
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { accept: "application/json" },
        next: { revalidate: 3600 },
      });
      if (res.status === 429) {
        if (attempt === 0) {
          await sleep(900);
          continue;
        }
        return [];
      }
      if (!res.ok) return [];
      const data = (await res.json()) as { prices?: Array<[number, number]> };
      if (!data.prices?.length) return [];
      // Collapse intraday points to the last close per calendar day.
      const byDay = new Map<string, number>();
      for (const [ms, price] of data.prices) byDay.set(isoDay(ms), price);
      return [...byDay.entries()].map(([date, close]) => ({ date, close }));
    } catch {
      return [];
    }
  }
  return [];
}

// ─── Real estate — RentCast AVM ─────────────────────────────────────────────────
export async function fetchRealEstateValue(address: string): Promise<QuoteResult> {
  const addr = address.trim();
  if (!addr) return { ok: false, reason: "bad_request" };
  const key = process.env.RENTCAST_API_KEY;
  if (!key) return { ok: false, reason: "not_configured" };

  const url = `https://api.rentcast.io/v1/avm/value?address=${encodeURIComponent(addr)}`;
  try {
    const res = await fetch(url, {
      headers: { "X-Api-Key": key, accept: "application/json" },
      // Real estate barely moves day-to-day; cache 24h to protect the free quota.
      next: { revalidate: 86400 },
    });
    if (res.status === 429) return { ok: false, reason: "rate_limited" };
    if (res.status === 404) return { ok: false, reason: "not_found" };
    if (!res.ok) return { ok: false, reason: "error" };
    const data = (await res.json()) as {
      price?: number;
      priceRangeLow?: number;
      priceRangeHigh?: number;
    };
    if (typeof data.price !== "number" || data.price <= 0)
      return { ok: false, reason: "not_found" };
    return {
      ok: true,
      value: data.price,
      low: data.priceRangeLow,
      high: data.priceRangeHigh,
      currency: "USD",
    };
  } catch {
    return { ok: false, reason: "error" };
  }
}
