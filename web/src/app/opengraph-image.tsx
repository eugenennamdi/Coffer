import { ImageResponse } from "next/og";

export const alt = "Coffer — Sealed Capital. Controlled Disclosure.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#F3F3F0",
          color: "#0C0E12",
          padding: "64px 72px",
          fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
        }}
      >
        {/* Top institutional chrome bar */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 15,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "linear-gradient(180deg, #1B1F28 0%, #0B0D11 100%)",
              }}
            >
              <svg width="36" height="36" viewBox="0 0 64 64" fill="none">
                <path
                  d="M56 22.5V21C56 13.8203 50.1797 8 43 8H21C13.8203 8 8 13.8203 8 21V43C8 50.1797 13.8203 56 21 56H43C50.1797 56 56 50.1797 56 43V41.5C56 40.6716 55.3284 40 54.5 40H47.5C46.6716 40 46 40.6716 46 41.5V42C46 44.2091 44.2091 46 42 46H22C19.7909 46 18 44.2091 18 42V22C18 19.7909 19.7909 18 22 18H42C44.2091 18 46 19.7909 46 22V22.5C46 23.3284 46.6716 24 47.5 24H54.5C55.3284 24 56 23.3284 56 22.5Z"
                  fill="#FFFFFF"
                />
                <rect x="25" y="25" width="14" height="14" rx="3.5" fill="#3EC498" />
              </svg>
            </div>
            <span style={{ fontSize: 38, fontWeight: 600, letterSpacing: "-0.04em" }}>Coffer</span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              background: "#EBF3F0",
              color: "#0C4A3E",
              border: "1px solid rgba(12, 74, 62, 0.2)",
              borderRadius: 9999,
              padding: "10px 20px",
              fontSize: 18,
              fontWeight: 600,
              letterSpacing: "0.06em",
            }}
          >
            ZAMA FHEVM · BSC TESTNET (97)
          </div>
        </div>

        {/* Center editorial promise */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 960 }}>
          <div
            style={{
              fontSize: 74,
              fontWeight: 600,
              lineHeight: 1.04,
              letterSpacing: "-0.04em",
              color: "#0C0E12",
            }}
          >
            Sealed capital. Controlled disclosure.
          </div>
          <div style={{ fontSize: 26, lineHeight: 1.4, color: "#5A5E66" }}>
            Confidential AI agent treasuries, 4-rule blind FHE policy firewalls, homomorphic sealed midpoint RFQs, and
            1-bit KMS solvency proofs on ERC-7984 cUSDC.
          </div>
        </div>

        {/* Bottom technical credential rail */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(12, 14, 18, 0.1)",
            paddingTop: 24,
            fontSize: 18,
            color: "#5A5E66",
          }}
        >
          <span>Ownerless · Immutable · 0% Protocol Fee</span>
          <span style={{ color: "#0C4A3E", fontWeight: 600 }}>CofferVault 0xA5af...5128 · CofferRFQ 0xAab3...9255</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
