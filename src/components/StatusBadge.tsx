"use client";

import React from "react";
import { type WatchStatus } from "@/types/media";

const RETRO_STATUS: Record<
  WatchStatus,
  { label: string; shortLabel: string; bg: string; fg: string }
> = {
  archive: {
    label: "Archive",
    shortLabel: "Archive",
    bg: "#dfd3b7",
    fg: "#5c4b3f",
  },
  watchlist: {
    label: "Watchlist",
    shortLabel: "Watchlist",
    bg: "#bf574f",
    fg: "#f6f0df",
  },
  watching: {
    label: "Watching",
    shortLabel: "Watching",
    bg: "#3f7d7e",
    fg: "#f6f0df",
  },
  completed: {
    label: "Completed",
    shortLabel: "Watched",
    bg: "#342821",
    fg: "#eae1c9",
  },
  on_hold: {
    label: "On Hold",
    shortLabel: "On Hold",
    bg: "#a88b5b",
    fg: "#f6f0df",
  },
  dropped: {
    label: "Dropped",
    shortLabel: "Dropped",
    bg: "#7f4844",
    fg: "#f6f0df",
  },
};

export function StatusBadge({
  status,
  compact = false,
}: {
  status: WatchStatus;
  compact?: boolean;
}) {
  const meta = RETRO_STATUS[status];
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 font-ticket text-[10px] font-semibold uppercase tracking-[0.08em]"
      style={{
        backgroundColor: meta.bg,
        color: meta.fg,
      }}
    >
      {compact ? meta.shortLabel : meta.label}
    </span>
  );
}
