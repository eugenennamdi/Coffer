import type { Metadata } from "next";
import { Instrument_Sans, IBM_Plex_Mono } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { AppShell } from "@/components/AppShell";

const instrumentSans = Instrument_Sans({
  variable: "--font-instrument-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: "--font-ibm-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const appOrigin =
  process.env.NEXT_PUBLIC_APP_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(appOrigin),
  title: {
    default: "Coffer — Sealed Capital. Controlled Disclosure.",
    template: "%s | Coffer",
  },
  description:
    "Ownerless confidential AI agent treasuries, 4-rule blind FHE policy firewalls, homomorphic sealed midpoint RFQs, and 1-bit KMS solvency proofs on BNB Smart Chain Testnet powered by Zama FHEVM & ERC-7984 cUSDC.",
  openGraph: {
    title: "Coffer — Sealed Capital. Controlled Disclosure.",
    description:
      "Institutional confidential AI agent treasuries, blind 4-rule FHE spending firewalls, and homomorphic midpoint RFQs on BNB Smart Chain Testnet.",
    siteName: "Coffer",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Coffer — Sealed Capital. Controlled Disclosure.",
    description:
      "Confidential AI agent treasuries & blind FHE policy firewalls on BSC Testnet powered by Zama FHEVM.",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${instrumentSans.variable} ${ibmPlexMono.variable}`}>
      <body className="antialiased">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
