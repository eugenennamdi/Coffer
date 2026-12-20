import { NextResponse } from "next/server";
import { fetchProtocolSnapshot } from "@/lib/onchain";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const snapshot = await fetchProtocolSnapshot(25);
    return NextResponse.json(snapshot, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch BSC Testnet state";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
