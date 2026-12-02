import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { fetchCryptoQuote, fetchStockQuote } from "@/lib/quotes";

// Reads a screenshot of someone's holdings with Claude vision and returns
// structured candidate assets for the user to review before importing.

const CATEGORY_ENUM = [
  "stocks",
  "crypto",
  "checking",
  "savings",
  "roth",
  "real-estate",
  "vehicles",
  "other",
] as const;

const nullableString = { anyOf: [{ type: "string" }, { type: "null" }] };
const nullableNumber = { anyOf: [{ type: "number" }, { type: "null" }] };

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    assets: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          category: { type: "string", enum: CATEGORY_ENUM },
          name: { type: "string" },
          group_name: nullableString, // brokerage/app the holdings belong to
          ticker: nullableString, // e.g. AAPL, BTC — null for non-tradable
          shares: nullableNumber, // units held, if shown
          value: { type: "number" }, // current market value (USD)
          cost_basis_total: nullableNumber, // amount invested, if shown
          purchase_date: nullableString, // YYYY-MM-DD, if shown
          match_id: nullableString, // id of the user's existing asset this is, if any
          apy: nullableNumber, // interest rate %, if shown
        },
        required: [
          "category",
          "name",
          "group_name",
          "ticker",
          "shares",
          "value",
          "cost_basis_total",
          "purchase_date",
          "match_id",
          "apy",
        ],
      },
    },
  },
  required: ["assets"],
} as const;

const SYSTEM = `You extract investment/asset holdings from a screenshot of a brokerage, crypto wallet, or banking app.
Rules:
- Return one entry per distinct holding you can see.
- category must be one of: stocks, crypto, checking, savings, roth, real-estate, vehicles, other. Map ETFs/equities to "stocks"; coins/tokens to "crypto"; cash/HYSA to "savings"; bank balances to "checking"; retirement accounts to "roth"; property to "real-estate".
- group_name: the brokerage / app / institution these holdings belong to, inferred from the screenshot's header, logo, or branding (e.g. "LPL Financial", "Robinhood", "Coinbase", "Fidelity", "Chase"). Use the same string for every holding in the image. Null only if there's no identifiable source.
- ticker: the trading symbol for stocks/crypto (uppercase), otherwise null.
- value: the current market value in USD as a number (no symbols/commas).
- shares, cost_basis_total, purchase_date: include only if visible, else null.
- apy: the interest rate in percent (APY or APR, e.g. 4.25) if the screenshot shows one for that account (savings, money market, CDs, cash sweep, staked/rewards stablecoins), else null.
- Do not invent holdings or numbers you cannot see. If the image has no holdings, return an empty assets array.
- match_id: the user's existing assets are listed (JSON) in the message. If a holding is the SAME account/holding as one of them — same institution and the same account or position, even if the name differs slightly (masked account numbers, "Checking ...1234" vs "Everyday Checking", ticker vs company name) — set match_id to that asset's id so its balance gets updated instead of duplicated. Use each existing id at most once. Otherwise null. Never guess a match across different institutions or different tickers.`;

interface Candidate {
  category: string;
  name: string;
  group_name: string | null;
  ticker: string | null;
  shares: number | null;
  value: number;
  cost_basis_total: number | null;
  purchase_date: string | null;
  match_id: string | null;
  apy: number | null;
}

interface ExistingAsset {
  id: string;
  name: string;
  group_name: string | null;
  category: string;
  ticker: string | null;
  value: number;
}

// A screenshot summary often shows a dollar value but no share/coin count. A
// LIVE-priced holding is valued as `unitPrice × shares`, so without a quantity
// its value would later be recomputed as the unit price. Derive the implied
// quantity from `value ÷ current price` so the holding tracks the market
// correctly. If the price lookup fails we leave shares null (the quote endpoint
// then leaves the imported value untouched).
async function deriveMissingShares(assets: Candidate[]): Promise<void> {
  await Promise.all(
    assets.map(async (a) => {
      const tradable = a.category === "stocks" || a.category === "crypto";
      const ticker = a.ticker?.trim();
      if (!tradable || !ticker || a.shares != null || !(a.value > 0)) return;
      const quote =
        a.category === "crypto"
          ? await fetchCryptoQuote(ticker)
          : await fetchStockQuote(ticker);
      if (quote.ok && quote.value > 0) a.shares = a.value / quote.value;
    }),
  );
}

function parseDataUrl(image: string): { media_type: string; data: string } | null {
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(image.trim());
  if (!m) return null;
  return { media_type: m[1], data: m[2] };
}

export async function POST(request: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }

  let body: { image?: string; existing?: ExistingAsset[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const parsed = body.image ? parseDataUrl(body.image) : null;
  if (!parsed) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const existing = (Array.isArray(body.existing) ? body.existing : [])
    .slice(0, 300)
    .map((a) => ({
      id: String(a.id),
      name: String(a.name ?? "").slice(0, 120),
      account: a.group_name ? String(a.group_name).slice(0, 120) : null,
      category: String(a.category ?? ""),
      ticker: a.ticker ? String(a.ticker).slice(0, 20) : null,
      value: Number(a.value) || 0,
    }));
  const validIds = new Set(existing.map((a) => a.id));

  const client = new Anthropic();
  try {
    const res = await client.messages.create({
      model: "claude-opus-4-8",
      max_tokens: 4096,
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: parsed.media_type as
                  | "image/png"
                  | "image/jpeg"
                  | "image/gif"
                  | "image/webp",
                data: parsed.data,
              },
            },
            {
              type: "text",
              text:
                "Extract every holding visible in this screenshot.\n\nUser's existing assets:\n" +
                JSON.stringify(existing),
            },
          ],
        },
      ],
      output_config: { format: { type: "json_schema", schema: SCHEMA } },
    });

    const text = res.content.find((b) => b.type === "text");
    if (!text || text.type !== "text") {
      return NextResponse.json({ assets: [] });
    }
    const data = JSON.parse(text.text) as { assets?: Candidate[] };
    const assets = data.assets ?? [];
    for (const a of assets) {
      if (a.match_id && !validIds.has(a.match_id)) a.match_id = null;
    }
    await deriveMissingShares(assets);
    return NextResponse.json({ assets });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }
    if (err instanceof Anthropic.AuthenticationError) {
      return NextResponse.json({ error: "not_configured" }, { status: 503 });
    }
    return NextResponse.json({ error: "error" }, { status: 502 });
  }
}
