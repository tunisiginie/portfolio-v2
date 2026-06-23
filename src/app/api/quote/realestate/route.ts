import { NextResponse } from "next/server";
import { fetchRealEstateValue } from "@/lib/quotes";
import { quoteResponse } from "@/lib/quote-response";

export async function GET(request: Request) {
  const address = new URL(request.url).searchParams.get("address");
  if (!address) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  return quoteResponse(await fetchRealEstateValue(address));
}
