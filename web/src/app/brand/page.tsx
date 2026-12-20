import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { BrandKitShowcase } from "@/components/BrandKitShowcase";

export const metadata: Metadata = {
  title: "Brand System — Coffer",
  description:
    "Coffer visual identity architecture: the Concentric Coffer Seal, Instrument Sans + IBM Plex Mono typography, Reserve Pine institutional palette, and functional Liquid Glass design language.",
};

export default function BrandPage() {
  const boardPath = path.join(process.cwd(), "public", "brand", "coffer-brand-kit.png");
  const hasBrandBoard = fs.existsSync(boardPath);
  return <BrandKitShowcase hasBrandBoard={hasBrandBoard} />;
}
