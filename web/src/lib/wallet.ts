import type { Connector } from "wagmi";
import { BSC_TESTNET_CHAIN_ID } from "./contracts";

interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

export function isWalletUnauthorizedError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: number; cause?: { code?: number }; shortMessage?: string; message?: string };
  if (e.code === 4100 || e.cause?.code === 4100) return true;
  const text = `${e.shortMessage ?? ""} ${e.message ?? ""}`;
  return /has not been authorized by the user|requested method and\/or account/i.test(text);
}

/**
 * Runs a wallet-backed action; if MetaMask / EIP-1193 rejects with 4100 (stale per-site
 * account or network permission), requests fresh account + BSC Testnet authorization once
 * and retries seamlessly.
 */
export async function withAutoReauth<T>(connector: Connector | undefined, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (!connector || !isWalletUnauthorizedError(err)) {
      throw err;
    }
    const provider = (await connector.getProvider?.().catch(() => null)) as Eip1193Provider | null;
    if (!provider?.request) {
      throw err;
    }
    await provider.request({ method: "eth_requestAccounts" });
    await provider
      .request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: `0x${BSC_TESTNET_CHAIN_ID.toString(16)}` }],
      })
      .catch(() => {});
    return await fn();
  }
}

/**
 * Preserves wagmi's overloaded `writeContractAsync` type while transparently retrying once
 * on EIP-1193 error 4100 (stale wallet account/chain authorization).
 */
export function wrapWriteContract<T extends (...args: never[]) => Promise<unknown>>(
  connector: Connector | undefined,
  writeFn: T,
): T {
  const fn = writeFn as unknown as (...a: unknown[]) => Promise<unknown>;
  const wrapped = (...args: unknown[]) => withAutoReauth(connector, () => fn(...args));
  return wrapped as unknown as T;
}
