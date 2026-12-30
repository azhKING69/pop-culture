"use client";

import React, { useState } from "react";
import { Star } from "lucide-react";

interface StarRatingProps {
  value: number | null;
  onChange?: (rating: number | null) => void;
  size?: "sm" | "md" | "lg";
  readOnly?: boolean;
  showClear?: boolean;
}

export function StarRating({
  value,
  onChange,
  size = "md",
  readOnly = false,
  showClear = true,
}: StarRatingProps) {
  const [hoverVal, setHoverVal] = useState<number | null>(null);
  const display = hoverVal ?? value ?? 0;

  const iconSize = size === "sm" ? "h-3.5 w-3.5" : size === "lg" ? "h-5 w-5" : "h-4 w-4";

  if (readOnly) {
    return (
      <div className="inline-flex items-center gap-1">
        <Star className={`${iconSize} fill-[#bf574f] text-[#bf574f]`} />
        <span className="font-ticket text-sm font-semibold text-[#342821]">
          {value !== null ? value.toFixed(value % 1 === 0 ? 0 : 1) : "—"}
        </span>
        {value !== null && (
          <span className="font-ticket text-[11px] text-[#7d6b5c]">/10</span>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <div
        className="flex items-center gap-0.5"
        onMouseLeave={() => setHoverVal(null)}
      >
        {Array.from({ length: 10 }, (_, idx) => {
          const score = idx + 1;
          const active = display >= score;
          const halfActive = !active && display >= score - 0.5;
          return (
            <button
              key={score}
              type="button"
              onMouseEnter={() => setHoverVal(score)}
              onClick={() => onChange?.(value === score ? score - 0.5 : score)}
              className="group p-1 transition-transform hover:scale-110 focus:outline-none"
              aria-label={`Rate ${score} out of 10`}
              title={`${score}/10 (click again for ${score - 0.5})`}
            >
              <Star
                className={`${iconSize} transition-colors ${
                  active
                    ? "fill-[#bf574f] text-[#bf574f]"
                    : halfActive
                    ? "fill-[#bf574f]/45 text-[#bf574f]"
                    : "text-[#c4b698] group-hover:text-[#bf574f]"
                }`}
              />
            </button>
          );
        })}
      </div>

      <span className="ml-1 min-w-[50px] font-ticket text-sm font-semibold text-[#bf574f]">
        {display > 0 ? `${display.toFixed(display % 1 === 0 ? 0 : 1)} / 10` : "Unrated"}
      </span>

      {showClear && value !== null && (
        <button
          type="button"
          onClick={() => onChange?.(null)}
          className="ml-1 font-ticket text-[10px] uppercase tracking-[0.1em] text-[#7d6b5c] underline-offset-4 hover:text-[#bf574f] hover:underline"
        >
          Clear
        </button>
      )}
    </div>
  );
}
