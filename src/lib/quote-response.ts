import { NextResponse } from "next/server";
import type { QuoteResult, QuoteFailReason } from "@/lib/quotes";

const STATUS: Record<QuoteFailReason, number> = {
  not_configured: 503,
  not_found: 404,
  rate_limited: 429,
  bad_request: 400,
  error: 502,
};

/** Map a provider QuoteResult to an HTTP response. */
export function quoteResponse(result: QuoteResult): NextResponse {
  if (result.ok) {
    return NextResponse.json({
      value: result.value,
      low: result.low ?? null,
      high: result.high ?? null,
      currency: result.currency,
      label: result.label ?? null,
    });
  }
  return NextResponse.json({ error: result.reason }, { status: STATUS[result.reason] });
}
