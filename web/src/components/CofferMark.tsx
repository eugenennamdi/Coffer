import type { SVGProps } from "react";

export type CofferMarkTone = "light" | "dark" | "pine" | "mono";

interface CofferMarkProps extends Omit<SVGProps<SVGSVGElement>, "width" | "height"> {
  size?: number;
  tone?: CofferMarkTone;
  /** Optional explicit override for outer vault shell color */
  shellColor?: string;
  /** Optional explicit override for inner encrypted core color */
  coreColor?: string;
  /** Show Swiss 8x8 architectural construction guides (for Brand Kit showcase) */
  showGrid?: boolean;
}

const TONE_PALETTE: Record<CofferMarkTone, { shell: string; core: string }> = {
  light: { shell: "#0B0E11", core: "#0A5C46" },
  dark: { shell: "#FFFFFF", core: "#34D399" },
  pine: { shell: "#FFFFFF", core: "#9EE5CA" },
  mono: { shell: "currentColor", core: "currentColor" },
};

/**
 * Coffer Signature Mark — "The Concentric Coffer Seal"
 *
 * Geometry (64x64 Swiss 8-unit architectural grid):
 * - Outer Coffer Frame: 48x48 (8..56 x 8..56), 10px continuous wall, outer R=13, concentric inner R=4.
 * - Inner Vault Cavity: 28x28 (18..46 x 18..46) cradling a 14x14 encrypted reserve monolith (25..39 x 25..39, R=3.5).
 * - Equal 7px cryptographic moat on all 4 inner axes; exact 16px (1/3 height) selective-disclosure aperture on right meridian.
 */
export function CofferMark({
  size = 28,
  tone = "light",
  shellColor,
  coreColor,
  showGrid = false,
  className,
  ...rest
}: CofferMarkProps) {
  const colors = TONE_PALETTE[tone];
  const shell = shellColor ?? colors.shell;
  const core = coreColor ?? colors.core;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden={rest["aria-label"] ? undefined : true}
      {...rest}
    >
      {showGrid && (
        <g opacity="0.28" stroke={shell} strokeWidth="0.5">
          {/* 8-unit Swiss grid perimeter & center axes */}
          <rect x="8" y="8" width="48" height="48" strokeDasharray="2 2" />
          <rect x="18" y="18" width="28" height="28" strokeDasharray="1.5 1.5" />
          <line x1="0" y1="32" x2="64" y2="32" strokeDasharray="2 2" />
          <line x1="32" y1="0" x2="32" y2="64" strokeDasharray="2 2" />
          {/* Right 16px disclosure aperture alignment lines */}
          <line x1="42" y1="24" x2="62" y2="24" />
          <line x1="42" y1="40" x2="62" y2="40" />
          {/* Concentric corner curvature guides (R=13 outer, R=4 inner) */}
          <circle cx="21" cy="21" r="13" strokeDasharray="1.5 1.5" />
          <circle cx="21" cy="21" r="3" />
          <circle cx="32" cy="32" r="24" strokeDasharray="2 3" opacity="0.55" />
        </g>
      )}

      {/* Outer monumental concentric C-vault chamber (48x48, wall=10, continuous smooth inner cavity) */}
      <path
        d="M56 22.5V21C56 13.8203 50.1797 8 43 8H21C13.8203 8 8 13.8203 8 21V43C8 50.1797 13.8203 56 21 56H43C50.1797 56 56 50.1797 56 43V41.5C56 40.6716 55.3284 40 54.5 40H47.5C46.6716 40 46 40.6716 46 41.5V42C46 44.2091 44.2091 46 42 46H22C19.7909 46 18 44.2091 18 42V22C18 19.7909 19.7909 18 22 18H42C44.2091 18 46 19.7909 46 22V22.5C46 23.3284 46.6716 24 47.5 24H54.5C55.3284 24 56 23.3284 56 22.5Z"
        fill={shell}
      />

      {/* Recessed encrypted reserve core (14x14 centered at 32,32 with exact 7px concentric moat) */}
      <rect x="25" y="25" width="14" height="14" rx="3.5" fill={core} />
    </svg>
  );
}

interface CofferLockupProps {
  markSize?: number;
  tone?: CofferMarkTone;
  wordmarkClassName?: string;
  className?: string;
}

/**
 * Coffer Horizontal Brand Lockup — Precision Mark + Custom-Tracked Instrument Sans Wordmark
 */
export function CofferLockup({
  markSize = 24,
  tone = "light",
  wordmarkClassName = "text-[17px]",
  className = "",
}: CofferLockupProps) {
  const textTone = tone === "dark" || tone === "pine" ? "text-white" : "text-[#0C0E12]";
  return (
    <span className={`inline-flex items-center gap-2 select-none ${className}`}>
      <CofferMark size={markSize} tone={tone} />
      <span
        className={`font-semibold leading-none tracking-[-0.04em] ${textTone} ${wordmarkClassName}`}
      >
        Coffer
      </span>
    </span>
  );
}

interface CofferAppIconProps {
  variant?: "obsidian" | "titanium" | "pine";
  size?: "sm" | "md" | "lg";
  className?: string;
}

const APP_ICON_STYLES = {
  obsidian: {
    container:
      "bg-gradient-to-b from-[#1A1E27] to-[#0B0D12] shadow-[0_8px_20px_-4px_rgba(12,14,18,0.34),inset_0_1px_0_rgba(255,255,255,0.18)] ring-1 ring-inset ring-white/[0.08]",
    tone: "dark" as const,
  },
  titanium: {
    container:
      "bg-gradient-to-b from-[#FFFFFF] to-[#EAEAE5] shadow-[0_6px_16px_-4px_rgba(12,14,18,0.12),inset_0_1px_0_rgba(255,255,255,1)] ring-1 ring-inset ring-black/[0.08]",
    tone: "light" as const,
  },
  pine: {
    container:
      "bg-gradient-to-b from-[#126252] to-[#08392F] shadow-[0_8px_20px_-4px_rgba(12,74,62,0.38),inset_0_1px_0_rgba(255,255,255,0.2)] ring-1 ring-inset ring-white/[0.1]",
    tone: "pine" as const,
  },
};

const APP_ICON_SIZES = {
  sm: { box: "h-10 w-10 rounded-[11px]", mark: 24 },
  md: { box: "h-14 w-14 rounded-[15px]", mark: 34 },
  lg: { box: "h-20 w-20 rounded-[22px]", mark: 48 },
};

/**
 * Apple-calibrated Machined Hardware App Icon (concentric squircle proportions)
 */
export function CofferAppIcon({ variant = "obsidian", size = "md", className = "" }: CofferAppIconProps) {
  const style = APP_ICON_STYLES[variant];
  const dims = APP_ICON_SIZES[size];
  return (
    <div className={`inline-flex items-center justify-center ${dims.box} ${style.container} ${className}`}>
      <CofferMark size={dims.mark} tone={style.tone} />
    </div>
  );
}
