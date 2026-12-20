import { NextResponse } from "next/server";
import { fetchProtocolSnapshot } from "@/lib/onchain";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const forceFresh = searchParams.get("fresh") === "1" || searchParams.get("fresh") === "true";
    const snapshot = await fetchProtocolSnapshot(25, { forceFresh });
    return NextResponse.json(snapshot, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch BSC Testnet state";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
