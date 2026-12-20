import { RfqDesk } from "@/components/RfqDesk";
import { fetchProtocolSnapshot } from "@/lib/onchain";

export const dynamic = "force-dynamic";

export default async function RfqPage() {
  const snapshot = await fetchProtocolSnapshot(25);
  return <RfqDesk initialQuotes={snapshot.quotes} initialVaults={snapshot.vaults} />;
}
