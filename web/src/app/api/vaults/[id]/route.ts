import { NextRequest, NextResponse } from "next/server";
import { isAddress } from "viem";
import { fetchAgentPolicy, fetchReceiptDetail, fetchVaultDetail } from "@/lib/onchain";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const vaultId = Number(id);
    if (!Number.isInteger(vaultId) || vaultId <= 0) {
      return NextResponse.json({ error: "Invalid vaultId" }, { status: 400 });
    }

    const vault = await fetchVaultDetail(vaultId);
    if (!vault) {
      return NextResponse.json({ error: `Vault #${vaultId} not found` }, { status: 404 });
    }

    const receipts = (
      await Promise.all(vault.receiptIds.slice(-20).map((rId) => fetchReceiptDetail(rId)))
    ).filter(Boolean);

    const agentParam = req.nextUrl.searchParams.get("agent");
    const policy =
      agentParam && isAddress(agentParam)
        ? await fetchAgentPolicy(vaultId, agentParam as `0x${string}`)
        : null;

    return NextResponse.json({ vault, receipts, policy });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to read vault";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
