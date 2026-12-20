import { RfqDesk } from "@/components/RfqDesk";
import { fetchProtocolSnapshot } from "@/lib/onchain";

export const dynamic = "force-dynamic";

export default async function RfqPage() {
  const snapshot = await fetchProtocolSnapshot(25);
  const initialNowSec = Math.floor(Date.now() / 1000);
  return <RfqDesk initialQuotes={snapshot.quotes} initialVaults={snapshot.vaults} initialNowSec={initialNowSec} />;
}
