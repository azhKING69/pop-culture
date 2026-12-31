"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface RetroSelectOption {
  value: string;
  label: string;
}

interface RetroSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: RetroSelectOption[];
  variant?: "cream" | "paper";
  size?: "sm" | "md" | "lg";
  className?: string;
  ariaLabel?: string;
}

export function RetroSelect({
  value,
  onChange,
  options,
  variant = "cream",
  size = "md",
  className = "",
  ariaLabel,
}: RetroSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value) || options[0];

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const heightClass =
    size === "sm" ? "h-8 text-[11px]" : size === "lg" ? "h-11 text-sm" : "h-9 text-xs";

  const bgClass = variant === "paper" ? "bg-[#f6f0df]" : "bg-[#eae1c9]";

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        className={`flex w-full items-center justify-between gap-2.5 border px-3 font-semibold leading-none text-[#342821] transition-colors ${heightClass} ${bgClass} ${
          open
            ? "border-[#bf574f]"
            : "border-[#5c4b3f]/32 hover:border-[#bf574f]/70"
        }`}
      >
        <span className="truncate">{selected?.label}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[#5c4b3f] transition-transform duration-150 ${
            open ? "rotate-180 text-[#bf574f]" : ""
          }`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 z-50 mt-1 max-h-60 min-w-[160px] overflow-y-auto border border-[#342821]/40 bg-[#f6f0df] py-1 shadow-[0_12px_28px_-10px_rgba(42,30,22,0.4)]"
        >
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <li key={opt.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold transition-colors ${
                    active
                      ? "bg-[#bf574f] text-[#f6f0df]"
                      : "text-[#342821] hover:bg-[#eae1c9]"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {active && <Check className="h-3 w-3 shrink-0" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
