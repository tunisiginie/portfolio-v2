import { NextResponse } from "next/server";
import { fetchStockQuote } from "@/lib/quotes";
import { quoteResponse } from "@/lib/quote-response";

export async function GET(request: Request) {
  const symbol = new URL(request.url).searchParams.get("symbol");
  if (!symbol) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  return quoteResponse(await fetchStockQuote(symbol));
}
