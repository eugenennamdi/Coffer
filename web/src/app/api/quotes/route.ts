import { NextRequest, NextResponse } from "next/server";
import { fetchProtocolSnapshot } from "@/lib/onchain";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const status = req.nextUrl.searchParams.get("status") || "all";
    const snapshot = await fetchProtocolSnapshot(50);
    const nowSec = Math.floor(Date.now() / 1000);

    const quotes = snapshot.quotes.filter((q) => {
      if (status === "open") return !q.settled && !q.cancelled && q.expiresAt > nowSec;
      if (status === "settled") return q.settled;
      return true;
    });

    return NextResponse.json({
      chainId: snapshot.chainId,
      cofferRfq: snapshot.contracts.cofferRfq,
      totalQuotes: snapshot.counts.quotes,
      quotes,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to read quotes";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
