import { VaultTerminal } from "@/components/VaultTerminal";
import { fetchProtocolSnapshot } from "@/lib/onchain";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const snapshot = await fetchProtocolSnapshot(25);
  return (
    <VaultTerminal
      initialVaults={snapshot.vaults}
      initialReceipts={snapshot.receipts}
      initialCounts={snapshot.counts}
    />
  );
}
