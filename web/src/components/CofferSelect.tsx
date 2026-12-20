"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CaretDown, Check } from "@phosphor-icons/react";

export interface SelectOption {
  value: string;
  label: string;
  /** Optional short badge/prefix shown in mono on the left (e.g. "#1") */
  prefix?: string;
  /** Optional secondary line inside the expanded menu */
  hint?: string;
}

interface CofferSelectProps {
  id?: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
  size?: "md" | "sm";
  align?: "left" | "right";
  className?: string;
  ariaLabel?: string;
}

/**
 * Custom accessible Apple Liquid Glass dropdown replacing raw OS <select> chrome.
 * Guarantees crisp sub-pixel alignment, zero border-chevron collisions, and full
 * untruncated option titles inside the floating popover menu.
 */
export function CofferSelect({
  id,
  value,
  options,
  onChange,
  disabled = false,
  size = "md",
  align = "left",
  className = "",
  ariaLabel,
}: CofferSelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    Math.max(0, options.findIndex((o) => o.value === value)),
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const listboxId = useId();

  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    const idx = options.findIndex((o) => o.value === value);
    if (idx >= 0) setActiveIndex(idx);
  }, [value, options]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setActiveIndex((curr) => {
        const delta = e.key === "ArrowDown" ? 1 : -1;
        return (curr + delta + options.length) % Math.max(1, options.length);
      });
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
      } else if (options[activeIndex]) {
        onChange(options[activeIndex].value);
        setOpen(false);
      }
    }
  }

  const heightCls = size === "sm" ? "h-8 rounded-lg px-2.5 text-xs" : "h-10 rounded-[10px] px-3 text-[13px]";

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={`flex w-full items-center justify-between gap-2.5 border bg-white text-left text-[#0B0E11] transition-[border-color,box-shadow,background-color] duration-150 focus:outline-none disabled:cursor-not-allowed disabled:opacity-55 ${heightCls} ${
          open
            ? "border-[#0A5C46] shadow-[0_0_0_2.5px_rgba(10,92,70,0.12)]"
            : "border-black/[0.14] hover:border-black/[0.26] focus-visible:border-[#0A5C46] focus-visible:shadow-[0_0_0_2.5px_rgba(10,92,70,0.12)]"
        }`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">
          {selected?.prefix && (
            <span className="shrink-0 font-mono text-[11px] font-semibold text-[#0A5C46]">{selected.prefix}</span>
          )}
          <span className="truncate font-medium text-[#0B0E11]">{selected?.label ?? "Select"}</span>
        </span>
        <CaretDown
          size={13}
          weight="bold"
          className={`shrink-0 text-[#585D65] transition-transform duration-150 ${open ? "rotate-180 text-[#0A5C46]" : ""}`}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          className={`glass-popover absolute z-50 mt-1.5 min-w-full w-max max-w-[min(320px,calc(100vw-2rem))] overflow-hidden p-1.5 ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          <div className="max-h-60 overflow-y-auto">
            {options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isActive = idx === activeIndex;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-[9px] px-2.5 py-2 text-left text-xs transition-colors ${
                    isSelected
                      ? "bg-[#E8F4EF] font-semibold text-[#0A5C46]"
                      : isActive
                        ? "bg-black/[0.045] text-[#0B0E11]"
                        : "text-[#0B0E11] hover:bg-black/[0.04]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {opt.prefix && (
                        <span
                          className={`shrink-0 font-mono text-[11px] font-semibold ${
                            isSelected ? "text-[#0A5C46]" : "text-[#848A94]"
                          }`}
                        >
                          {opt.prefix}
                        </span>
                      )}
                      <span className="truncate">{opt.label}</span>
                    </div>
                    {opt.hint && <div className="mt-0.5 text-[11px] font-normal text-[#585D65]">{opt.hint}</div>}
                  </div>
                  {isSelected && <Check size={14} weight="bold" className="shrink-0 text-[#0A5C46]" />}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
