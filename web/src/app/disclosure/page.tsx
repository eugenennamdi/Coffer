import { DisclosureConsole } from "@/components/DisclosureConsole";
import { fetchProtocolSnapshot } from "@/lib/onchain";

export const dynamic = "force-dynamic";

export default async function DisclosurePage() {
  const snapshot = await fetchProtocolSnapshot(25);
  return <DisclosureConsole initialVaults={snapshot.vaults} initialReceipts={snapshot.receipts} />;
}
