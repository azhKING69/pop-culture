"use client";

import React from "react";
import Link from "next/link";
import { Heart, Star, X } from "lucide-react";
import type { MediaItem } from "@/types/media";
import { getSeriesProgress } from "@/lib/format";
import { useArchive } from "@/context/ArchiveContext";
import { CinemaPoster } from "@/components/CinemaPoster";
import { StatusBadge } from "@/components/StatusBadge";

interface MediaCardProps {
  item: MediaItem;
  showProgress?: boolean;
  showStatus?: boolean;
  onDarkBand?: boolean;
  onRemove?: () => void;
  removeLabel?: string;
  href?: string;
}

export function MediaCard({
  item,
  showProgress = true,
  showStatus = false,
  onDarkBand = false,
  onRemove,
  removeLabel = "Remove from franchise",
  href,
}: MediaCardProps) {
  const { toggleFavorite, settings } = useArchive();
  const progress = item.type === "series" ? getSeriesProgress(item) : null;
  const targetHref = href || `/title/${item.slug}`;

  return (
    <div className="group flex flex-col">
      <div className="relative">
        <Link href={targetHref} className="block">
          <div className="transition-transform duration-200 group-hover:-translate-y-1">
            <CinemaPoster item={item} size="md" />
          </div>
        </Link>

        {/* Optional quick remove button (used inside Lists) */}
        {onRemove && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onRemove();
            }}
            aria-label={removeLabel}
            title={removeLabel}
            className="absolute right-3 top-3 z-20 flex h-7 w-7 items-center justify-center rounded-full bg-[#bf574f] text-[#f6f0df] shadow-md transition-all hover:scale-110 hover:bg-[#9c423b]"
          >
            <X className="h-3.5 w-3.5 stroke-[2.5]" />
          </button>
        )}

        {/* Rating badge */}
        {(item.userRating !== null || settings.showCommunityRatings) && (
          <div className="pointer-events-none absolute bottom-3 right-3 z-10 flex items-center gap-1 bg-[#f6f0df] px-1.5 py-0.5 shadow-sm">
            <Star className="h-2.5 w-2.5 fill-[#bf574f] text-[#bf574f]" />
            <span className="font-ticket text-[10px] font-bold text-[#342821]">
              {item.userRating !== null
                ? item.userRating.toFixed(item.userRating % 1 === 0 ? 0 : 1)
                : item.communityRating.toFixed(1)}
            </span>
          </div>
        )}
      </div>

      {/* Series progress bar */}
      {showProgress && progress && progress.total > 0 && item.status === "watching" && (
        <div className="mt-2 space-y-1">
          <div className={`h-1.5 w-full overflow-hidden ${onDarkBand ? "bg-[#f6f0df]/35" : "bg-[#dcd0b2]"}`}>
            <div
              className="h-full bg-[#bf574f] transition-all duration-300"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          <div
            className={`flex items-center justify-between font-ticket text-[10px] font-medium ${
              onDarkBand ? "text-[#f6f0df]" : "text-[#5c4b3f]"
            }`}
          >
            <span>
              {progress.watched}/{progress.total} eps
            </span>
            {progress.nextEpisode && (
              <span>
                Next S{progress.nextEpisode.season}E{progress.nextEpisode.episode}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Meta caption */}
      <div className="mt-2.5 space-y-0.5">
        <div className="flex items-center justify-between gap-2">
          <Link
            href={targetHref}
            className={`truncate font-display text-[15px] font-bold transition-colors ${
              onDarkBand
                ? "text-[#f6f0df] group-hover:text-[#342821]"
                : "text-[#342821] group-hover:text-[#bf574f]"
            }`}
          >
            {item.title}
          </Link>
          <button
            type="button"
            onClick={() => toggleFavorite(item.id)}
            aria-label={item.favorite ? "Remove favorite" : "Add to favorites"}
            className="shrink-0 p-0.5"
          >
            <Heart
              className={`h-3.5 w-3.5 transition-colors ${
                item.favorite
                  ? "fill-[#bf574f] text-[#bf574f]"
                  : onDarkBand
                  ? "text-[#f6f0df]/60 hover:text-[#bf574f]"
                  : "text-[#9c8b7a] hover:text-[#bf574f]"
              }`}
            />
          </button>
        </div>
        <Link href={targetHref} className="flex items-center justify-between gap-2">
          <p
            className={`truncate text-xs ${
              onDarkBand ? "text-[#f6f0df]/80" : "text-[#5c4b3f]"
            }`}
          >
            {item.genres.slice(0, 2).join(" · ")}
          </p>
          <span
            className={`shrink-0 font-ticket text-[10px] ${
              onDarkBand ? "text-[#f6f0df]/75" : "text-[#7d6b5c]"
            }`}
          >
            {item.year}
          </span>
        </Link>
        {showStatus && item.status !== "archive" && (
          <div className="pt-1.5">
            <StatusBadge status={item.status} compact />
          </div>
        )}
      </div>
    </div>
  );
}
