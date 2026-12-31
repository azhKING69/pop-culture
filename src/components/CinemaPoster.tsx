"use client";

import React from "react";
import type { MediaItem } from "@/types/media";
import { resolvePosterUrl } from "@/lib/poster-url";

// Warm vintage print palettes cycling cleanly per title — inspired by classic Swiss/Italian film zines
const PRINT_PALETTES = [
  { bg: "#bf574f", fg: "#f6f0df", accent: "#eae1c9", bar: "#342821" }, // Terracotta
  { bg: "#3f7d7e", fg: "#f6f0df", accent: "#eae1c9", bar: "#bf574f" }, // Retro Teal
  { bg: "#342821", fg: "#eae1c9", accent: "#d97a54", bar: "#62a5a6" }, // Espresso Ink
  { bg: "#d98245", fg: "#f6f0df", accent: "#342821", bar: "#342821" }, // Burnt Mustard
  { bg: "#4a635d", fg: "#f6f0df", accent: "#eae1c9", bar: "#bf574f" }, // Vintage Sage
  { bg: "#8c3d3b", fg: "#f6f0df", accent: "#e8d2ab", bar: "#62a5a6" }, // Brick Red
];

function getPalette(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return PRINT_PALETTES[hash % PRINT_PALETTES.length];
}

interface CinemaPosterProps {
  item: MediaItem;
  className?: string;
  size?: "sm" | "md" | "lg" | "hero";
  showCatalogNo?: boolean;
}

export function CinemaPoster({
  item,
  className = "",
  size = "md",
}: CinemaPosterProps) {
  const pal = getPalette(item.id || item.title);

  if (item.posterUrl) {
    const resolvedSrc = resolvePosterUrl(item.posterUrl) || item.posterUrl;
    const padClass =
      size === "sm"
        ? "p-[4px] shadow-md"
        : size === "lg" || size === "hero"
        ? "p-[10px] shadow-[0_14px_30px_-12px_rgba(42,30,22,0.42)]"
        : "p-[7px] shadow-[0_10px_24px_-12px_rgba(42,30,22,0.36)]";

    return (
      <div className={`w-full bg-[#f6f0df] ${padClass} ${className}`}>
        <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#2b221c]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={resolvedSrc}
            alt={item.title}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover object-center"
          />
        </div>
      </div>
    );
  }

  const frameClass =
    size === "sm"
      ? "border-4 border-[#f6f0df] shadow-md"
      : size === "lg" || size === "hero"
      ? "polaroid-frame-lg"
      : "polaroid-frame";

  if (size === "sm") {
    return (
      <div
        className={`relative aspect-[2/3] w-full overflow-hidden select-none ${frameClass} ${className}`}
        style={{ backgroundColor: pal.bg }}
      >
        <div className="flex h-full flex-col justify-between p-1.5">
          <div className="h-1 w-full" style={{ backgroundColor: pal.bar }} />
          <div
            className="font-display text-lg font-extrabold leading-none tracking-tight"
            style={{ color: pal.fg }}
          >
            {item.title.slice(0, 2).toUpperCase()}
          </div>
          <div
            className="font-ticket text-[8px] font-semibold"
            style={{ color: pal.fg }}
          >
            {item.year}
          </div>
        </div>
      </div>
    );
  }

  const titleClass =
    size === "hero"
      ? "text-2xl sm:text-3xl leading-[1.02]"
      : size === "lg"
      ? "text-xl sm:text-2xl leading-[1.04]"
      : "text-[17px] leading-[1.06]";

  return (
    <div
      className={`relative aspect-[2/3] w-full overflow-hidden select-none ${frameClass} ${className}`}
      style={{ backgroundColor: pal.bg }}
    >
      {/* Clean Swiss/retro print poster typography — zero cheesy SVG clipart */}
      <div className="flex h-full flex-col justify-between p-3.5 sm:p-4">
        <div className="flex items-center justify-between gap-2 border-b pb-2" style={{ borderColor: `${pal.fg}45` }}>
          <span
            className="font-ticket text-[9px] font-semibold uppercase tracking-[0.16em]"
            style={{ color: pal.fg }}
          >
            {item.type === "series" ? "SERIES" : "MOVIE"}
          </span>
          <span
            className="font-ticket text-[10px] font-semibold"
            style={{ color: pal.fg }}
          >
            {item.year}
          </span>
        </div>

        <div className="my-auto py-3">
          <h3
            className={`font-display font-extrabold tracking-tight ${titleClass}`}
            style={{ color: pal.fg }}
          >
            {item.title}
          </h3>
          <div className="mt-3 h-2 w-10" style={{ backgroundColor: pal.bar }} />
        </div>

        <div className="space-y-1 border-t pt-2" style={{ borderColor: `${pal.fg}45` }}>
          <p
            className="truncate font-ticket text-[9px] font-semibold uppercase tracking-[0.08em]"
            style={{ color: pal.fg }}
          >
            {item.director.split("&")[0].trim()}
          </p>
          <p
            className="truncate text-[9px] opacity-85"
            style={{ color: pal.fg }}
          >
            {item.genres.slice(0, 2).join(" / ")}
          </p>
        </div>
      </div>
    </div>
  );
}
