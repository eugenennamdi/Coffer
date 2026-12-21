"use client";

import { ArrowSquareOut, CheckCircle, Clock, WarningCircle, X } from "@phosphor-icons/react";
import { txExplorerUrl } from "@/lib/contracts";

export interface NoticeBanner {
  kind: "ok" | "error" | "warn";
  text: string;
  tx?: string;
}

interface StatusNoticeProps {
  banner: NoticeBanner;
  onDismiss?: () => void;
  variant?: "floating" | "inset";
}

export function StatusNotice({ banner, onDismiss, variant = "floating" }: StatusNoticeProps) {
  const iconWrapClass =
    banner.kind === "ok"
      ? "bg-[#E8F4EF] text-[#0A5C46]"
      : banner.kind === "warn"
        ? "bg-[#FBF2DA] text-[#8C5700]"
        : "bg-[#FDEEEF] text-[#A3272B]";

  const containerClass =
    variant === "inset"
      ? "flex items-center justify-between gap-3 rounded-2xl border border-black/[0.07] bg-[#F7F7F4] px-3.5 py-3 text-xs"
      : "flex items-center justify-between gap-3 rounded-2xl border border-black/[0.08] bg-white px-4 py-3 text-xs shadow-[0_8px_24px_-14px_rgba(11,14,17,0.16)]";

  return (
    <div role={banner.kind === "error" ? "alert" : "status"} className={containerClass}>
      <div className="flex min-w-0 items-center gap-3">
        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${iconWrapClass}`}>
          {banner.kind === "ok" ? (
            <CheckCircle size={15} weight="fill" />
          ) : banner.kind === "warn" ? (
            <Clock size={15} weight="bold" />
          ) : (
            <WarningCircle size={15} weight="bold" />
          )}
        </span>
        <span className="font-medium leading-relaxed text-[#0B0E11]">{banner.text}</span>
      </div>

      <div className="flex shrink-0 items-center gap-2.5">
        {banner.tx && (
          <a
            href={txExplorerUrl(banner.tx)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-full border border-[#0A5C46]/20 bg-[#F4FAF7] px-2.5 py-1 font-mono text-[11px] font-medium text-[#0A5C46] transition hover:border-[#0A5C46]/40"
          >
            BscScan <ArrowSquareOut size={11} />
          </a>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notice"
            className="rounded-full p-1 text-[#848A94] transition hover:bg-black/[0.06] hover:text-[#0B0E11]"
          >
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
